# Local HTTP contract

## Local request rules

When [local password protection](../SECURITY.md#optional-local-password) is enabled, send HTTP Basic credentials on all requests except `GET /api/health`. Missing or incorrect credentials return 401 with a Basic challenge for the AETHER realm. Origin checks still apply. The `password_required` boolean in `GET /api/status` reports the active mode.

Use `127.0.0.1` or `localhost` with the published port. Browser API requests must come from the same origin. The API rejects mismatched or opaque origins and cross-site or same-site cross-origin fetch metadata. Non-browser clients can omit browser metadata. Use exactly one `X-Aether: local` header except for health and status. This public header does not authenticate a user.

Use `application/json` for JSON bodies. The chat limit is 4 MiB, organizer requests are limited to 64 KiB and other API requests to 1 MiB. Field-specific limits still apply. Oversized bodies return 413 and unsupported content types return 415. Validation failures return a generic 422 detail without submitted values. API responses use `Cache-Control: no-store`, including chat streams.

The generated schema is available at `/openapi.json`. The two built-in interactive documentation pages are disabled to avoid third-party assets. See the [security policy](../SECURITY.md).

## Recovery status

`GET /api/v1/recovery/status` uses the local client header and returns a non-cacheable JSON object with one field, `restored_at`. An ISO 8601 timestamp with an offset identifies the successful import into this database. A null value means no receipt exists here, including installations restored before receipt tracking. Database access errors return HTTP 503. The endpoint does not read archives or the organizer volume.

## File search

POST `/api/v1/skills/file-search/rank` requires `X-Aether: local`. Supply a nonblank query of up to 300 characters and an array named `excerpts` containing 1–12 nonblank strings of up to 900 characters each. Unknown fields are rejected. The response has a `scores` array of cosine similarities in input order. The endpoint accepts text only. It never opens a file or writes a history or memory record. Expect 409 for model contention, 503 for resource pressure or unavailable embeddings and 422 for invalid inputs.

## Research planning

POST `/api/v1/research/plan` requires `X-Aether: local` and a JSON object with one field, `question`, containing up to 300 nonblank single-line characters. The response has a `searches` array with one to three distinct text phrases, each up to 120 characters. Unknown fields are rejected. The endpoint does not search the library. Expect 409 for model contention, 422 for invalid input and 503 for resource pressure, generation failure or malformed model output.

## Document answers

POST `/api/v1/skills/file-search/answer` requires `X-Aether: local`. Supply a nonblank `question` up to 300 characters and `passages` containing one to four nonblank strings of at most 600 characters each. Unknown fields are rejected. The response contains up to four `points`. Each has a plain text `answer`, a one-based `source` index into the submitted passages and a verbatim `quote`. An empty list means no point survived evidence checks. Expect 409 for model contention, 503 for resource pressure or inference failure and 422 for invalid inputs.

## Document library

The library requires `X-Aether: local` and uses no-store responses. GET `/api/v1/library` lists snapshot IDs, names, timestamps and current embedding availability. POST to the same path accepts `name`, `content` (up to 32,000 characters) and optional boolean `semantic`. It returns an ID after committing the snapshot. Duplicate names or a full library return 409.

POST `/api/v1/library/search` accepts `query` (up to 300 characters), optional `document` UUID and optional boolean `semantic`. Results contain up to four records with `id`, `name`, `part` and `excerpt`. DELETE `/api/v1/library/{id}` removes one snapshot and its dependent passages. A missing snapshot returns 404.

## Chat and health

GET /api/health returns API liveness. GET /api/status reports the configured model tag, state (ready, missing or offline), busy flag and Governor metrics (cpu percent, free_mb in MiB, min_mb, max_cpu and allowed). Ready means installed. Loading occurs on demand. A monitoring failure returns 503.

GET `/api/status` also reports configured tags and installation flags under `specialists.coding` and `specialists.reasoning`. When a chat model is loaded, `loaded.model` identifies the tag associated with the reported memory usage.

POST /api/chat requires application/json and X-Aether set to local. Optional `preference` accepts `auto` (default), `general`, `coding` or `reasoning`. Unknown top-level fields and arbitrary model tags are rejected. Example request

    {"messages":[{"role":"user","content":"Hello"}],"mode":"think"}

Mode defaults to think. Other values are challenge, decide, plan and create. The adapter reserves room for generation by dropping older pairs using a UTF-8 byte estimate. This is a heuristic. Token counts depend on the language and tokenizer.

## Personal workspace

All routes below require `X-Aether: local` and return no-store responses. Workspace operations use PostgreSQL directly and require no model. GET `/api/v1/workspace` returns the project list with nested items and a revision per project.

| Method | Path under `/api/v1/workspace` | Body |
| --- | --- | --- |
| POST | Base path | Project title and optional description |
| PUT | `/{project}` | Full project fields and revision |
| POST | `/{project}/items` | Item fields and project revision |
| PUT | `/{project}/items/{item}` | Full item fields and project revision |
| POST | `/{project}/entries` | Journal fields and project revision |
| PUT | `/{project}/entries/{entry}` | Full journal fields and project revision |
| DELETE | `/{project}`, `/{project}/items/{item}` or `/{project}/entries/{entry}` | Project revision |

Titles accept 1–120 characters and descriptions up to 2,000. Items have a required `kind` of `task`, `milestone` or `goal`. Priority is `high`, `normal` or `low`. Status is `todo`, `active` or `done`. The optional `due` date uses YYYY-MM-DD or null.

Each project also contains an `entries` array, newest first. Entries include `title`, `description`, `kind` and a server-generated creation timestamp. For `note` and `idea` entries, omit `choice` and `alternatives` or send empty strings. A `decision` requires `alternatives` (up to 2,000 characters), `choice` (up to 500 characters) and a rationale in `description`.

Each successful write after creation increments the project revision. Retrieve the new revision before the next write. A stale revision returns 409. An item or entry outside the requested project returns 404 and rolls back the revision change. Deleting a project cascades to its items and journal entries.

Each work item includes a read-only `updated_at` timestamp with a time zone. The server sets it on creation and every successful item update, including completion and reopening. Omit it from write requests. Project reviews use the existing workspace response and the browser's local calendar.

## Personal planner

POST `/api/v1/planner/day` and `/api/v1/planner/goal` require `X-Aether: local`. Both accept a local `today` date in YYYY-MM-DD format and an `items` array. Each item contains only `title`, `kind`, `priority`, open `status` and nullable `due`. Extra fields are rejected. The endpoints have no database dependency.

Day planning accepts 1–8 open items and an integer `minutes` budget of 15–480. Each returned block has a one-based `source`, positive integer `minutes` and short `action`. Each source must appear exactly once. The server orders blocks by deadline group, priority and due date, scaling over-budget totals to fit. The browser computes times from the chosen start and can save the reviewed schedule through the existing journal endpoint.

Goal planning accepts one open goal without a time budget. It returns 1–5 task titles. To commit reviewed tasks, POST `/api/v1/workspace/{project}/goals/{goal}/tasks` with the project revision and a `tasks` array. Each task contains a title and optional description, priority and due date. A single transaction checks the revision and goal, increments the project revision once and creates all tasks as `todo`. A stale revision or unavailable goal returns 409. Duplicate titles within a batch return 422.

## Project context

POST `/api/v1/conversations/context/preview` with a project selection and the local header. The response field `text` contains the exact JSON string used as project evidence. Send the selection as `project_link` on each `/api/chat` request and on initial conversation creation. The preview does not save or generate anything.

| Selection field | Meaning |
| --- | --- |
| project, revision | Required workspace UUID and current project revision |
| description | Optional boolean, defaults to false. Includes up to 600 characters |
| items | Up to six unique work item UUIDs. Descriptions stop at 240 characters |
| entries | Up to three unique journal UUIDs. Includes up to 400 description characters and 200 each for alternatives and choice |
| document, part | Optional library snapshot UUID and one-based passage number, default 1. Library listings include the passage count in `parts` |

The server checks project membership, revision and passage existence. Missing or changed sources return 409 on preview. Evidence over 3,200 UTF-8 bytes returns 422. Generation resolves the same references again and reports failures as stream errors before inference. A selection overrides `use_memory` and linked saves skip memory proposals.

## Organizer batches

The optional organizer uses POST under `/api/v1/organizer` with both `X-Aether: local` and the current `X-Approval` code. The list response includes the UTC modification year for each eligible file and a nullable batch identifier on each recent action.

| Action | Request | Result |
| --- | --- | --- |
| batch-preview | `moves` with 2–20 objects containing `src` and `dst` | Ordered moves, folder creation flags, undo flag and a two-minute ticket |
| batch-undo-preview | `id` of an original batch action | Fresh ticket and reverse-order preview of remaining completed moves |
| approve | Only the reviewed `ticket` | `done` on success. A conflict can leave earlier moves complete. Inspect history after errors or timeouts |

## Local history

All routes below require the same X-Aether header, including reads. The base path is `/api/v1/conversations`. Responses disable caching.

| Method and suffix | Behavior |
| --- | --- |
| GET base | Summaries ordered by latest update |
| POST /search | Case-insensitive literal chat title, project title and message search with a query field up to 200 characters |
| PUT /{id}/context | Send the conversation revision and project_link. Use null to unlink. Returns the updated summary |
| GET /{id} | Summary with ordered messages |
| POST base | Create a conversation from prompt, answer, mode and revision 0 |
| POST /{id}/turns | Append the same fields with the current revision. Set replace to true to regenerate the last matching prompt |
| PATCH /{id} | Rename using title and revision |
| DELETE /{id} | Delete using a JSON body containing revision |

Saved summaries contain id, title, revision, updated_at and nullable project_link and project_title. Each successful chat edit increments revision. Stale edits return 409, missing chats return 404 and unavailable storage returns 503. Temporary chats skip writes. The JSON export contains format, title and messages, excluding links, drafts and rendered HTML.

## Memory

Chat requests may set `use_memory` to true. A stream can include a JSON object with `memories` (strings supplied to the model) and `fallback` (semantic retrieval unavailable) before deltas. The browser omits recall in temporary chats and skips the history write that triggers capture.

All memory endpoints under `/api/v1/memories` require the same local header. GET lists policy, encoder and records. GET /count returns the pending count. PUT /policy selects strict, balanced or manual. POST adds an explicitly approved note. PUT /{id} accepts updated content, category, pinned, approved and revision, with reset_expiry and days for retention changes. DELETE /{id} requires the current revision. See [retention and recall](memory.md).

Send 1–24 messages with roles user or assistant and up to 12,000 characters each. End with a nonblank user message. The UI sends up to five prior exchanges. The model context window may truncate long requests.

Read newline-delimited JSON until done or error. Treat a premature disconnect as failure.

    {"route":{"role":"assistant","model":"qwen3:4b","reason":"Selected thinking mode","fallback":false}}
    {"delta":"Hello"}
    {"done":true}

Status includes queued, metrics.mode, metrics.keep_seconds and loaded (null or size_mb and vram_mb in MiB attributed to the model). One waiting stream receives state queued, then state running after re-admission or an error after refusal or 90 seconds. HTTP errors before streaming use FastAPI detail. Expect 422 for invalid input, 403 for an invalid client header, 409 for a full queue and 503 for resource refusal. Browser cancellation disconnects the stream. Model unloading may lag.
