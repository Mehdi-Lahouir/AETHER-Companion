# Organize files

The default stack has no document mount. **Find files** works independently in the browser. Enable **Organize files** only when you need to rename a document or move it into a subfolder.

## Connect a test folder

1. Create a dedicated folder outside the repository. Start with disposable copies of a few TXT, Markdown, CSV, PDF or DOCX files at the top level. Avoid home directories, synced folders, shares, junctions and sensitive documents. Back up originals before using real data. Only use a trusted folder that other programs and people will leave alone during changes.
2. In the project's ignored `.env`, set the folder and append the organizer overlay to your Compose files. Keep any existing GPU overlay. For example, on Windows with NVIDIA acceleration use the following settings.

```dotenv
COMPOSE_FILE=compose.yaml;compose.gpu.yaml;compose.organizer.yaml
ORGANIZER_FOLDER=C:/Users/Example/organizer-sandbox
```

For CPU mode on Windows use `COMPOSE_FILE=compose.yaml;compose.organizer.yaml`. Linux and macOS use a colon separator by default, for example `COMPOSE_FILE=compose.yaml:compose.organizer.yaml`. Use an existing absolute path on your machine.

3. From the project root, start the services and read the private connection code.

```sh
docker compose up -d --build --wait
docker compose exec -T organizer cat /tmp/approval
```

4. Open **Organize files** in the sidebar. Enter the code and select **Connect**. Closing the panel, choosing **Disconnect** or leaving it idle for five minutes clears the code and previews in this tab. The browser also checks for expiration when the tab regains focus. Requests already submitted can finish. Restarting the organizer rotates the code and invalidates outstanding previews. Keep the code out of chat, logs and screenshots.

## Review a change

You can prepare a change from the message box. For example, enter `Move "July report.pdf" to Work`, `Move report.pdf to Work/final.pdf` or `Rename report.pdf to summary.pdf`. Look for **Outside chat** before submitting. Use `/organize` to open the organizer directly. The browser matches the source name exactly after you connect. If no match exists, it leaves the source unselected. You can choose a file manually. A chat message cannot approve a change.

Select a document. Keep the suggested folder, enter another single folder name or clear the folder to rename in place. Keep the original file extension. Select **Preview move**, check the paths and any folder creation, then choose **Approve move** or **Cancel**. Each approval uses a single-use ticket valid for two minutes. Cancelling leaves the file untouched and discards the browser's ticket.

The list shows up to 100 eligible files from the first 2,000 entries. Hidden names, some sensitive keywords, unsupported characters, links and reserved names are excluded. These filters cannot identify all private documents. The organizer does not analyze contents, delete files or overwrite existing destinations.

## Review a batch

1. Connect the dedicated folder and choose **Organize multiple files**. All documents start unchecked. Choose file type or modification year in UTC. Changing the grouping resets custom folder edits.
2. Select 2–20 documents. Each keeps its original name and moves one level down. Edit any suggested folder. Use single-file mode for renaming.
3. Select **Preview**, then read every source and destination. Cancel to change the selection. Only approve if every path is correct. Tickets expire after two minutes.
4. The organizer checks the entire selection before writing and rechecks each move. A conflict at preflight blocks the whole batch. A later failure stops execution. Earlier successful moves stay on disk.
5. Refresh **Recent activity** and locate the batch identifier. **Preview batch undo** lists remaining completed moves in reverse order, even if some have already been individually undone. Check each path and approve the restores. If a changed file blocks the group, check both locations and use individual undo for unaffected entries.

Undo is also sequential and can stop partway through. A pending journal entry blocks group undo until inspected. The app never replays interrupted operations. History shows only the latest 50 actions, so review results before starting another large batch. The browser-only **Find files** preview and its JSON export cannot authorize organizer actions.

## Undo and recovery

Under **Recent activity**, choose **Preview undo** and then **Approve undo**. The original path must be free. Undo leaves any created folder in place. The panel shows the latest 50 journal entries for the current folder identity.

The service compares device, inode, size and modification time. These checks can miss changes that preserve metadata. Concurrent changes can race the final check. The container user needs write permission. A blocked move can leave an empty destination folder. Docker Desktop mount behavior varies. Test a round trip on copies first.

The organizer first tries a Linux no-replace rename. On mounts that reject this feature it tries to create an exclusive hard link at the destination. It verifies both names refer to the reviewed file with exactly two links before removing the source name. This method has two steps. An interruption can leave both names pointing to the same data. The journal keeps an uncertain move pending and the organizer excludes multiply linked files. Stop other writers and inspect both paths before manual recovery. Editing either linked name changes the same underlying file. A filesystem that supports neither method blocks the operation.

If the connection drops, refresh and check both paths before retrying. A pending entry means the final result was never recorded. Inspect the folder manually. A remount that changes device or inode identifiers can make history or undo unavailable.

## Access and disconnection

The organizer runs as UID 65534 on an internal network without a published port. Docker grants the service read and write access to the entire mounted tree. The API handles paths and metadata. No file contents or approvals go to the model. Anyone with the code and access to the local API can request and approve changes. Anyone with Docker access can retrieve the code.

The `organizer-history` volume stores relative names, timestamps, file identifiers and operation status without application-level encryption. It persists across restarts, including in Temporary chat.

To disconnect, run `docker compose down` **while the overlay is still configured**. Remove the organizer overlay from `COMPOSE_FILE` and remove `ORGANIZER_FOLDER`. Run `docker compose up -d --wait` to restart the default services. Leave off `-v` to preserve project volumes.
