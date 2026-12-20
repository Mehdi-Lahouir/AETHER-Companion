"""Run via stdin in the app image after migrations. Only temporary tables are populated."""
import sys
from contextlib import nullcontext
from unittest.mock import patch
from uuid import UUID

import httpx
from sqlalchemy import text

import library


samples = [
    ("east.md", "Cedar delivery schedule. " * 120 + "Cedar delivery to Bergen costs 185 euros."),
    ("west.txt", "Elm delivery to Turku costs 125 euros."),
    ("atelier.pdf", "La facture du vélo pliant est de 86 euros."),
    ("entretien.docx", "Le technicien a réparé le congélateur à Liège."),
    ("depart.csv", "ville,prix,description\nRouen,23,billet aller simple"),
    ("packing.md", "We packed the instruments in a blue case."),
    ("policy.txt", "The camera warranty ends in April."),
    ("caisse.txt", "Le reçu est dans le tiroir."),
    ("météo_2026.txt", "A glacier is slowly retreating."),
    ("delivery.txt", "Meeting attendees and their contact details."),
]
cases = [
    ("Cedar Bergen delivery", "185 euros"),
    ("Quand a-t-on repare le congelateur ?", "Liège"),
    ("liege", "technicien"),
    ("reçu", "tiroir"),
    ("bike invoice", "86 euros"),
    ("garantie", "April"),
    ("ticket", "Rouen"),
    ("receipt", "tiroir"),
    ("packing instruments", "blue"),
    ("Turku delivery", "125 euros"),
]
empty = ["Quel est le poids du satellite ?", "Où est l’hélicoptère ?", "dans le", "airships", "86A"]

with library.engine.connect() as conn, patch.object(library, "engine") as db:
    db.connect.side_effect = lambda: nullcontext(conn)
    for table in ("library_documents", "library_passages"):
        conn.execute(text(f"CREATE TEMP TABLE {table} (LIKE public.{table} INCLUDING ALL) ON COMMIT DROP"))
    keys = [UUID(int=i+1) for i in range(len(samples))]
    for key, (name, content) in zip(keys, samples):
        conn.execute(text("INSERT INTO library_documents(id,name) VALUES (:id,:name)"), {"id": key, "name": name})
        for part, excerpt in enumerate(library.Snapshot(name=name, content=content).split(), 1):
            conn.execute(text("INSERT INTO library_passages(document,part,excerpt) VALUES (:id,:part,:excerpt)"),
                         {"id": key, "part": part, "excerpt": excerpt})

    def find(query, document=None, vector=None):
        hits = library.search(library.Search(query=query, document=document), vector)
        assert len(hits) <= 4
        assert all(document is None or hit["id"] == document for hit in hits)
        return hits

    correct = 0
    for query, expected in cases:
        hits = find(query)
        if hits and expected in hits[0]["excerpt"]:
            correct += 1
        else:
            print("Miss:", query)
    abstained = sum(not find(query) for query in empty)
    comparison = find("Compare Cedar and Elm delivery costs")
    covers_both = all(any(value in hit["excerpt"] for hit in comparison) for value in ("185", "125"))
    print(f"First passage {correct}/{len(cases)}, unrelated {abstained}/{len(empty)}, both prices {covers_both}")
    assert correct == len(cases) and abstained == len(empty) and covers_both
    assert find("delivery", keys[0])[0]["id"] == keys[0]
    assert not find("Turku", keys[0])
    assert find("atelier")[0]["name"] == "atelier.pdf"
    assert find("meteo")[0]["id"] == keys[8]
    assert find("delivery", keys[0])[0]["part"] == 1
    assert len(find("delivery", keys[0])) == 4
    assert find("Cedar Bergen delivery") == find("Cedar Bergen delivery")

    vector = [1.0] + [0.0]*1023
    conn.execute(text("UPDATE library_documents SET encoder=:tag WHERE id=:key"),
                 {"tag": library.encoder, "key": keys[8]})
    conn.execute(text("UPDATE library_passages SET embedding=CAST(:v AS vector) WHERE document=:key"),
                 {"v": str(vector), "key": keys[8]})
    assert find("iceberg", vector=vector)[0]["id"] == keys[8]
    assert not find("iceberg", vector=[0.0, 1.0] + [0.0]*1022)
    assert not find("iceberg", keys[0], vector)
    assert find("Turku", keys[1], vector)[0]["id"] == keys[1]
    conn.execute(text("UPDATE library_documents SET encoder='other'"))
    assert not find("iceberg", vector=vector)
    if "--live" in sys.argv:
        # Send only the synthetic excerpts, never snapshot names or paths.
        with httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", timeout=180,
                          headers={"X-Aether": "local"}, trust_env=False) as client:
            for question, hits, targets in [
                ("How much do Cedar and Elm deliveries cost? Give each price separately.",
                 comparison, {"east.md": "185", "west.txt": "125"}),
                ("Quel est le montant de la facture du vélo ?", find("bike invoice"), {"atelier.pdf": "86"}),
            ]:
                points = client.post("skills/file-search/answer", json={
                    "question": question, "passages": [hit["excerpt"] for hit in hits],
                }).raise_for_status().json()["points"]
                matched = set()
                for point in points:
                    hit = hits[point["source"] - 1]
                    expected = targets.get(hit["name"])
                    if (expected and expected in point["answer"] and expected in point["quote"]
                            and point["quote"] in hit["excerpt"]):
                        matched.add(hit["name"])
                print(question, points, flush=True)
                assert matched == targets.keys() and len(points) == len(targets)
    conn.rollback()
    print("Scope, filename, stable order, semantic threshold and encoder isolation passed.")
