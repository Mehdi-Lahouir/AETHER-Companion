# Architecture decisions

## 001 Modular monolith
FastAPI owns application policy and serves the compiled Angular app on one loopback port. Keep domain modules under apps/api until reuse warrants packages. No empty future services.

## 002 Process boundaries
Rust in native/resource-governor samples Linux metrics independently. Python reads its private HTTP status with a short timeout. Missing metrics block inference. No Docker socket, host mounts or privileged containers.

## 003 Model runtime
An async provider contract yields text. Ollama runs privately with one loaded model and one generation. Explicit provisioning is the only model download path. Stream errors terminate the response visibly.

## 004 Governor
Sample /proc in Docker Desktop's Linux VM. Require available memory above a configured floor and CPU below threshold before admission. This cannot guarantee host or GPU limits. One API worker accepts one request at a time.

## 005 Storage
PostgreSQL 16 stores conversations and ordered messages. SQLAlchemy opens a short transaction per history request. Alembic runs under a transaction advisory lock before API startup. Only the API and database share the socket volume. The database has no network interface beyond loopback and accepts peer-authenticated local connections. Both images must map UID 65534 to the unprivileged nobody account. The database administrator enables pgvector before the memory migration.

## 006 Privacy
Store completed turns locally by default. Temporary conversations and drafts stay in the tab. Only approved notes are eligible for cross-chat retrieval. Model generation does not write history. The browser requests persistence after the final stream event, so closing the page before that request completes can lose the latest turn. Use row locks and revision checks to prevent stale writes. Deletion cascades to messages and linked notes and does not guarantee forensic erasure.

## 007 Tools

The composer recognizes a limited set of local phrases before starting a chat turn. The browser routes only newly submitted drafts. Local requests bypass chat persistence, memory capture and regeneration. The organizer receives at most a proposed source, folder and name. The browser never derives an approval ticket or connection code from a message.
Treat model text as untrusted text. Chat has no action tools. The [optional organizer](../organizer.md) runs separately as an unprivileged process with one writable document mount. Only the API shares its internal network. The API forwards a fixed set of operations with a local code. A single worker serializes previews and approvals and keeps single-use tickets in memory. SQLite records intent before a no-replace rename. Interrupted operations require manual inspection. Never replay a pending operation automatically.

## 008 Library research

Use explicit opt-in for multi-step questions. The browser coordinates a fixed sequence of planning, review, text retrieval and cited answering. The planner and answer model have no tools. Only the browser issues library search requests using reviewed strings. The planner cannot select a route, delegate another task or change the search scope.

Each run permits one plan generation (192 output tokens), at most three serial searches and one answer generation (768 output tokens). Both model calls use the existing governor and generation lock. The browser allows 220 seconds for planning and 250 seconds for execution, excluding human review. There are no automatic retries or recursive calls. Run details stay in the current panel.

## 009 Chat routing

Select one role and one model per chat turn after admission and memory recall. Base the choice on the latest user text, thinking mode, explicit preference and resource policy. Only server configuration supplies model tags. Check a specialist's installed tag before generation. Preserve the role instructions on fallback and report the decision in the stream. Never retry a partially streamed reply on another model.

Automatic routing uses a small English and French phrase list. The coding role takes precedence when a prompt matches both specializations. The manual preference applies to the browser tab and can also change the model used for regeneration. No role grants execution privileges. The existing single inference slot, governor checks, timeout and generation budget apply to every chat model.

## 010 Personal workspace

Projects, work items and journal entries use the local PostgreSQL connection independently of model status. A project and its children share one revision. Every mutation checks that revision inside the write transaction, including deletion of child records. Foreign keys scope child records and cascade project deletion. Journal entries are separate from work items so notes and decisions never affect progress.

The browser compares date-only deadlines with its local calendar day. Today opens without a model call and orders work by deadline group, priority, date and title. Nothing in the workspace is automatically supplied to chat or memory.

## 011 Personal planner

The planner is an explicit opt-in from the workspace. Its two generation endpoints receive selected fields without project identifiers, journal text or descriptions. They share the chat governor and inference lock, use the default model with a 640-token output budget and have no database dependency. Model output cannot select a project, access tools or trigger a write.

Daily schedules must reference every selected item exactly once. The server orders the proposed actions using the same deadline and priority groups as Today. It scales over-budget durations to fit, reserving at least a minute for each item. The browser builds consecutive local time ranges and checks the edited total before saving a journal note.

Goal suggestions become ordinary tasks only on explicit approval. The write transaction checks the project revision and verifies that the goal is open and belongs to that project. A repeated submission with the old revision cannot add duplicate tasks. Approved tasks remain independent of later edits to the goal.

## 012 Project context in chat

Each saved conversation can reference one reviewed project selection. The preview and inference paths share a resolver. A project revision covers the entire workspace record, so even an edit to an unselected task requires renewed review. Snapshot passages are immutable. Deleting a project or selected snapshot cascades to the link alone.

