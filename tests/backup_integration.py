"""Only run with tests/compose.backup-check.yaml and a fresh test project."""
import errno
import os
import secrets
import sqlite3
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine

import archive as a
import history

assert os.environ["RECOVERY_PROJECT"].startswith("aether-restore-test-")
assert Path("/source").is_mount() and a.DIRECTORY.is_mount()
source = a.DSN.replace("/var/run/postgresql", "/source")
with psycopg.connect(source) as conn:
    assert not a.tables(conn)
sample = create_engine("postgresql+psycopg://nobody@/companion?host=/source")
with patch.object(history, "engine", sample):
    history.migrate()
    with sample.connect() as db:
        assert history.recovery_status(db) == {"restored_at": None}
sample.dispose()
with patch.object(a, "DSN", source):
    fresh, sections = a.decode(a.snapshot())
    assert fresh["counts"]["messages"] == 0 and not sections["messages"]
    assert fresh["counts"]["memory_settings"] == 1
chat, note, doc, project, item, entry = [uuid4() for _ in range(6)]
with psycopg.connect(source) as conn:
    conn.execute("INSERT INTO conversations (id,title,revision) VALUES (%s,'Sample',1)", (chat,))
    conn.execute("INSERT INTO messages (conversation_id,role,content,mode) VALUES (%s,'user',%s,'plan')",
                 (chat, "Line one\nLine two\t\\"))
    conn.execute("UPDATE memory_settings SET policy='manual'")
    conn.execute("""INSERT INTO memories(id,content,category,source_id,confidence,approved,embedding,encoder)
                 VALUES (%s,'Current','preference',%s,1,true,array_fill(1::real, ARRAY[1024])::vector,'test')""",
                 (note, chat))
    conn.execute("INSERT INTO memory_versions(memory_id,revision,content) VALUES (%s,1,'Prior')", (note,))
    conn.execute("INSERT INTO library_documents(id,name) VALUES (%s,'Trip.txt')", (doc,))
    conn.execute("""INSERT INTO library_passages(document,part,excerpt,embedding)
                 VALUES (%s,1,'Juniper itinerary',array_fill(2::real, ARRAY[1024])::vector)""", (doc,))
    conn.execute("INSERT INTO projects(id,title,description) VALUES (%s,'Trip','Sample')", (project,))
    conn.execute("""INSERT INTO work_items(id,project,kind,title,description,priority,status)
                 VALUES (%s,%s,'goal','Book train','','high','todo')""", (item, project))
    conn.execute("""INSERT INTO project_entries(id,project,kind,title,description,alternatives,choice)
                 VALUES (%s,%s,'note','Packing','Hat','','')""", (entry, project))
    link = history.Selection(project=project, revision=0, items=[item], entries=[entry], document=doc)
    conn.execute("INSERT INTO chat_projects VALUES (%s,%s,%s,%s)", (chat, project, doc, link.model_dump_json()))

journal = Path("/tmp/source.db")
a.initialize_journal(journal)
with closing(sqlite3.connect(journal)) as db, db:
    db.execute("""INSERT INTO actions(root,src,dst,identity,status,batch)
               VALUES ('demo','Trip.txt','Notes/Trip.txt','test','done','example')""")

path = a.DIRECTORY / "test.aetherbak"
secret = secrets.token_bytes(32)


def rejects(action, exception=a.Problem):
    try:
        action()
    except exception:
        return
    raise AssertionError("Expected refusal")


with patch.object(a, "DSN", source), patch.object(a, "JOURNAL", journal):
    with patch.object(a, "LIMIT", 10):
        rejects(a.snapshot)
    # Create an archive from an actual 007 database and verify the upgraded
    # source emits identical passage data before importing into the current schema.
    config = Config()
    config.set_main_option("script_location", "migrations")
    with patch.object(history, "engine", sample):
        command.downgrade(config, "007_item_activity")
        with patch.object(a, "DB_REVISION", "007_item_activity"), patch.object(a, "LOCAL_TABLES", set()):
            meta = a.create(path, secret)
        history.migrate()
    sample.dispose()
    assert a.decode(a.snapshot())[1]["library_passages"] == a.read(path, secret)[1]["library_passages"]
    assert a.snapshot(measure=True) == sum(meta["sizes"].values())
    assert all(n == 1 for n in meta["counts"].values())
    with patch.object(a, "JOURNAL", Path("/tmp/absent.db")):
        assert a.decode(a.snapshot())[0]["counts"]["journal"] == 0

