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
    conn.execute("""INSERT INTO conversations(id,title,revision)
        SELECT gen_random_uuid(), 'Synthetic chat ' || n, 32 FROM generate_series(1,256) n""")
    conn.execute("""INSERT INTO messages(conversation_id,role,content,mode)
        SELECT id, CASE WHEN n % 2 = 1 THEN 'user' ELSE 'assistant' END,
            'Message ' || n || ' ', 'plan'
        FROM conversations CROSS JOIN generate_series(1,64) n""")

path = a.DIRECTORY / "full.aetherbak"
secret = secrets.token_bytes(32)
with patch.object(a, "DSN", source):
    # Measure COPY overhead including variable vector lengths. Plain ASCII adds
    # exactly one serialized byte per character without changing any other fields.
    assert a.LIMIT == 128 * 2**20
    remaining = a.LIMIT + 1 - a.snapshot(measure=True)
    assert remaining > 0
    with psycopg.connect(source) as conn:
        messages = conn.execute("SELECT count(*) FROM messages").fetchone()[0]
        width, extra = divmod(remaining, messages)
        conn.execute("""UPDATE messages SET content = content ||
                     repeat('x', %s + CASE WHEN id <= %s THEN 1 ELSE 0 END)""", (width, extra))
    assert a.snapshot(measure=True) == a.LIMIT + 1
    try:
        a.create(path, secret)
    except a.Problem as error:
        assert "exceeds" in str(error)
    else:
        raise AssertionError("Oversized backup accepted")
    assert not path.exists()
    print("Refused 128 MiB plus one byte without writing an archive.", flush=True)
    with psycopg.connect(source) as conn:
        conn.execute("UPDATE messages SET content = left(content, -1) WHERE id = 1")
    size = a.snapshot(measure=True)
    assert size == a.LIMIT
    meta = a.create(path, secret)
    assert size == sum(meta["sizes"].values())
    print("Created encrypted archive at the exact 128 MiB data limit.", flush=True)
verified, parts = a.read(path, secret)
assert verified == meta
a.restore(meta, parts)
del parts

def rows(conn, query):
    with conn.cursor() as cur, cur.copy(query) as stream:
        for row in stream:
            yield bytes(row)

with psycopg.connect(source) as original, psycopg.connect(a.DSN) as restored:
    for query, expected in [
        ("""COPY (SELECT d.id,d.name,d.encoder,p.part,p.excerpt,p.embedding,p.search_words
                  FROM library_documents d JOIN library_passages p ON p.document=d.id
                  ORDER BY d.id,p.part) TO STDOUT""", 6700),
        ("COPY (SELECT * FROM conversations ORDER BY id) TO STDOUT", 256),
        ("COPY (SELECT * FROM messages ORDER BY id) TO STDOUT", 16384),
    ]:
        count = 0
        for before, after in zip(rows(original, query), rows(restored, query), strict=True):
            assert before == after
            count += 1
        assert count == expected
    assert restored.execute("SELECT count(*) FROM recovery_receipt").fetchone() == (1,)
print(f"Verified 6700 linked passages and vectors, 256 chats and {messages} messages at {size} bytes.")
peak = Path("/sys/fs/cgroup/memory.peak")
if peak.is_file():
    print(f"Container peak memory {int(peak.read_text()) / 2**20:.1f} MiB.")
