# Protected window 6: scanner decision V6 (proposal, NOT applied)

> 2026-11-28, overnight. **Not applied to the repo.** The patch is `scripts/scan-verify/window6/window6.patch`, generated
> by `scripts/scan-verify/window6/apply-window6.mjs` against a scratch copy of `8a05ef7`.
> Applying it in the repo needs the guard lifted for exactly 2 files, which only the owner does (as in windows 1–5).

## Root cause (replay evidence; details in AUDIT.md, "Window 6 replay verification")
1. **The classifier drops right model answers to make-only.**
   - Same-make catalogue peers are seeded at 0.50, and only hand-coded keyword phrases break the tie (`hierarchicalClassifier.ts:1059-1072`).
   - Replay, dev split: raw Llama right 18/26, after the classifier 0/26, shown today 9/26 (all 9 rescued by window 5).
   - Probe P1: the same F40 in plain words → make-only; in the fingerprint's exact phrases → "probable F40".
2. **Keyword rules turn right answers into make-only.** "Quad round tail lamps" (P2) and "taxi roof sign" (P3) cause "Severe architectural contradiction".
3. **Window 5 rescues only what Scout agrees with.** Scout named a different car for 8 of the 9 dev make-only cases. One was a naming mismatch: Mercedes-AMG ONE, "AMG One" vs "Project One".
4. **Display defects on rescued guesses:**
   - the generation text "Unknown" reaches the card (`ScannerModal.tsx:453`) on 16 of 41 photos;
   - "Mclaren" spelling;
   - catalogue cars come back as `not_in_catalogue` (F40, Ford GT, MC20, Phantom).

**What the data rules out tonight:**
- "Keep the raw answer when uncontradicted" (mission §4a fix 1) would raise wrong-but-confident on dev from 1 to 8. The 7 raw-wrong answers all name a model, and Llama gives them confidence 0.8–0.9, the same as right ones. So the agreement gate stays.
- The classifier changes (fixes 2–5, 7) can't be measured offline because the recorded answers have no observation text. They need the live run card in PROGRESS.md first.

## Files (exact; nothing wider)
| File | Protected? | Change |
|---|---|---|
| `src/scanner-decision/decisionV6.ts` | no (new, committed `8a05ef7`) | pure post-processing helper |
| `src/api/analyze.ts` | **yes** | +1 import; 3 small hooks in the handler (19 lines) |
| `api/analyze.js` | **yes** | the same 3 hooks plus the helper inlined from `scripts/scan-verify/window6/decisionV6.inline.js` (97 lines) |

**Guard lift, matched by text, as in window 4 §5:**
- In `.claude/settings.json`, delete `"Edit(/src/api/analyze.ts)",` and `"Edit(/api/analyze.js)",`.
- In `PROTECTED_FILES.md`, put `# ` at the start of the `src/api/analyze.ts` and `api/analyze.js` lines.
- Restart Claude Code.

## What the patch does
All of it is behind `SCANNER_DECISION_V6=off|shadow|on`, **default off**:
- **off** (or unset or any other value): the hooks are skipped. **Byte-identical responses**: golden test on 41 photos, 0 differ; two baseline runs also 0 differ.
- **shadow:** responses are still byte-identical (0 / 41 differ). Each scan adds one log line, `[api/analyze] decision_v6`, with:
  - old vs V6 status / make / model / generation;
  - the raw model identity and the classifier reason;
  - the window 5 guess and the second opinion;
  - the catalogue candidate.

  **This line, collected on real scans, measures the real raw-right → make-only rate at zero neurons.**
- **on:** the response gets:
  1. `generation: null` instead of a placeholder ("Unknown", "Model Family Uncertain").
  2. On an AI guess, the make in the model's own spelling ("McLaren F1").
  3. On an AI guess, an additive `catalogue_candidate_id`. It is a family-level hint and may name the wrong variant ("Porsche 911" → `porsche-911-carrera` for a GT3 RS), so it must not be used for specs.
  4. Agreement through the catalogue: Llama's guess and Scout's answer count as agreeing when both resolve to the same catalogue record.
  5. An additive `decision_v6: { version, changes[] }`.

  No field is removed or renamed. Status, specs, rarity and collectible eligibility are unchanged, apart from the agreement rescue (item 4).

