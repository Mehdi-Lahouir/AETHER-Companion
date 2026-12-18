# Qwen3 inference benchmark

Local test on 2026-12-18, Windows with Docker Desktop Linux engine 29.1.3, WSL2 kernel 6.6.114.1, 7.68 GiB VM, i7-9750H, RTX 2060 6144 MiB, driver 616.92. Ollama image digest sha256:f9a92abdf334d4b28a0f4549ba42b155382ed8cfb154e9a88411daa61fad8c60. Qwen3 4B 359d7dd4bcda, Q4_K_M, 4096 context.

| Configuration | First request (seconds) | Warm requests (seconds) | Warm tokens/s |
|---|---:|---|---|
| CPU | 29.95 | 14.06, 13.82 | 9.30, 9.37 |
| GPU initial | 118.80 | 1.86, 1.87 | 70.19, 69.56 |
| GPU after adding limits | 118.33 | 1.84, 1.84 | 70.63, 70.44 |
| GPU empty CUDA volume | 130.11 | 1.86, 1.88 | 70.02, 68.79 |
| GPU reused CUDA volume | 5.50 | 1.89, 1.88 | 69.17, 69.29 |

Initial post-run Docker memory samples were 3.867 GiB CPU and 1.797 GiB GPU. Ollama reported 3027 MiB model VRAM on GPU. These samples exclude peak usage. Docker memory accounting can change with filesystem cache. CPU and initial GPU measurements preceded the 5 GiB cap.

## Reproduce

With no other users, start the chosen Compose configuration, verify the model is unloaded with `docker compose exec ollama ollama ps`, then use PowerShell from the repository root.

```powershell
Get-Content -Raw apps/api/benchmark.py | docker compose exec -T app python -
docker stats --no-stream aether-companion-ollama-1
```

The diagnostic checks admission before each request and calls the internal Ollama API directly. It does not reserve the app queue. It sends a fixed rainbow question three times, temperature zero, seed 42, budget 128 tokens including reasoning, no streaming. Throughput divides eval_count by eval_duration. Times include loading and prompt work. Repeated prompts can benefit from caching. These numbers measure decoding, not response quality or time to first visible chat token.

The CUDA volume survives container recreation. A new machine or driver may still need a slow initial compilation. The cache comparison used one fresh container per condition and the same model volume. Other caches and background activity could also affect timings.
