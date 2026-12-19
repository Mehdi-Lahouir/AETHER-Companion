"""Check the real workspace API against PostgreSQL using only disposable projects."""
from uuid import uuid4

import httpx
from sqlalchemy import text

from history import engine

url = "http://127.0.0.1:8000/api/v1/workspace"
client = httpx.Client(headers={"X-Aether": "local"}, trust_env=False)
assert client.get(url, headers={"X-Aether": "remote"}).status_code == 403
created = []


def create():
    result = client.post(url, json={"title": "Test " + str(uuid4())}).raise_for_status()
    key = result.json()["id"]
    created.append(key)
    return key


def snapshot(key):
    response = client.get(url).raise_for_status()
    assert response.headers["cache-control"] == "no-store"
    return next(row for row in response.json() if row["id"] == key)


try:
    first, second = create(), create()
    path = url + "/" + first
    fields = {"title": "Ship", "kind": "milestone", "due": "2028-02-29", "revision": 0}
    item = client.post(path + "/items", json=fields).raise_for_status().json()["id"]
    assert client.post(path + "/items", json=fields).status_code == 409
    assert client.put(path, json={"title": "stale", "revision": 0}).status_code == 409
    assert client.request("DELETE", path, json={"revision": 0}).status_code == 409
    assert client.put(url + "/" + second + "/items/" + item, json=fields).status_code == 404
    assert snapshot(second)["revision"] == 0
    assert snapshot(first)["items"][0]["due"] == fields["due"]
    before = snapshot(first)["items"][0]["updated_at"]
    client.put(path + "/items/" + item, json=fields | {"revision": 1, "status": "done"}).raise_for_status()
    assert snapshot(first)["items"][0]["status"] == "done"
    assert snapshot(first)["items"][0]["updated_at"] > before
    decision = {"kind": "decision", "title": "Deployment", "choice": "Local",
                "alternatives": "Local or hosted", "description": "Works offline", "revision": 2}
    entry = client.post(path + "/entries", json=decision).raise_for_status().json()["id"]
    assert client.request("DELETE", path, json={"revision": 2}).status_code == 409
    assert snapshot(first)["entries"][0]["choice"] == "Local"
    assert client.put(url + "/" + second + "/entries/" + entry, json=decision | {"revision": 0}).status_code == 404
    assert snapshot(second)["revision"] == 0
    client.put(path + "/entries/" + entry, json=decision | {"revision": 3, "choice": "Hosted"}).raise_for_status()
    assert snapshot(first)["entries"][0]["choice"] == "Hosted"
    goal = client.post(url + "/" + second + "/items", json=fields | {"kind": "goal"}).raise_for_status().json()["id"]
    tasks = {"revision": 1, "tasks": [{"title": "Build"}, {"title": "Review", "priority": "high"}]}
    batch = url + "/" + second + "/goals/" + goal + "/tasks"
    assert client.post(path + "/goals/" + goal + "/tasks", json=tasks | {"revision": 4}).status_code == 409
    assert client.post(batch, json=tasks | {"tasks": [{"title": "Build"}, {"title": "build"}]}).status_code == 422
    assert len(snapshot(second)["items"]) == 1
    assert client.post(batch, json=tasks).raise_for_status().json() == {"added": 2}
    assert client.post(batch, json=tasks).status_code == 409
    assert len(snapshot(second)["items"]) == 3 and snapshot(second)["revision"] == 2
    client.request("DELETE", path, json={"revision": 4}).raise_for_status()
    created.remove(first)
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM work_items WHERE project=:id"), {"id": first}) == 0
        assert conn.scalar(text("SELECT count(*) FROM project_entries WHERE project=:id"), {"id": first}) == 0
    print("Workspace persistence, stale edits, project isolation, rollback and cascade passed.")
finally:
    for key in created:
        client.request("DELETE", url + "/" + key, json={"revision": snapshot(key)["revision"]}).raise_for_status()
