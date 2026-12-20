"""Synthetic full library. Run via stdin in the app image after migration."""
import math
import statistics
import sys
import time
from contextlib import nullcontext
from unittest.mock import patch
from uuid import UUID

from sqlalchemy import text

import library


def snapshot(i):
    examples = {
        96: ("Orchid-2025.txt", "Orchid delivery in 2025 was quoted at 130 euros."),
        97: ("Orchid-2026.txt", "Orchid delivery in 2026 was quoted at 167 euros."),
        98: ("Orchid-2026-correction.txt", "Orchid delivery in 2026 was revised to 142 euros."),
        99: ("Lilas-2026.pdf", "Livraison Lilas en 2026 : 148 euros. Le colis pèse 27 kg."),
        100: ("Lilas-2025.pdf", "Livraison Lilas en 2025 : 93 euros. Le colis pèse 27 g."),
    }
    name, fact = examples.get(i, (f"Report-{i}.txt", f"Other delivery schedule for 2026. Package {i}."))
    prefix = ("The department reviewed shipping records and instructions for the regional warehouse. " * 400)
    return library.Snapshot(name=name, content=prefix[:31900] + " " + fact)


with library.engine.connect() as conn, patch.object(library, "engine") as db:
    db.connect.side_effect = lambda: nullcontext(conn)
    for table in ("library_documents", "library_passages"):
        conn.execute(text(f"CREATE TEMP TABLE {table} (LIKE public.{table} INCLUDING ALL) ON COMMIT DROP"))
    total = 0
    for i in range(1, 101):
        key = UUID(int=i)
        doc = snapshot(i)
        conn.execute(text("INSERT INTO library_documents(id,name) VALUES (:id,:name)"), {"id": key, "name": doc.name})
        chunks = doc.split()
        total += len(chunks)
        conn.execute(text("INSERT INTO library_passages(document,part,excerpt) VALUES (:id,:part,:excerpt)"),
                     [{"id": key, "part": part, "excerpt": chunk} for part, chunk in enumerate(chunks, 1)])
    conn.execute(text("ANALYZE library_passages"))
    assert total == 6700
    cases = [
        ("Orchid delivery 2026", None, ["167 euros", "142 euros"]),
        ("Orchid delivery 2025", None, ["130 euros"]),
        ("Orchid revised delivery", None, ["142 euros"]),
        ("Quel est le prix de la livraison Lilas en 2026 ?", None, ["148 euros"]),
        ("Lilas 2025 delivery", None, ["93 euros"]),
        ("Lilas 27 kg", None, ["27 kg"]),
        ("Lilas 27 g", None, ["27 g."]),
        ("Compare Orchid Lilas delivery 2026", None, ["148 euros", "142 euros", "167 euros"]),
        ("Orchid delivery", 96, ["130 euros"]),
        ("astronaut telescope", None, []),
    ]
    times, failed = [], set()
    rounds = 1 if "--quick" in sys.argv else 3
    for _ in range(rounds):
        for query, scope, expected in cases:
            request = library.Search(query=query, document=UUID(int=scope) if scope else None)
            start = time.perf_counter()
            hits = library.search(request, None)
            times.append((time.perf_counter()-start)*1000)
            assert len(hits) <= 4 and all(scope is None or h["id"].int == scope for h in hits)
            excerpts = [h["excerpt"] for h in hits[:len(expected)]]
            if (not expected and hits) or not all(any(s in e for e in excerpts) for s in expected):
                failed.add(query)
    print(f"100 snapshots, {total} passages, {len(times)} searches. "
          f"Median {statistics.median(times):.1f} ms, p95 {sorted(times)[math.ceil(.95*len(times))-1]:.1f} ms. "
          f"Passed {len(cases)-len(failed)}/{len(cases)}. Misses: {sorted(failed)}")
    conn.rollback()
    assert not failed
