# Window 6 overnight mission: progress

## SUMMARY FOR THE OWNER (written 2026-11-28 08:10 IST; late: usage-limit pauses overnight)
**Verdict: NO-GO for turning the change on.** Recommended flag after you apply and deploy it: `SCANNER_DECISION_V6=shadow`. Until then nothing changes.
- **The app and scanner are unchanged.** Nothing deployed, nothing pushed, no protected file edited, no live AI call, no money spent.
- `check:protected` OK (747/747) after every commit.

**What was found** (offline replay of the 41 recorded photos through the real, unmodified handler; details in AUDIT.md):
- **The scanner's classifier, not the AI model, loses most right answers.**
  - Dev split: Llama named the right car 18/26 times; after the classifier 0/26 kept the model; you see 9/26 today, all rescued by window 5's second opinion.
  - Held-out: 11/14 raw → 5/14 shown.
- **Why:** the classifier needs hand-coded keyword phrases to break a tie between same-make catalogue cars.
  - The same F40 described in plain words → make-only; described in the fingerprint's exact phrases → identified.
  - "Round tail lamps" and "taxi" phrases also drop a right F40 to make-only.
- **Caveat:** the recorded answers have no observation text, so the size of this on real scans is not measured yet. The live run card below measures it.
- **Showing the model's answer whenever it isn't contradicted would be worse:** wrong-but-confident would go from 1 to 8 on dev. Llama is as confident when wrong (0.8–0.9) as when right. The two-model agreement has to stay.

**What was built** (all tested offline):
- `src/scanner-decision/decisionV6.ts` (new, unprotected);
- `scripts/scan-verify/window6/window6.patch` + `apply-window6.mjs`: the edits to the 2 protected files, **not applied**. Applying needs your guard lift: I don't loosen my own permission rules, even with pre-approval;
- `replay.ts`, `replay-probes.ts`, `window6/golden.ts`, `window6/test-decisionV6.ts`.

**Test results** (patched scratch copy, flag default off):
- golden 0/41 responses differ for both off and shadow;
- `test-decisionV6` 27/27; window 5 test 130/130; offline E2E 17/17;
- scanner 12/15 = baseline (same 3 known failures); `tsc -b` exit 0; lint exit 0.
- Repo: bench libraries 95/95.

**V6 on, measured:**
- dev: shown and right 9 → 10 (the AMG One alias rescue);
- held-out: 5 → 5;
- wrong-but-confident: 1 → 1 / 0 → 0;
- calls per scan: unchanged;
- also removes the bogus "Unknown" generation on 16 of 41 photos and fixes "Mclaren".

Held-out make-only did not drop, so the gate says NO-GO for "on".

**Waiting for you** (`WINDOW6_RELEASE.md` has the exact steps):
1. Lift the guard for `src/api/analyze.ts` and `api/analyze.js`, then run `node scripts/scan-verify/window6/apply-window6.mjs .` and the tests; put the guard back and commit A / B / C.
2. In Vercel, set `SCANNER_DECISION_V6=shadow` and redeploy. No app build. Rollback: set `off` and redeploy.
3. Optional: OK the live run card below (7 photos, about 1,470 neurons) after reading today's neuron use in the Cloudflare dashboard.
4. Note: `scripts/scan-verify/window6/replay-v6.ts` was left by a side session (`btw`). It imports a file that no longer exists; it is untracked and not mine to delete. Keep or delete it.

---

Branch `scanner/window6`, created from baseline `aac99b8e2323fbcffd8012b6e9e7d5b4f05984cf`. Not pushed.
**Clock note:** the checkpoint times below were written from an earlier clock reading. Per the side session's check, the real times are about 3 hours later (19:25 means about 22:25 IST).

## Checkpoints
**19:25 IST (really about 22:25): Step 0 done.**
- Baseline re-run: bench libraries 95/95, offline E2E 17/17, `check:protected` 747/747 OK, `test:scanner` 12/15 = baseline. The same 3 known failures: `test_m4_csl_collapse_prevention`, `test_registry_and_prompt_invariants`, `test_fine_grained_regression`.
- **The decision logic runs on the server**, in `/api/analyze`, inside the Vercel function: `src/api/analyze.ts` imports `apexEngine`. The client (`aiVisionService.ts`, `ScannerModal.tsx`) only maps the statuses and mints the card. The only other client import of the engine is the admin `AiControlCenterModal.tsx`.
- So any Window 6 change is a backend deploy with an environment-variable rollback, with no new AAB.

**19:35 IST: offline replay done** (`scripts/scan-verify/replay.ts`, zero neurons). See "Replay results" below.

**19:40 IST: live run NOT RUN.**
- The overnight pre-authorisation requires the current neuron usage to be read reliably.
- It is only visible in the Cloudflare dashboard. The Analytics API would mean a new endpoint and reading the token, both forbidden tonight.
- Also against it: the free pool resets at 00:00 UTC = 05:30 IST, after the 05:00 hard stop, and this session's benchmarks already used about 3,480 of today's 10,000.
- The run card is written below for the owner to approve later.

