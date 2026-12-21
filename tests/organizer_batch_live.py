"""Use only in an isolated organizer container with fresh tmpfs mounts."""
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import httpx

root = Path("/files")
if not root.is_mount() or any(root.iterdir()) or any(Path("/journal").iterdir()):
    raise RuntimeError("Expected disposable empty test mounts")
samples = {"draft.txt": b"test", "agenda.md": b"# Meeting", "leave.csv": b"1,2"}
for name, data in samples.items():
    with (root / name).open("xb") as file:
        file.write(data)


def start():
    process = subprocess.Popen([sys.executable, "-B", "service.py"])
    try:
        for _ in range(100):
            try:
                if client.get("/health").is_success:
                    client.headers["X-Approval"] = Path("/tmp/approval").read_text().strip()
                    return process
            except httpx.ConnectError:
                pass
            time.sleep(0.1)
        raise RuntimeError("Organizer unavailable")
    except BaseException:
        process.terminate()
        process.wait()
        raise


def post(action, **data):
    return client.post("/" + action, json=data).raise_for_status().json()


with httpx.Client(base_url="http://127.0.0.1:8010", trust_env=False) as client:
    service = start()
    try:
        moves = [{"src": name, "dst": "Notes/" + name} for name in ("draft.txt", "agenda.md")]
        plan = post("batch-preview", moves=moves)
        assert not (root / "Notes").exists()
        post("approve", ticket=plan["ticket"])
        assert (root / "leave.csv").read_bytes() == samples["leave.csv"]
        for move in moves:
            assert (root / move["dst"]).read_bytes() == samples[move["src"]]
        service.terminate()
        service.wait(timeout=10)
        # Reproduce a crash after a successful move but before journal confirmation.
        with sqlite3.connect("/journal/actions.sqlite3") as db:
            db.execute("UPDATE actions SET status='pending' WHERE src='agenda.md'")
        service = start()
        history = post("list")["history"]
        assert len(history) == 2 and history[0]["batch"] == history[1]["batch"]
        assert history[0]["status"] == "pending"
        preview = post("recovery-preview", id=history[0]["id"])
        assert preview["completed"]
        post("resolve", ticket=preview["ticket"])
        assert (root / "Notes/agenda.md").read_bytes() == samples["agenda.md"]
        print("Destination confirmed after simulated interruption")
        undo = post("batch-undo-preview", id=history[0]["id"])
        assert [m["dst"] for m in undo["moves"]] == ["agenda.md", "draft.txt"]
        post("approve", ticket=undo["ticket"])
        assert {p.name: p.read_bytes() for p in root.iterdir() if p.is_file()} == samples
        assert not list((root / "Notes").iterdir())
        service.terminate()
        service.wait(timeout=10)
        with sqlite3.connect("/journal/actions.sqlite3") as db:
            row = db.execute("SELECT root,src,dst,identity FROM actions WHERE src='draft.txt'").fetchone()
            insert = "INSERT INTO actions(root,src,dst,identity,status) VALUES (?,?,?,?,?)"
            pending = db.execute(insert, (*row, "pending")).lastrowid
            db.executemany(insert, [(*row, "failed")]*51)
        service = start()
        history = post("list")["history"]
        assert len(history) == 51 and history[0]["id"] == pending
        assert history[0]["sourceState"] == "Matching metadata" and history[0]["targetState"] == "Missing"
        assert "identity" not in history[0] and "root" not in history[0]
        receipts = post("receipts")["items"]
        assert len(receipts) == 2
        assert [m["src"] for m in receipts[-1]["moves"]] == ["draft.txt", "agenda.md"]
        assert all(m["status"] == "undone" for m in receipts[-1]["moves"])
        assert (root / "draft.txt").read_bytes() == samples["draft.txt"]
        print("Pending move visible after restart and 51 later entries")
        preview = post("recovery-preview", id=pending)
        assert not preview["completed"]
        post("resolve", ticket=preview["ticket"])
        service.terminate()
        service.wait(timeout=10)
        service = start()
        history = post("list")["history"]
        assert history[0]["status"] == "confirmed_source" and history[0]["reverse_of"] == pending
        assert any(row["id"] == pending and row["status"] == "failed" for row in history)
        assert not any(row["status"] == "pending" for row in history)
        assert (root / "draft.txt").read_bytes() == samples["draft.txt"]
        print("Journal-only resolution persisted after restart")
        print("Batch move, service restart, reviewed undo and byte comparison passed")
    finally:
        service.terminate()
        service.wait(timeout=10)
