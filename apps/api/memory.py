"""Local, reviewable memories. No transcript scanning or model-generated writes."""
import json
import os
import re
from typing import Literal
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from history import DB, Revision, engine, local

router = APIRouter(prefix="/api/v1/memories", dependencies=[Depends(local)])
encoder = os.getenv("EMBEDDING_MODEL", "bge-m3")
SAFE = {
    "i prefer short answers": "length",
    "i prefer detailed answers": "length",
    "i prefer bullet points": "layout",
    "i prefer paragraphs": "layout",
    "i prefer practical examples": "examples",
}
Category = Literal["semantic", "episodic", "project", "procedural"]


class Policy(BaseModel):
    policy: Literal["manual", "strict", "balanced"]


class Item(BaseModel):
    model_config = ConfigDict(extra="forbid")
    content: str = Field(min_length=1, max_length=400, pattern=r"^[^\x00]+$")
    category: Category = "semantic"
    pinned: bool = False
    days: int | None = Field(default=None, ge=1, le=3650, strict=True)


class Edit(Item):
    revision: int = Field(ge=1)
    approved: bool
    reset_expiry: bool = False


def normalize(value: str) -> str:
    return " ".join(value.split()).rstrip(".!").strip()


def purge(conn: Connection) -> None:
    conn.execute(text("DELETE FROM memories WHERE expires_at <= now()"))


def conflicts(value: str, others: list[str]) -> bool:
    key = normalize(value).casefold()
    group = SAFE.get(key)
    return any(group and SAFE.get(other.casefold()) == group and other.casefold() != key
               for other in others)


def classify(prompt: str) -> str | None:
    value = normalize(prompt)
    if len(value) > 160 or not re.fullmatch(r"[\w '’-]+", value):
        return None
    if re.search(r"\d|password|secret|address|salary|diagnos|medical|allerg|token|key|bank|religio|politic", value, re.IGNORECASE):
        return None
    for prefix, category in (
        ("i prefer ", "semantic"), ("my project goal is ", "project"),
        ("my workflow is ", "procedural"), ("i completed ", "episodic"),
        ("je préfère ", "semantic"),
    ):
        if value.casefold().startswith(prefix) and len(value) > len(prefix):
            return category
    return None


def propose(conn: Connection, key: UUID, prompt: str) -> None:
    category = classify(prompt)
    if not category:
        return
    policy = conn.scalar(text("SELECT policy FROM memory_settings FOR UPDATE"))
    if policy == "manual":
        return
    purge(conn)
    content = normalize(prompt)
    automatic = policy == "balanced" and content.casefold() in SAFE
    if automatic:
        others = list(conn.scalars(text("SELECT content FROM memories")))
        automatic = not conflicts(content, others)
    conn.execute(text("""
        INSERT INTO memories(id,content,category,source_id,confidence,approved)
        VALUES (:id,:content,:category,:source,:score,:approved) ON CONFLICT DO NOTHING
    """), {"id": uuid4(), "content": content, "category": category, "source": key,
           "score": 0.95 if content.casefold() in SAFE else 0.65, "approved": automatic})


@router.get("/count")
def count(conn: DB) -> dict[str, int]:
    pending = conn.scalar(text("""
        SELECT count(*) FROM memories WHERE NOT approved
        AND (expires_at IS NULL OR expires_at>now())
    """))
    return {"pending": int(pending or 0)}


@router.get("")
def overview(conn: DB) -> dict[str, object]:
    purge(conn)
    items = [dict(row) for row in conn.execute(text("""
        SELECT m.id,m.content,m.category,m.approved,m.confidence,m.pinned,m.revision,
               m.created_at,m.expires_at,m.source_id,c.title AS source,
               m.embedding IS NOT NULL AND m.encoder=:encoder AS indexed,
               COALESCE((SELECT json_agg(v ORDER BY v.revision DESC)
                    FROM memory_versions v WHERE v.memory_id=m.id),'[]') AS versions
        FROM memories m LEFT JOIN conversations c ON m.source_id=c.id
        ORDER BY m.approved, m.pinned DESC, m.created_at DESC
    """), {"encoder": encoder}).mappings()]
    approved = [str(i["content"]) for i in items if i["approved"]]
    for item in items:
        item["conflict"] = conflicts(str(item["content"]), approved)
    return {"policy": conn.scalar(text("SELECT policy FROM memory_settings")),
            "items": items, "encoder": encoder}


@router.put("/policy")
def policy(body: Policy, conn: DB) -> Policy:
    conn.execute(text("UPDATE memory_settings SET policy=:value"), {"value": body.policy})
    return body


def validate(conn: Connection, body: Item, approved: bool) -> str:
    value = normalize(body.content)
    if not value:
        raise HTTPException(422, "Enter a memory")
    conn.execute(text("SELECT policy FROM memory_settings FOR UPDATE"))
    purge(conn)
    if approved and conflicts(value, list(conn.scalars(text(
            "SELECT content FROM memories WHERE approved")))):
        raise HTTPException(409, "Remove the conflicting preference before saving this one.")
    return value


