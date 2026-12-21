# AETHER security and privacy

AETHER is a local preview for one trusted user. The app has no user login. People and programs with access to the local API can read or change saved data. A person with Docker access can also read volumes and retrieve the organizer code. Keep the service on loopback. Public hosting, tunnels, shared computers and untrusted local applications fall outside this deployment model.

## Reporting a concern

Use **Security → Report a vulnerability** on the repository if private reporting is enabled. If it is unavailable, ask the maintainer for a private channel without disclosing the issue publicly. No separate security mailbox or response deadline is published yet.

Include the affected commit, operating system, Docker version, enabled overlays, expected behavior and observed impact. Use synthetic data for reproduction. Remove personal prompts, file paths, document excerpts, organizer codes, environment files, backups and logs containing user data. Never attach a real database or a working credential.

## Trust boundaries

| Boundary | What the application does | Remaining responsibility |
| --- | --- | --- |
| Browser and API | Compose publishes the web app on 127.0.0.1. The API checks the host, browser origin when supplied, fetch metadata and the local client header. It limits request sizes and omits submitted values from validation errors. | The client header is public. A local program can set it and omit browser headers. Use a trusted browser profile and OS account. |
| UI and external content | The app loads its scripts, fonts, workers and styles locally. Its policy blocks framing and limits browser network requests to the same origin. Rendering disables raw Markdown HTML, image and link rules. | Angular currently uses runtime compilation and injected styles. The policy permits script evaluation and inline styles. Treat model output as untrusted. |
| Model and tools | Chat has no shell or file-write tool. Only submitted composer drafts can open local commands. Planning proposals and file moves require separate approval. | Review every suggested change and cited passage. Matching a quotation does not establish that it supports the answer. |
| Memory and imported text | Only approved, unexpired notes are eligible for recall. Project-linked and temporary turns skip cross-chat memory. Snapshots require a separate save. | Pending suggestions are stored locally. Heuristic filters can miss sensitive content. Review selections and remove private material before saving. |
| Personal files | The default app has no document mount. The optional organizer has one writable tree. It checks paths and identifiers before moves and records a journal. | Restrict the mount to a dedicated folder. Back up originals. Concurrent changes and interrupted operations may require manual recovery. |
| Persistence | PostgreSQL uses a shared Unix socket. The organizer journal uses a separate volume. Encrypted archives require a terminal passphrase. | Live volumes and downloaded JSON exports have no application-level encryption. Protect the computer and keep the passphrase separate. |

## If access needs to stop

1. Close the organizer or choose **Disconnect session** to clear the browser code and previews. After five minutes without interaction the panel also disconnects. Pending requests can finish.
2. Restart the organizer to rotate its code and invalidate service-side tickets. To revoke folder access, follow [disconnecting the organizer](docs/organizer.md#access-and-disconnection). Browser disconnect alone leaves the Docker mount connected.
3. For an unexpected change, pause other writers and inspect both paths and **Recent activity**. Preserve the journal. Avoid replaying an uncertain action.
4. To stop the local app, use `docker compose stop`. Keep volumes intact. Follow [backup and recovery](docs/backup.md) to inspect a separate copy.

## Verification and limits

The Docker checks exercise request rejection, size limits, validation privacy, streaming, organizer permissions and recovery. Playwright checks browser behavior, including the idle disconnect. These tests are regression checks. An independent security review, a confirmed private reporting channel and broader evaluations of model behavior with untrusted documents remain open.
