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
    s.batches.clear()
    s.recoveries.clear()
    (s.ROOT / "draft.txt").write_text("original")
    return TestClient(s.app, headers={"X-Approval": s.CODE})


def plan(client, dst="Notes/report.txt"):
    result = client.post("/preview", json={"src": "draft.txt", "dst": dst})
    assert result.status_code == 200
    return {"ticket": result.json()["ticket"]}


def test_gate(client, monkeypatch):
    assert TestClient(s.app).post("/list").status_code == 403
    monkeypatch.delenv("ORGANIZER_ENABLED", raising=False)
    api = TestClient(main.app, base_url="http://127.0.0.1", headers={"X-Aether": "local"})
    assert not api.get("/api/v1/organizer/status").json()["enabled"]
    assert api.post("/api/v1/organizer/list", json={}).status_code == 403
    assert api.post("/api/v1/organizer/delete", json={}).status_code == 422


@pytest.mark.parametrize("dst", ["../draft.txt", "/draft.txt", "a/b/c.txt", ".hidden.txt",
                                 "a\\b.txt", "CON.txt", "password.txt", "draft.csv", "DRAFT.txt",
                                 "passwd.txt", "recovery_codes.txt", "Recovery code/draft.txt"])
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


def batch(client):
    for name in ("notes.md", "data.csv", "skip.txt"):
        (s.ROOT / name).write_text(name)
    paths = [("draft.txt", "Notes"), ("notes.md", "Notes"), ("data.csv", "2026")]
    moves = [{"src": name, "dst": folder + "/" + name} for name, folder in paths]
    return client.post("/batch-preview", json={"moves": moves}).raise_for_status().json()


def approve(client, preview):
    return client.post("/approve", json={"ticket": preview["ticket"]})


def test_batch_round_trip(client):
    proposal = batch(client)
    original = {p.name: p.read_bytes() for p in s.ROOT.iterdir()}
    assert len(original) == 4 and len(proposal["moves"]) == 3
    assert approve(client, proposal).is_success
    assert approve(client, proposal).status_code == 409
    assert (s.ROOT / "skip.txt").read_text() == "skip.txt"
    assert (s.ROOT / "Notes/notes.md").read_text() == "notes.md"
    assert (s.ROOT / "2026/data.csv").read_text() == "data.csv"
    s.setup()
    undo = client.post("/batch-undo-preview", json={"id": 1}).raise_for_status().json()
    assert [row["dst"] for row in undo["moves"]] == ["data.csv", "notes.md", "draft.txt"]
    assert approve(client, undo).is_success
    assert {p.name: p.read_bytes() for p in s.ROOT.iterdir() if p.is_file()} == original
    assert client.post("/batch-undo-preview", json={"id": 1}).status_code == 409


def test_batch_preflight(client):
    preview = batch(client)
    (s.ROOT / "data.csv").write_text("new data")
    assert approve(client, preview).status_code == 409
    assert not (s.ROOT / "Notes").exists()
    assert not client.post("/list").json()["history"]
    proposal = batch(client)
    (s.ROOT / "2026").mkdir()
    (s.ROOT / "2026/DATA.csv").write_text("keep")
    assert approve(client, proposal).status_code == 409
    assert not (s.ROOT / "Notes").exists()


def test_batch_validation(client):
    row = {"src": "draft.txt", "dst": "Notes/draft.txt"}
    for moves in ([row], [row] * 21, [row, row], [row, {"src": "a.txt", "dst": "../a.txt"}],
                  [row, {"src": "a.txt", "dst": "Notes/b.txt"}]):
        assert client.post("/batch-preview", json={"moves": moves}).status_code in (409, 422)
    assert not (s.ROOT / "Notes").exists()