@router.post("")
def add(body: Item, conn: DB) -> dict[str, UUID]:
    value = validate(conn, body, True)
    key = uuid4()
    try:
        conn.execute(text("""
            INSERT INTO memories(id,content,category,approved,pinned,confidence,expires_at)
            VALUES (:id,:content,:category,true,:pinned,1,now()+:days * interval '1 day')
        """), {**body.model_dump(), "content": value, "id": key})
    except IntegrityError:
        raise HTTPException(409, "Memory already exists.") from None
    return {"id": key}


@router.put("/{key}")
def update(key: UUID, body: Edit, conn: DB) -> dict[str, UUID]:
    value = validate(conn, body, False)
    row = conn.execute(text("""
        SELECT * FROM memories WHERE id=:id AND revision=:revision FOR UPDATE
    """), {"id": key, "revision": body.revision}).mappings().one_or_none()
    if row is None:
        raise HTTPException(409, "Memory changed. Reopen the panel.")
    if body.approved and conflicts(value, list(conn.scalars(text(
            "SELECT content FROM memories WHERE approved AND id<>:id"), {"id": key}))):
        raise HTTPException(409, "Remove the conflicting preference before approving this one.")
    changed = value != row["content"]
    if changed:
        conn.execute(text("""
            INSERT INTO memory_versions(memory_id,revision,content) VALUES (:id,:revision,:content)
        """), {"id": key, "revision": body.revision, "content": row["content"]})
    try:
        conn.execute(text("""
            UPDATE memories SET content=:content,category=:category,pinned=:pinned,
                approved=:approved, revision=revision+1,
                confidence=CASE WHEN :changed THEN 1 ELSE confidence END,
                expires_at=CASE WHEN :reset_expiry THEN now()+:days * interval '1 day'
                                ELSE expires_at END,
                embedding=CASE WHEN :invalidate THEN NULL ELSE embedding END,
                encoder=CASE WHEN :invalidate THEN NULL ELSE encoder END WHERE id=:id
        """), {**body.model_dump(), "content": value, "id": key, "changed": changed,
               "invalidate": changed or not body.approved})
    except IntegrityError:
        raise HTTPException(409, "Memory already exists.") from None
    return {"id": key}


@router.delete("/{key}")
def remove(key: UUID, body: Revision, conn: DB) -> dict[str, bool]:
    deleted = conn.scalar(text("""
        DELETE FROM memories WHERE id=:id AND revision=:revision RETURNING true
    """), {"id": key, "revision": body.revision})
    if not deleted:
        raise HTTPException(409, "Memory changed. Reopen the panel.")
    return {"deleted": True}


def pending_vectors() -> tuple[bool, list[tuple[UUID, int, str]]]:
    with engine.begin() as conn:
        purge(conn)
        active = bool(conn.scalar(text("SELECT EXISTS(SELECT FROM memories WHERE approved)")))
        rows = conn.execute(text("""
            SELECT id,revision,content FROM memories WHERE approved
            AND (embedding IS NULL OR encoder<>:model) ORDER BY pinned DESC, created_at LIMIT 8
        """), {"model": encoder})
        return active, [(r.id, r.revision, r.content) for r in rows]


def rank(query: str, batch: list[tuple[UUID, int, str]],
         vectors: list[list[float]]) -> list[str]:
    with engine.begin() as conn:
        purge(conn)
        for (key, rev, _), vec in zip(batch, vectors[1:], strict=True):
            conn.execute(text("""
                UPDATE memories SET embedding=CAST(:vec AS vector),encoder=:model
                WHERE approved AND id=:id AND revision=:revision
            """), {"id": key, "revision": rev, "vec": json.dumps(vec), "model": encoder})
        rows = conn.execute(text("""
            SELECT content,pinned,CASE WHEN encoder=:model
              THEN 1-(embedding <=> CAST(:vec AS vector)) ELSE 0 END AS score
            FROM memories WHERE approved AND (expires_at IS NULL OR expires_at>now())
        """), {"model": encoder, "vec": json.dumps(vectors[0]) if vectors else None})
        words = set(re.findall(r"\w{4,}", query.casefold()))
        ranked = []
        for content, pinned, score in rows:
            overlap = words.intersection(re.findall(r"\w{4,}", content.casefold()))
            if pinned or (score or 0) >= 0.52 or overlap or content.casefold() in SAFE:
                ranked.append((pinned, (score or 0) + min(len(overlap), 3)*0.1, content))
        return [r[2] for r in sorted(ranked, reverse=True)[:3]]


async def embed(inputs: list[str]) -> list[list[float]]:
    async with httpx.AsyncClient(timeout=120, trust_env=False) as client:
        response = await client.post("http://ollama:11434/api/embed", json={
            "model": encoder, "input": inputs,
            "keep_alive": 0, "options": {"num_ctx": 2048},
        })
    vectors: list[list[float]] = response.raise_for_status().json()["embeddings"]
    if len(vectors) != len(inputs) or any(len(v) != 1024 for v in vectors):
        raise ValueError("Unexpected embedding dimensions")
    return vectors


async def recall(query: str) -> tuple[list[str], bool]:
    active, batch = await run_in_threadpool(pending_vectors)
    if not active:
        return [], False
    try:
        vectors = await embed([query[:1000], *[item[2] for item in batch]])
        return await run_in_threadpool(rank, query, batch, vectors), False
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        return await run_in_threadpool(rank, query, [], []), True
