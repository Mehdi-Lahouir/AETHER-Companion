"""One folder, one process, one approved operation at a time."""
import ctypes
import errno
import os
import re
import secrets
import sqlite3
import stat
import threading
import time
from collections.abc import Iterator
from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field

from http_policy import HttpPolicy, validation_error

ROOT = Path("/files")
DB = Path("/journal/actions.sqlite3")
CODE = secrets.token_hex(16)
FLAGS = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
LOCK = threading.Lock()
FOLDERS = {"pdf": "PDFs", "txt": "Notes", "md": "Notes", "csv": "Spreadsheets", "docx": "Word documents"}
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_exception_handler(RequestValidationError, validation_error)
app.add_middleware(HttpPolicy, organizer=True)


def initialize_journal(path: Path) -> None:
    with closing(sqlite3.connect(path)) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS actions (
            id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
            root TEXT NOT NULL, src TEXT NOT NULL, dst TEXT NOT NULL,
            identity TEXT NOT NULL, status TEXT NOT NULL, reverse_of INTEGER
        )""")
        if "batch" not in {row[1] for row in db.execute("PRAGMA table_info(actions)")}:
            db.execute("ALTER TABLE actions ADD COLUMN batch TEXT")
        db.commit()


def setup() -> None:
    initialize_journal(DB)
    with open(os.open("/tmp/approval", os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600), "w") as f:
        print(CODE, file=f)


def require_code(response: Response, x_approval: str = Header(default="")) -> None:
    response.headers["Cache-Control"] = "no-store"
    if not secrets.compare_digest(CODE.encode(), x_approval.encode()):
        raise HTTPException(403, "Enter the current organizer code.")


Access = Annotated[None, Depends(require_code)]


def allowed(name: str, folder: bool = False) -> bool:
    if not re.fullmatch(r"[\w(][\w .()'-]{0,149}", name) or name.endswith((".", " ")):
        return False
    if re.search(r"password|passwd|secret|credential|private[-_ ]?key|recovery[-_ ]?code|token|"
                 r"aether-(chat|memories|file-plan)-", name, re.IGNORECASE):
        return False
    if re.fullmatch(r"con|aux|nul|prn|com[0-9]|lpt[0-9]", name.split(".")[0], re.IGNORECASE):
        return False
    return folder or Path(name).suffix.lower()[1:] in FOLDERS


def parts(path: str) -> tuple[str, str]:
    parent, _, name = path.rpartition("/")
    if path.startswith("/") or not allowed(name) or (parent and not allowed(parent, True)):
        raise HTTPException(422, "Use a supported document and at most one subfolder.")
    return parent, name


@contextmanager
def directory(root: int, folder: str) -> Iterator[int]:
    fd = os.open(folder, FLAGS, dir_fd=root) if folder else os.dup(root)
    try:
        if os.fstat(fd).st_dev != os.fstat(root).st_dev:
            raise HTTPException(409, "Nested filesystems are excluded.")
        yield fd
    finally:
        os.close(fd)


def identity(parent: int, name: str, links: int = 1) -> str:
    info = os.stat(name, dir_fd=parent, follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != links or info.st_dev != os.fstat(parent).st_dev:
        raise HTTPException(409, "Only regular, unlinked documents are eligible.")
    return f"{info.st_dev}:{info.st_ino}:{info.st_size}:{info.st_mtime_ns}"


def root_id(root: int) -> str:
    info = os.fstat(root)
    return f"{info.st_dev}:{info.st_ino}"


@contextmanager
def workspace() -> Iterator[tuple[int, sqlite3.Connection]]:
    with LOCK:
        try:
            root = os.open(ROOT, FLAGS)
            try:
                with closing(sqlite3.connect(DB)) as db:
                    db.row_factory = sqlite3.Row
                    yield root, db
            finally:
                os.close(root)
        except (OSError, sqlite3.Error):
            raise HTTPException(409, "Folder, file or journal unavailable. Refresh and check permissions.") from None


@dataclass(frozen=True)
class Plan:
    root: str
    src: str
    dst: str
    identity: str
    target: str | None
    undo: int | None
    expires: float


plans: dict[str, Plan] = {}
batches: dict[str, tuple[Plan, ...]] = {}


@dataclass(frozen=True)
class Recovery:
    action: int
    root: str
    src: str
    dst: str
    identity: str
    undo: int | None
    completed: bool


recoveries: dict[str, tuple[Recovery, float]] = {}


class Preview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    src: str
    dst: str


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    moves: list[Preview] = Field(min_length=2, max_length=20)


class Undo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: int = Field(strict=True, gt=0, le=2**63-1)


class Approve(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket: str = Field(min_length=32, max_length=32)


class ReceiptPage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    before: int | None = Field(default=None, strict=True, gt=0, le=2**63-1)


def check_target(root: int, folder: str, name: str) -> str | None:
    try:
        with directory(root, folder) as dest:
            with os.scandir(dest) as entries:
                for index, entry in enumerate(entries):
                    if index >= 2000:
                        raise HTTPException(409, "Use a smaller destination folder.")
                    if entry.name.casefold() == name.casefold():
                        raise HTTPException(409, "Destination already exists.")
            return root_id(dest)
    except FileNotFoundError:
        return None


def inspect_move(root: int, src: str, dst: str, undo: int | None = None,
                 expected: str | None = None) -> Plan:
    parent, name = parts(src)
    folder, new = parts(dst)
    if Path(name).suffix.lower() != Path(new).suffix.lower() or src.casefold() == dst.casefold():
        raise HTTPException(422, "Choose a different destination and keep the extension.")
    with directory(root, parent) as source:
        fingerprint = identity(source, name)
    if expected and fingerprint != expected:
        raise HTTPException(409, "The moved file changed. Undo refused.")
    target = check_target(root, folder, new)
    return Plan(root_id(root), src, dst, fingerprint, target, undo, time.monotonic()+120)


def issue(rows: list[Plan], batch: bool = False) -> dict[str, object]:
    ticket = secrets.token_hex(16)
    moves = [{"src": p.src, "dst": p.dst, "create": p.target is None} for p in rows]
    if batch:
        if len(batches) >= 32:
            batches.pop(next(iter(batches)))
        batches[ticket] = tuple(rows)
        return {"ticket": ticket, "moves": moves, "undo": rows[0].undo is not None}
    if len(plans) >= 32:
        plans.pop(next(iter(plans)))
    plans[ticket] = rows[0]
    return {"ticket": ticket, **moves[0], "undo": rows[0].undo is not None}


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ready": True}


def observed(root: int, path: str, expected: str) -> str:
    try:
        folder, name = parts(path)
        with directory(root, folder) as parent:
            info = os.stat(name, dir_fd=parent, follow_symlinks=False)
            if not stat.S_ISREG(info.st_mode):
                return "Not a regular file"
            if identity(parent, name, info.st_nlink) != expected:
                return "Different metadata"
            return "Matching metadata · multiple links" if info.st_nlink > 1 else "Matching metadata"
    except FileNotFoundError:
        return "Missing"
    except (OSError, HTTPException):
        return "Unable to inspect"


def recovery_state(root: int, db: sqlite3.Connection, action: int) -> Recovery:
    row = db.execute("SELECT * FROM actions WHERE id=? AND root=? AND status='pending'",
                     (action, root_id(root))).fetchone()
    if row is None:
        raise HTTPException(409, "Pending record unavailable. Refresh recent activity.")
    if row["reverse_of"] is not None and not db.execute("""
            SELECT 1 FROM actions WHERE id=? AND root=? AND src=? AND dst=? AND identity=?
            AND reverse_of IS NULL AND status='done'""",
            (row["reverse_of"], row["root"], row["dst"], row["src"], row["identity"])).fetchone():
        raise HTTPException(409, "Original move does not match. Inspect both paths manually.")
    states = tuple(observed(root, row[k], row["identity"]) for k in ("src", "dst"))
    completed = states == ("Missing", "Matching metadata")
    if not completed and states != ("Matching metadata", "Missing"):
        raise HTTPException(409, "Cannot confirm a single matching file. Inspect both paths manually.")
    return Recovery(action, row["root"], row["src"], row["dst"], row["identity"],
                    row["reverse_of"], completed)


@app.post("/recovery-preview")
def preview_recovery(body: Undo, access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        state = recovery_state(root, db, body.id)
        ticket = secrets.token_hex(16)
        if len(recoveries) >= 32:
            recoveries.pop(next(iter(recoveries)))
        recoveries[ticket] = (state, time.monotonic()+120)
        return {"ticket": ticket, "id": state.action, "src": state.src, "dst": state.dst,
                "completed": state.completed, "undo": state.undo is not None}


@app.post("/resolve")
def resolve(body: Approve, access: Access) -> dict[str, bool]:
    with workspace() as (root, db):
        review = recoveries.pop(body.ticket, None)
        if not review or review[1] <= time.monotonic():
            raise HTTPException(409, "Recovery preview expired. Review again.")
        state = review[0]
        db.execute("BEGIN IMMEDIATE")
        if recovery_state(root, db, state.action) != state:
            raise HTTPException(409, "File state changed. Refresh and review again.")
        db.execute("UPDATE actions SET status=? WHERE id=?",
                   ("done" if state.completed else "failed", state.action))
        if state.completed and state.undo is not None:
            db.execute("UPDATE actions SET status='undone' WHERE id=?", (state.undo,))
        db.execute("""INSERT INTO actions(root,src,dst,identity,status,reverse_of)
                      VALUES (?,?,?,?,?,?)""",
                   (state.root, state.src, state.dst, state.identity,
                    "confirmed_destination" if state.completed else "confirmed_source", state.action))
        db.commit()
        plans.clear()
        batches.clear()
        recoveries.clear()
        return {"resolved": True}


@app.post("/list")
def listing(access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        files: list[dict[str, str]] = []
        truncated = False
        with os.scandir(root) as entries:
            for index, entry in enumerate(entries):
                if index >= 2000 or len(files) >= 100:
                    truncated = True
                    break
                if allowed(entry.name):
                    try:
                        identity(root, entry.name)
                        year = datetime.fromtimestamp(entry.stat(follow_symlinks=False).st_mtime, UTC).year
                    except (HTTPException, OSError, ValueError, OverflowError):
                        continue
                    files.append({"name": entry.name, "folder": FOLDERS[Path(entry.name).suffix.lower()[1:]],
                                  "year": str(year)})
        history = []
        key = root_id(root)
        for row in db.execute("""WITH recent AS (
                SELECT id,status,reverse_of FROM actions WHERE root=? ORDER BY id DESC LIMIT 50
            ) SELECT * FROM actions WHERE root=? AND
                (status='pending' OR id IN (SELECT id FROM recent)
                 OR id IN (SELECT reverse_of FROM recent WHERE status IN ('confirmed_source','confirmed_destination')))
                ORDER BY (status='pending') DESC,id DESC""", (key, key)):
            item = dict(row)
            expected = item.pop("identity")
            item.pop("root")
            if row["status"] == "pending":
                item["sourceState"] = observed(root, row["src"], expected)
                item["targetState"] = observed(root, row["dst"], expected)
            history.append(item)
        return {"files": files, "truncated": truncated, "history": history}


@app.post("/receipts")
def receipts(body: ReceiptPage, access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        key = root_id(root)
        groups = db.execute("""SELECT batch, min(id) AS first_id FROM actions
            WHERE root=? AND batch IS NOT NULL GROUP BY batch
            HAVING ? IS NULL OR min(id) < ? ORDER BY first_id DESC LIMIT 9""",
            (key, body.before, body.before)).fetchall()
        items = []
        for group in groups[:8]:
            rows = db.execute("""SELECT id, created, src, dst, status, reverse_of FROM actions
                WHERE root=? AND batch=? ORDER BY id""", (key, group["batch"])).fetchall()
            items.append({"batch": group["batch"], "moves": [dict(row) for row in rows]})
        return {"items": items, "next": groups[7]["first_id"] if len(groups) > 8 else None}


@app.post("/preview")
def prepare(body: Preview, access: Access) -> dict[str, object]:
    if "/" in body.src:
        raise HTTPException(422, "Select a document in the top folder.")
    with workspace() as (root, _):
        return issue([inspect_move(root, body.src, body.dst)])


@app.post("/batch-preview")
def prepare_batch(body: Batch, access: Access) -> dict[str, object]:
    with workspace() as (root, _):
        rows: list[Plan] = []
        folders: dict[str, str] = {}
        seen: set[str] = set()
        for item in body.moves:
            folder, name = parts(item.dst)
            if "/" in item.src or not folder or name != item.src:
                raise HTTPException(422, "Each document must keep its name and move into one subfolder.")
            if name.casefold() in seen or folders.setdefault(folder.casefold(), folder) != folder:
                raise HTTPException(409, "Duplicate document or inconsistent folder capitalization.")
            seen.add(name.casefold())
            try:
                rows.append(inspect_move(root, item.src, item.dst))
            except HTTPException as error:
                raise HTTPException(error.status_code, f"{item.src}: {error.detail}") from None
        if seen.intersection(folders):
            raise HTTPException(409, "A document cannot also be a destination folder.")
        return issue(rows, batch=True)


@app.post("/undo-preview")
def reverse(body: Undo, access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        row = db.execute("""SELECT * FROM actions WHERE id=? AND root=? AND status='done'
                           AND reverse_of IS NULL""", (body.id, root_id(root))).fetchone()
        if row is None:
            raise HTTPException(409, "Undo unavailable.")
        return issue([inspect_move(root, row["dst"], row["src"], body.id, row["identity"])])


@app.post("/batch-undo-preview")
def reverse_batch(body: Undo, access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        actions = db.execute("""SELECT * FROM actions WHERE root=? AND reverse_of IS NULL
            AND batch=(SELECT batch FROM actions WHERE id=? AND root=? AND reverse_of IS NULL)
            ORDER BY id DESC""", (root_id(root), body.id, root_id(root))).fetchall()
        if any(row["status"] == "pending" for row in actions):
            raise HTTPException(409, "Unresolved journal entry. Check both paths before individual undo.")
        rows = [inspect_move(root, row["dst"], row["src"], row["id"], row["identity"])
                for row in actions if row["status"] == "done"]
        if not rows:
            raise HTTPException(409, "No completed moves to undo.")
        return issue(rows, batch=True)


class UncertainMove(Exception):
    """Keep the journal pending if both names might exist."""


def move(source: int, name: str, dest: int, new: str, expected: str) -> None:
    # Prefer Linux RENAME_NOREPLACE. Never use a replacing rename.
    rename = getattr(ctypes.CDLL(None, use_errno=True), "renameat2", None)
    if rename is not None:
        if rename(source, os.fsencode(name), dest, os.fsencode(new), 1) == 0:
            return
        if ctypes.get_errno() not in (errno.EINVAL, errno.ENOSYS, errno.EOPNOTSUPP):
            raise OSError("No-replace move blocked")
    # Some Docker Desktop bind mounts support exclusive hard links but not rename flags.
    # Never remove either name if the two entries cannot be verified.
    if identity(source, name) != expected:
        raise OSError("Source changed")
    os.link(name, new, src_dir_fd=source, dst_dir_fd=dest, follow_symlinks=False)
    try:
        if identity(dest, new, 2) != expected or identity(source, name, 2) != expected:
            raise OSError("File changed during move")
        os.unlink(name, dir_fd=source)
        if identity(dest, new) != expected:
            raise OSError("Destination changed during move")
    except (OSError, HTTPException) as error:
        raise UncertainMove from error


def validate(root: int, db: sqlite3.Connection, plan: Plan, target: str | None) -> None:
    if plan.root != root_id(root):
        raise HTTPException(409, "Folder changed. Review again.")
    if db.execute("""SELECT 1 FROM actions WHERE root=? AND status='pending'
            AND (identity=? OR src IN (?,?) OR dst IN (?,?))""",
            (plan.root, plan.identity, plan.src, plan.dst, plan.src, plan.dst)).fetchone():
        raise HTTPException(409, "Resolve the pending entry for this file or path first.")
    if plan.undo and not db.execute("SELECT id FROM actions WHERE id=? AND status='done'",
                                    (plan.undo,)).fetchone():
        raise HTTPException(409, "Already undone.")
    parent, name = parts(plan.src)
    folder, new = parts(plan.dst)
    with directory(root, parent) as source:
        if identity(source, name) != plan.identity or check_target(root, folder, new) != target:
            raise HTTPException(409, "The source or destination changed. Review again.")


def apply_move(root: int, db: sqlite3.Connection, plan: Plan,
               action: int, created: dict[str, str]) -> None:
    parent, name = parts(plan.src)
    folder, new = parts(plan.dst)
    target = created.get(folder, plan.target)
    validate(root, db, plan, target)
    db.execute("UPDATE actions SET status='pending' WHERE id=?", (action,))
    db.commit()
    try:
        if target is None:
            os.mkdir(folder, mode=0o750, dir_fd=root)
        with directory(root, parent) as source, directory(root, folder) as dest:
            if target is None:
                created[folder] = root_id(dest)
            elif root_id(dest) != target:
                raise OSError("Destination changed")
            if identity(source, name) != plan.identity:
                raise OSError("Source changed")
            move(source, name, dest, new, plan.identity)
    except UncertainMove:
        raise HTTPException(409, "Move unconfirmed. Both paths may exist. Inspect them before continuing.") from None
    except (OSError, HTTPException):
        db.execute("UPDATE actions SET status='failed' WHERE id=?", (action,))
        db.commit()
        raise HTTPException(409, "Move blocked. Check conflicts, permissions and filesystem support.") from None
    if plan.undo:
        db.execute("UPDATE actions SET status='undone' WHERE id=?", (plan.undo,))
    db.execute("UPDATE actions SET status='done' WHERE id=?", (action,))
    db.commit()


@app.post("/approve")
def execute(body: Approve, access: Access) -> dict[str, bool]:
    with workspace() as (root, db):
        single = plans.pop(body.ticket, None)
        rows = (single,) if single else batches.pop(body.ticket, ())
        if not rows or rows[0].expires <= time.monotonic():
            raise HTTPException(409, "Preview expired. Review again.")
        # Refuse the entire selection before writing if any reviewed path is stale.
        for plan in rows:
            validate(root, db, plan, plan.target)
        plans.clear()
        batches.clear()
        recoveries.clear()
        batch = None if single else secrets.token_hex(16)
        # Commit the whole approved list before starting. Never replay a row on restart.
        ids: list[int] = []
        for row in rows:
            action = db.execute("""INSERT INTO actions(root,src,dst,identity,status,reverse_of,batch)
                VALUES (?,?,?,?,'not_started',?,?)""",
                (row.root, row.src, row.dst, row.identity, row.undo, batch)).lastrowid
            if action is None:
                raise sqlite3.DatabaseError("Missing action ID")
            ids.append(action)
        db.commit()
        created: dict[str, str] = {}
        for index, plan in enumerate(rows):
            try:
                apply_move(root, db, plan, ids[index], created)
            except (HTTPException, OSError, sqlite3.Error):
                if single:
                    raise
                raise HTTPException(409, f"Stopped at {plan.src}. {index} of {len(rows)} confirmed. "
                                    "Inspect both paths and recent activity before retrying.") from None
        return {"done": True}


if __name__ == "__main__":
    import uvicorn

    setup()
    uvicorn.run(app, host="0.0.0.0", port=8010, access_log=False)
