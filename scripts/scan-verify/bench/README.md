# Recognition benchmark (phase 1: measurement only)

The tools measure how well the scanner identifies cars. They change no scanner file. The audit is in
`docs/ui-migration/recognition/AUDIT.md`. The photo and dataset candidates waiting for the owner's OK are in
`docs/ui-migration/recognition/DATASET_CANDIDATES.md`.

## Approval rules
- **Every live run needs the owner's explicit "yes, run live" for that run.** Before asking, show:
  - the command;
  - the configurations and the photo count;
  - the neuron estimate from the dry run;
  - today's pool use.
  The `--live` flag must never be added without that OK.
- **Every download needs its own OK.** The owner approves the photos or dataset rows on the list first.
- **The held-out set runs once, at the end**, on the final configurations only (`--set=heldout --final-heldout`).
- **`run-e2e.mjs` makes paid live calls through the production handler.** `PROTECTED_FILES.md`'s "never run" rule
  covers such scripts by default. It runs only on a per-run OK, with `BENCH_E2E_MODE=live` set in the environment.

## Budget for each night
The free pool is 10,000 neurons a day, reset at 00:00 UTC, and it is **shared with real users**. On Workers Free, going over it makes every call fail, users' scans included.

Workers Paid gives the same 10,000 free each day, then charges $0.011 per 1,000 neurons.

1. **The owner reads the pool use** in the Cloudflare dashboard (Workers AI, neurons): today so far, and the highest day in the last 7.
2. **Tonight's cap** = 10,000 − today's use − reserve. The reserve is 1.5 × that 7-day peak, and at least 3,000.
3. **Run just after 00:00 UTC** with `--cap=<tonight's cap>`. The harness stops before its estimate passes the cap.
4. **After the pilot**, compare the harness's neuron totals (from Cloudflare's own token counts) with the dashboard, and correct the estimates.

## Commands

### Dry runs
These send nothing and write nothing.

```
node scripts/scan-verify/bench/run-provider.mjs --labels=<labels> --folder=<photos> --format-check --models=llama32,scout,gemma4,qwen38,moondream,mistral31
node scripts/scan-verify/bench/run-provider.mjs --labels=<labels> --folder=<photos> --models=llama32,gemma4,qwen38,moondream --prompts=P0 --pilot=3
node node_modules/tsx/dist/cli.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs scripts/scan-verify/bench/run-e2e.mjs --labels=<labels> --folder=<photos> --pilot=3
```

### Planned live order
Each step is a separate OK.
1. **Format check:**
   - about 10 requests: one photo per model, plus one request per embedding model;
   - this settles whether Mistral Small 3.1 accepts images, and whether `qwen3-vl-embedding-2b` and `embeddinggemma-2` exist.
2. **Pilot:** provider-only P0 on 3–5 dev photos for every model that passed, plus the same photos through `run-e2e.mjs`.
3. **Screening:** provider-only P0 on the dev set, with `--resume` across nights.
4. **Finalists:**
   - P1 for the 2–3 best models;
   - e2e on the dev set;
   - e2e a second time on 20 photos (`--pass=retest`) for test-retest.
5. **Held-out, once:** the final configurations.

### Analysis
Offline, no calls.

```
node scripts/scan-verify/bench/analyze-results.mjs --labels=<labels>[,..] --provider=<run dir>[,..] --e2e=<run dir>[,..] --partner=<config> --out=<dir>
node scripts/scan-verify/bench/prepare-dataset.mjs --labels=<new v2 labels> --folder=<photos>[,<existing photos>] --keep-dev=scripts/scan-verify/labels-2026-11-27.json,scripts/scan-verify/labels-rare-2026-11-27.json --out=<prepared labels>
```

## Files

| File | What it does |
|---|---|
| `run-provider.mjs` | **Harness A:** what each model answers to a benchmark prompt. Covers models × prompts, the pilot, run and per-model caps, resume, and the format check. |
| `run-e2e.mjs` + `e2e/` | **Harness B:** the **unmodified** `/api/analyze` handler, with the Supabase stub (writes nothing, keeps the handler's own rate limits) and the network limited to `api.cloudflare.com`. It records every Cloudflare call and separates the raw main-call answer, Verify A, the pairwise call, the second opinion and the final result. |
| `analyze-results.mjs` | **Results tables:** provider-only and end-to-end in separate sections. Includes Wilson intervals, paired McNemar with Holm, bootstrap differences, agreement as a signal, a 2-of-3 vote, per-segment results that flag n < 10, the raw-vs-final downgrade table, test-retest, and the policy fitted on dev and checked on held-out. |
| `prepare-dataset.mjs` | **Dataset preparation:** exact and near-duplicate detection (dHash), and the vehicle-identity split with a fixed seed. |
| `lib/` | Statistics, scoring (aliases, generation years, open set), hashes, the identity split, metrics, the policy, model adapters, prompts (P0 is byte-identical to the 2026-11-27 runs) and manifests. |
| `test/` | **Offline tests:** `test-libs.mjs` (no network) and `test-e2e-offline.mjs` (the real handler against a fake Cloudflare). |

## Reproducibility
Every run writes a `manifest.json` next to `results.json`. It records:
- the harness commit and whether `scripts/scan-verify` had uncommitted changes;
- the Node version and the arguments;
- the model ids and request shapes, the prompt SHA-256s and the generation settings;
- per photo, the SHA-256 of the source file and of the exact bytes sent.

Each row also stores the request description (no image bytes, no account id, no token) and the raw reply.

## Offline tests
```
node --import ./scripts/ui-migration/no-network.mjs scripts/scan-verify/bench/test/test-libs.mjs
```
The second test needs the `BENCH_E2E_FAKE` environment variable. In PowerShell:
```
$env:BENCH_E2E_FAKE='scripts/scan-verify/bench/test/fake-cloudflare.mjs'; node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs scripts/scan-verify/bench/test/test-e2e-offline.mjs
```
