# Local HTTP contract

GET /api/health returns API liveness. GET /api/status reports the configured model tag, state (ready, missing or offline), busy flag and Governor metrics (cpu percent, free_mb in MiB, min_mb, max_cpu and allowed). Ready means installed. Loading occurs on demand. A monitoring failure returns 503.

POST /api/chat requires application/json and X-Aether set to local. Example request

    {"messages":[{"role":"user","content":"Hello"}]}

Send 1–24 messages with roles user or assistant and up to 12,000 characters each. End with a nonblank user message. The UI sends up to five prior exchanges. The model context window may truncate long requests.

Read newline-delimited JSON until done or error. Treat a premature disconnect as failure.

    {"delta":"Hello"}
    {"done":true}

Status includes queued, metrics.mode, metrics.keep_seconds and loaded (null or size_mb and vram_mb in MiB attributed to the model). One waiting stream receives state queued, then state running after re-admission or an error after refusal or 90 seconds. HTTP errors before streaming use FastAPI detail. Expect 422 for invalid input, 403 for an invalid client header, 409 for a full queue and 503 for resource refusal. Browser cancellation disconnects the stream. Model unloading may lag.
