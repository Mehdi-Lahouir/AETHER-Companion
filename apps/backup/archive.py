"""Offline, data-only recovery for the AETHER Docker stack."""
import argparse
import getpass
import json
import os
import re
import sqlite3
import sys
import warnings
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

import psycopg
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from sqlalchemy.exc import SQLAlchemyError

import history
from service import initialize_journal

MAGIC = b"AETHERBK\x01"
# Generated columns and the destination's restore receipt stay outside the archive.
SCHEMA = "007_item_activity"
DB_REVISION = "009_recovery_receipt"
LOCAL_TABLES = {"recovery_receipt"}
LIMIT = 128 * 1024 * 1024
TABLES = ("conversations", "messages", "memory_settings", "memories", "memory_versions",
          "library_documents", "library_passages", "projects", "work_items", "project_entries", "chat_projects")
FIELDS = "id,created,root,src,dst,identity,status,reverse_of,batch"
JOURNAL = Path("/journal/actions.sqlite3")
DIRECTORY = Path("/backups")
DSN = "dbname=companion host=/var/run/postgresql user=nobody connect_timeout=5"


class Problem(Exception):
    pass


def cipher(secret, salt):
    key = Scrypt(salt=salt, length=32, n=2**17, r=8, p=1).derive(secret)
    return AESGCM(key)


def seal(payload, secret):
    salt, nonce = os.urandom(16), os.urandom(12)
    return MAGIC + salt + nonce + cipher(secret, salt).encrypt(nonce, payload, MAGIC)


def unseal(data, secret):
    if not data.startswith(MAGIC) or len(data) < len(MAGIC) + 44:
        raise Problem("Unsupported or incomplete backup.")
    pos = len(MAGIC)
    salt, nonce = data[pos:pos+16], data[pos+16:pos+28]
    try:
        return cipher(secret, salt).decrypt(nonce, memoryview(data)[pos+28:], MAGIC)
    except InvalidTag:
        raise Problem("Incorrect passphrase or damaged backup.") from None


def tables(conn):
    return {r[0] for r in conn.execute(
        "SELECT tablename FROM pg_tables WHERE schemaname='public'")}


def check_schema(conn):
    if tables(conn) != set(TABLES) | LOCAL_TABLES | {"alembic_version"} or conn.execute(
            "SELECT version_num FROM alembic_version").fetchall() != [(DB_REVISION,)]:
        raise Problem("Unexpected database schema. Use the matching AETHER release.")


