import asyncio
from typing import get_args
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from fastapi.testclient import TestClient

import main
import memory
from history import Mode

client = TestClient(main.app, base_url="http://127.0.0.1")
body = {"messages": [{"role": "user", "content": "hello"}]}
headers = {"x-aether": "local"}


def test_health_and_guard():
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.post("/api/chat", json=body).status_code == 422
    assert client.post("/api/chat", headers=headers, json={"messages":[]}).status_code == 422


def test_file_ranking_permissions_and_budget(monkeypatch):
    url = "/api/v1/skills/file-search/rank"
    payload = {"query": "bike", "excerpts": ["bicycle", "rain"]}
    sample = main.Metrics(cpu=20, free_mb=100, allowed=False, min_mb=200, max_cpu=95,
                          mode="eco", keep_seconds=0)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=sample))
    encoder = AsyncMock(return_value=[[1, 0], [1, 0], [0, 1]])
    monkeypatch.setattr(main, "embed", encoder)
    assert client.post(url, json=payload).status_code == 422
    for bad in [{"path": "/tmp"}, {"query": " "}, {"excerpts": ["a"] * 13},
                {"excerpts": ["a" * 901]}]:
        assert client.post(url, headers=headers, json=payload | bad).status_code == 422
    assert client.post(url, headers=headers, json=payload).status_code == 503
    encoder.assert_not_awaited()
    sample.allowed = True
    response = client.post(url, headers=headers, json=payload)
    assert response.json() == {"scores": [1.0, 0.0]}
    assert response.headers["cache-control"] == "no-store"
    assert not main.slot.locked()


def test_policy_and_stream(monkeypatch):
    async def generate(chat, keep):
        assert keep == 0
        yield "hello"

    sample = main.Metrics(cpu=20, free_mb=100, allowed=False, min_mb=200, max_cpu=95,
                          mode="eco", keep_seconds=0)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=sample))
    monkeypatch.setattr(main.provider, "generate", generate)
    assert client.post("/api/chat", json=body, headers=headers).status_code == 503
    sample.allowed = True
    for _ in range(2):
        result = client.post("/api/chat", json=body, headers=headers)
        assert result.text.splitlines()[1:] == ['{"delta": "hello"}', '{"done":true}']
        assert '"role": "assistant"' in result.text.splitlines()[0]


def test_queue_rechecks_pressure_and_releases_on_disconnect(monkeypatch):
    async def scenario():
        monkeypatch.setattr(main, "slot", asyncio.Lock())
        monkeypatch.setattr(main, "waiting", asyncio.Lock())
        policy = main.Metrics(cpu=20, free_mb=5000, allowed=True, min_mb=3500,
                              max_cpu=90, mode="balanced", keep_seconds=120)
        refused = policy.model_copy(update={"allowed": False})
        monkeypatch.setattr(main, "metrics", AsyncMock(return_value=refused))
        request = main.Chat.model_validate(body)
        await main.slot.acquire()
        queued = main.schedule(request, policy)
        assert "queued" in await anext(queued)
        other = main.schedule(request, policy)
        assert "Queue full" in await anext(other)
        await queued.aclose()
        assert not main.waiting.locked()
        assert main.slot.locked()
        queued = main.schedule(request, policy)
        assert "queued" in await anext(queued)
        main.slot.release()
        assert "Resource limit" in await anext(queued)
        await queued.aclose()
        assert not main.slot.locked()

    asyncio.run(scenario())


def test_modes_and_context_budget():
    assert set(main.STRATEGIES) == set(get_args(Mode))
    for mode, instruction in main.STRATEGIES.items():
        chat = main.Chat.model_validate({**body, "mode": mode})
        system, prompt = main.context(chat)
        assert system["role"] == "system" and instruction in system["content"]
        assert prompt == body["messages"][0]
    chat = main.Chat.model_validate(body)
    assert chat.mode == "think"
    invalid = client.post("/api/chat", json={**body, "mode": "execute"}, headers=headers)
    assert invalid.status_code == 422
    pair = [main.Message(role="user", content="why"), main.Message(role="assistant", content="ok")]
    chat.messages = pair * 9 + chat.messages
    assert len(main.context(chat)) == 12
    chat.messages[-2] = main.Message(role="assistant", content="語" * 2000)
    assert len(main.context(chat)) == 2
    assert main.context(chat)[-1]["content"] == "hello"


def test_suggestions_and_conflicts():
    key = uuid4()
    conn = MagicMock()
    conn.scalar.return_value = "manual"
    memory.propose(conn, key, "I prefer short answers.")
    conn.execute.assert_not_called()
    for policy, prompt, existing, approved in [
        ("strict", "I prefer short answers", [], False),
        ("balanced", "I prefer short answers!", [], True),
        ("balanced", "I prefer short answers", ["I prefer detailed answers"], False),
        ("balanced", "My project goal is to learn Rust", [], False),
    ]:
        conn.scalar.return_value = policy
        conn.scalars.return_value = existing
        memory.propose(conn, key, prompt)
        assert conn.execute.call_args.args[1]["approved"] is approved
    for prompt in ["I prefer my password to be secret", "I prefer 555 1200", "Who am I?"]:
        assert memory.classify(prompt) is None


def test_notes_are_data_and_history_routes_require_header():
    request = main.Chat.model_validate(body)
    assert not request.use_memory
    request._notes = ["test note"]
    system, question = main.context(request)
    assert "test note" not in system["content"]
    assert question["role"] == "user" and "test note" in question["content"]
    assert question["content"].endswith("hello")
    assert client.get("/api/v1/memories", headers={"x-aether":"other"}).status_code == 403
