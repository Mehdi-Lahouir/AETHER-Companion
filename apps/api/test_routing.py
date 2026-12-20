import json
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

import main
import routing

headers = {"X-Aether": "local"}
client = TestClient(main.app, base_url="http://127.0.0.1")
policy = main.Metrics(cpu=30, free_mb=6000, min_mb=3500, max_cpu=90,
                      allowed=True, mode="balanced", keep_seconds=90)


@pytest.mark.parametrize("prompt,mode,role", [
    ("Write a Python function for averaging numbers", "think", "coder"),
    ("Corrige ce script", "think", "coder"),
    ("Plan the budget", "plan", "planner"),
    ("Help me compare two apartments", "decide", "strategist"),
    ("I think this product will sell", "challenge", "critic"),
    ("Write a poem", "create", "writer"),
    ("Tell me a story", "think", "assistant"),
    ("Give an in-depth analysis", "think", "analyst"),
])
def test_role_selection(prompt, mode, role):
    assert routing.choose(prompt, mode, "auto", "balanced", 3000).role == role


def test_specialist_limits(monkeypatch):
    monkeypatch.setattr(routing, "ADVANCED", "qwen3:8b")
    monkeypatch.setattr(routing, "CODER", "coder:3b")
    for profile, headroom in [("eco", 3000), ("balanced", 511)]:
        result = routing.choose("hello", "think", "coding", profile, headroom)
        assert result.fallback and result.model == routing.DEFAULT
    for profile, headroom in [("balanced", 3000), ("performance", 2047)]:
        assert routing.choose("hello", "think", "reasoning", profile, headroom).fallback
    assert routing.choose("hello", "think", "reasoning", "performance", 2048).model == "qwen3:8b"
    assert routing.choose("hello", "think", "coding", "balanced", 512).model == "coder:3b"
    assert routing.choose("Write Python", "think", "general", "performance", 3000).model == routing.DEFAULT


def test_stream_dispatch_and_missing_model(monkeypatch):
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=policy))
    monkeypatch.setattr(routing, "CODER", "coder:3b")
    tags = AsyncMock(return_value={"coder:3b"})
    monkeypatch.setattr(main, "available_models", tags)
    calls = []

    async def generate(chat, keep):
        system = main.context(chat)[0]["content"]
        assert "programming assistant" in system
        assert "Explain the main reasons" not in system
        calls.append(chat._route.model)
        yield "ok"

    monkeypatch.setattr(main.provider, "generate", generate)
    body = {"messages": [{"role": "user", "content": "Write a Python function"}]}
    for extra in [{"model": "untrusted:tag"}, {"preference": "execute"}]:
        assert client.post("/api/chat", json=body | extra, headers=headers).status_code == 422
    for missing in [False, True]:
        if missing:
            tags.return_value = set()
        result = client.post("/api/chat", json=body, headers=headers)
        route, delta, done = map(json.loads, result.text.splitlines())
        assert route["route"]["model"] == calls[-1]
        assert route["route"]["fallback"] == missing
        assert delta == {"delta": "ok"} and done == {"done": True}
    assert calls == ["coder:3b", routing.DEFAULT]
    assert not main.slot.locked()


def test_notes_and_previous_turns_do_not_route(monkeypatch):
    tags = AsyncMock()
    monkeypatch.setattr(main, "available_models", tags)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=policy))
    monkeypatch.setattr(main, "recall", AsyncMock(return_value=(["Write Python code"], False)))

    async def generate(chat, keep):
        assert chat._route.role == "assistant"
        yield "ok"

    monkeypatch.setattr(main.provider, "generate", generate)
    response = client.post("/api/chat", headers=headers, json={"use_memory": True, "messages": [
        {"role": "user", "content": "Write Python code"},
        {"role": "assistant", "content": "Debug this script"},
        {"role": "user", "content": "Tell me about Mars"},
    ]})
    assert response.text.endswith('{"done":true}\n')
    tags.assert_not_awaited()
