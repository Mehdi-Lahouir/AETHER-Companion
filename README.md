<div align="center">

# AETHER Companion

**Your mind’s second perspective. Your data stays yours.**

A local AI chat app for thinking through decisions, writing and coding.<br>
Runs in Docker on your computer, with optional NVIDIA acceleration.

[Quick start](#quick-start) · [Privacy](#privacy) · [Performance](#performance) · [Development](#development) · [Roadmap](#roadmap)

</div>

![AETHER Companion in dark mode with local Qwen3 chat, a conversation sidebar and live resource readings](docs/companion.png)

**Early preview** · Chat works today without a cloud account or AI API key. Completed chats now save locally by default. **Select Temporary chat before sending your first message** to keep a conversation out of saved history.

## What you can do

The [two fictional repair quotes](docs/samples/repair/) are ready to use in the read-only finder.

**Try a document comparison.** Type *Find the two bike repair quotes* or *Retrouve les devis de réparation du vélo*. Check for **Outside chat**, choose two sample documents, and search. Use **Ask documents** to compare the totals and expand each citation. If the documents give no reason for a price difference, treat it as unknown. Use **Open organizer separately** only for an original you can identify in the [connected folder](docs/organizer.md). Check both paths before approving. The finder never grants permission to move files.

- **Think through a choice.** Ask for trade-offs, challenge assumptions or turn a goal into a plan. The four prompt shortcuts are editable before sending.
- **Work across conversations.** Search saved titles and messages, rename or delete chats, export a conversation as JSON and regenerate the latest reply. Markdown and syntax highlighting are built in.
- **See what your computer is doing.** Open the routing menu or status indicator to check CPU, free memory, model placement and queue activity.
- **Choose a resource budget.** The Rust Resource Governor checks capacity before generation. One request runs at a time and one more can wait up to 90 seconds.
- **Find a document.** Choose files in the browser, search their contents and preview an organization plan without changing the originals.
- **Plan the day.** Track projects, goals, milestones and tasks in a local workspace that works when the model is offline.

### Personal workspace

Open **Workspace → New project** or type `/workspace`. Add a title and optional description, then select **New item** to create a task, goal or milestone. Set priority, status and an optional due date. Use the circle beside an item to complete it or reopen it. The progress bar counts all three item types equally.

Type `/today` or *What should I work on today?* to see open items across projects. Overdue items appear first, followed by those due today, future deadlines and undated work. Within each group, higher priority comes first, then earlier dates. The browser uses its local calendar. Refresh after midnight or to see changes from another tab.

Open **Journal** and select a project to capture notes, ideas and decisions. For each decision, record the options considered, the chosen option and the rationale. Journal entries appear newest first and do not affect progress or the Today list.

Edit a project, item or journal entry to find its delete button. Confirming project deletion removes every item and journal entry in that project. The workspace shares the local database with other users of this app. Temporary chat does not disable workspace saves.

### Project review

Open **Workspace** to see how many items need attention. Select **Review** or type `/review` or *What needs my attention?* to see a suggested starting point and the reason it came first. Filter by project to focus on one area.

The review lists overdue work, items due today, deadlines in the next seven calendar days and open goals unchanged for at least 14 days. Higher priority wins within each group. A goal with a deadline and an inactivity flag appears once with both reasons. Completed items stay out of the review.

The browser builds the review locally when you open the workspace. Use **Refresh** after midnight or after edits in another tab. There are no background alerts, model calls or automatic edits. For existing goals, inactivity tracking begins when the database upgrade runs. Saving the goal resets its timer.

### Daily briefing

Open **Workspace → Daily briefing**, type `/briefing` or ask *Show me my daily briefing*. The briefing counts open work across projects, groups deadlines and goals, and suggests where to start. Select **Open project review** for the full list. The briefing works with Ollama offline.

To opt in, check **Daily reminder**, choose a local time and select **Save reminder**. A banner appears inside AETHER at that time or when you next open the app later that day. Choose **Snooze 1 hour** or **Dismiss today**. Opening a due briefing clears the banner once the workspace loads successfully. Uncheck the setting and save to turn it off.

Reminders use the browser clock. A sleeping device or paused tab can delay the banner. AETHER sends no desktop alerts and does not replay missed days.

### Chat with a project

1. Select **+ Project** above the message box and choose a workspace project. Only its title is included by default.
2. Choose a description, up to six work items, up to three journal entries and one numbered passage from a saved library snapshot.
3. Select **Preview context** to read the exact project data the local model will receive. Select **Link project**, then ask a question such as *Which open task should I tackle first given our last decision?*

Select the project name above the message box to review, change or unlink it. After a project edit, review the updated selection before asking another question. Search chats by project name to resume work. Start a new chat for a clean conversation.

### AI planner

Open **Workspace → AI planner** or type `/planner` or *Plan my day*. Pick a project. No model request is made until you select **Generate plan**.

- **Daily schedule** lets you select up to eight open items, a start time and 15–480 minutes. The local model suggests a next action and duration for each item. AETHER puts overdue work first and fits the blocks into your budget. Review or edit the blocks, then save them as a journal note or discard the plan. Saving leaves existing deadlines and statuses unchanged.
- **Break down a goal** proposes up to five tasks for one open goal. Edit the titles, priorities and dates or remove suggestions before selecting **Approve tasks**. The project keeps the original goal open. Tasks are independent after creation.

The planner uses your browser's local date and a time window you choose. It does not read a calendar, set alarms or start work automatically. Closing the planner discards an unsaved proposal. The regular Today view and manual editing still work without the model.

### File shortcuts in chat

Select the folder icon beside the thinking mode for examples. AETHER recognizes a small set of English phrases and slash commands in the message box. Look for **Outside chat** before pressing Enter. If the label is absent, the message follows the ordinary chat and memory settings. Choose **Use chat** or prefix the message with `/chat` to discuss a command instead.

| Try typing | Shortcut | Result |
| --- | --- | --- |
| Find my documents about solar panels | `/find solar panels` | Search the current selection in this tab or open the picker |
| Show me duplicate files in Downloads | `/report` | Compare selected names and sizes locally. Naming a folder prompts for a new selection |
| Search my library for receipts | `/library receipts` | Search saved text across the library |
| Ask my library when the contract expires | `/ask When does the contract expire?` | Answer from saved passages with citations |
| Research my library: Compare Orion and Vega deadlines | `/research Compare Orion and Vega deadlines` | Review a short search plan before gathering evidence |
| Organize my files by year | `/organize by year` | Preview grouping without changing any files |
| Move report.pdf to Work | `/move report.pdf to Work` | Prepare a move for review |
| Rename draft.txt to notes.txt | `/rename draft.txt to notes.txt` | Prepare a rename for review |

Recognized requests open the relevant panel and stay out of chat history. Only your submitted draft can open a tool. Model replies, document text and regenerated answers cannot issue commands. **Ask library** sends the question and matching passages to the local answer model. File changes always require separate approval.

### Find files

Open **Find files → Try sample files** for a demo. You can also type `/find my solar panel notes` in the composer. This opens a search in the current tab without sending a chat message. Choose a folder or individual documents and review the selection before searching.

Try `/find bike invoice` to locate a French document mentioning a *facture* for a *vélo*. The finder recognizes a [small set of English and French equivalents](docs/file-search.md#temporary-finder-coverage) without loading a model. Previews favor nearby matches so you can check the details before asking a question.

| Method | Where the search runs |
| --- | --- |
| File names | Browser only, using names and relative paths |
| Names + contents | Browser only, including text from PDF, DOCX, Markdown, TXT and CSV |
| Meaning + text | Local BGE-M3 compares the query with up to 12 file names and excerpts |
| Ask documents | The local chat model answers from up to four passages. Expand a citation to see the quoted text highlighted in context. |

Try **Find files → Try sample files**, choose **Ask documents** in the search menu and ask *How many days is the Coastal trail?* The answer should cite `weekend.csv`. The app checks each quote against the passage. Review the highlighted text to judge whether it supports the answer.

Filter by format or modification date. **Organize preview** groups the selection by type or year, flags conflicting names and exports a JSON plan. It never moves, renames or deletes files. **Clear selection** or reload to release the selection. See [search limits and privacy](docs/file-search.md).

### Document library

When two similarly worded passages give different prices, dates or weights, look for **Possible conflict**. Open both citations to check their context. The same [comparison checks](docs/file-search.md#possible-conflicts) apply to temporary files and research.

For example, AETHER can compare “Cedar delivery costs 185 euros” with “La livraison Cedar coûte 125 euros” and show both original passages. It recognizes selected English and French phrases for delivery prices, package weights and policy revision dates.

The library stores up to 100 snapshots. AETHER prepares searchable terms when saving each passage. Existing snapshots are updated automatically on first startup after the upgrade. See the [full-library benchmark](docs/library-evaluation.md#at-the-100-snapshot-limit) for measurements and limitations.

Open **Find files → Document library → Add document**. Review the extracted text, optionally enable local embeddings, then choose **Save snapshot**. Search saved passages after a reload or choose **Ask library** for answers with expandable citations. Search all saved documents or select one by name.

Try `/library bike invoice` to find a saved *facture du vélo*. Search gives different snapshots a chance to appear in the four results. For a comparison, use `/research Compare Cedar and Elm delivery costs` with your own project names. If a generated answer includes a number missing from its quote, AETHER displays the source excerpt instead. See the [library evaluation](docs/library-evaluation.md).

Snapshots are shared with everyone using the local app. They persist in PostgreSQL until removed, including when you use Temporary chat. The library never watches the original file. See [storage, limits and removal](docs/file-search.md#document-library).

### Research across documents

For a question with several parts, choose **Plan research** in the document library or type `/research Compare the Orion and Vega delivery dates`. The local model suggests up to three search phrases. Edit them and select **Run research**. Each search runs in order, and AETHER shows the number of matches and time spent on each step. Expand a citation to verify the quoted passage.

Research uses saved library text only. It cannot browse the web, move files or write memories. For a single question, **Ask library** skips planning. See [research limits and privacy](docs/file-search.md#research-plans).

### Organize files

**Off by default.** The [optional organizer](docs/organizer.md) can rename a document or move it into a subfolder. Connect one dedicated folder in Docker and enter a local code. Review the exact paths before approving each change. Open **Recent activity** to preview an undo. The composer can prepare a request. Only the organizer can approve and apply it.

For several files, choose **Organize multiple files** after connecting. Select 2–20 documents, group by format or modification year, and edit the destination folders. Review every path before approval. A failure stops the batch and leaves earlier moves in place. Use **Recent activity → Preview batch undo** to review restoring completed moves.

Open **Batch receipts** to find earlier moves and restores beyond Recent activity. Each receipt lists the recorded paths and their status. A receipt can start a fresh undo preview. Restoring files still requires approval.

If a move was interrupted, open **Unconfirmed moves → Review recovery**. Verify the file yourself before confirming the journal update. Recovery never moves files. See [when recovery is blocked](docs/organizer.md#review-an-interrupted-operation).

### Conversation modes

Use the selector beside the send button to change how AETHER answers the next message.

| Mode | Try asking |
| --- | --- |
| Think | Why did my estimate miss the deadline? |
| Challenge | What could invalidate my assumption that customers will pay monthly? |
| Decide | Compare these two apartments against my budget and commute. |
| Plan | Turn this weekend project into three milestones. |
| Create | Draft three opening lines for a short story. |

The modes guide the selected model through instructions. AETHER can use up to five recent exchanges from the open conversation. History and long-term memory have separate controls.

### Chat routing

Open **AETHER · auto** at the top of the page to choose a routing preference for this tab. The thinking mode controls the answer style. Routing chooses which local model generates the reply. Each new reply shows the role, model tag and reason for the choice. This information disappears on reload.

| Preference | Behavior |
| --- | --- |
| Automatic | Recognizes common coding requests and explicit requests for deeper analysis in the latest user message. Other turns use the default model. |
| Default model | Always uses `MODEL`, including for programming questions. |
| Coding | Requests `CODING_MODEL` with coding-specific instructions. Generated code is displayed as text. |
| Advanced reasoning | Requests `REASONING_MODEL` with instructions to check assumptions and edge cases. |

Routing uses rules, so short follow-ups can switch back to the default model. Choose **Coding** to keep a programming session on the coding model. Saved memories and earlier replies cannot select a model. Library research uses the default model independently of this menu.

For optional coding support, provision the model once in Docker. The app checks installed tags before each specialist request.

```sh
docker compose run --rm -e MODEL=qwen2.5-coder:3b provision
```

In `.env`, set `CODING_MODEL=` to disable the coding model. Advanced reasoning is off until you provision a compatible model and set `REASONING_MODEL` to its exact installed tag. Apply configuration changes with `docker compose up -d --wait`. Larger models such as Qwen3 8B have not been verified under the default 5 GiB Ollama cap.

Eco uses only the default chat model. Coding needs at least 512 MiB above the governor's free-memory minimum. Advanced reasoning requires Performance mode and 2,048 MiB above that minimum. These thresholds use free system memory. Available VRAM can still limit model loading. A missing or ineligible specialist uses the default with the same role instructions. A governor refusal still blocks generation. A model failure during generation stops the turn without retrying.

### Memory across chats

Open **Memory** in the sidebar. Add a note yourself or try “I prefer short answers” in a saved conversation, wait for the reply, then review the suggestion. In a new conversation, open **Saved notes supplied** above a reply to see which notes the model received. This indicator only appears when notes were included.

| Capture policy | What happens after a completed, saved turn |
| --- | --- |
| Strict (default) | Recognized statements wait for your approval. |
| Balanced | Five predefined answer styles can be saved automatically. Other recognized statements and conflicting styles wait for review. |
| Manual | Add notes yourself in the panel. No new suggestions are made. |

All three policies can recall approved notes. **Temporary chat** skips both recall and capture. Changing policy leaves existing memories intact. Review, edit, pin, set an expiry, export or remove notes in the panel. Deleting a source chat removes its linked memories. Removing a memory does not rewrite previous conversations.

Try “Je préfère les réponses courtes”, “J’ai terminé le rapport” or “My workflow is to review drafts”. French suggestions always require approval. AETHER recognizes a short list of equivalent English and French answer styles and flags conflicting length or layout preferences. Repetition never approves a pending note. See [memory behavior and limits](docs/memory.md).

## Quick start

Use Docker Desktop with Linux containers or a compatible Docker Engine with a recent Compose v2 plugin. Git is needed to clone the repository. The frontend, backend, Rust compiler, model runtime and tests run in containers.

The first setup needs internet access and several gigabytes of free disk space for images, build layers and model weights. The default `qwen3:4b` download is about 2.5 GB. Optional `bge-m3` embeddings add about 1.2 GB. CPU mode works without an NVIDIA GPU. See the [tested hardware](docs/performance.md) for a reference configuration.

```sh
git clone https://github.com/Mehdi-Lahouir/AETHER-Companion.git
cd AETHER-Companion
docker compose build
docker compose run --rm provision
docker compose run --rm -e MODEL=bge-m3 provision
docker compose up -d --wait
```

Open **[AETHER Companion](http://127.0.0.1:5781)**. Look for the green **Local** indicator, then try a prompt.

> I have two hours a week to learn a new skill. Ask me three questions before suggesting a plan.

Press **Enter** to send, **Shift+Enter** for a new line or **Alt+N** for a new chat. The model loads on the first request. Use the sun or moon icon to switch themes.

| Everyday task | Command |
| --- | --- |
| Start again after setup | `docker compose up -d --wait` |
| Check service health | `docker compose ps` |
| Check CPU or GPU placement during a reply | `docker compose exec ollama ollama ps` |
| Stop and keep downloaded models | `docker compose down` |

Skip the second provisioning command if you only want text matching. The two models share Ollama and load sequentially. Switching models can increase response latency.

### Upgrade from the conversation-only build

Older database volumes need a one-time extension setup. New installations create the extension automatically. No volume reset is required.

```sh
docker compose up -d --wait --build db
docker compose exec -T -u postgres db psql -d companion -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector"
docker compose stop ollama
docker compose run --rm -e MODEL=bge-m3 provision
docker compose up -d --wait --build
```

### NVIDIA acceleration

If Docker already has NVIDIA GPU access, use this command in place of the final startup command.

```sh
docker compose -f compose.yaml -f compose.gpu.yaml up -d --wait
```

For subsequent commands to use the same GPU configuration, add the appropriate line to the repository’s local `.env` file.

| Host | Setting |
| --- | --- |
| Windows | `COMPOSE_FILE=compose.yaml;compose.gpu.yaml` |
| Linux | `COMPOSE_FILE=compose.yaml:compose.gpu.yaml` |

The first GPU request can take a couple of minutes while CUDA compiles kernels. A named volume preserves the compilation cache across container recreation. To return to CPU mode, remove the GPU setting and run `docker compose up -d --wait`.

## Encrypted backups

Back up saved conversations, memories and versions, document snapshots, embeddings, projects, chat links and the optional organizer journal. The Docker maintenance tool runs without network access. It prompts for a passphrase in your terminal and writes an encrypted file under `backups/`.

With the default project running, finish any edits and pause file operations. Choose a new filename for each backup.

```sh
docker compose -f compose.yaml -f compose.backup.yaml run --build --rm backup create personal-01.aetherbak
docker compose -f compose.yaml -f compose.backup.yaml run --rm backup verify personal-01.aetherbak
```

Keep the passphrase separately. The current tool accepts up to 128 MiB of serialized data. Use the [size check and recovery guide](docs/backup.md) before switching installations. Original files, browser settings, model downloads and environment configuration need separate handling. Restore uses fresh Docker volumes under a separate project name.

## Privacy

**Data & privacy → Recovery on this installation** shows the last successful import into the current database, when recorded. [Check the restored data](docs/backup.md#inspect-the-restored-app-and-switch-back) before relying on it.

Open **Data & privacy** in the sidebar or under **System status** to check the current chat mode, clear the finder selection and manage saved data. The panel shows counts without listing filenames. It also explains which copies remain after deletion. Use this preview on a trusted computer. There is no user login.

| Data | Where it goes |
| --- | --- |
| Messages and drafts | The browser sends recent context to local Ollama. After a successful reply it saves the prompt, answer and mode together in PostgreSQL unless the chat is temporary. Drafts and temporary chats disappear on reload. |
| Memories | PostgreSQL holds suggestions, approved notes, edit history and local vectors. Memory exports contain personal text. Keep them private. |
| Project chats | Saved chats store source references. Temporary links stay in the tab. Linked turns skip memory recall and capture. Deleting the project or selected snapshot removes the link. Previous messages and exports may still quote sources. |
| Daily briefing | Reminders default to off. This browser stores the time, last handled date and optional snooze expiry in local storage, shared by tabs on the same origin. Clearing site data removes the setting. The banner contains no project details. Opening the briefing reads the workspace locally. |
| Workspace | PostgreSQL stores projects, work items and journal entries. Generating a plan sends the local model only the selected titles, types, priorities, statuses, deadlines, date and optional time budget. Project names, descriptions and journal entries stay out of planning. The planner does not save a chat or create memories. |
| Document library | Explicitly saved base names, timestamps, extracted passages and optional embeddings live in PostgreSQL. Remove snapshots separately from file selections, conversations and memories. |
| Model weights and CUDA cache | Project-specific Docker volumes survive a normal shutdown. |
| Personal files | The default stack mounts no personal folders. Semantic search sends bounded excerpts and file names to the local API. Ask documents sends the question and selected passages to local inference without saving them to chat or memory. The optional organizer has write access to one mounted folder and stores relative paths and file metadata in a separate Docker volume. |
| Network traffic | Setup downloads dependencies and model weights. Normal chat uses local inference. Fonts and scripts are bundled locally. There is no application telemetry. |

**History is shared by everyone who can use this local app.** PostgreSQL listens on a private Unix socket with no TCP port. Its database lives in the `history` Docker volume without application-level encryption. Anyone with sufficient Docker access can read it. Use the export button in a conversation to download a plain JSON copy. Deleting a conversation removes its database rows, but copies already open in other tabs and exported files can remain. Avoid `docker compose down -v` unless you intend to erase project volumes, including history and models.

Only the app publishes a host port, bound to `127.0.0.1:5781`. Ollama and the Governor run on an internal Docker network. The app has network connectivity. The interface disables embedded HTML, active links and external images in replies.

> **Use on a trusted, single-user computer.** The local API has no user authentication. Keep the port private and avoid public tunnels. Check answers before relying on them.

See [Security and privacy](SECURITY.md) for the trust boundaries, browser safeguards and private reporting guidance. The organizer clears its browser session after five minutes idle. Choose **Disconnect session** to clear it immediately. Removing Docker folder access is a [separate step](docs/organizer.md#access-and-disconnection).

## Performance

In a local Qwen3 4B test, the RTX 2060 generated tokens about **7.5× faster** than the CPU once the model was loaded.

| Processor | Warm generation | Mean time for 128 tokens |
| --- | ---: | ---: |
| Intel Core i7-9750H | 9.34 tokens/s | 13.94 s |
| NVIDIA GeForce RTX 2060, 6 GB | 69.88 tokens/s | 1.87 s |

These figures average two warm runs per processor using Q4_K_M weights, a 4,096-token context and a repeated prompt. They include generated reasoning tokens. Actual chat latency varies with the prompt, hardware and model load time. See [measurements and reproduction steps](docs/performance.md).

### Resource settings

Start from [`.env.example`](.env.example) if you do not already have a `.env` file. Set `RESOURCE_MODE` and run `docker compose up -d --wait` to apply changes.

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

The app container serves both the Angular bundle and the API. Start with the [architecture decisions](docs/architecture/decisions.md), [HTTP and streaming contract](docs/contract.md) or [milestone acceptance criteria](docs/plan.md).

Run the checks from the repository root with the app running. The browser suite uses simulated status and model responses with a real PostgreSQL database at desktop and mobile widths. It creates and removes uniquely named test chats, document snapshots and projects.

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

## Roadmap

Next steps include larger backup support, evaluating research coverage across larger libraries and expanding review scheduling options. File discovery remains read-only. The optional organizer requires a separate folder connection and approval.

## Licensing

The project license is pending. Dependencies, fonts and model weights have their own licensing terms. Check those terms before redistribution.