**Rollback:** set `SCANNER_DECISION_V6=off` (or delete it) in Vercel and redeploy, or `git revert` the commit.

## Measured effect (offline replay, recorded answers)
| | Dev, before | Dev, V6 on | Held-out, before | Held-out, V6 on |
|---|---|---|---|---|
| Model shown and right | 9/26 (35 % [19–54]) | 10/26 (38 % [22–57]) | 5/14 (36 % [16–61]) | 5/14 (36 % [16–61]) |
| Raw right → make-only | 9 | 8 | 6 | 6 |
| Wrong but confident | 1 | 1 | 0 | 0 |
| Calls per scan | unchanged (no new call; the catalogue lookup is local) | | | |

- The AMG One rescue that improves dev is the alias case seen while designing the rule (tuning split).
- **The held-out split is unchanged.** All samples are small (ANECDOTAL in the held-out row: n = 14).
- Latency: no new network call. p50 / p95 NOT MEASURED live; offline the extra work is one or two in-memory registry lookups.

## Verification done (scratch copy with the patch applied)
- **Golden test:** off = baseline (0 / 41 differ); shadow = baseline (0 / 41 differ). On changes only the fields above.
- **`test-decisionV6.ts` 27/27:**
  - rules;
  - the real registry: AMG One = Project One; Sián ≠ Revuelto; F40 ≠ F50; outside the catalogue never agrees; order-independent;
  - bundle inline = TS on all 41 recorded responses;
  - schema: every baseline field present with the same type;
  - one status change only; rarity, collectible and specs unchanged.
- **Other suites on the patched copy:**
  - `test-ai-guess.ts` (window 5, source vs bundle) 130/130;
  - offline E2E 17/17;
  - scanner suite 12/15 = baseline (the same 3 known failures);
  - `tsc -b` exit 0; `node --check api/analyze.js` OK; lint on the new files exit 0.
- **Not run:** the Vite app build with the patch (no client file changes); a real-device smoke test; live inference.

## Mission §6 regression tests: status
| # | Test | Status |
|---|---|---|
| 1 | valid model not in catalogue stays model level | existing behaviour via window 5 (agreement); V6 adds no change. Covered by golden. |
| 2 | same-make tie | NOT FIXED: classifier change, needs live evidence |
| 3–5 | coach doors / taxi / round tail lamps | NOT FIXED: probes P2–P4 show the harm (`REPLAY_PROBES.json`) |
| 6 | irrelevant verifier reply | probe P5: verifier reply has no effect (no overwrite seen) |
| 7 | order swapped → same result | probe P6 (20 seeds × 2 stubs): same final; V6 agreement order-independent (test) |
| 8 | no cues → generation null | **PASS** (V6 on) |
| 9 | non-catalogue → best supported identity | window 5 behaviour, unchanged |
| 10 | obstructed photo | NOT RUN (no fixture) |
| 11 | two models agree on a wrong answer | NOT FIXED: Revuelto / Sián still shown (agreement is not proof) |
| 12 | schema snapshot | **PASS** |
| 13 | flag off golden | **PASS** (0 / 41) |
| 14 | deterministic | **PASS** (baseline twice 0 / 41; decisionV6 twice identical) |

## Apply (owner, after lifting the guard)
```
node scripts/scan-verify/window6/apply-window6.mjs .
node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/scan-verify/window6/test-decisionV6.ts
npm run test:scanner -- --compare docs/ui-migration/baseline/scanner/summary.json
```
Then put the guard back and commit A / B / C (code, checksums plus BASE_COMMIT, GUARD_COMMIT) as in window 5.
