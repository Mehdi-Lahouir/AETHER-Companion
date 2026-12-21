# Running and developing AETHER

[Quick start](../README.md#quick-start) · [GPU setup](#nvidia-acceleration) · [Resource settings](#resource-settings) · [Troubleshooting](#troubleshooting) · [Development](#development)

Run commands from the repository root. Start with the [backup guide](backup.md) before upgrading an existing installation. Keep the same Compose project name to reuse your data.

## Upgrade from the conversation-only build

Older database volumes need a one-time extension setup. New installations create the extension automatically. No volume reset is required.

```sh
docker compose up -d --wait --build db
docker compose exec -T -u postgres db psql -d companion -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector"
docker compose stop ollama
docker compose run --rm -e MODEL=bge-m3 provision
docker compose up -d --wait --build
```

## NVIDIA acceleration

If Docker already has NVIDIA GPU access, use this command in place of the final startup command in the [quick start](../README.md#quick-start).

```sh
docker compose -f compose.yaml -f compose.gpu.yaml up -d --wait
```

For subsequent commands to use the same GPU configuration, add the appropriate line to the repository’s local `.env` file.

| Host | Setting |
| --- | --- |
| Windows | `COMPOSE_FILE=compose.yaml;compose.gpu.yaml` |
| Linux | `COMPOSE_FILE=compose.yaml:compose.gpu.yaml` |

The first GPU request can take a couple of minutes while CUDA compiles kernels. A named volume preserves the compilation cache across container recreation. To return to CPU mode, remove the GPU setting and run `docker compose up -d --wait`.

## Performance

In a local Qwen3 4B test, the RTX 2060 generated tokens about **7.5× faster** than the CPU once the model was loaded.

| Processor | Warm generation | Mean time for 128 tokens |
| --- | ---: | ---: |
| Intel Core i7-9750H | 9.34 tokens/s | 13.94 s |
| NVIDIA GeForce RTX 2060, 6 GB | 69.88 tokens/s | 1.87 s |

These figures average two warm runs per processor using Q4_K_M weights, a 4,096-token context and a repeated prompt. They include generated reasoning tokens. Actual chat latency varies with the prompt, hardware and model load time. See [measurements and reproduction steps](performance.md).

### Resource settings

Start from [`.env.example`](../.env.example) if you do not already have a `.env` file. Set `RESOURCE_MODE` and run `docker compose up -d --wait` to apply changes.

| Mode | Free RAM required | CPU usage below | Unload after |
| --- | ---: | ---: | --- |
| `eco` | 4,000 MiB | 70% | Each reply |
| `balanced` (default) | 3,500 MiB | 90% | 2 minutes idle |
| `performance` | 3,000 MiB | 95% | 5 minutes idle |

The Governor samples the Linux environment visible to Docker. On Docker Desktop, those readings describe the VM. They cannot guarantee host responsiveness or enforce GPU memory limits. Queued work must pass a fresh resource check before it starts.

<details>
<summary>Custom thresholds, memory caps and model selection</summary>

- `MIN_FREE_MB` and `MAX_CPU` override the selected preset’s admission thresholds.
- `OLLAMA_MEMORY` defaults to `5g`. The app and Governor have 512 MiB and 64 MiB container limits. Builds and provisioning are outside these runtime caps.
- `MODEL` selects an explicit Ollama chat model tag. Larger models may exceed the cap. The app requests a 4,096-token context and up to 2,048 generated tokens including reasoning.

To change models, stop the stack with `docker compose down`, update `MODEL` in `.env`, run `docker compose run --rm provision` and start the stack again.

</details>

## Troubleshooting

| Symptom | First check |
| --- | --- |
| Model missing | Run the provisioning command for the configured model while the stack is stopped, then start it again. |
| Generation paused | Open **System status** and compare free memory and CPU usage with the active thresholds. |
| GPU configured but responses are slow | Check placement with `docker compose exec ollama ollama ps` while generating. Allow the initial compilation to finish. |
| A service stays unhealthy | Run `docker compose ps` and `docker compose logs --tail 40`. Failed processes can restart up to three times. Health checks alone do not trigger recovery. |

## Development

```mermaid
flowchart LR
    UI["Angular chat"] --> API["FastAPI"]
    API -->|Unix socket| DB[("PostgreSQL + pgvector")]
    API -->|Check capacity| G["Rust Resource Governor"]
    API -->|Approved inference| O["Ollama"]
    O --> V[("Local model volume")]
```

The app container serves both the Angular bundle and the API. Start with the [architecture decisions](architecture/decisions.md), [HTTP and streaming contract](contract.md) or [milestone acceptance criteria](plan.md).

Run the browser and integration checks against a disposable installation with the app running. The browser suite uses simulated status and model responses with a real PostgreSQL database at desktop and mobile widths. It creates and removes uniquely named test chats, document snapshots and projects.

```sh
docker compose config --quiet
docker compose build governor
docker build --target checks --output type=cacheonly .
docker build --target browser -t aether-companion-browser .
docker run --rm --network "container:$(docker compose ps -q app)" aether-companion-browser
```

Run the workspace integration test from PowerShell to check persistence, stale edits, project isolation and deletion. It creates disposable projects and needs no model.

```powershell
Get-Content -Raw -Encoding utf8 tests/workspace_integration.py | docker compose exec -T app python -
Get-Content -Raw -Encoding utf8 tests/project_context_integration.py | docker compose exec -T app python -
```

With the default model available and the browser image built, run the live planner check. It uses fictional workspace items, requests a schedule and a goal breakdown, then verifies that discarding both proposals causes no workspace writes.

```powershell
Get-Content -Raw -Encoding utf8 tests/planner_live.cjs | docker run --rm -i --network "container:$(docker compose ps -q app)" aether-companion-browser node -
```

With both local models provisioned, run the live library check from PowerShell. It creates a disposable snapshot, indexes it, verifies a cited answer and checks that removal clears the stored passages and embeddings.

```powershell
Get-Content -Raw -Encoding utf8 tests/library_integration.py | docker compose exec -T app python -
```

After provisioning the coding model, check automatic coding and a switch back to the default model in Balanced or Performance mode.

```powershell
Get-Content -Raw -Encoding utf8 tests/routing_live.py | docker compose exec -T app python -
```

For a live research check, build the browser image as above. The test creates two temporary snapshots, reviews the generated plan by substituting unique test terms, checks both source citations and removes the snapshots.

```powershell
Get-Content -Raw -Encoding utf8 tests/research_live.cjs | docker run --rm -i --network "container:$(docker compose ps -q app)" aether-companion-browser node -
```

For a reproducible [issue report](https://github.com/Mehdi-Lahouir/AETHER-Companion/issues), include your OS, Docker and Compose versions, model tag, CPU or GPU mode, expected behavior and steps to reproduce. Remove personal data, prompts and credentials from logs. Keep security-sensitive details out of public issues.
