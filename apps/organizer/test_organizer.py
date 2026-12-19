import os
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

import main
import service as s


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "ROOT", tmp_path / "folder")
    monkeypatch.setattr(s, "DB", tmp_path / "journal.db")
    s.ROOT.mkdir()
    s.setup()
    s.plans.clear()
    (s.ROOT / "draft.txt").write_text("original")
    return TestClient(s.app, headers={"X-Approval": s.CODE})


def plan(client, dst="Notes/report.txt"):
    result = client.post("/preview", json={"src": "draft.txt", "dst": dst})
    assert result.status_code == 200
    return {"ticket": result.json()["ticket"]}


def test_gate(client, monkeypatch):
    assert TestClient(s.app).post("/list").status_code == 403
    monkeypatch.delenv("ORGANIZER_ENABLED", raising=False)
    api = TestClient(main.app, headers={"X-Aether": "local"})
    assert not api.get("/api/v1/organizer/status").json()["enabled"]
    assert api.post("/api/v1/organizer/list", json={}).status_code == 403
    assert api.post("/api/v1/organizer/delete", json={}).status_code == 422


@pytest.mark.parametrize("dst", ["../draft.txt", "/draft.txt", "a/b/c.txt", ".hidden.txt",
                                 "a\\b.txt", "CON.txt", "password.txt", "draft.csv", "DRAFT.txt"])
def test_invalid(client, dst):
    assert client.post("/preview", json={"src": "draft.txt", "dst": dst}).status_code == 422


def test_links(client, tmp_path):
    (s.ROOT / "Notes").symlink_to(tmp_path)
    (s.ROOT / "link.txt").symlink_to(s.ROOT / "draft.txt")
    assert client.post("/preview", json={"src": "draft.txt", "dst": "Notes/x.txt"}).status_code == 409
    assert len(client.post("/list").json()["files"]) == 1
    os.link(s.ROOT / "draft.txt", tmp_path / "other.txt")
    assert not client.post("/list").json()["files"]


def test_stale(client):
    ticket = plan(client)
    (s.ROOT / "draft.txt").write_text("changed size")
    assert client.post("/approve", json=ticket).status_code == 409
    assert not (s.ROOT / "Notes").exists()
    ticket = plan(client, "other.txt")
    (s.ROOT / "OTHER.txt").write_text("keep")
    assert client.post("/approve", json=ticket).status_code == 409
    ticket = plan(client, "later.txt")
    key = ticket["ticket"]
    s.plans[key] = replace(s.plans[key], expires=0)
    assert client.post("/approve", json=ticket).status_code == 409


def test_collision_during_move(client, monkeypatch):
    ticket = plan(client, "other.txt")
    original = s.move

    def race(*args):
        (s.ROOT / "other.txt").write_text("keep")
        original(*args)

    monkeypatch.setattr(s, "move", race)
    assert client.post("/approve", json=ticket).status_code == 409
    assert (s.ROOT / "other.txt").read_text() == "keep"
    assert (s.ROOT / "draft.txt").exists()
    assert client.post("/list").json()["history"][0]["status"] == "failed"


@pytest.mark.parametrize("dst", ["Notes/report.txt", "report.txt"])
def test_round_trip(client, dst):
    ticket = plan(client, dst)
    assert not (s.ROOT / dst).exists()
    assert client.post("/approve", json=ticket).is_success
    assert client.post("/approve", json=ticket).status_code == 409
    assert (s.ROOT / dst).read_text() == "original"
    undo = client.post("/undo-preview", json={"id": 1}).json()
    assert undo["undo"] and not (s.ROOT / "draft.txt").exists()
    assert client.post("/approve", json={"ticket": undo["ticket"]}).is_success
    assert (s.ROOT / "draft.txt").read_text() == "original"
    assert client.post("/undo-preview", json={"id": 1}).status_code == 409


def test_changed_after_move(client):
    assert client.post("/approve", json=plan(client)).is_success
    (s.ROOT / "Notes/report.txt").write_text("edited")
    assert client.post("/undo-preview", json={"id": 1}).status_code == 409
