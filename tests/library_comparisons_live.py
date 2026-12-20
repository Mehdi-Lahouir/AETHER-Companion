"""Optional local comparison check. Only temporary tables hold synthetic documents."""
from contextlib import nullcontext
from unittest.mock import patch
from uuid import UUID

import httpx
from sqlalchemy import text

import library


cases = [
    ("How much does Cedar delivery cost?",
     "Cedar delivery costs 185 euros.", "La livraison Cedar coûte 125 euros.", True),
    ("Combien pèse le colis Lilas ?",
     "Le poids du colis Lilas est de 27 kg.", "The Lilas package weighs 27 g.", True),
    ("When was the Atlas policy revised?",
     "The Atlas policy was revised on May 12, 2026.",
     "La politique Atlas a été révisée le 18 mai 2026.", True),
    ("When was the Vega policy revised?",
     "The Vega policy was revised on June 4, 2026.",
     "La politique Vega a été révisée le 4 juin 2026.", False),
    ("What is the price of Elm delivery?",
     "The price of Elm delivery is 93 euros.", "Elm delivery costs 127 euros.", True),
]
with library.engine.connect() as conn, patch.object(library, "engine") as db:
    db.connect.side_effect = lambda: nullcontext(conn)
    for table in ("library_documents", "library_passages"):
        conn.execute(text(f"CREATE TEMP TABLE {table} (LIKE public.{table} INCLUDING ALL) ON COMMIT DROP"))
    for i, (_, first, second, _) in enumerate(cases):
        for offset, excerpt in enumerate((first, second)):
            key = UUID(int=2*i+offset+1)
            conn.execute(text("INSERT INTO library_documents(id,name) VALUES (:id,:name)"),
                         {"id": key, "name": f"sample-{key.int}.txt"})
            conn.execute(text("INSERT INTO library_passages(document,part,excerpt) VALUES (:id,1,:excerpt)"),
                         {"id": key, "excerpt": excerpt})
    passed = 0
    with httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", timeout=180,
                      headers={"X-Aether": "local"}, trust_env=False) as client:
        for question, first, second, conflict in cases:
            hits = library.search(library.Search(query=question), None)
            passages = [hit["excerpt"] for hit in hits]
            assert {first, second} <= set(passages), (question, passages)
            points = client.post("skills/file-search/answer", json={
                "question": question, "passages": passages,
            }).raise_for_status().json()["points"]
            flagged = [p for p in points if p.get("conflict")]
            ok = {p["quote"] for p in flagged} == ({first, second} if conflict else set())
            ok = ok and all(p["answer"] == p["quote"] == passages[p["source"]-1] for p in flagged)
            print("PASS" if ok else "REVIEW", question, points, flush=True)
            passed += ok
    conn.rollback()
    print(f"{passed}/{len(cases)} comparison checks passed")
    assert passed == len(cases)
