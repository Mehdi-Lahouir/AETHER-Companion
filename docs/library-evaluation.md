# Saved library evaluation

The [regression script](../tests/library_quality.py) uses ten synthetic snapshots separate from the temporary finder fixtures. A long document repeats a delivery schedule, another contains a different price, and a third has a matching filename but unrelated text. The test begins with extracted text and uses PostgreSQL temporary tables within a rolled-back transaction.

| Text search check | Before (`70e71eb`) | Updated |
| --- | ---: | ---: |
| First passage includes the expected detail | 3/10 | 10/10 |
| Unrelated or filler-only questions return no results | 2/5 | 5/5 |
| Both delivery prices appear within four results | No | Yes |

These are development examples. A larger independent collection would be needed to estimate accuracy. Giving different snapshots priority can displace useful additional passages from one document. Narrow the scope if needed.

## Reproduce the checks

With the migrated app running in Docker, use PowerShell.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/library_quality.py | docker compose exec -T app python -B -
```

CI runs the model-free checks, including scope, stable ordering, filename matching, synthetic vector thresholds and encoder isolation. For two optional local answer checks append `--live` after the final dash. This sends synthetic passages to the running answer endpoint. Model output may vary.

## At the 100-snapshot limit

The [scale test](../tests/library_scale.py) creates 100 synthetic snapshots of about 32,000 characters each in temporary tables. The 6,700 passages include similar names, two conflicting delivery prices, different years and matching quantities in grams and kilograms. Ten queries run three times each. The comparison checks require all expected values among the first two or three passages. Single-detail questions check the first result.

| Same local Docker environment | Median | 95th percentile | Cases passed |
| --- | ---: | ---: | ---: |
| Before (`192eebe`) | 695.0 ms | 973.9 ms | 10/10 |
| Stored search terms | 10.3 ms | 13.8 ms | 10/10 |

These are timings of the search function using a single database connection. They exclude loading snapshots, HTTP, model inference and concurrent requests. Most text is repeated filler, so term diversity is low. The test verifies retrieval of both prices when records disagree. It cannot determine which price is authoritative. CI runs one round and checks results without a machine-specific latency threshold.

Run in a disposable migrated Docker project with the app running. Add the project's `-p` option after `docker compose` if needed.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/library_scale.py | docker compose exec -T app python -B -
```

## Live observations

### Additional answer review

The [seven-case review](../tests/evidence_review_live.py) compares the raw Qwen3 4B output and checked output from the same generation. It uses synthetic passages directly, without retrieval. Run it on an idle stack in a separate process because it does not share the running app's request lock.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/evidence_review_live.py | docker compose exec -T app python -B -
```

In the first run the model returned one of two delivery fees, one of two policy dates and both repair quotes. The checks flagged two of three disagreements and neither of two equivalent pairs. They preserved the full deposit excerpt but accepted an irrelevant parcel weight as a tracking answer.

After adding repair wording and identifier checks, the same seven cases produced three warnings for disagreements, zero false warnings for the two equivalent pairs, the original deposit excerpt and no tracking answer. These are now regression examples. The next independent review needs fresh passages.

### Bilingual retrieval

The [bilingual comparison test](../tests/library_comparisons_live.py) searches ten synthetic snapshots in temporary tables and passes up to four retrieved excerpts per question to the local answer endpoint. It checks the original quote and source number for each warning. Four cases contain disagreements and one checks that equivalent English and French dates do not trigger a warning.

The baseline at `45e9ffd` passed only the equivalent-date check. With the new phrase rules all five cases passed. This measures the combined search, local model and deterministic comparison process on specific examples. The equivalent-date case tests absence of a false warning only.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/library_comparisons_live.py | docker compose exec -T app python -B -
```

The [conflict check](../tests/document_conflicts_live.py) submits four pairs of similarly worded synthetic statements directly to the answer endpoint. It repeats both French questions. The original model output showed both prices for Cedar but only one reopening date, and it skipped both Nantes fare questions. With the comparison check enabled, all six requests displayed both original sentences with their source numbers and a possible-conflict warning. These checks cover four specific examples and include deterministic fallback results.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding utf8 tests/document_conflicts_live.py | docker compose exec -T app python -B -
```

The first comparison quoted 125 euros correctly but generated a price of 1.25 euros. With numeric validation enabled, the response displayed the original 125-euro excerpt alongside the correctly cited 185-euro answer. The French invoice answer cited 86 euros. The check accepts a marked source excerpt when it supplies the expected figure from the correct document.

This safeguard cannot establish that the answer assigns a figure to the right product, uses the right unit or draws a valid conclusion. Always verify the cited passage. The [separate integration check](../tests/library_integration.py) also passed with local embeddings, duplicate handling, scoped retrieval, a cited delivery date and snapshot deletion in a disposable database.