def test_interrupted_batch(client, monkeypatch):
    proposal = batch(client)
    original = s.move

    def interrupt(source, name, dest, new, expected):
        if name == "notes.md":
            raise OSError()
        original(source, name, dest, new, expected)

    monkeypatch.setattr(s, "move", interrupt)
    response = approve(client, proposal)
    assert response.status_code == 409 and "1 of 3" in response.json()["detail"]
    receipt = client.post("/receipts", json={}).json()["items"][0]
    assert [r["status"] for r in receipt["moves"]] == ["done", "failed", "not_started"]
    assert [r["src"] for r in receipt["moves"]] == ["draft.txt", "notes.md", "data.csv"]
    assert (s.ROOT / "data.csv").is_file() and (s.ROOT / "notes.md").is_file()
    undo = client.post("/batch-undo-preview", json={"id": 1}).json()
    assert len(undo["moves"]) == 1
    assert approve(client, undo).is_success
    assert (s.ROOT / "draft.txt").read_text() == "original"


def test_receipt_pagination_and_scope(client, monkeypatch):
    assert TestClient(s.app).post("/receipts", json={}).status_code == 403
    assert client.post("/receipts", json={"before": -1}).status_code == 422
    for _ in range(5):
        assert approve(client, batch(client)).is_success
        latest = client.post("/receipts", json={}).json()["items"][0]
        assert "identity" not in latest["moves"][0]
        undo = client.post("/batch-undo-preview", json={"id": latest["moves"][0]["id"]}).json()
        assert approve(client, undo).is_success
    page = client.post("/receipts", json={}).json()
    older = client.post("/receipts", json={"before": page["next"]}).json()
    assert len(page["items"]) == 8 and len(older["items"]) == 2 and older["next"] is None
    assert len({r["batch"] for r in page["items"] + older["items"]}) == 10
    assert all(m["status"] == "undone" for m in older["items"][-1]["moves"])
    monkeypatch.setattr(s, "root_id", lambda root: "different")
    assert client.post("/receipts", json={}).json()["items"] == []


def test_batch_undo_protects_new_files(client):
    assert approve(client, batch(client)).is_success
    undo = client.post("/batch-undo-preview", json={"id": 1}).json()
    (s.ROOT / "draft.txt").write_text("keep")
    assert approve(client, undo).status_code == 409
    assert (s.ROOT / "draft.txt").read_text() == "keep"
    assert (s.ROOT / "2026/data.csv").is_file()


def test_batch_ticket_scope_and_expiry(client):
    preview = batch(client)
    ticket = preview["ticket"]
    assert TestClient(s.app).post("/approve", json={"ticket": ticket}).status_code == 403
    assert client.post("/approve", json={"ticket": ticket, "moves": []}).status_code == 422
    s.batches[ticket] = tuple(replace(p, expires=0) for p in s.batches[ticket])
    assert approve(client, preview).status_code == 409
    assert not (s.ROOT / "Notes").exists()


def test_batch_individual_undo_then_group(client):
    assert approve(client, batch(client)).is_success
    individual = client.post("/undo-preview", json={"id": 2}).json()
    assert approve(client, individual).is_success
    remaining = client.post("/batch-undo-preview", json={"id": 1}).json()
    assert [row["dst"] for row in remaining["moves"]] == ["data.csv", "draft.txt"]
    assert approve(client, remaining).is_success


def test_batch_recheck_after_first_move(client, monkeypatch):
    preview = batch(client)
    original = s.move

    def replace_folder(source, name, dest, new, expected):
        original(source, name, dest, new, expected)
        (s.ROOT / "Notes").rename(s.ROOT / "Other")
        (s.ROOT / "Notes").mkdir()

    monkeypatch.setattr(s, "move", replace_folder)
    assert approve(client, preview).status_code == 409
    assert not list((s.ROOT / "Notes").iterdir())
    assert (s.ROOT / "notes.md").exists()
    assert (s.ROOT / "data.csv").exists()


def test_link_move(client, monkeypatch):
    monkeypatch.setattr(s.ctypes, "CDLL", lambda *a, **k: object())
    assert approve(client, batch(client)).is_success
    undo = client.post("/batch-undo-preview", json={"id": 1}).json()
    assert approve(client, undo).is_success
    assert (s.ROOT / "draft.txt").read_text() == "original"


