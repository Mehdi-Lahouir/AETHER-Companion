import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

import main

client = TestClient(main.app, base_url="http://127.0.0.1")
url = "/api/v1/planner/"
headers = {"X-Aether": "local"}
goal = {"kind": "goal", "status": "todo", "title": "Plan a trip", "due": None, "priority": "high"}
body = {"today": "2027-01-03", "items": [goal]}
day = body | {"minutes": 45, "items": [goal, goal | {"title": "Book hotel", "kind": "task",
                                                   "due": "2027-01-01", "priority": "low"}]}


def mock_model(monkeypatch, response):
    infer = AsyncMock(return_value=json.dumps(response))
    monkeypatch.setattr(main, "structured_response", infer)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=True, keep_seconds=0)))
    return infer


def test_rejects_unscoped_inputs(monkeypatch):
    infer = mock_model(monkeypatch, {})
    assert client.post(url+"goal", json=body).status_code == 422
    for extra in [{"items": []}, {"items": [goal]*9}, {"today": "2027-02-29"}, {"minutes": 0},
                  {"minutes": 481}, {"entries": []}, {"items": [goal | {"status": "done"}]},
                  {"items": [goal | {"description": "private text"}]}]:
        assert client.post(url+"day", headers=headers, json=day | extra).status_code == 422
    assert client.post(url+"goal", headers=headers, json=day).status_code == 422
    assert client.post(url+"day", headers=headers, json=body).status_code == 422
    infer.assert_not_awaited()


def test_daily_limits_and_order(monkeypatch):
    blocks = [{"source": i, "minutes": 60, "action": "Step " + str(i)} for i in [1, 2]]
    infer = mock_model(monkeypatch, {"blocks": blocks})
    result = client.post(url+"day", headers=headers, json=day)
    assert result.headers["cache-control"] == "no-store"
    output = result.json()["blocks"]
    assert [b["source"] for b in output] == [2, 1]
    assert sum(b["minutes"] for b in output) == 45
    assert infer.await_args.args[-1] == 640
    for bad in [blocks[:1], blocks[:1]*2, blocks+[blocks[0] | {"source": 3}]]:
        infer.return_value = json.dumps({"blocks": bad})
        assert client.post(url+"day", headers=headers, json=day).status_code == 503
    assert not main.slot.locked()


def test_goal_contract_and_governor(monkeypatch):
    infer = mock_model(monkeypatch, {"tasks": ["Collect fares", "Compare prices"]})
    response = client.post(url+"goal", headers=headers, json=body)
    assert response.json()["tasks"][0] == "Collect fares"
    for bad in [{"tasks": ["a", "A"]}, {"tasks": ["task"], "action": "save"}, {"tasks": []}]:
        infer.return_value = json.dumps(bad)
        assert client.post(url+"goal", headers=headers, json=body).status_code == 503
    monkeypatch.setattr(main.waiting, "locked", lambda: True)
    assert client.post(url+"goal", headers=headers, json=body).status_code == 409
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=False)))
    assert client.post(url+"day", headers=headers, json=day).status_code == 503
    assert infer.await_count == 4
