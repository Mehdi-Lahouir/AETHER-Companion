# AETHER Companion

**A local AI assistant for documents, projects, and everyday decisions.** Search files by describing what you remember, compare answers against the original passages, and turn a decision into a project plan.

AETHER runs in Docker with Ollama and PostgreSQL. You can start on a CPU without a cloud account or an API key. NVIDIA acceleration is optional.

[Quick start](#quick-start) · [Try the demo](#compare-two-repair-quotes) · [User guide](docs/user-guide.md) · [Privacy](#privacy-and-file-access) · [Development](#development)

> [!IMPORTANT]
> **Early preview for one trusted user.** The [local password](SECURITY.md#optional-local-password) is off by default. Keep AETHER on your own computer and avoid public tunnels. AETHER saves completed chats by default. Choose **Temporary chat** before your first message to skip history and memory for that conversation.

![AETHER chat in dark mode with the conversation sidebar, local model selector, and resource monitor](docs/companion.png)

## Quick start

You’ll need Git and Docker Desktop running Linux containers, or Docker Engine with a recent Compose v2 plugin. The first build and model download require internet access and several gigabytes of free disk space. The default `qwen3:4b` model accounts for about 2.5 GB.

```sh
git clone https://github.com/Mehdi-Lahouir/AETHER-Companion.git
cd AETHER-Companion
docker compose build
docker compose run --rm provision
docker compose up -d --wait
```

Open **[AETHER at 127.0.0.1:5781](http://127.0.0.1:5781)** and look for the **Local** indicator. The first response can take longer while Ollama loads the model.

| Task | Command |
| --- | --- |
| Check service health | `docker compose ps` |
| Stop and keep saved data and models | `docker compose down` |
| Start again | `docker compose up -d --wait` |

If the model is missing or generation pauses, start with the [troubleshooting guide](docs/operations.md#troubleshooting). For an existing conversation-only installation, follow the [database upgrade steps](docs/operations.md#upgrade-from-the-conversation-only-build).

<details>
<summary>Optional setup for semantic search, coding, and NVIDIA GPUs</summary>

Text search and the demo below work with the default setup. For search by meaning, add `bge-m3` (about 1.2 GB). For a dedicated coding model, add `qwen2.5-coder:3b`. Run only the provisioning lines you need.

```sh
docker compose stop ollama
docker compose run --rm -e MODEL=bge-m3 provision
docker compose run --rm -e MODEL=qwen2.5-coder:3b provision
docker compose up -d --wait
```

Ollama loads one model at a time. Switching models can delay a response. See [model routing](docs/user-guide.md#chat-routing), [NVIDIA setup](docs/operations.md#nvidia-acceleration), and [resource settings](docs/operations.md#resource-settings).

</details>

## Compare two repair quotes

Try this with the [two fictional quotes](docs/samples/repair/) included in the repository. You can leave your personal folders disconnected.

1. Type **Find the two bike repair quotes** or **Retrouve les devis de réparation du vélo**. Check for **Outside chat** before pressing Enter.
2. Select **Choose files** and pick both text files in `docs/samples/repair/`.
3. Choose **Ask documents** as the search method. Ask *How much does each shop charge for bike repairs, and what does each quote include?*
4. Expand the citations and compare the highlighted text with the original quotes. Choose **Clear selection** when you finish.

[Harbor Cycle Works](docs/samples/repair/harbor-quote.txt) quotes **€75** and bills parts separately. [Riverside Bikes](docs/samples/repair/riverside-quote.txt) quotes **€89** including new brake pads. Both include a brake adjustment. Neither quote gives a separate price for the pads, so the €14 difference alone cannot establish their cost.

## Everyday workflows

| Goal | Start here | What happens |
| --- | --- | --- |
| Find a document | `/find bike invoice` | Search selected PDF, DOCX, Markdown, TXT, and CSV files by name or content. |
| Review a folder | `/report` | See the largest selected files, reasons for skipped items, and possible duplicates based on name and size. |
| Compare saved documents | `/research Compare the delivery dates` | Review a proposed search plan and check citations from saved library snapshots. |
| Review open work | `/briefing` or `/today` | See deadlines, overdue tasks, and suggested priorities even when the model is offline. |
| Plan a project | `/planner` | Draft a schedule or break a goal into tasks. Review the proposal before saving. |
| Discuss a decision | **+ Project** | Preview the project notes, tasks, and document passage you want to share with the local model. |
| Set a preference | **Memory** | Review suggested notes, edit saved preferences, or set an expiry. The default policy requires approval. |

The composer shows **Outside chat** for recognized local requests. Other messages follow your chat settings. Use `/chat` to discuss a command without opening its tool. See the [user guide](docs/user-guide.md) for examples and limits.

## Privacy and file access

Open **Data & privacy** in the sidebar or under **System status** to check your chat mode, clear the current selection, and manage saved data. Anyone with local API access can read or change saved records. Live database volumes and downloaded JSON files have no application-level encryption.

| Feature | Access and retention |
| --- | --- |
| [File finder](docs/file-search.md) | The browser can read only the files you select. Closing the finder keeps the selection in the tab. Clear it or reload to release it. Semantic search and document questions send excerpts to local models. |
| [Document library](docs/file-search.md#document-library) | Saving a snapshot stores its name, extracted text, and optional embeddings in PostgreSQL. Remove snapshots separately. Changes to originals do not sync. |
| [Chat and memory](docs/memory.md) | Temporary chat skips history, memory recall, and capture. Workspace edits and explicit document saves still persist. |
| [File organizer](docs/organizer.md) | Off by default. Enabling it gives a separate service write access to one mounted folder. Review exact paths before approving moves or renames. Disconnecting the browser leaves the Docker mount in place. |

The finder can preview an organization plan without changing files. For approved changes, the organizer records receipts and supports reviewed undo. If a batch stops partway through, earlier moves remain in place. See [undo and recovery](docs/organizer.md#undo-and-recovery) and the [security guide](SECURITY.md).

## Encrypted backups

Before an upgrade, finish edits and pause file operations. With the default project running, choose a fresh filename and enter a passphrase when prompted.

```sh
docker compose -f compose.yaml -f compose.backup.yaml run --build --rm backup create personal-01.aetherbak
docker compose -f compose.yaml -f compose.backup.yaml run --rm backup verify personal-01.aetherbak
```

Keep the passphrase separate from the archive. Backups cover saved app data and the organizer journal, up to **128 MiB of serialized data**. Back up original files, browser settings, model downloads, and environment configuration separately.

Verification checks the archive. To test recovery, [restore into a fresh Docker project](docs/backup.md#restore-to-a-new-project) and inspect the restored records. **Data & privacy** shows the last recorded successful import into that database.

## Development

The Angular interface and FastAPI backend share the app container. PostgreSQL with pgvector stores saved data. A Rust service checks CPU and available memory before local inference. Builds, models, and tests run in Docker.

```sh
docker compose config --quiet
docker compose build governor
docker build --target checks .
```

| Reference | Contents |
| --- | --- |
| [Operations guide](docs/operations.md) | Upgrades, configuration, troubleshooting, browser tests, and live integration checks |
| [Architecture decisions](docs/architecture/decisions.md) · [API contract](docs/contract.md) | Service boundaries, storage, and streaming behavior |
| [Performance](docs/performance.md) · [Library evaluation](docs/library-evaluation.md) | Hardware measurements, retrieval tests, and known limitations |
| [Automated checks](.github/workflows/checks.yml) | Build, recovery, database, and browser checks run in CI |

For [bug reports](https://github.com/Mehdi-Lahouir/AETHER-Companion/issues), include reproduction steps, expected behavior, OS, Docker and Compose versions, and model tag. Remove personal data and credentials. Follow [SECURITY.md](SECURITY.md) for security concerns.

## Roadmap

Current priorities include testing recovery on a second machine, evaluating document comparisons across larger libraries, and checking whether first-time users can tell which files AETHER can still access. The [project plan](docs/plan.md) describes the milestones and acceptance criteria.

## License

The project license is pending. Dependencies, fonts, and model weights have separate terms. Review those terms before redistribution.