def journal_rows():
    if not JOURNAL.exists():
        return
    with closing(sqlite3.connect(JOURNAL.as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise Problem("Organizer journal integrity check failed.")
        fields = FIELDS if "batch" in {r[1] for r in db.execute("PRAGMA table_info(actions)")} else (
            FIELDS.removesuffix("batch") + "NULL")
        for row in db.execute(f"SELECT {fields} FROM actions ORDER BY id"):
            yield json.dumps(row).encode() + b"\n"


def snapshot(*, measure=False):
    data = bytearray()
    sizes = {}
    counts = {}
    total = 0

    def add(chunk):
        nonlocal total
        total += len(chunk)
        if not measure:
            if total > LIMIT:
                raise Problem("Snapshot exceeds the 128 MiB limit. No archive written.")
            data.extend(chunk)

    with psycopg.connect(DSN) as conn, conn.cursor() as cur:
        cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        check_schema(conn)
        for table in TABLES:
            start = total
            with cur.copy(f"COPY public.{table} TO STDOUT") as stream:
                for chunk in stream:
                    add(chunk)
            sizes[table] = total - start
            counts[table] = cur.rowcount
    start = total
    for row in journal_rows():
        add(row)
    if measure:
        return total
    sizes["journal"] = total - start
    counts["journal"] = data.count(b"\n", start)
    meta = {"created": datetime.now(UTC).isoformat(), "schema": SCHEMA, "sizes": sizes, "counts": counts}
    return json.dumps(meta).encode() + b"\n" + data


def decode(payload):
    # Keep offsets in the original buffer instead of copying the entire body.
    start = payload.find(b"\n") + 1
    if not start or len(payload) - start > LIMIT:
        raise Problem("Archive length mismatch.")
    meta = json.loads(payload[:start])
    names = (*TABLES, "journal")
    if meta["schema"] != SCHEMA or set(meta["sizes"]) != set(names) or set(meta["counts"]) != set(names):
        raise Problem("Incompatible snapshot schema or inventory.")
    parts = {}
    offset = start
    for name in names:
        size = meta["sizes"][name]
        if type(size) is not int or size < 0:
            raise Problem("Invalid section size.")
        part = payload[offset:offset+size]
        if len(part) != size or part.count(b"\n") != meta["counts"][name]:
            raise Problem("Section count mismatch.")
        parts[name] = part
        offset += size
    if offset != len(payload):
        raise Problem("Archive length mismatch.")
    return meta, parts


def write_exclusive(path, data):
    # Publish only encrypted bytes. A failed write must never remove an older file.
    try:
        handle = path.open("xb")
    except FileExistsError:
        raise Problem("Backup name already exists. Choose a new name.") from None
    try:
        with handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
    except OSError:
        path.unlink(missing_ok=True)
        raise


def create(path, secret):
    payload = snapshot()
    meta = decode(payload)[0]
    encrypted = seal(payload, secret)
    del payload
    write_exclusive(path, encrypted)
    if path.read_bytes() != encrypted:
        raise Problem("Read-back failed. Preserve previous backups.")
    return meta


def read(path, secret):
    if path.is_symlink() or not path.is_file():
        raise Problem("Choose a regular file in the backups directory.")
    with path.open("rb") as file:
        data = file.read(LIMIT + 8192)
    if len(data) >= LIMIT + 8192:
        raise Problem("Archive too large.")
    payload = unseal(data, secret)
    del data
    return decode(payload)


def restore(meta, parts):
    if not re.fullmatch(r"aether-restore-[a-z0-9][a-z0-9_-]*", os.getenv("RECOVERY_PROJECT", "")):
        raise Problem("Restore requires a separate aether-restore-* Compose project.")
    if any(JOURNAL.parent.iterdir()):
        raise Problem("Recovery journal volume is not empty.")
    with psycopg.connect(DSN) as conn:
        if tables(conn):
            raise Problem("Recovery database is not empty. Use a fresh project name.")
    history.migrate()
    with psycopg.connect(DSN) as conn:
        check_schema(conn)
        with conn.cursor() as cur:
            cur.execute("LOCK TABLE " + ", ".join(TABLES) + " IN ACCESS EXCLUSIVE MODE NOWAIT")
            for table in TABLES:
                if cur.execute(f"SELECT count(*) FROM {table}").fetchone()[0] != int(table == "memory_settings"):
                    raise Problem("Recovery database changed during setup.")
            cur.execute("DELETE FROM memory_settings")
            for table in TABLES:
                with cur.copy(f"COPY public.{table} FROM STDIN") as stream:
                    section = memoryview(parts[table])
                    for start in range(0, len(section), 1024 * 1024):
                        stream.write(section[start:start+1024 * 1024])
                if cur.rowcount != meta["counts"][table]:
                    raise Problem("Restored row count mismatch.")
            cur.execute("SELECT setval(pg_get_serial_sequence('messages','id'),"
                        " COALESCE(max(id), 1), max(id) IS NOT NULL) FROM messages")
        if parts["journal"]:
            initialize_journal(JOURNAL)
            with closing(sqlite3.connect(JOURNAL)) as db, db:
                db.executemany(f"INSERT INTO actions({FIELDS}) VALUES (?,?,?,?,?,?,?,?,?)",
                               (json.loads(row) for row in parts["journal"].splitlines()))
                if db.execute("SELECT count(*) FROM actions").fetchone()[0] != meta["counts"]["journal"]:
                    raise Problem("Restored journal count mismatch.")
        # The journal has committed. Publish the receipt together with the imported rows.
        conn.execute("INSERT INTO recovery_receipt DEFAULT VALUES")
    # Both stores are isolated. Only announce success after both commits.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["size", "create", "verify", "restore"])
    parser.add_argument("name", nargs="?", help="Simple filename ending in .aetherbak")
    args = parser.parse_args()
    if args.action == "size":
        if args.name:
            raise Problem("Size takes no filename.")
        size = snapshot(measure=True)
        print(f"Serialized data {size:,} bytes ({size/2**20:.2f} MiB). Limit {LIMIT/2**20:.0f} MiB.")
        if size > LIMIT:
            raise Problem("Over the backup limit. No archive written.")
        return
    if not args.name or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}\.aetherbak", args.name):
        raise Problem("Use a simple filename such as daily-01.aetherbak.")
    if not sys.stdin.isatty():
        raise Problem("Use an interactive terminal so the passphrase stays hidden.")
    path = DIRECTORY / args.name
    os.umask(0o077)
    warnings.simplefilter("error", getpass.GetPassWarning)
    secret = getpass.getpass("Backup passphrase: ").encode()
    if args.action == "create":
        if len(secret.strip()) < 16 or secret != getpass.getpass("Confirm passphrase: ").encode():
            raise Problem("Use matching passphrases of at least 16 UTF-8 bytes.")
        meta = create(path, secret)
    else:
        meta, parts = read(path, secret)
        if args.action == "restore":
            restore(meta, parts)
    print(args.action, "successful", meta["created"], meta["schema"], meta["counts"])


if __name__ == "__main__":
    try:
        main()
    except Problem as error:
        sys.exit(str(error))
    except (KeyboardInterrupt, EOFError):
        sys.exit("Cancelled.")
    except getpass.GetPassWarning:
        sys.exit("Cannot hide the passphrase. Use an interactive terminal.")
    except (OSError, sqlite3.Error, psycopg.Error, SQLAlchemyError, ValueError, KeyError, TypeError):
        sys.exit("Operation failed. Check storage, database and permissions. Never activate a failed restore.")
