from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from fastapi.testclient import TestClient

import library
import main

client = TestClient(main.app, base_url="http://127.0.0.1")
url = "/api/v1/library"
headers = {"X-Aether": "local"}
sample = {"name": "ideas.txt", "content": "one idea"}


def test_library_guard_and_validation():
    assert client.post(url, json=sample).status_code == 422
    assert client.get(url, headers={"X-Aether": "remote"}).status_code == 403
    assert client.post(url, headers={"X-Aether": "remote"}, json=sample).status_code == 403
    for extra in [{"content": " "}, {"content": "x"*32001}, {"name": "dir/test.txt"},
                  {"name": "image.png"}, {"path": "/files"}, {"semantic": "yes"}]:
        assert client.post(url, headers=headers, json=sample | extra).status_code == 422
    assert client.post(url+"/search", headers=headers, json={"query": " "}).status_code == 422


def test_overlapping_passages():
    doc = library.Snapshot(name="idea.md", content="a"*600+"b"*480)
    first, second = doc.split()
    assert first == "a"*600 and second == "a"*120+"b"*480


def test_no_partial_snapshot(monkeypatch):
    save = Mock()
    monkeypatch.setattr(library, "save", save)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=SimpleNamespace(allowed=True)))
    embed = AsyncMock(side_effect=[[[0.1]*1024]*8, ValueError()])
    monkeypatch.setattr(main, "embed", embed)
    body = sample | {"semantic": True, "content": "x"*5000}
    assert client.post(url, headers=headers, json=body).status_code == 503
    assert embed.await_count == 2
    save.assert_not_called()
    assert not main.slot.locked()


def test_plain_search_skips_inference(monkeypatch):
    embed = AsyncMock()
    monkeypatch.setattr(main, "embed", embed)
    monkeypatch.setattr(library, "search", lambda body, vector: [])
    result = client.post(url+"/search", headers=headers, json={"query": "sample"})
    assert result.json() == []
    embed.assert_not_awaited()
