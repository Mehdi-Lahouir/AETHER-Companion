# Using AETHER Companion

[Quick start](../README.md#quick-start) · [Workspace](#personal-workspace) · [File shortcuts](#file-shortcuts-in-chat) · [Chat](#conversation-modes) · [Memory](#memory-across-chats) · [Privacy](#privacy)

Press **Enter** to send, **Shift+Enter** for a new line or **Alt+N** for a new chat. Use the sun or moon icon to switch themes.

## Personal workspace

Open **Workspace → New project** or type `/workspace`. Add a title and optional description, then select **New item** to create a task, goal or milestone. Set priority, status and an optional due date. Use the circle beside an item to complete it or reopen it. The progress bar counts all three item types equally.

Type `/today` or *What should I work on today?* to see open items across projects. Overdue items appear first, followed by those due today, future deadlines and undated work. Within each group, higher priority comes first, then earlier dates. The browser uses its local calendar. Refresh after midnight or to see changes from another tab.

Open **Journal** and select a project to capture notes, ideas and decisions. For each decision, record the options considered, the chosen option and the rationale. Journal entries appear newest first and do not affect progress or the Today list.

Edit a project, item or journal entry to find its delete button. Confirming project deletion removes every item and journal entry in that project. The workspace shares the local database with other users of this app. Temporary chat does not disable workspace saves.

## Project review

Open **Workspace** to see how many items need attention. Select **Review** or type `/review` or *What needs my attention?* to see a suggested starting point and the reason it came first. Filter by project to focus on one area.

The review lists overdue work, items due today, deadlines in the next seven calendar days and open goals unchanged for at least 14 days. Higher priority wins within each group. A goal with a deadline and an inactivity flag appears once with both reasons. Completed items stay out of the review.

The browser builds the review locally when you open the workspace. Use **Refresh** after midnight or after edits in another tab. There are no background alerts, model calls or automatic edits. For existing goals, inactivity tracking begins when the database upgrade runs. Saving the goal resets its timer.

## Daily briefing

Open **Workspace → Daily briefing**, type `/briefing` or ask *Show me my daily briefing*. The briefing counts open work across projects, groups deadlines and goals, and suggests where to start. Select **Open project review** for the full list. The briefing works with Ollama offline.

To opt in, check **Daily reminder**, choose a local time and select **Save reminder**. A banner appears inside AETHER at that time or when you next open the app later that day. Choose **Snooze 1 hour** or **Dismiss today**. Opening a due briefing clears the banner once the workspace loads successfully. Uncheck the setting and save to turn it off.

Reminders use the browser clock. A sleeping device or paused tab can delay the banner. AETHER sends no desktop alerts and does not replay missed days.

## Chat with a project

1. Select **+ Project** above the message box and choose a workspace project. Only its title is included by default.
2. Choose a description, up to six work items, up to three journal entries and one numbered passage from a saved library snapshot.
3. Select **Preview context** to read the exact project data the local model will receive. Select **Link project**, then ask a question such as *Which open task should I tackle first given our last decision?*

Select the project name above the message box to review, change or unlink it. After a project edit, review the updated selection before asking another question. Search chats by project name to resume work. Start a new chat for a clean conversation.

## AI planner

Open **Workspace → AI planner** or type `/planner` or *Plan my day*. Pick a project. No model request is made until you select **Generate plan**.

- **Daily schedule** lets you select up to eight open items, a start time and 15–480 minutes. The local model suggests a next action and duration for each item. AETHER puts overdue work first and fits the blocks into your budget. Review or edit the blocks, then save them as a journal note or discard the plan. Saving leaves existing deadlines and statuses unchanged.
- **Break down a goal** proposes up to five tasks for one open goal. Edit the titles, priorities and dates or remove suggestions before selecting **Approve tasks**. The project keeps the original goal open. Tasks are independent after creation.

The planner uses your browser's local date and a time window you choose. It does not read a calendar, set alarms or start work automatically. Closing the planner discards an unsaved proposal. The regular Today view and manual editing still work without the model.

## File shortcuts in chat

Select the folder icon beside the thinking mode for examples. AETHER recognizes a small set of English and French phrases and slash commands in the message box. Look for **Outside chat** before pressing Enter. If the label is absent, the message follows the ordinary chat and memory settings. Choose **Use chat** or prefix the message with `/chat` to discuss a command instead.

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

## Find files

Open **Find files → Try sample files** for a demo. You can also type `/find my solar panel notes` in the composer. This opens a search in the current tab without sending a chat message. Choose a folder or individual documents and review the selection before searching.

Try `/find bike invoice` to locate a French document mentioning a *facture* for a *vélo*. The finder recognizes a [small set of English and French equivalents](file-search.md#temporary-finder-coverage) without loading a model. Previews favor nearby matches so you can check the details before asking a question.

| Method | Where the search runs |
| --- | --- |
| File names | Browser only, using names and relative paths |
| Names + contents | Browser only, including text from PDF, DOCX, Markdown, TXT and CSV |
| Meaning + text | Local BGE-M3 compares the query with up to 12 file names and excerpts |
| Ask documents | The local chat model answers from up to four passages. Expand a citation to see the quoted text highlighted in context. |

Try **Find files → Try sample files**, choose **Ask documents** in the search menu and ask *How many days is the Coastal trail?* The answer should cite `weekend.csv`. The app checks each quote against the passage. Review the highlighted text to judge whether it supports the answer.

Filter by format or modification date. **Organize preview** groups the selection by type or year, flags conflicting names and exports a JSON plan. It never moves, renames or deletes files. **Clear selection** or reload to release the selection. See [search limits and privacy](file-search.md).

## Document library

When two similarly worded passages give different prices, dates or weights, look for **Possible conflict**. Open both citations to check their context. The same [comparison checks](file-search.md#possible-conflicts) apply to temporary files and research.

For example, AETHER can compare “Cedar delivery costs 185 euros” with “La livraison Cedar coûte 125 euros” and show both original passages. It recognizes selected English and French phrases for delivery prices, package weights and policy revision dates.

The library stores up to 100 snapshots. AETHER prepares searchable terms when saving each passage. Existing snapshots are updated automatically on first startup after the upgrade. See the [full-library benchmark](library-evaluation.md#at-the-100-snapshot-limit) for measurements and limitations.

Open **Find files → Document library → Add document**. Review the extracted text, optionally enable local embeddings, then choose **Save snapshot**. Search saved passages after a reload or choose **Ask library** for answers with expandable citations. Search all saved documents or select one by name.

Try `/library bike invoice` to find a saved *facture du vélo*. Search gives different snapshots a chance to appear in the four results. For a comparison, use `/research Compare Cedar and Elm delivery costs` with your own project names. If a generated answer includes a number missing from its quote, AETHER displays the source excerpt instead. See the [library evaluation](library-evaluation.md).

Snapshots are shared with everyone using the local app. They persist in PostgreSQL until removed, including when you use Temporary chat. The library never watches the original file. See [storage, limits and removal](file-search.md#document-library).

## Research across documents

For a question with several parts, choose **Plan research** in the document library or type `/research Compare the Orion and Vega delivery dates`. The local model suggests up to three search phrases. Edit them and select **Run research**. Each search runs in order, and AETHER shows the number of matches and time spent on each step. Expand a citation to verify the quoted passage.

Research uses saved library text only. It cannot browse the web, move files or write memories. For a single question, **Ask library** skips planning. See [research limits and privacy](file-search.md#research-plans).

## Organize files

**Off by default.** The [optional organizer](organizer.md) can rename a document or move it into a subfolder. Connect one dedicated folder in Docker and enter a local code. Review the exact paths before approving each change. Open **Recent activity** to preview an undo. The composer can prepare a request. Review and approve it yourself in the organizer.

For several files, choose **Organize multiple files** after connecting. Select 2–20 documents, group by format or modification year, and edit the destination folders. Review every path before approval. A failure stops the batch and leaves earlier moves in place. Use **Recent activity → Preview batch undo** to review restoring completed moves.

Open **Batch receipts** to find earlier moves and restores beyond Recent activity. Each receipt lists the recorded paths and their status. A receipt can start a fresh undo preview. Restoring files still requires approval.

If a move was interrupted, open **Unconfirmed moves → Review recovery**. Verify the file yourself before confirming the journal update. Recovery never moves files. See [when recovery is blocked](organizer.md#review-an-interrupted-operation).

## Conversation modes

Use the selector beside the send button to change how AETHER answers the next message.

| Mode | Try asking |
| --- | --- |
| Think | Why did my estimate miss the deadline? |
| Challenge | What could invalidate my assumption that customers will pay monthly? |
| Decide | Compare these two apartments against my budget and commute. |
| Plan | Turn this weekend project into three milestones. |
| Create | Draft three opening lines for a short story. |

The modes guide the selected model through instructions. AETHER can use up to five recent exchanges from the open conversation. History and long-term memory have separate controls.

## Chat routing

Open **AETHER · auto** at the top of the page to choose a routing preference for this tab. The thinking mode controls the answer style. Routing chooses which local model generates the reply. Each new reply shows the role, model tag and reason for the choice. This information disappears on reload.

| Preference | Behavior |
| --- | --- |
| Automatic | Recognizes common coding requests and explicit requests for deeper analysis in the latest user message. Other turns use the default model. |
| Default model | Always uses `MODEL`, including for programming questions. |
| Coding | Requests `CODING_MODEL` with coding-specific instructions. Generated code is displayed as text. |
| Advanced reasoning | Requests `REASONING_MODEL` with instructions to check assumptions and edge cases. |

Routing uses rules, so short follow-ups can switch back to the default model. Choose **Coding** to keep a programming session on the coding model. Saved memories and earlier replies cannot select a model. Library research uses the default model independently of this menu.

For optional coding support, stop Ollama before provisioning the model into its shared volume. The app checks installed tags before each specialist request.

```sh
docker compose stop ollama
docker compose run --rm -e MODEL=qwen2.5-coder:3b provision
docker compose up -d --wait
```

In `.env`, set `CODING_MODEL=` to disable the coding model. Advanced reasoning is off until you provision a compatible model and set `REASONING_MODEL` to its exact installed tag. Apply configuration changes with `docker compose up -d --wait`. Larger models such as Qwen3 8B have not been verified under the default 5 GiB Ollama cap.

Eco uses only the default chat model. Coding needs at least 512 MiB above the governor's free-memory minimum. Advanced reasoning requires Performance mode and 2,048 MiB above that minimum. These thresholds use free system memory. Available VRAM can still limit model loading. A missing or ineligible specialist uses the default with the same role instructions. A governor refusal still blocks generation. A model failure during generation stops the turn without retrying.

## Memory across chats

Open **Memory** in the sidebar. Add a note yourself or try “I prefer short answers” in a saved conversation, wait for the reply, then review the suggestion. In a new conversation, open **Saved notes supplied** above a reply to see which notes the model received. This indicator only appears when notes were included.

| Capture policy | What happens after a completed, saved turn |
| --- | --- |
| Strict (default) | Recognized statements wait for your approval. |
| Balanced | Five predefined answer styles can be saved automatically. Other recognized statements and conflicting styles wait for review. |
| Manual | Add notes yourself in the panel. No new suggestions are made. |

All three policies can recall approved notes. **Temporary chat** skips both recall and capture. Changing policy leaves existing memories intact. Review, edit, pin, set an expiry, export or remove notes in the panel. Deleting a source chat removes its linked memories. Removing a memory does not rewrite previous conversations.

Try “Je préfère les réponses courtes”, “J’ai terminé le rapport” or “My workflow is to review drafts”. French suggestions always require approval. AETHER recognizes a short list of equivalent English and French answer styles and flags conflicting length or layout preferences. Repetition never approves a pending note. See [memory behavior and limits](memory.md).

## Privacy

**Data & privacy → Recovery on this installation** shows the last successful import into the current database, when recorded. [Check the restored data](backup.md#inspect-the-restored-app-and-switch-back) before relying on it.

Open **Data & privacy** in the sidebar or under **System status** to check password protection and chat mode, clear the finder selection and manage saved data. The panel shows counts without listing filenames. It also explains which copies remain after deletion.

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

> **Use on a trusted, single-user computer.** The [local password](../SECURITY.md#optional-local-password) is optional and disabled by default. Keep the port private and avoid public tunnels. Check answers before relying on them.

See [Security and privacy](../SECURITY.md) for the trust boundaries, browser safeguards and private reporting guidance. The organizer clears its browser session after five minutes idle. Choose **Disconnect session** to clear it immediately. Removing Docker folder access is a [separate step](organizer.md#access-and-disconnection).