**19:40 IST: protected files NOT edited.**
- Applying Window 6 in the repo would mean lifting the guard: deleting deny rules in `.claude/settings.json` and editing `PROTECTED_FILES.md`.
- The mission says "never disable or weaken protected-file checks", and Claude does not loosen its own permission settings.
- So Window 6 is delivered as a patch (`scripts/scan-verify/window6/window6.patch`) and measured in a throwaway copy outside the repo. The owner applies it after lifting the guard as in windows 1–5.

## Replay results (offline, 2026-11-27)
**Inputs:**
- The recorded Llama 3.2 and Scout answers to the benchmark P0 prompt, 41 photos: `scripts/scan-verify/fixtures/recorded-2026-11-27/answers.json`.
- Played through the **unmodified** handler, with fake Cloudflare and the Supabase stub.

**Split:** held out by vehicle identity, seed 20261127, fixed before any replay output was printed. Dev 26 car photos, held-out 14; 1 photo had no Llama answer.
- Held-out per-photo rows are in `REPLAY_BASELINE_HELDOUT.csv` and were not read while tuning.
- Disclosure: the raw benchmark answers for all 41 photos were printed earlier in this session, so the held-out set is unseen at the pipeline level only.

| Dev split (n = 26) | Count |
|---|---|
| Raw Llama model right | 18 (69 % [50–83]) |
| After the classifier, model right | **0** (0 % [0–13]) |
| Final shown today (window 5 on), model right | 9 (35 % [19–54]) |
| A1: raw right, final make-only | 9 |
| A2: raw right, final wrong | 0 |
| B: raw wrong | 8 |
| C: Llama and Scout disagree | 16 |
| D: raw right, not in catalogue | 9 |
| Wrong but confident: raw / post-classifier / final | 7 / 0 / 1 (Revuelto shown as Sián) |

Held-out (n = 14): raw right 11/14, final model right 5/14, wrong-but-confident 0.
(Corrected 2026-11-28: the first replay counted the make-only "Lykan Hypersport" result as a right model; the scorer now requires a shown model.)

**Main limit:**
- The recorded answers come from the simple prompt and have **no pass-1 observations**. The production classifier only resolves a model from observation text, so "post-classifier = make-only" is guaranteed in this replay.
- Every one of the 26 classifier reasons is "exact tie" (14) or "no model-specific evidence" (12).
- What share of *real* scans this hits needs the production prompt's real observations, which is what the live run card measures.

## Live run card (NOT RUN; needs the owner's "yes, run live")
```
Command:  BENCH_E2E_MODE=live node node_modules/tsx/dist/cli.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs \
          scripts/scan-verify/bench/run-e2e.mjs --labels=scripts/scan-verify/labels-2026-11-27.json,scripts/scan-verify/labels-rare-2026-11-27.json \
          --folder="<Downloads>/WhatsApp Unknown 2026-11-27 at 8.08.32 AM,<Downloads>/apex-rare-cars-2026-11-27" \
          --photos=<the 7 below> --live --cap=<min(1500, 25 % of remaining)>
Model(s): @cf/meta/llama-3.2-11b-vision-instruct (production main, Verify A, pairwise); @cf/meta/llama-4-scout-17b-16e-instruct (window 5, only on the guess path)
Photos:   7 dev, all catalogue cars the raw model got right: Ferrari F40, Ford GT, Bugatti Chiron, McLaren P1, Lexus LFA, Bugatti Divo, Maserati MC20
Requests: 7 x (1 main + 0-2 Llama verifies + 0-1 Scout) = 7-28
Neurons:  about 7 x 210 = 1,470 (production about 165 per scan from V1_HEALTH, plus about 45 for Scout); cap 1,500
Used today / limit: <owner reads the Cloudflare dashboard> / 10,000 (resets 00:00 UTC = 05:30 IST)
Left for users after the run: <10,000 - used - 1,470>; must stay >= 5,000
Settings: production as-is (temperature 0.1, seed 42; changing them would mean editing a protected file). Harness retries: 0. The production code's own single retry on bad JSON is part of what is measured.
Fixtures: copy the run's results.json to scripts/scan-verify/fixtures/live-<date>/
```
It answers: on real observations, how often does the classifier keep a right model (H1 / H2 in real life)?

**About 03:00-08:00 IST: window 6 built and measured offline (patch not applied).** See the summary at the top, WINDOW6_PROPOSAL.md and WINDOW6_RELEASE.md.

**2026-11-28 (owner: "guard lifted, apply window 6"): window 6 APPLIED.** Commits A `3c1ae26` (code, `--no-verify` as in window 5), B `b5d40dd` (checksums, BASE_COMMIT), C `df143c0` (GUARD_COMMIT). Guard restored; `check:protected` 747/747 OK.
- **Golden in the repo:** off 0/41 and shadow 0/41 responses differ from the baseline.
- **Tests:** V6 27/27, AI guess 130/130, offline E2E 17/17, libraries 95/95, scanner 12/15 = baseline (same 3), `tsc` 0, lint 0, build 0. Outputs in `test-output/window6-applied/`.
- **Flag default is off.** Next is the owner's step 2 (`WINDOW6_RELEASE.md`): get the branch to Vercel, set `SCANNER_DECISION_V6=shadow`, redeploy, run the smoke test.
