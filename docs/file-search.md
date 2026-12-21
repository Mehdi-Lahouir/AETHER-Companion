# Finding documents

Open **Find files** or enter `/find` followed by a description in the chat composer. The command opens the finder and leaves the conversation unchanged. Try the sample files before selecting your own. The folder picker is hidden below 400 CSS pixels because Chromium can suppress it in small windows. Individual selection remains available.

## Access and data flow

| Action | What changes | What remains |
| --- | --- | --- |
| Clear selection | Releases the finder selection, extracted text and report in this tab | Saved snapshots, other tabs and organizer access |
| Disconnect session | Clears the organizer code and previews in this tab | The Docker mount, journal and any already submitted operation |
| [Remove folder access in Docker](organizer.md#access-and-disconnection) | Stops the stack and restarts it without the organizer mount | Originals, existing moves and stored records in retained volumes |

The report counts privacy and path exclusions separately from unsupported formats. After 100 eligible files, it counts all remaining entries as unchecked. It does not list excluded names or infer what the unchecked entries contain.

Try **Show me duplicate files in Downloads** or **Montre-moi les doublons dans Téléchargements**. Choose the folder yourself or use **Try sample files** with an empty selection. A named folder always prompts for a new selection. **Find my largest files**, `/report` and `/duplicates` reuse the current selection when available.

The report groups eligible files by case-insensitive filename and exact byte size across different paths. The two sample notes have different contents despite appearing together. Compare originals before acting. The report reads no file contents, calls no model and moves or deletes nothing. Excluding a file updates the totals and groups.

Try *AETHER, organize my Downloads folder* to open a read-only selection prompt. No folder is automatically connected. Expand **Folder report** for total size and a largest-first list of eligible selected files. Matching names and sizes are hints only. The report uses metadata. **File names** stays selected across finder commands and replacement selections until you change it or clear the selection. Both organization previews group by UTC year.

The finder can open the separate organizer. Check the original in its own folder before choosing a move. No browser path or approval transfers. Phrases outside the recognized patterns can still enter chat. Check for **Outside chat** before submitting personal filenames.

1. Pick a folder or individual files. A folder selection includes its subfolders. Some browsers describe selection as uploading. The app receives browser File objects and does not upload the original files to the server.
2. Expand **Review selection** and remove anything private before searching. A new selection replaces the previous one. Closing the panel keeps the selection and extracted text available in this tab. Choose **Clear selection** or reload to discard them.
3. Use **File names** to skip text extraction. **Names + contents** reads matching formats in the browser. Text results are plain text. File instructions, links and embedded scripts are never passed to the chat model or executed as actions.
4. **Meaning + text** is optional. It sends the query, base names and excerpts from up to 12 candidates to the local embedding model, including candidates that may not appear in the final results. The server checks resource availability and uses the same generation slot as chat. A busy or unavailable model falls back to text matches. Stopping a search discards results but cannot recall an already submitted request.

Do not select sensitive folders. Name filters skip dot and tilde prefixes, node_modules, some credential-like names and AETHER chat and memory exports. These heuristics do not detect all personal information. A file's entire text could fit in a short excerpt. Copied relative paths and downloaded plans remain outside the tab after clearing access.

## Ask documents

Choose **Ask documents** from the search menu, enter a question and select **Ask**. Format and date filters still apply. Expand a citation to see the relative path, passage number and highlighted quote. Passage numbers count overlapping windows of extracted text within a file. They do not refer to page numbers.

The browser splits readable text into 600-character passages with 120 characters of overlap. It scores words in the question against each passage and its path. It reserves space for up to four different documents in a shortlist of 12 passages, then sorts by relevance. **Compare by meaning first** optionally sends the question and up to 12 file names and excerpts to local BGE-M3. If embeddings are unavailable the finder continues with word matches.

Both **Ask documents** and **Ask library** send a question and up to four matching passages to the local chat model. The answer request omits file paths. Text in the passages can itself contain identifying information. The API has no document tools in this workflow and does not add questions or answers to conversations, saved memory or a persistent index. Stop in the finder discards results in the browser. Local inference may continue until it finishes or times out.

Both the API and the browser check that a quote occurs in its cited passage. A real quote can still be irrelevant or misinterpreted. Treat generated answers and instructions in documents as untrusted. If no answer appears, narrow the selection or use specific words from the source.

When a generated answer contains a numeric value missing from its verified quote, the API replaces that answer with **Source excerpt** and the original quote. It checks digit sequences, signs, percentages and selected combinations of numbers with dates, currencies and mass units. Formatting differences can trigger this safeguard. Swapped labels, unsupported units and numbers written in words can still slip through.

### Possible conflicts

Select both [sample repair quotes](samples/repair/) and ask *What does it cost to fix the bike?* Compare the €75 and €89 quotes, then check what each includes. The difference in totals alone cannot establish the exact cost of the parts.

The checker recognizes simple metric weights in g, mg and kg, with up to two decimal places. It leaves ambiguous number formats alone. If several supported amounts appear in a quote, the checker favors the source wording to avoid swapping labels. It can filter measurements incorrectly offered as an identifier, but cannot verify that an arbitrary reference number is correct.

**Ask documents**, **Ask library** and research can flag two or more passages that use the same wording with different prices, dates or weights. Each flagged answer shows the original sentence. Expand the citation to compare the file, passage and highlighted text. Check the effective date and revision before deciding which applies.

The check compares one value at a time, keeping other context such as a year or destination in place. It looks for a quoted value in a verified answer. If no verified answer is available, a fallback requires a recognized question type and at least two matching subject words. The first matching group can occupy up to four citations. Only the submitted passages are checked.

Selected English and French phrases can match across languages when the subject name stays the same. These cover delivery prices, package weights and policy revision dates. For example, “The Atlas policy was revised on June 4, 2026” agrees with “La politique Atlas a été révisée le 4 juin 2026”. ISO dates such as `2026-06-04` also work. Both original sentences remain available when the dates differ. Other paraphrases, long sentences, missing years and unit conversions can cause missed or unnecessary warnings. Silence offers no guarantee of agreement.

Before asking the chat model, the API skips entire passages containing recognizable English or French instructions to ignore rules or prompts. The remaining citations keep their original locations. This heuristic can exclude legitimate text and miss disguised instructions. It also applies to library answers and research. It does not filter the earlier embedding step.

## Document library

Open **Find files → Document library**. This library is separate from the temporary finder selection. **Add document** opens a single-file picker. Review the extracted text in the browser. **Cancel** discards the preview. **Save snapshot** sends the base name and displayed text to the local API. A short document may be stored in full. Original file bytes, full paths and ongoing access to the source file are unnecessary.

The shared PostgreSQL volume holds up to 100 snapshots. Each has a unique name ignoring case, save time, overlapping passages and optional 1024-dimensional embeddings. The 8 MiB file limit, 32,000-character extraction limit and 15-page PDF limit apply. Choose **Create local embeddings** before saving for semantic retrieval. The governor checks each batch. If indexing fails, the transaction does not save a partial document. You can retry without embeddings.

**Search library** returns up to four passages. It ignores common French and English filler words and accents, applies English stemming and recognizes a limited set of equivalents such as *delivery / livraison*. Matching several distinct terms counts more than repeating one. Text in a passage carries more weight than the same words in its filename. The best passage from each matching snapshot gets priority over further passages from the same document. Choose a single snapshot to focus on its details.

**Compare by meaning** embeds the query and compares it with vectors created using the current encoder tag. Text matches remain available for other documents. **Ask library** submits the retrieved passages to the same citation checks as **Ask documents**. See the [library evaluation](library-evaluation.md) for examples and limitations.

Snapshots are static. To update one, remove the old snapshot and add the current file again. **Remove snapshot → Confirm removal** deletes the document and its passages and vectors together. It leaves the original alone. Reload other open tabs to clear stale results. Backups and copies can persist. The library has no application-level encryption or per-user separation. Temporary chat and Clear selection leave saved snapshots intact.

## Research plans

Use **Plan research** for comparisons and questions with multiple parts. From chat, `/research` followed by a question opens the same workflow across all saved documents. To limit a run to one snapshot, select it in **Search scope** before planning. Changing scope or editing the question clears the plan.

1. The planner receives only your question and proposes one to three short phrases. No library search runs until you select **Run research**. You can edit, add or remove phrases, or discard the plan.
2. The browser requests one text search at a time in the selected scope. Each returns up to four passages. Research always uses text search, independent of the semantic setting for ordinary queries. The browser interleaves results, skips duplicate passages and gives different documents priority.
3. Up to four passages and your original question go to the local answer model. If every search is empty, the answer step is skipped. If no quote passes verification, the panel shows the retrieved passages. Check whether citations cover every part of your question. A quote match does not establish that the answer is correct or complete.

The panel shows completed steps, timings and counts. These details stay in the tab and clear when you close the library. **Stop research** prevents further steps. An already submitted model request may continue on the server. No web access, memory capture or changes to the library occur during research.

## Temporary finder coverage

The finder selects up to 100 supported files in browser order. It reads up to 8 MiB per file and 32 MiB per search. Oversize or unreadable files remain searchable by name. Text extraction covers the first 32,000 characters, up to 15 PDF pages, the main DOCX body and UTF-8 text. Image-only scans need OCR, which is not included. Date filters use modification time. Reselect files after changes on disk.

Text search ignores accents and common English and French filler words. It matches whole words in extracted text and also accepts partial words of four or more letters in paths. A small vocabulary links common equivalents such as *invoice / facture*, *ticket / billet* and *warranty / garantie*. Exact terms receive more weight. For other phrasing, try **Meaning + text**. Use the spelling in the file for unfamiliar plurals and identifiers.

The preview starts near the largest cluster of distinct matching terms within 220 characters. In **Ask documents**, a path alone cannot qualify a passage for a text answer. Semantic ranking can still surface passages without matching words. The semantic shortlist prioritizes text matches, then recent files. Only one excerpt per file is compared in **Meaning + text**. The first 12 candidates may miss a document in a larger folder. Narrow the selection or choose a format and date range. No persistent index is created.

The [finder evaluation](finder-evaluation.md) describes the regression cases and the optional live answer check.

## Organization preview

The preview uses the entire selection, independent of search filters. It proposes relative paths under the chosen folder, or a common destination for individually selected files. Matching destination names are compared without case differences. Files outside the selection cannot be checked, and a proposed destination may already exist. Review all suggestions manually.

The optional JSON download contains a format identifier, grouping and an array of proposed source and destination paths with conflict flags. It contains no document excerpts. The application cannot import or execute the plan.

To move a batch or rename one document, see [Organize files](organizer.md). That service requires a separate Docker mount. Selecting files here never grants write access.
