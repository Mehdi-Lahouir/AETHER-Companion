# Backup and recovery

The maintenance commands run in Docker from the repository root. They use the PostgreSQL socket and an organizer journal volume. No model or personal document folder is mounted. Building the maintenance image for the first time requires access to the package registry. The running tool has no network connection.

## What survives a restore

| Included | Outside the archive |
| --- | --- |
| Saved conversations, messages, modes and project links | Temporary chats, drafts and pending tool approvals |
| Memory policy, notes, proposals, versions and stored vectors | Browser-local reminder preferences |
| Projects, work items, activity dates and journal entries | Environment settings, private project files and secrets |
| Library snapshot text, metadata and embeddings | Original documents, file contents outside the snapshots and model weights |
| Organizer action journal, including pending and undone actions | Actual filesystem changes, organizer access code and folder permissions |

Restoring the organizer journal never moves files. Its entries refer to the original mount and file identities. A new machine or remounted folder can make old entries unavailable for undo. Keep separate backups of your documents.

## Create and verify

Before creating an archive, measure the current serialized data with the app database running.

```sh
docker compose -f compose.yaml -f compose.backup.yaml run --build --rm backup size
```

This reads the database and organizer journal and reports their combined size. It writes no archive and needs no passphrase. The limit applies to serialized data. The encrypted file also needs space for its inventory and encryption overhead. Leave room for later changes. Only a separate restore drill verifies recovery.

The [Docker recovery test](../tests/backup_scale.py) checks both sides of the limit. At 134,217,729 bytes, creation must stop without writing an archive. At exactly 134,217,728 bytes, the test creates, verifies and restores the archive, then compares 256 chats, 16,384 messages and 6,700 passages linked to 100 synthetic documents. The comparison includes 1,024-dimensional vectors and regenerated search terms. An archive of this size can hold different numbers of records depending on their contents.

1. Use the same Compose project that owns the data. The commands below assume the default name `aether-companion`. If you normally use `-p`, use that same name on the backup commands.
2. Start the regular stack if necessary. Finish edits and pause organizer activity until the backup finishes. PostgreSQL uses a consistent transaction. SQLite is read separately, so simultaneous changes may span different moments.
3. Choose a unique filename using letters, digits, hyphens and underscores before `.aetherbak`. The output directory is `backups/` under the repository. On Linux, ensure this directory is writable by container UID 65534. Avoid shared or automatically synchronized directories.
4. Run these commands in an interactive terminal. Use a long unique passphrase of at least 16 UTF-8 bytes. The prompt hides input and asks twice on creation. Keep the passphrase in a separate secure location. There is no reset mechanism.

```sh
docker compose -f compose.yaml -f compose.backup.yaml run --build --rm backup create personal-01.aetherbak
docker compose -f compose.yaml -f compose.backup.yaml run --rm backup verify personal-01.aetherbak
```

Successful commands report the archive creation time in UTC, schema revision and counts by table. Check that the counts match your expectations. A missing organizer journal produces a zero count. Verify the archive again after copying it to separate storage. Keep an earlier verified copy until you have tested restoration. Treat all copies as sensitive.

Version 1 uses scrypt and AES-256-GCM through Python's cryptography library. The encrypted payload includes the inventory and data. Verification authenticates and checks the inventory without importing records. A successful verification does not exercise database constraints. Perform a recovery drill as well.

## Restore to a new project

Version 1 accepts archive layout `007_item_activity` and up to 128 MiB of serialized table and journal data. Earlier tools with a 64 MiB limit cannot read larger archives. Database revision `009_recovery_receipt` retains this layout. PostgreSQL regenerates search terms from the stored excerpts during restore. Rebuild the maintenance image after updating the app. For incompatible layouts, restore with the matching release first and follow its upgrade path.

Place the verified file in `backups/`. Choose a fresh name beginning with `aether-restore-`. Use the same name throughout this example. **Start only the new database before importing.** Starting the app initializes the tables and makes the target ineligible for restore.

```sh
docker compose -p aether-restore-drill -f compose.yaml -f compose.backup.yaml up -d --build --wait db
docker compose -p aether-restore-drill -f compose.yaml -f compose.backup.yaml run --build --rm recover restore personal-01.aetherbak
```

The recovery service mounts the archive directory read-only. It authenticates the file, checks the schema and rejects a populated target database or journal volume. It creates tables from bundled migrations, imports records in dependency order, checks row counts and resets the message ID sequence. Only continue after `restore successful`. Compare its counts with the verification output.

## Inspect the restored app and switch back

Open **Data & privacy → Recovery on this installation** in the recovered app. The timestamp appears in your browser’s local time. It records an authenticated import whose row counts passed and whose transactions committed. Check the actual data separately. Original documents and model files remain outside this check.

Only the destination database keeps this timestamp. It contains no archive name, path or passphrase and is excluded from subsequent backups. Archive verification alone, a failed import and a drill in a different project leave this database unchanged. Older restores have no receipt. If the panel reports an unavailable status, check the database and reopen the panel.

The restored database can coexist with the original. The web apps share port 5781. To inspect the recovered app, first stop the original stack with its usual Compose configuration. The following example assumes the original uses the default project and the usual overlays from your environment.

```sh
docker compose stop
docker compose -p aether-restore-drill -f compose.yaml up -d --build --wait
```

Open [AETHER](http://127.0.0.1:5781) in a fresh tab. Check a known chat, its project selection, memory versions, a document search and a workspace entry. The new project has a separate model volume. The workspace and saved data remain available without model downloads. Provision the models using the [setup commands](../README.md#quick-start) with the recovery project name before testing inference. Reconnect optional overlays deliberately after inspection.

To return to the original installation, stop the recovery project and start the original. These commands preserve both sets of volumes.

```sh
docker compose -p aether-restore-drill -f compose.yaml stop
docker compose up -d --wait
```

If you keep using the restored installation, continue specifying its project name on every command, including future backups. Changes in one project do not synchronize to the other. Avoid `down -v` on any installation whose data you need.

## If something fails

- **Wrong passphrase, damaged archive or incompatible version** — Check the filename, release and passphrase. Try an earlier verified copy. No database import begins before authentication.
- **Existing output file** — Use another filename. An interrupted write can leave an incomplete encrypted file. Never rely on it unless verification passes.
- **Disk full or restore interrupted** — Keep the source and archive. PostgreSQL rolls back uncommitted imports. Migrations, sequence updates or SQLite changes can survive a failed attempt. Never activate that project. Free space and retry with a new project name.
- **Size limit** — Preserve the original volumes and prior backups. The tool refuses oversized snapshots and cannot split archives.
- **Permission or storage error** — Check the database health, available disk space and access to the specific backup directory. Avoid broad permission changes or mounting your home directory.
