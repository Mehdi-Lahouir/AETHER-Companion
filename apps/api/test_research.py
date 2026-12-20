from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

import main

client = TestClient(main.app, base_url="http://127.0.0.1")
url = "/api/v1/research/plan"
headers = {"X-Aether": "local"}
goal = {"question": "Compare the delivery dates of Orion and Vega."}


def test_planning_access():
    assert client.post(url, json=goal).status_code == 422
    assert client.post(url, json=goal, headers={"X-Aether": "remote"}).status_code == 403
    for extra in [{"question": " "}, {"question": "a"*301}, {"tool": "organizer"}, {"sources": []}]:
        assert client.post(url, headers=headers, json=goal | extra).status_code == 422


def test_planner_admission(monkeypatch):
    inference = AsyncMock()
    monkeypatch.setattr(main, "structured_response", inference)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=False)))
    assert client.post(url, headers=headers, json=goal).status_code == 503
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=True)))
    monkeypatch.setattr(main.waiting, "locked", lambda: True)
    assert client.post(url, headers=headers, json=goal).status_code == 409
    inference.assert_not_awaited()


def test_plan_contract_and_budget(monkeypatch):
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=True, keep_seconds=10)))
    inference = AsyncMock(return_value='{"searches":["Orion date","Vega date"," ORION  date "]}')
    monkeypatch.setattr(main, "structured_response", inference)
    result = client.post(url, headers=headers, json=goal)
    assert result.json() == {"searches": ["Orion date", "Vega date"]}
    assert result.headers["cache-control"] == "no-store"
    assert inference.await_args.args[1:] == (goal, main.ResearchPlan, 10, 192)
    for bad in ['{"searches":[]}', '{"searches":["a","b","c","d"]}', '{"searches":[" "]}',
                '{"searches":["x"],"tool":"approve"}', '{"searches":[{"action":"move"}]}', 'invalid']:
        inference.return_value = bad
        assert client.post(url, headers=headers, json=goal).status_code == 503
    inference.side_effect = TimeoutError()
    assert client.post(url, headers=headers, json=goal).status_code == 503
    assert inference.await_count == 8
    assert not main.slot.locked()
