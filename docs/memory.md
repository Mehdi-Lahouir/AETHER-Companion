# Local memory

## Lifecycle

Memory suggestions come from the user's latest prompt when a complete exchange is saved. The system skips regenerated replies, assistant text and previous transcripts. It recognizes short statements beginning with “I prefer”, “Je préfère”, “My workflow is”, “My project goal is” or “I completed”. Digits, unusual punctuation and selected sensitive terms suppress suggestions. Filtering is heuristic. A pending suggestion is already stored locally but never used for inference before approval.

Strict requires review. Manual suppresses proposals. Balanced permits automatic approval only for the exact “I prefer” phrases ending in short answers, detailed answers, bullet points, paragraphs or practical examples. Case, spaces and terminal periods or exclamation marks are normalized. Contradictions within each answer-length or layout pair require review. Other semantic contradictions and paraphrased duplicates may go undetected. Repetition never raises confidence.

The capture score is a fixed indicator. Direct entries and edited content receive 1.0, recognized answer styles 0.95 and other eligible statements 0.65. These are engineering heuristics, not calibrated probabilities.

## Retrieval

The browser sets `use_memory` on normal requests. Temporary chats do not request notes or persist turns. A direct API call defaults to no recall. Only approved, unexpired notes are eligible.

After admission to the generation slot, the API requests 1,024-dimensional BGE-M3 vectors from local Ollama. It encodes the first 1,000 characters of the question and up to eight unindexed notes per request. Set EMBEDDING_MODEL to a compatible local tag after provisioning it. Changing tags invalidates matching against the prior tag. The service requests immediate unload of the embedding model before generation. First use can be slow.

The initial ranking combines pgvector cosine similarity (threshold 0.52), shared words of at least four characters, explicit pins and common answer styles. At most three notes are supplied. Without the model the app falls back to word overlap, pins and answer styles. Thresholds have not been validated on a representative dataset. Notes are presented as quoted data in user context. Model behavior can vary and note contents may appear in generated answers. No file or tool permissions are granted.

## Retention and deletion

The panel supports no expiration or 7, 30 and 365 days. Expired records are excluded from recall and purged on the next retrieval, review or write. Editing text invalidates its vector and keeps the previous text in a version record. Removing a memory cascades to its versions, with the embedding stored in the same row. Deleting the originating conversation cascades to linked notes. Existing chat text, downloaded exports, other open tabs and in-flight model requests can retain information. Local storage has no application-level encryption.

Memory exports use `aether-memories-v1` with policy, encoder and items. Each item includes its text, category, source, capture confidence, timestamps, state, revision and prior text versions. Raw vectors are excluded. Exported JSON contains sensitive data.

## Verification

Run the browser checks from the README. For the transactional policy suite, use an empty test database and pass `tests/memory_integration.py` to Python inside the app container via stdin. The suite rolls back its writes. CI uses a fresh database. To check semantic retrieval manually, save “My bicycle is painted turquoise” in the panel, ask “What color is my bike?” in a different chat and inspect the supplied notes. Delete both the test memory and chat afterward.
