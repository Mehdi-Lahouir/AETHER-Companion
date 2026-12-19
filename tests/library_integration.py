"""Exercise snapshot persistence and cascading deletion with one disposable document."""
from uuid import uuid4

import httpx
from sqlalchemy import text

from history import engine

client = httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", timeout=180,
                      headers={"X-Aether": "local"}, trust_env=False)
name = f"sample-{uuid4()}.md"
assert client.get("library", headers={"X-Aether": "remote"}).status_code == 403
body = {"name": name, "content": "Observatory telescope delivery is scheduled for Friday."}
saved = client.post("library", json=body | {"semantic": True}).raise_for_status().json()["id"]
try:
    assert client.post("library", json=body).status_code == 409
    assert any(d["id"] == saved and d["indexed"] for d in client.get("library").json())
    query = {"query": "Observatory telescope delivery", "document": saved}
    hits = client.post("library/search", json=query | {"semantic": True}).raise_for_status().json()
    assert hits[0]["name"] == name and "Friday" in hits[0]["excerpt"]
    answer = client.post("skills/file-search/answer", json={
        "question": "When will the telescope be delivered?",
        "passages": [hit["excerpt"] for hit in hits],
    }).raise_for_status().json()
    assert any("Friday" in p["answer"] and "Friday" in p["quote"] for p in answer["points"])
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT count(embedding) FROM library_passages WHERE document=:id"),
                           {"id": saved}) == 1
finally:
    client.delete("library/" + saved).raise_for_status()

with engine.connect() as conn:
    for table in ("library_documents", "library_passages"):
        column = "id" if table == "library_documents" else "document"
        assert conn.scalar(text(f"SELECT count(*) FROM {table} WHERE {column}=:id"), {"id": saved}) == 0
print("Live indexing, duplicate check, scoped retrieval, cited answer and cascading deletion passed")
