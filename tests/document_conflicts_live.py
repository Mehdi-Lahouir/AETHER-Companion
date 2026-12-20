"""Optional live test against the local answer endpoint. No library or chat writes."""
import httpx


cases = [
    ("How much does Cedar delivery cost?",
     ["Cedar delivery costs 185 euros.", "Cedar delivery costs 125 euros."]),
    ("When does the Orion museum reopen?",
     ["The Orion museum reopens on May 12.", "The Orion museum reopens on June 12."]),
    ("Combien pèse le colis Lilas ?",
     ["Le colis Lilas pèse 27 g.", "Le colis Lilas pèse 27 kg."]),
    ("Quel est le prix du billet pour Nantes ?",
     ["Le billet pour Nantes coûte 37 euros.", "Le billet pour Nantes coûte 58 euros."]),
]
with httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", timeout=180,
                  headers={"X-Aether": "local"}, trust_env=False) as client:
    passed = 0
    for question, passages in cases + cases[-2:]:
        points = client.post("skills/file-search/answer", json={
            "question": question, "passages": passages,
        }).raise_for_status().json()["points"]
        ok = len(points) == 2 and {p["source"] for p in points} == {1, 2} and all(
            p.get("conflict") and p["answer"] == p["quote"] == passages[p["source"] - 1]
            for p in points
        )
        print("PASS" if ok else "REVIEW", question, points, flush=True)
        passed += ok
    print(f"{passed}/6 conflict checks passed")
    assert passed == 6
