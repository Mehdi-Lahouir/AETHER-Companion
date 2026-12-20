# Local memory

## Lifecycle

Memory suggestions come from the user's latest prompt when a complete exchange is saved. The system skips regenerated replies, assistant text and previous transcripts. Temporary and project-linked turns skip memory capture and recall. To suggest a memory, write a short first-person statement on one line.

| Category | English example | French example |
| --- | --- | --- |
| Preference | I prefer keyboard shortcuts | Je préfère les raccourcis clavier |
| Goal | My project goal is to learn Rust | Mon objectif de projet est de publier un livre |
| Workflow | My workflow is to review drafts | Ma méthode de travail est de relire mes notes |
| Completed event | I completed the checklist | J’ai terminé le rapport |

The rules recognize selected prefixes, including straight and curly apostrophes and French prefixes typed without accents. Digits, unusual punctuation, multiline prompts, selected sensitive terms and some instructions to disregard rules suppress suggestions. The filter can miss personal data or reject harmless text. A rejected suggestion does not remove the original message from saved history. A pending suggestion is already stored locally but never used for inference before approval.

Strict requires review. Manual suppresses proposals. Balanced permits automatic approval only for the exact English “I prefer” phrases ending in short answers, detailed answers, bullet points, paragraphs or practical examples. Case, spaces and terminal periods or exclamation marks are normalized. French and paraphrased suggestions still require review.

## Equivalent and conflicting notes

“I prefer brief answers” and “Je préfère les réponses courtes” match “I prefer short answers”. Only explicitly listed aliases are treated as translations. The original note keeps its wording, source, approval and expiry. Repetition cannot bypass review. To change it, edit the original in Memory. A new manual duplicate returns a conflict.

An opposing answer-length or layout preference goes to review. Resolve an approved conflict by editing or removing one of the opposing notes. If older saved data contains both sides, neither side is supplied to chat until resolved, even when pinned. Equivalent notes already present in the database are supplied at most once. No migration rewrites existing notes. Other paraphrases or contradictions may go undetected.

The capture score is a fixed indicator. Direct entries and edited content receive 1.0, recognized answer styles 0.95 and other eligible statements 0.65. These are engineering heuristics, not calibrated probabilities.

## Retrieval

The browser sets `use_memory` on normal requests. Temporary chats do not request notes or persist turns. A direct API call defaults to no recall. Only approved, unexpired notes are eligible.

After admission to the generation slot, the API requests 1,024-dimensional BGE-M3 vectors from local Ollama. It encodes the first 1,000 characters of the question and up to eight unindexed notes per request. Set EMBEDDING_MODEL to a compatible local tag after provisioning it. Changing tags invalidates matching against the prior tag. The service requests immediate unload of the embedding model before generation. First use can be slow.

Ranking combines pgvector cosine similarity (threshold 0.52), shared words of at least three characters, explicit pins and common answer styles. Text matching ignores accents and filters common English and French words. This supports short terms such as IDE and CLI. Without the model the app falls back to word overlap, pins and answer styles. At most three notes are supplied. The evaluation can inspect five candidates separately. Notes are presented as quoted data in user context. Model behavior can vary and note contents may appear in generated answers. No file or tool permissions are granted.

## Retention and deletion

The panel supports no expiration or 7, 30 and 365 days. Expired records are excluded from recall and purged on the next retrieval, review or write. Editing text invalidates its vector and keeps the previous text in a version record. Removing a memory cascades to its versions, with the embedding stored in the same row. Deleting the originating conversation cascades to linked notes. Existing chat text, downloaded exports, other open tabs and in-flight model requests can retain information. Local storage has no application-level encryption.

Memory exports use `aether-memories-v1` with policy, encoder and items. Each item includes its text, category, source, capture confidence, timestamps, state, revision and prior text versions. Raw vectors are excluded. Exported JSON contains sensitive data.

## Verification

See the [English and French evaluation](memory-evaluation.md) for before-and-after scores, known misses and Docker reproduction steps.

Run the browser checks from the README. For the transactional policy suite, use an empty test database and pass `tests/memory_integration.py` to Python inside the app container via stdin. The suite rolls back its writes. CI uses a fresh database. To check semantic retrieval manually, save “My bicycle is painted turquoise” in the panel, ask “What color is my bike?” in a different chat and inspect the supplied notes. Delete both the test memory and chat afterward.
