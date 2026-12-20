# Finder and citation checks

The [browser ranking fixtures](../apps/web/test/documents.cjs) use 16 synthetic documents. They test the temporary finder after text extraction, with semantic ranking off. The examples guided development, so these numbers measure regressions on known cases. They do not predict accuracy on a new folder or the saved library.

| Check | Before (`1ea57ca`) | Updated |
| --- | ---: | ---: |
| Correct first file with the expected detail visible in the first 320 characters of the preview | 11/16 | 16/16 |
| Correct first passage containing the expected detail | 12/16 | 16/16 |
| No positive file or passage score for unrelated queries | 1/6 | 6/6 |

Run `docker build --target checks .` to include these assertions. A simulated answer also tests source numbers, duplicate points, blank answers, fabricated quotes and a fact in the third passage. The Chromium suite exercises PDF, DOCX, Markdown, TXT and CSV separately.

## Live answers

With the local stack running and the chat model available, run the [synthetic answer check](../tests/document_answers_live.py) from PowerShell.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/document_answers_live.py | docker compose exec -T app python -B -
```

The script sends four questions with fixed passages to the answer endpoint. It checks the source, expected number and verbatim quote, or expects no points when evidence is missing. It skips file search and does not save conversations or documents.

The initial Qwen3 4B run passed 2/4. It missed a French ticket price and returned an extra price from a planted instruction. After filtering recognizable override instructions and revising the prompt, two consecutive runs passed 3/4 and 4/4. Both cited the correct bicycle repair price and withheld the unsupported phone number. Only the second returned the French fare. An empty answer can still occur even with adequate evidence.

These are narrow checks. Review the full quote before relying on an answer. The filter can miss paraphrases or withhold legitimate text. Independent documents, larger libraries and more adversarial examples remain to be tested.