data = path.read_bytes()
assert b"Juniper" not in data and b"Trip.txt" not in data
rejects(lambda: a.write_exclusive(path, b"test"))
assert path.read_bytes() == data
with patch.object(os, "fsync", side_effect=OSError(errno.ENOSPC, "Disk full")):
    partial = path.with_suffix(".partial")
    rejects(lambda: a.write_exclusive(partial, data), OSError)
    assert not partial.exists()
rejects(lambda: a.read(path, b"wrong password"))
rejects(lambda: a.unseal(data[:-1], secret))
rejects(lambda: a.unseal(data[:-1] + bytes([data[-1] ^ 1]), secret))
rejects(lambda: a.unseal(b"other" + data, secret))
with patch.object(a, "SCHEMA", "future"):
    rejects(lambda: a.read(path, secret))
verified, parts = a.read(path, secret)
assert verified == meta
payload = a.unseal(data, secret)
rejects(lambda: a.decode(b"{}"))
rejects(lambda: a.decode(payload[:-1]))
rejects(lambda: a.decode(payload + b"x"))
with patch.object(a, "LIMIT", sum(meta["sizes"].values()) - 1):
    rejects(lambda: a.decode(payload))
assert verified["schema"] == "007_item_activity"
assert len(parts["library_passages"].split(b"\t")) == 4
with patch.dict(os.environ, RECOVERY_PROJECT="aether-companion"):
    rejects(lambda: a.restore(meta, parts))
with psycopg.connect(a.DSN) as conn:
    assert not a.tables(conn)
if os.getenv("TEST_ROLLBACK") == "1":
    with patch.object(a, "initialize_journal", side_effect=OSError(errno.ENOSPC, "Disk full")):
        rejects(lambda: a.restore(meta, parts), OSError)
    with psycopg.connect(a.DSN) as conn:
        for table in a.TABLES:
            assert conn.execute(f"SELECT count(*) FROM {table}").fetchone() == (int(table == "memory_settings"),)
        assert conn.execute("SELECT policy FROM memory_settings").fetchone() == ("strict",)
        assert conn.execute("SELECT count(*) FROM recovery_receipt").fetchone() == (0,)
    assert not a.JOURNAL.exists()
    print("Journal write failure rolled back imported PostgreSQL rows.")
    raise SystemExit(0)
a.restore(meta, parts)
with history.engine.connect() as db:
    receipt = history.recovery_status(db)
    assert receipt["restored_at"]
assert "recovery_receipt" not in a.decode(a.snapshot())[1]
with sample.connect() as db:
    assert history.recovery_status(db) == {"restored_at": None}
with psycopg.connect(a.DSN) as conn:
    for table in a.TABLES:
        assert conn.execute(f"SELECT count(*) FROM {table}").fetchone() == (1,)
    assert conn.execute("SELECT policy FROM memory_settings").fetchone() == ("manual",)
    assert conn.execute("SELECT content FROM messages").fetchone() == ("Line one\nLine two\t\\",)
    assert conn.execute("SELECT vector_dims(embedding),source_id FROM memories").fetchone() == (1024, chat)
    assert conn.execute("SELECT vector_dims(embedding) FROM library_passages").fetchone() == (1024,)
    assert conn.execute("SELECT search_words=tsvector_to_array(to_tsvector('english',excerpt)) "
                        "FROM library_passages").fetchone() == (True,)
    assert conn.execute("SELECT content FROM memory_versions WHERE memory_id=%s", (note,)).fetchone() == ("Prior",)
    assert conn.execute("INSERT INTO messages(conversation_id,role,content,mode) VALUES (%s,'assistant','ok','plan') RETURNING id",
                        (chat,)).fetchone() == (2,)
with history.engine.connect() as conn:
    assert history.listing(conn, history.Search(query="Trip"))[0]["id"] == chat
    context = history.resolve(conn, history.Selection.model_validate(history.detail(chat, conn)["project_link"]))
    assert all(word in context for word in ("Book train", "Packing", "Juniper"))
assert b"".join(a.journal_rows()) == parts["journal"]
with closing(sqlite3.connect(a.JOURNAL)) as db:
    assert db.execute("SELECT src,status,batch FROM actions").fetchone() == ("Trip.txt", "done", "example")
rejects(lambda: a.restore(meta, parts))
with patch.object(a, "JOURNAL", Path("/tmp/empty-test/actions.sqlite3")):
    a.JOURNAL.parent.mkdir()
    rejects(lambda: a.restore(meta, parts))
print("Encrypted backup and isolated restore passed across both databases and the organizer journal.")
with history.engine.connect() as db:
    assert history.recovery_status(db) == receipt
