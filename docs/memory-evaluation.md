# English and French memory evaluation

These checks exercise memory rules, PostgreSQL and pgvector with fictional data. They do not measure generated answer quality. The examples guided development, so the scores describe regression cases rather than performance on unseen conversations.

## Results

The baseline used the memory implementation at `a3f6236`. Both runs used the same examples for the comparisons below in [the evaluation script](../tests/memory_quality.py). Each number counts correct cases out of the total. For sensitive examples, correct means the classifier suppressed the proposal. For unrelated questions, correct means no note was returned.

| Check | Baseline | Updated |
| --- | ---: | ---: |
| Correct capture category | 6/15 | 15/15 |
| Sensitive examples suppressed | 7/20 | 20/20 |
| Other exclusions, including multiline instructions | 6/9 | 9/9 |
| Equivalent preference pairs stored once | 0/6 | 6/6 |
| Opposing preference pairs detected both ways | 0/4 | 4/4 |
| Strict, Balanced and Manual decisions | 13/15 | 15/15 |
| Relevant note among first three, text only | 6/12 | 12/12 |
| No match on unrelated questions, text only | 4/4 | 4/4 |
| Relevant note among first three, BGE-M3 plus text | 12/12 | 12/12 |
| No match on unrelated questions, BGE-M3 plus text | 3/4 | 3/4 |

The optional live check used Ollama’s local `bge-m3:latest` (model ID `790764642607`) with 1,024-dimensional embeddings. Each question designates one expected note in a pool of twelve. Hit rate and recall at a given cutoff are therefore equal. The chat limit is three. The test also measures five candidates independently.

| Updated retrieval check | First three | First five |
| --- | ---: | ---: |
| Same language, text only | 12/12 | 12/12 |
| Same language, BGE-M3 plus text | 12/12 | 12/12 |
| Translated questions, BGE-M3 plus text | 7/8 | 7/8 |

Two bicycle notes describe different colors in different languages. The same-language questions expect the matching wording. The translation set excludes both ambiguous bicycle questions. The evaluation counts a hit even if other irrelevant notes were returned alongside it. It does not measure precision across every result.

## Remaining errors

- “Quel environnement de développement est-ce que j'utilise ?” missed “My IDE is Zed” at both cutoffs.
- “What should I use for gardening?” returned at least one unrelated note with semantic retrieval. Text matching alone returned none.

Increasing the candidate limit did not recover the missed translation. The cosine threshold remains 0.52. Evaluate a larger independent set of abbreviated terms, paraphrases and unrelated questions before changing that threshold. The six duplicate pairs are selected answer styles and do not estimate the overall duplicate rate.

## Reproduce in Docker

From the repository root, choose an unused test project name. These PowerShell commands start only a disposable PostgreSQL instance and run the test container on demand. No model is needed for the deterministic checks.

```powershell
$project = 'aether-memory-test-' + [guid]::NewGuid().ToString('N')
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
docker compose -p $project -f compose.yaml up -d --wait --build db
docker compose -p $project -f compose.yaml build app
docker compose -p $project -f compose.yaml run --rm --no-deps -T app python -B -c "import history; history.migrate()"
Get-Content -Raw -Encoding utf8 tests/memory_quality.py | docker compose -p $project -f compose.yaml run --rm --no-deps -T app python -B -
```

For the optional semantic checks, keep the test database running. Start the regular app with BGE-M3 provisioned and wait for an idle period. The disposable container below joins the regular app's network to reach the governor and Ollama. Its database socket points only to the test project. The script checks resource admission before requesting one synthetic batch. This separate process does not share the app's in-process generation lock, so avoid simultaneous inference.

```powershell
$app = docker compose ps -q app
Get-Content -Raw -Encoding utf8 tests/memory_quality.py | docker run --rm -i --network "container:$app" --mount "type=volume,source=${project}_socket,target=/var/run/postgresql,readonly" "${project}-app" python -B - --live
```

The test uses temporary tables and rolls back. CI runs only the deterministic checks. Live scores are diagnostic because model versions and hardware can vary. When finished, confirm that `$project` still names the disposable project before removing its test volumes.

```powershell
docker compose -p $project -f compose.yaml down --volumes
```