The model receives bounded evidence in the user message with instructions to treat source text as untrusted. It has no workspace write tools. Linked turns skip memory recall and proposals. History keeps the original prompt and answer, which may quote the evidence. Unlinking stops future retrieval while leaving earlier messages available to the chat.

## 013 Project reviews

The workspace derives the review from its existing read. No scheduler, extra database query or model call runs in the background. The browser converts timestamps to local dates before measuring calendar-day differences. This keeps the seven-day deadline window and fourteen-day inactivity threshold stable across daylight saving transitions.

An item save resets its activity timestamp. Edits to other items, project details and journal entries leave it unchanged. Existing rows start at migration time because the database previously recorded only creation dates. A quiet goal indicates no recent edits to that record. It cannot establish whether the user worked on the goal elsewhere.

Open items appear once in the earliest applicable group. Within a group, higher priority comes first, then earlier deadlines or longer inactivity, then title and ID. The first row supplies the suggested focus. Editing uses the same revision checks as the standard workspace.

## 014 Daily briefings

The in-app reminder is off by default. Local storage holds a wall-clock time, the last handled calendar date and an optional snooze expiry under `aether.daily-briefing.v1`. No project details enter this record. Tabs reconcile changes through storage events and recheck the clock on focus and visibility changes. A closed browser runs no scheduler.

The banner requires no workspace fetch. Opening a briefing reads the workspace and reuses the project review ranking. A failed read leaves the reminder available for retry. The briefing never creates a chat, updates work items or calls the model.

## 015 Batch organization

The organizer accepts a selection of 2–20 top-level documents and preserves their names. The browser proposes destinations from extensions or UTC modification years. One single-use ticket binds the ordered list to server-side file identities. The worker checks all paths before writing and validates each move again, including the identity of any folder created earlier in the batch.

Each filesystem move has a separate journal entry. SQLite cannot commit an entire series of filesystem changes atomically. A failure stops the sequence and leaves completed actions available for explicit undo. A new nullable batch column preserves existing history. Group undo reads completed originals in reverse order and requires a fresh preview and approval.

Docker Desktop on Windows can reject the no-replace rename flag. For unsupported-operation errors only, the worker can create a destination hard link exclusively, verify both identities and link counts, and unlink the original name. An ambiguous result after linking leaves a pending entry. No replacing rename or automatic replay is used.

## 016 Encrypted recovery

The [maintenance overlay](../backup.md) runs only on demand, with no network, document mount or model access. The archive uses a version prefix, random salt and nonce, a scrypt-derived key and AES-GCM authentication. Only encrypted bytes are written to the backup directory. Creation refuses to replace an existing filename.

The tool reads an allowlist of PostgreSQL tables in a repeatable-read transaction and reads SQLite actions separately. Recovery accepts only a fresh project with an empty database and journal volume. It uses bundled migrations and fixed COPY and INSERT statements. The archive contains no executable SQL. The journal and PostgreSQL cannot commit atomically together. Failed recovery targets stay isolated and must never be promoted.

## 017 Local HTTP policy

The app and organizer share a request policy that limits incoming bytes and omits submitted values from validation errors. The ASGI layer forwards response events individually so streaming and cancellation remain available. Host and origin checks narrow browser access. Programs on the same machine can still call the API. See [trust boundaries](../../SECURITY.md).

The page policy allows Angular runtime compilation and injected styles while restricting external connections, frames and assets. Moving to ahead-of-time compilation would allow tightening those exceptions. The organizer clears an idle browser connection independently of the shorter server ticket lifetime.

## 018 Bilingual memory rules

Recognition and recall can match French accents and apostrophe variants. Duplicate checks preserve accents in ordinary notes and map only a limited set of answer-style aliases across languages. The original source, wording, approval status and retention remain authoritative. Balanced capture keeps the existing five English phrases. Existing opposing approved styles are excluded from recall until the user resolves them. No migration edits earlier memories.

The [synthetic regression suite](../memory-evaluation.md) uses isolated tables. CI enforces deterministic checks. Optional model-based measurements report results separately and never raise the number of notes passed into chat.

## 019 Stored library search terms

PostgreSQL computes a normalized array of English stems for each excerpt during migration and on subsequent writes. Searches filter by overlapping terms before scoring and fetch full excerpts for the four selected rows. Eligible embedding candidates remain in scope even without word overlap. This uses additional database space and shifts work to insertion. See the [100-snapshot benchmark](../library-evaluation.md#at-the-100-snapshot-limit).

Database revision 008 and archive layout 007 are tracked separately. PostgreSQL COPY omits generated columns, so the existing archive layout remains valid. The recovery test checks that a populated 007 database produces the same passage bytes after migration and that restore regenerates searchable terms.
