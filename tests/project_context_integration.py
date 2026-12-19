"""Exercise context selection with disposable records and no model dependency."""
import json
from uuid import uuid4

import httpx

client = httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", headers={"X-Aether": "local"}, trust_env=False)
preview = "conversations/context/preview"
title = "Scope " + str(uuid4())
cleanup = {}


def create(path, body):
    row = client.post(path, json=body).raise_for_status().json()
    key = path + "/" + row["id"]
    cleanup[key] = {"revision": row.get("revision", 0)} if path != "library" else None
    return key


def delete(path):
    client.request("DELETE", path, json=cleanup[path]).raise_for_status()
    del cleanup[path]


try:
    project = create("workspace", {"title": title, "description": "omitted"})
    other = create("workspace", {"title": "Other " + str(uuid4())})
    item = client.post(project + "/items", json={"revision": 0, "title": "Ship", "kind": "goal"}).raise_for_status().json()
    cleanup[project]["revision"] = 1
    entry = client.post(project + "/entries", json={"revision": 1, "kind": "note", "title": "Notes",
                                                    "description": "Reviewed"}).raise_for_status().json()
    cleanup[project]["revision"] = 2
    doc = create("library", {"name": str(uuid4()) + ".txt", "content": "secret " + "x" * 600 + " evidence"})
    link = {"project": project.split("/")[-1], "revision": 2, "items": [item["id"]],
            "entries": [entry["id"]], "document": doc.split("/")[-1], "part": 2}
    assert client.post(preview, json=link | {"project": other.split("/")[-1], "revision": 0}).status_code == 409
    assert client.post(preview, json=link | {"part": 3}).status_code == 409
    data = json.loads(client.post(preview, json=link).raise_for_status().json()["text"])
    assert "description" not in data and data["items"][0]["title"] == "Ship"
    assert data["journal"][0]["description"] == "Reviewed"
    assert "secret" not in data["document"]["excerpt"] and "evidence" in data["document"]["excerpt"]
    chat = create("conversations", {"revision": 0, "prompt": "Hello", "answer": "Ready", "project_link": link})
    assert client.get(chat).raise_for_status().json()["project_title"] == title
    assert client.post("conversations/search", json={"query": title}).json()[0]["id"] == chat.split("/")[-1]
    client.put(project, json={"revision": 2, "title": title + " updated"}).raise_for_status()
    cleanup[project]["revision"] = 3
    assert client.post(preview, json=link).status_code == 409
    link["revision"] = 3
    path = chat + "/context"
    assert client.put(path, json={"revision": 0, "project_link": link}).status_code == 409
    client.put(path, json={"revision": 1, "project_link": link}).raise_for_status()
    cleanup[chat]["revision"] = 2
    delete(doc)
    assert client.get(chat).json()["project_link"] is None
    client.put(path, json={"revision": 2, "project_link": link | {"document": None}}).raise_for_status()
    cleanup[chat]["revision"] = 3
    delete(project)
    result = client.get(chat).raise_for_status().json()
    assert result["project_link"] is None and len(result["messages"]) == 2
finally:
    for key in reversed(list(cleanup)):
        delete(key)
    client.close()
print("Project chat integration passed")
