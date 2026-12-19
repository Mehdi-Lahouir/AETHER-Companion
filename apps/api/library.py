"""Library snapshots never confer access to the original file."""
import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from history import DB, engine, local
from memory import encoder

router = APIRouter(prefix="/api/v1/library", dependencies=[Depends(local)])


class Snapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    name: str = Field(max_length=255, pattern=r"(?i)^[^./\\\x00-\x1f][^/\\\x00-\x1f]*\.(pdf|docx|txt|md|csv)$")
    content: str = Field(min_length=1, max_length=32000, pattern=r"^[^\x00]+$")
    semantic: bool = False

    @field_validator("content")
    @classmethod
    def normalize(cls, value: str) -> str:
        return " ".join(value.split())

    def split(self) -> list[str]:
        chunks: list[str] = []
        for start in range(0, len(self.content), 480):
            chunks.append(self.content[start:start+600].strip())
            if start + 600 >= len(self.content):
                break
        return chunks


class Search(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    query: str = Field(min_length=1, max_length=300, pattern=r"^[^\x00]+$")
    semantic: bool = False
    document: UUID | None = Field(default=None, strict=False)


@router.get("")
def listing(conn: DB) -> list[dict[str, object]]:
    return [dict(row) for row in conn.execute(text("""
        SELECT id,name,saved,COALESCE(encoder=:encoder,false) AS indexed,
            (SELECT count(*) FROM library_passages WHERE document=library_documents.id) AS parts
        FROM library_documents ORDER BY saved DESC
    """), {"encoder": encoder}).mappings()]


@router.delete("/{key}")
def remove(key: UUID, conn: DB) -> dict[str, bool]:
    if not conn.execute(text("DELETE FROM library_documents WHERE id=:key RETURNING id"),
                        {"key": key}).first():
        raise HTTPException(404, "Snapshot already removed.")
    return {"removed": True}


def save(body: Snapshot, chunks: list[str], vectors: list[list[float]]) -> UUID:
    key = uuid4()
    try:
        with engine.begin() as conn:
            conn.execute(text("SELECT pg_advisory_xact_lock(1326851)"))
            if conn.scalar(text("SELECT count(*) FROM library_documents")) >= 100:
                raise HTTPException(409, "Library full. Remove a snapshot first.")
            conn.execute(text("""
                INSERT INTO library_documents(id,name,encoder) VALUES (:id,:name,:encoder)
            """), {"id": key, "name": body.name, "encoder": encoder if vectors else None})
            conn.execute(text("""
                INSERT INTO library_passages(document,part,excerpt,embedding)
                VALUES (:id,:part,:excerpt,CAST(:vector AS vector))
            """), [{"id": key, "part": i+1, "excerpt": chunk,
                    "vector": json.dumps(vectors[i]) if vectors else None}
                   for i, chunk in enumerate(chunks)])
        return key
    except IntegrityError:
        raise HTTPException(409, "That name is already saved. Remove the old snapshot to replace it.") from None
    except SQLAlchemyError:
        raise HTTPException(503, "Library unavailable.") from None


def search(body: Search, vector: list[float] | None) -> list[dict[str, object]]:
    try:
        with engine.connect() as conn:
            rows = conn.execute(text("""
                WITH terms AS (
                    SELECT string_agg(quote_literal(term), ' | ')::tsquery AS query
                    FROM unnest(tsvector_to_array(to_tsvector('english', :query))) AS term
                ), ranked AS (
                    SELECT d.id,d.name,p.part,p.excerpt,
                        ts_rank_cd(to_tsvector('english', d.name || ' ' || p.excerpt),
                            (SELECT query FROM terms)) AS relevance,
                        CASE WHEN d.encoder=:encoder AND p.embedding IS NOT NULL
                            THEN 1-(p.embedding <=> CAST(:vector AS vector)) END AS similarity
                    FROM library_documents d JOIN library_passages p ON p.document=d.id
                    WHERE CAST(:key AS uuid) IS NULL OR d.id=:key
                )
                SELECT id,name,part,excerpt FROM ranked
                WHERE relevance>0 OR similarity>=0.46
                ORDER BY COALESCE(relevance,0)+COALESCE(similarity,0) DESC, id,part LIMIT 4
            """), {"query": body.query, "encoder": encoder, "key": body.document,
                   "vector": json.dumps(vector) if vector else None})
            return [dict(row) for row in rows.mappings()]
    except SQLAlchemyError:
        raise HTTPException(503, "Library search unavailable.") from None
