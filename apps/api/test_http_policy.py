from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

import history
import main
import service
from http_policy import MIB, HttpPolicy, access_key

origin = "http://127.0.0.1:5781"
client = TestClient(main.app, base_url=origin)
local = {"X-Aether": "local"}


def test_recovery_status_is_local_and_uncached(monkeypatch):
    db = Mock()
    monkeypatch.setitem(main.app.dependency_overrides, history.transaction, lambda: db)
    path = "/api/v1/recovery/status"
    assert client.get(path, headers={"X-Aether": "wrong"}).status_code == 403
    for stamp in (None, datetime(2026, 1, 2, tzinfo=UTC)):
        db.execute.return_value.scalar_one_or_none.return_value = stamp
        response = client.get(path, headers=local)
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {"restored_at": stamp.isoformat() if stamp else None}


def test_optional_password(tmp_path):
    assert access_key("off", tmp_path) is None
    with pytest.raises(RuntimeError):
        access_key("typo", tmp_path)
    key = access_key("password", tmp_path)
    password_file = tmp_path / "password"
    password = password_file.read_text().strip()
    assert password_file.stat().st_mode & 0o777 == 0o600
    protected = TestClient(HttpPolicy(main.app, key=key), base_url=origin)
    assert protected.get("/api/health").status_code == 200
    for path in ("/", "/app.js", "/openapi.json", "/api/status", "/api/v1/conversations"):
        response = protected.get(path, headers=local)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == 'Basic realm="AETHER"'
        assert response.headers["cache-control"] == "no-store"
        assert password not in response.text
    assert protected.post("/api/chat", headers=local, json={}).status_code == 401
    assert protected.get("/", auth=("aether", "wrong")).status_code == 401
    auth = ("aether", password)
    assert protected.get("/", auth=auth).status_code == 200
    path = "/api/v1/organizer/status"
    assert protected.get(path, auth=auth).status_code == 422
    assert protected.get(path, auth=auth, headers=local).status_code == 200
    assert protected.get(path, auth=auth, headers=local | {"Origin": "https://example.invalid"}).status_code == 403
    duplicate = [("authorization", "Basic " + key.decode())] * 2
    assert protected.get("/", headers=duplicate).status_code == 401
    rotated = TestClient(HttpPolicy(main.app, key=access_key("password", tmp_path)), base_url=origin)
    assert rotated.get("/", auth=auth).status_code == 401
    assert rotated.get("/", auth=("aether", password_file.read_text().strip())).status_code == 200


def test_browser_policy():
    response = client.get("/")
    assert response.status_code == 200
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "connect-src 'self'" in response.headers["content-security-policy"]
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404
    assert client.get("/openapi.json").is_success
    assert client.get("/api/health", headers={"Host": "testserver"}).status_code == 400
    assert client.get("/api/health", headers={"Host": "localhost:5781"}).is_success


@pytest.mark.parametrize("extra", [
    {"Origin": "https://example.invalid"}, {"Origin": "http://127.0.0.1:5782"},
    {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"}, {"Sec-Fetch-Site": "same-site"},
])
def test_foreign_browser_request_stops_before_inference(monkeypatch, extra):
    monitor = AsyncMock()
    monkeypatch.setattr(main, "metrics", monitor)
    response = client.post("/api/chat", headers=local | extra,
                           json={"messages": [{"role": "user", "content": "sample"}]})
    assert response.status_code == 403
    assert response.headers["cache-control"] == "no-store"
    monitor.assert_not_awaited()


def test_sensitive_validation_and_duplicate_headers():
    secret = "sample-value-never-reflect"
    response = client.post("/api/chat", headers=local, json={"messages": [], "extra": secret})
    assert response.status_code == 422 and secret not in response.text
    assert response.headers["cache-control"] == "no-store"
    response = client.post("/api/v1/organizer/list", json={}, headers=local | {"X-Approval": secret * 2})
    assert response.status_code == 422 and secret not in response.text
    assert client.get("/api/v1/organizer/status", headers=[("X-Aether", "local")] * 2).status_code == 403
    organizer = TestClient(service.app, headers={"X-Approval": service.CODE})
    bad = organizer.post("/approve", json={"ticket": secret})
    assert bad.status_code == 422 and secret not in bad.text
    assert bad.headers["cache-control"] == "no-store"


def test_request_limits():
    url = "/api/v1/organizer/preview"
    oversized = b"x" * (64 * 1024 + 1)
    headers = local | {"Content-Type": "application/json"}
    assert client.post(url, headers=headers, content=oversized).status_code == 413
    assert client.post(url, headers=headers, content=iter([oversized])).status_code == 413
    assert client.post("/api/chat", headers=headers, content=b"x" * (4*MIB+1)).status_code == 413
    assert client.post("/api/chat", headers=local, content="text").status_code == 415


def test_local_stream_keeps_privacy_headers(monkeypatch):
    async def generate(chat, keep):
        yield "ok"

    policy = main.Metrics(cpu=20, free_mb=5000, allowed=True, min_mb=200, max_cpu=95,
                          mode="eco", keep_seconds=0)
    monkeypatch.setattr(main, "metrics", AsyncMock(return_value=policy))
    monkeypatch.setattr(main.provider, "generate", generate)
    headers = local | {"Origin": origin, "Sec-Fetch-Site": "same-origin"}
    r = client.post("/api/chat", headers=headers, json={"messages": [{"role": "user", "content": "hello"}]})
    assert r.headers["cache-control"] == "no-store"
    assert '"done":true' in r.text
