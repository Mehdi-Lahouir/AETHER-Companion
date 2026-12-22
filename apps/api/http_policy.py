"""Shared request limits and privacy defaults for AETHER HTTP services."""
import base64
import secrets
from pathlib import Path
from tempfile import NamedTemporaryFile

from fastapi import HTTPException, Request
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

MIB = 1024 * 1024
# Angular's runtime compiler needs eval and component styles are injected inline.
CSP = (
    "default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'"
)


def access_key(mode: str, directory: Path = Path("/run/aether")) -> bytes | None:
    if mode == "off":
        return None
    if mode != "password":
        raise RuntimeError("AETHER_ACCESS must be off or password.")
    password = secrets.token_urlsafe(24)
    with NamedTemporaryFile(dir=directory, delete=False) as handle:
        handle.write((password + "\n").encode())
    Path(handle.name).replace(directory / "password")
    return base64.b64encode(f"aether:{password}".encode())


async def validation_error(request: Request, exc: Exception) -> JSONResponse:
    # FastAPI validation details can contain request values, including headers.
    return JSONResponse({"detail": "Invalid request. Check the required fields and limits."}, status_code=422)


def browser_allowed(scope: Scope, headers: Headers) -> bool:
    origins = headers.getlist("origin")
    sites = headers.getlist("sec-fetch-site")
    if sites and sites not in (["same-origin"], ["none"]):
        return False
    if not origins:
        return True
    host = headers.get("host", "").lower()
    scheme = scope["scheme"]
    default_port = ":443" if scheme == "https" else ":80"
    return origins == [f"{scheme}://{host.removesuffix(default_port)}"]


class HttpPolicy:
    def __init__(self, app: ASGIApp, *, organizer: bool = False, key: bytes | None = None):
        self.app = app
        self.organizer = organizer
        self.key = key

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        api = self.organizer or path.startswith("/api/")
        headers = Headers(scope=scope)

        async def protected_send(message: Message) -> None:
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                out["X-Content-Type-Options"] = "nosniff"
                out["X-Frame-Options"] = "DENY"
                out["Referrer-Policy"] = "no-referrer"
                out["Cross-Origin-Resource-Policy"] = "same-origin"
                out["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
                out["Content-Security-Policy"] = CSP
                if api or self.key is not None:
                    out["Cache-Control"] = "no-store"
            await send(message)

        async def reject(status: int, detail: str) -> None:
            await JSONResponse({"detail": detail}, status_code=status)(scope, receive, protected_send)

        if api and not browser_allowed(scope, headers):
            await reject(403, "Use the local AETHER app.")
            return
        if self.key is not None and not (scope["method"] == "GET" and path == "/api/health"):
            values = headers.getlist("authorization")
            scheme, _, value = values[0].partition(" ") if len(values) == 1 else ("", "", "")
            if scheme.lower() != "basic" or not secrets.compare_digest(value.encode("latin-1"), self.key):
                await JSONResponse({"detail": "Local password required."}, status_code=401,
                                   headers={"WWW-Authenticate": 'Basic realm="AETHER"'})(
                                       scope, receive, protected_send)
                return
        if api and not self.organizer and path not in ("/api/status", "/api/health"):
            clients = headers.getlist("x-aether")
            if clients != ["local"]:
                await reject(403 if clients else 422, "A local client header is required.")
                return
        if api and len(headers.getlist("x-approval")) > 1:
            await reject(403, "Only one organizer code is allowed.")
            return
        limit = 4 * MIB if path == "/api/chat" else MIB
        if self.organizer or path.startswith("/api/v1/organizer/"):
            limit = 64 * 1024
        if api and scope["method"] in {"POST", "PUT", "DELETE", "PATCH"}:
            size = headers.get("content-length", "0")
            if not size.isdecimal() or len(size) > 10 or int(size) > limit:
                await reject(413, "Request too large.")
                return
            if int(size) or "transfer-encoding" in headers:
                media = headers.get("content-type", "").split(";")[0].strip().lower()
                if media != "application/json":
                    await reject(415, "Send JSON data.")
                    return

        consumed = 0

        async def bounded_receive() -> Message:
            nonlocal consumed
            event = await receive()
            if event["type"] == "http.request":
                consumed += len(event.get("body", b""))
                if consumed > limit:
                    raise HTTPException(413, "Request too large.")
            return event

        await self.app(scope, bounded_receive, protected_send)
