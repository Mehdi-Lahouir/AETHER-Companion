"""One folder, one process, one approved operation at a time."""
import ctypes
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
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

ROOT = Path("/files")
DB = Path("/journal/actions.sqlite3")
CODE = secrets.token_hex(16)
FLAGS = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
LOCK = threading.Lock()
FOLDERS = {"pdf": "PDFs", "txt": "Notes", "md": "Notes", "csv": "Spreadsheets", "docx": "Word documents"}
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


def setup() -> None:
    with closing(sqlite3.connect(DB)) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS actions (
            id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
            root TEXT NOT NULL, src TEXT NOT NULL, dst TEXT NOT NULL,
            identity TEXT NOT NULL, status TEXT NOT NULL, reverse_of INTEGER
        )""")
        db.commit()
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
    if re.search(r"password|secret|credential|private[-_ ]?key|token|aether-(chat|memories|file-plan)-", name, re.IGNORECASE):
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


def identity(parent: int, name: str) -> str:
    info = os.stat(name, dir_fd=parent, follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_dev != os.fstat(parent).st_dev:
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


class Preview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    src: str
    dst: str


class Undo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: int = Field(strict=True, gt=0)


class Approve(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket: str = Field(min_length=32, max_length=32)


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


def preview(root: int, src: str, dst: str, undo: int | None = None,
            expected: str | None = None) -> dict[str, object]:
    parent, name = parts(src)
    folder, new = parts(dst)
    if Path(name).suffix.lower() != Path(new).suffix.lower() or src.casefold() == dst.casefold():
        raise HTTPException(422, "Choose a different destination and keep the extension.")
    with directory(root, parent) as source:
        fingerprint = identity(source, name)
    if expected and fingerprint != expected:
        raise HTTPException(409, "The moved file changed. Undo refused.")
    target = check_target(root, folder, new)
    ticket = secrets.token_hex(16)
    if len(plans) >= 32:
        plans.pop(next(iter(plans)))
    plans[ticket] = Plan(root_id(root), src, dst, fingerprint, target, undo, time.monotonic()+120)
    return {"ticket": ticket, "src": src, "dst": dst, "create": target is None,
            "undo": undo is not None}


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ready": True}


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
                    except (HTTPException, OSError):
                        continue
                    files.append({"name": entry.name, "folder": FOLDERS[Path(entry.name).suffix.lower()[1:]]})
        history = db.execute("""SELECT id,created,src,dst,status,reverse_of FROM actions
                              WHERE root=? ORDER BY id DESC LIMIT 50""", (root_id(root),))
        return {"files": files, "truncated": truncated, "history": [dict(row) for row in history]}


@app.post("/preview")
def prepare(body: Preview, access: Access) -> dict[str, object]:
    if "/" in body.src:
        raise HTTPException(422, "Select a document in the top folder.")
    with workspace() as (root, _):
        return preview(root, body.src, body.dst)


@app.post("/undo-preview")
def reverse(body: Undo, access: Access) -> dict[str, object]:
    with workspace() as (root, db):
        row = db.execute("""SELECT * FROM actions WHERE id=? AND root=? AND status='done'
                           AND reverse_of IS NULL""", (body.id, root_id(root))).fetchone()
        if row is None:
            raise HTTPException(409, "Undo unavailable.")
        return preview(root, row["dst"], row["src"], body.id, row["identity"])


def move(source: int, name: str, dest: int, new: str) -> None:
    # Linux RENAME_NOREPLACE. Never fall back to a potentially overwriting rename.
    rename = getattr(ctypes.CDLL(None, use_errno=True), "renameat2", None)
    if rename is None or rename(source, os.fsencode(name), dest, os.fsencode(new), 1) != 0:
        raise OSError("No-replace move unavailable")


@app.post("/approve")
def execute(body: Approve, access: Access) -> dict[str, bool]:
    with workspace() as (root, db):
        plan = plans.pop(body.ticket, None)
        if not plan or plan.expires <= time.monotonic() or plan.root != root_id(root):
            raise HTTPException(409, "Preview expired. Review again.")
        if plan.undo and not db.execute("SELECT id FROM actions WHERE id=? AND status='done'",
                                        (plan.undo,)).fetchone():
            raise HTTPException(409, "Already undone.")
        parent, name = parts(plan.src)
        folder, new = parts(plan.dst)
        with directory(root, parent) as source:
            if identity(source, name) != plan.identity or check_target(root, folder, new) != plan.target:
                raise HTTPException(409, "The source or destination changed. Review again.")
            action = db.execute("""INSERT INTO actions(root,src,dst,identity,status,reverse_of)
                                 VALUES (?,?,?,?,'pending',?)""",
                                (plan.root, plan.src, plan.dst, plan.identity, plan.undo)).lastrowid
            db.commit()
            try:
                if plan.target is None:
                    os.mkdir(folder, mode=0o750, dir_fd=root)
                with directory(root, folder) as dest:
                    if plan.target and root_id(dest) != plan.target:
                        raise OSError("Destination changed")
                    if identity(source, name) != plan.identity:
                        raise OSError("Source changed")
                    move(source, name, dest, new)
            except (OSError, HTTPException):
                db.execute("UPDATE actions SET status='failed' WHERE id=?", (action,))
                db.commit()
                raise HTTPException(409, "Move blocked. Check conflicts, permissions and filesystem support.") from None
            if plan.undo:
                db.execute("UPDATE actions SET status='undone' WHERE id=?", (plan.undo,))
            db.execute("UPDATE actions SET status='done' WHERE id=?", (action,))
            db.commit()
            plans.clear()
            return {"done": True}


if __name__ == "__main__":
    import uvicorn

    setup()
    uvicorn.run(app, host="0.0.0.0", port=8010, access_log=False)