def test_interrupted_link_move(client, monkeypatch):
    monkeypatch.setattr(s.ctypes, "CDLL", lambda *a, **k: object())
    proposal = batch(client)

    def blocked(*args, **kwargs):
        raise OSError()

    with monkeypatch.context() as patch:
        patch.setattr(s.os, "unlink", blocked)
        assert approve(client, proposal).status_code == 409
    assert (s.ROOT / "draft.txt").samefile(s.ROOT / "Notes/draft.txt")
    assert client.post("/list").json()["history"][0]["status"] == "pending"
    assert client.post("/recovery-preview", json={"id": 1}).status_code == 409
    assert client.post("/batch-undo-preview", json={"id": 1}).status_code == 409


def interrupt_move(client, monkeypatch, preview, moved):
    original = s.move

    def interrupt(*args):
        if moved:
            original(*args)
        raise s.UncertainMove()

    with monkeypatch.context() as patch:
        patch.setattr(s, "move", interrupt)
        assert approve(client, preview).status_code == 409
    return client.post("/list").json()["history"][0]["id"]


@pytest.mark.parametrize("moved", [True, False])
def test_review_changes_only_journal(client, monkeypatch, moved):
    action = interrupt_move(client, monkeypatch, plan(client), moved)
    review = client.post("/recovery-preview", json={"id": action}).raise_for_status().json()
    assert review["completed"] is moved
    ticket = {"ticket": review["ticket"]}
    assert TestClient(s.app).post("/resolve", json=ticket).status_code == 403
    assert client.post("/resolve", json=ticket | {"completed": not moved}).status_code == 422
    assert client.post("/approve", json=ticket).status_code == 409
    assert client.post("/list").json()["history"][0]["status"] == "pending"
    assert client.post("/resolve", json=ticket).is_success
    assert client.post("/resolve", json=ticket).status_code == 409
    audit, row = client.post("/list").json()["history"]
    assert audit["reverse_of"] == action and audit["status"] == (
        "confirmed_destination" if moved else "confirmed_source")
    assert row["status"] == ("done" if moved else "failed")
    assert (s.ROOT / ("Notes/report.txt" if moved else "draft.txt")).read_text() == "original"
    assert not (s.ROOT / ("draft.txt" if moved else "Notes/report.txt")).exists()


def test_review_refuses_stale_and_changed_files(client, monkeypatch):
    action = interrupt_move(client, monkeypatch, plan(client), False)
    assert client.post("/approve", json=plan(client, "other.txt")).status_code == 409
    def preview():
        return client.post("/recovery-preview", json={"id": action}).raise_for_status().json()["ticket"]
    key = preview()
    s.recoveries[key] = (s.recoveries[key][0], 0)
    assert client.post("/resolve", json={"ticket": key}).status_code == 409
    key = preview()
    (s.ROOT / "draft.txt").rename(s.ROOT / "Notes/report.txt")
    assert client.post("/resolve", json={"ticket": key}).status_code == 409
    (s.ROOT / "Notes/report.txt").write_text("different content")
    assert client.post("/recovery-preview", json={"id": action}).status_code == 409
    assert client.post("/list").json()["history"][0]["status"] == "pending"


@pytest.mark.parametrize("moved", [False, True])
def test_interrupted_undo_updates_original_atomically(client, monkeypatch, moved):
    assert client.post("/approve", json=plan(client)).is_success
    undo = client.post("/undo-preview", json={"id": 1}).json()
    action = interrupt_move(client, monkeypatch, undo, moved)
    review = client.post("/recovery-preview", json={"id": action}).json()
    assert review["undo"] and review["completed"] is moved
    assert client.post("/resolve", json={"ticket": review["ticket"]}).is_success
    assert client.post("/list").json()["history"][-1]["status"] == ("undone" if moved else "done")
