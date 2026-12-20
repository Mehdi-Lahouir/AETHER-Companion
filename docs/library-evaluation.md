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

## Live observations

The first comparison quoted 125 euros correctly but generated a price of 1.25 euros. With numeric validation enabled, the response displayed the original 125-euro excerpt alongside the correctly cited 185-euro answer. The French invoice answer cited 86 euros. The check accepts a marked source excerpt when it supplies the expected figure from the correct document.

This safeguard cannot establish that the answer assigns a figure to the right product, uses the right unit or draws a valid conclusion. Always verify the cited passage. The [separate integration check](../tests/library_integration.py) also passed with local embeddings, duplicate handling, scoped retrieval, a cited delivery date and snapshot deletion in a disposable database.
