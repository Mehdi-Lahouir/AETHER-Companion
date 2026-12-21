"""Library snapshots never confer access to the original file."""
import json
import re
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from history import DB, engine, local
from memory import encoder, fold

router = APIRouter(prefix="/api/v1/library", dependencies=[Depends(local)])


class Snapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    name: str = Field(max_length=255, pattern=r"(?i)^[^./\\\x00-\x1f][^/\\\x00-\x1f]*\.(pdf|docx|txt|md|csv)$")
    content: str = Field(min_length=1, max_length=32000, pattern=r"^[^\x00]+$")
    semantic: bool = False

    @field_validator("content")
    @classmethod
    def normalize(cls, value: str) -> str:
        return "\n".join(" ".join(line.split()) for line in value.splitlines() if line.strip())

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


# PostgreSQL handles English stop words and stemming. Remove French filler before
# expansion so common articles cannot turn an unrelated question into a match.
FILLER = {
    "le", "la", "les", "l", "des", "du", "de", "d", "un", "une", "et", "ou", "au", "aux",
    "pour", "par", "avec", "dans", "sur", "en", "est", "sont", "quel", "quelle", "quels",
    "quelles", "quand", "comment", "pourquoi", "que", "qui", "qu", "ce", "cette", "mon",
    "ma", "mes", "je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles", "a", "t",
    "y", "combien", "compare", "comparer",
}
EQUIVALENTS = [
    group.split() for group in (
        "invoice invoices bill facture factures", "lease bail", "warranty garantie",
        "ticket billet", "passport passeport", "bike bicycle velo", "repair reparation",
        "payslip paie", "receipt recu", "contract contrat", "insurance assurance",
        "rent loyer", "quote devis", "delivery livraison", "price prix", "cost cout",
        "package parcel colis", "weight poids", "weigh weighs pese", "policy politique",
        "revised revisee",
    )
]
ALIASES = {word: group for group in EQUIVALENTS for word in group}


def search_terms(query: str) -> list[dict[str, str]]:
    grouped: dict[str, list[str]] = {}
    for word in dict.fromkeys(re.findall(r"[^\W_]+", fold(query))):
        if word not in FILLER:
            key = ALIASES[word][0] if word in ALIASES else word
            grouped.setdefault(key, []).append(word)
    return [{"exact": " ".join(words), "related": " ".join(ALIASES.get(key, []))}
            for key, words in grouped.items()]


def search(body: Search, vector: list[float] | None) -> list[dict[str, object]]:
    try:
        with engine.connect() as conn:
            rows = conn.execute(text("""
                WITH terms AS MATERIALIZED (
                    SELECT DISTINCT tsvector_to_array(to_tsvector('english', exact)) AS direct,
                           tsvector_to_array(to_tsvector('english', related)) AS synonyms
                    FROM jsonb_to_recordset(CAST(:terms AS jsonb)) AS q(exact text, related text)
                ), documents AS MATERIALIZED (
                    SELECT id,name,encoder,
                        tsvector_to_array(to_tsvector('english', regexp_replace(
                            regexp_replace(normalize(lower(name), NFD), '[\u0300-\u036f]', '', 'g'),
                            '[^[:alnum:]]+', ' ', 'g'))) AS filename
                    FROM library_documents
                    WHERE CAST(:key AS uuid) IS NULL OR id=:key
                ), vocabulary AS (
                    SELECT ARRAY(SELECT DISTINCT unnest(direct || synonyms) FROM terms) AS all_words
                ), passages AS (
                    SELECT d.id,d.name,p.part,p.search_words AS words,d.filename,
                        CASE WHEN d.encoder=:encoder AND p.embedding IS NOT NULL
                            THEN 1-(p.embedding <=> CAST(:vector AS vector)) END AS similarity
                    FROM documents d JOIN library_passages p ON p.document=d.id
                    CROSS JOIN vocabulary
                    WHERE p.search_words && all_words OR d.filename && all_words
                        OR (CAST(:vector AS vector) IS NOT NULL AND d.encoder=:encoder AND p.embedding IS NOT NULL)
                ), scored AS MATERIALIZED (
                    SELECT id,name,part,similarity,
                        (SELECT COALESCE(sum(CASE
                            WHEN words && direct THEN 1.0
                            WHEN words && synonyms THEN 0.8
                            WHEN filename && direct THEN 0.4
                            WHEN filename && synonyms THEN 0.3
                            ELSE 0 END), 0) FROM terms) AS relevance
                    FROM passages
                ), ranked AS (
                    SELECT *, relevance + COALESCE(similarity,0) AS score
                    FROM scored WHERE relevance>0 OR similarity>=0.46
                ), candidates AS (
                    SELECT *, row_number() OVER (PARTITION BY id ORDER BY score DESC,part) AS position
                    FROM ranked
                ), best AS (
                    SELECT * FROM candidates
                    ORDER BY (position=1) DESC, score DESC, id,part LIMIT 4
                )
                SELECT b.id,b.name,b.part,p.excerpt FROM best b
                JOIN library_passages p ON p.document=b.id AND p.part=b.part
                ORDER BY (b.position=1) DESC,b.score DESC,b.id,b.part
            """), {"terms": json.dumps(search_terms(body.query)), "encoder": encoder, "key": body.document,
                   "vector": json.dumps(vector) if vector else None})
            return [dict(row) for row in rows.mappings()]
    except SQLAlchemyError:
        raise HTTPException(503, "Library search unavailable.") from None
