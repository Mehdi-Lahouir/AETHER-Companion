"""Run in the app container with no other users. Only emits timings and sizes."""
import os
import time

import httpx

model = os.environ["MODEL"]
with httpx.Client(timeout=150, trust_env=False) as client:
    base = "http://ollama:11434/api"
    for trial in range(3):
        status = client.get("http://127.0.0.1:8000/api/status").raise_for_status().json()
        if status["busy"] or not status["metrics"]["allowed"]:
            raise SystemExit(f"Admission denied: {status}")
        start = time.monotonic()
        result = client.post(f"{base}/chat", json={
            "model": model, "stream": False, "keep_alive": "2m",
            "messages": [{"role": "user", "content": "Explain how a rainbow forms."}],
            "options": {"seed": 42, "temperature": 0, "num_ctx": 4096, "num_predict": 128},
        }).raise_for_status().json()
        elapsed = time.monotonic() - start
        loaded = client.get(f"{base}/ps").raise_for_status().json()["models"][0]
        print({
            "trial": trial, "seconds": round(elapsed, 2),
            "load_seconds": round(result["load_duration"] / 1e9, 2),
            "tokens": result["eval_count"],
            "tokens_s": round(result["eval_count"] * 1e9 / result["eval_duration"], 2),
            "model_MiB": loaded["size"] // 1048576,
            "vram_MiB": loaded["size_vram"] // 1048576,
        }, flush=True)
