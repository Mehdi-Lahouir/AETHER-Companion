"""Use only with the disposable recovery overlay and two empty databases."""
import os
import secrets
from pathlib import Path
from unittest.mock import patch

import psycopg
from sqlalchemy import create_engine

import archive as a
import history

assert os.environ["RECOVERY_PROJECT"].startswith("aether-restore-test-")
assert Path("/source").is_mount() and a.DIRECTORY.is_mount()
source = a.DSN.replace("/var/run/postgresql", "/source")
with psycopg.connect(source) as conn:
    assert not a.tables(conn)
engine = create_engine("postgresql+psycopg://nobody@/companion?host=/source")
with patch.object(history, "engine", engine):
    history.migrate()
engine.dispose()

with psycopg.connect(source) as conn:
    conn.execute("""INSERT INTO library_documents(id,name,encoder)
        SELECT gen_random_uuid(), 'Document-' || i || '.txt', 'synthetic'
        FROM generate_series(1,100) i""")
    conn.execute("""INSERT INTO library_passages(document,part,excerpt,embedding)
        SELECT id, n, rpad(name || ' passage ' || n || ' ',600,'abcdef'),
            ARRAY(SELECT (random()-0.5)::real FROM generate_series(1,1024) WHERE n > 0)::vector
        FROM library_documents CROSS JOIN generate_series(1,67) n""")

path = a.DIRECTORY / "full.aetherbak"
secret = secrets.token_bytes(32)
with patch.object(a, "DSN", source):
    size = a.snapshot(measure=True)
    assert 64 * 2**20 < size <= a.LIMIT
    meta = a.create(path, secret)
    assert size == sum(meta["sizes"].values())
verified, parts = a.read(path, secret)
assert verified == meta
a.restore(meta, parts)
del parts

def rows(conn):
    with conn.cursor() as cur, cur.copy("""
        COPY (SELECT d.id,d.name,d.encoder,p.part,p.excerpt,p.embedding,p.search_words
              FROM library_documents d JOIN library_passages p ON p.document=d.id
              ORDER BY d.id,p.part) TO STDOUT
    """) as stream:
        for row in stream:
            yield bytes(row)

with psycopg.connect(source) as original, psycopg.connect(a.DSN) as restored:
    count = 0
    for before, after in zip(rows(original), rows(restored), strict=True):
        assert before == after
        count += 1
    assert count == 6700
print(f"Verified {count} linked passages and vectors from {size/2**20:.2f} MiB of data.")
