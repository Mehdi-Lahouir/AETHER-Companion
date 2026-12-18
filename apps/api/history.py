from collections.abc import Iterator
from typing import Annotated, Literal
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.exc import SQLAlchemyError

engine = create_engine(
    "postgresql+psycopg://nobody@/companion?host=/var/run/postgresql",
    pool_size=3, max_overflow=2, pool_pre_ping=True, pool_timeout=5,
    hide_parameters=True, connect_args={"connect_timeout": 4, "options": "-c statement_timeout=6000"},
)
Mode = Literal["think", "challenge", "decide", "plan", "create"]


def migrate() -> None:
    config = Config()
    config.set_main_option("script_location", "migrations")
    command.upgrade(config, "head")


def local(response: Response, x_aether: str = Header()) -> None:
    if x_aether != "local":
        raise HTTPException(403, "Invalid client")
    response.headers["Cache-Control"] = "no-store"


def transaction() -> Iterator[Connection]:
    try:
        with engine.begin() as conn:
            yield conn
    except SQLAlchemyError:
        raise HTTPException(503, "Local history unavailable") from None


DB = Annotated[Connection, Depends(transaction, scope="function")]
router = APIRouter(prefix="/api/v1/conversations", dependencies=[Depends(local)])


class Revision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=0, le=2147483646)


class Rename(Revision):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1,
                                           max_length=100, pattern=r"^[^\x00\r\n]+$")]


class Turn(Revision):
    prompt: str = Field(min_length=1, max_length=12000, pattern=r"^[^\x00]+$")
    answer: str = Field(min_length=1, max_length=65536, pattern=r"^[^\x00]+$")
    replace: bool = False
    mode: Mode = "think"


class Search(BaseModel):
    query: str = Field(max_length=200, pattern=r"^[^\x00]*$")


def check(conn: Connection, key: UUID, revision: int) -> None:
    current = conn.scalar(text("SELECT revision FROM conversations WHERE id=:id FOR UPDATE"),
                          {"id": key})
    if current is None:
        raise HTTPException(404, "Conversation deleted")
    if current != revision:
        raise HTTPException(409, "Conversation changed in another tab")


def summary(conn: Connection, key: UUID) -> dict[str, object]:
    row = conn.execute(text("SELECT * FROM conversations WHERE id=:id"), {"id": key}).mappings().one_or_none()
    if row is None:
        raise HTTPException(404, "Conversation deleted")
    return dict(row)


@router.get("")
@router.post("/search")
def listing(conn: DB, search: Search | None = None) -> list[dict[str, object]]:
    query = search.query.strip() if search else ""
    rows = conn.execute(text("""
        SELECT * FROM conversations c WHERE :q = '' OR strpos(lower(title),lower(:q)) > 0
        OR EXISTS (SELECT FROM messages m WHERE m.conversation_id=c.id
                   AND strpos(lower(m.content),lower(:q)) > 0)
        ORDER BY updated_at DESC, id
    """), {"q": query})
    return [dict(row) for row in rows.mappings()]


@router.get("/{key}")
def detail(key: UUID, conn: DB) -> dict[str, object]:
    conn.execute(text("SELECT id FROM conversations WHERE id=:id FOR SHARE"), {"id": key})
    result = summary(conn, key)
    rows = conn.execute(text("""
        SELECT role,content,mode FROM messages WHERE conversation_id=:id ORDER BY id
    """), {"id": key})
    result["messages"] = [dict(row) for row in rows.mappings()]
    return result


@router.patch("/{key}")
def rename(key: UUID, body: Rename, conn: DB) -> dict[str, object]:
    check(conn, key, body.revision)
    conn.execute(text("""
        UPDATE conversations SET title=:title,revision=revision+1,updated_at=now() WHERE id=:id
    """), {"title": body.title, "id": key})
    return summary(conn, key)


@router.delete("/{key}")
def remove(key: UUID, body: Revision, conn: DB) -> dict[str, bool]:
    check(conn, key, body.revision)
    conn.execute(text("DELETE FROM conversations WHERE id=:id"), {"id": key})
    return {"deleted": True}


@router.post("")
@router.post("/{key}/turns")
def save(body: Turn, conn: DB, key: UUID | None = None) -> dict[str, object]:
    if not body.prompt.strip() or not body.answer.strip():
        raise HTTPException(422, "Both messages are required")
    if key is None:
        if body.revision or body.replace:
            raise HTTPException(409, "Expected a new conversation")
        key = uuid4()
        conn.execute(text("INSERT INTO conversations (id,title,revision) VALUES (:id,:title,1)"),
                     {"id": key, "title": " ".join(body.prompt.split())[:80]})
    else:
        check(conn, key, body.revision)
        conn.execute(text("""
            UPDATE conversations SET revision=revision+1,updated_at=now() WHERE id=:id
        """), {"id": key})
    if body.replace:
        last_prompt = conn.scalar(text("""
            SELECT content FROM messages WHERE conversation_id=:id AND role='user'
            ORDER BY id DESC LIMIT 1
        """), {"id": key})
        if last_prompt != body.prompt:
            raise HTTPException(409, "Last prompt changed")
        conn.execute(text("""
            DELETE FROM messages WHERE id IN (SELECT id FROM messages
                WHERE conversation_id=:id ORDER BY id DESC LIMIT 2)
        """), {"id": key})
    for role, content in (("user", body.prompt), ("assistant", body.answer)):
        conn.execute(text("""
            INSERT INTO messages (conversation_id,role,content,mode)
            VALUES (:id,:role,:content,:mode)
        """), {"id": key, "role": role, "content": content, "mode": body.mode})
    if not body.replace:
        from memory import propose

        propose(conn, key, body.prompt)
    return summary(conn, key)
