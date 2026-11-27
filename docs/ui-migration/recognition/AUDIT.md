# Recognition phase 1: audit of the scanner's identification path (read-only)

> 2026-11-27. Measurement only: no protected file was edited, no guard lifted, no live call made for this audit.
> Baseline at the start: `7b43ea1`; `npm run check:protected` OK (747/747); `test:scanner` 12/15 (the 3 known
> failures); `public/google296317389459e1cb.html` tracked and untouched.
> Every cause below is **suspected** until the end-to-end harness (`scripts/scan-verify/bench/run-e2e.mjs`) measures it on
> real photos. The last column says how phase 1 will measure it.

## 1. What runs for one scan (production v1)

`src/api/analyze.ts` handler → `apexEngine.ingestScan` (`src/ai-engine/engine.ts`) → `queue/workerPool.ts` (quality gate,
retrieval candidates) → `providers/providerRouter.ts` → `CloudflareVisionProvider.identify` → deterministic validator →
`validation/confidenceEngine.ts` → `workerPool` mapping → `formatScanResponse` → window 5 second opinion → response.

| Cloudflare call | When | Prompt | Limits |
|---|---|---|---|
| Main (`cloudflareVisionProvider.ts:450`) | always | two-pass "evidentiary" prompt (`:340-407`): pass 1 observations in free text, pass 2 make / model / generation | 1024 tokens, 35 s, 1 retry on bad JSON (skipped if a Gemini fallback exists) |
| Verify A (`:786`) | `isSuspicious` (`:709`): e.g. no make or model, supercar body with an everyday model name | flat make / model JSON; **its answer replaces the main answer** | 1024 tokens, no retry |
| Pairwise (`:1109`) | two viable candidates with separation < 0.15, or the raw answer conflicts with the discriminator (`:958-963`) | A vs B with hand-written cues for about 20 exotics; **order chosen by `Math.random()`** (`:955-964`) | `min(384, …)` tokens (`:1095`): the long JSON can be cut off |
| Second opinion (`analyze.ts`, window 5) | only when the result is make-only and the raw guess has the same make | Llama 4 Scout, short make / model JSON | 60 tokens, ≤ 10 s |

Images are resized to at most 1280 px / 600 KB (`:261-297`); temperature 0.1, seed 42.

## 2. Where a right model answer can be lost

| # | Mechanism | Where | Effect | Phase 1 measurement |
|---|---|---|---|---|
| 1 | **Tie with the catalogue's own peers.** The raw guess is seeded at 0.50 (`provider:856`); every catalogue car and fingerprint of the same make is also seeded at 0.50, matched by exact lower-case make (`:859-876`). Without "model-specific evidence" or with a tie, the result is make-only and "the raw VLM's model name is NEVER a valid fallback" (`hierarchicalClassifier.ts:1059-1072`). | provider, classifier | A right raw answer for any car without a fingerprint becomes make-only. A fingerprinted peer with one keyword hit can beat it. | e2e downgrade table: raw right → make only / → wrong |
| 2 | **Evidence must reuse hand-coded keywords**, but the prompt tells the model not to reuse instruction wording (`provider:352`, `:373`). 711 `positiveKeywords` entries in `fineGrainedModelDiscriminator.ts` decide what counts as specific. | discriminator | Correct identifications described in the model's own words score as "no specific evidence". | e2e: share of make-only results whose raw answer was right |
| 3 | **Keyword make locks** over the evidence text: "taxi" locks Toyota (`classifier:241`); "twin / quad round tail" or "circular tail" locks Nissan (next line). Candidates of other makes become invalid. | classifier `:238-297` | A Ferrari or Corvette with round tail lamps can be locked to Nissan. | e2e on round-tail-lamp and taxi photos (dataset includes both) |
| 4 | **"coach" / "bus" anywhere** in the evidence invalidates every candidate (`classifier:350`); livery / taxi scenes keep only taxi-like names (`:304-305`). | classifier | Rolls-Royce "coach doors", vans and taxis are lost. | e2e on commercial and taxi photos |
| 5 | **Verify A overwrites** the main answer when it looks suspicious. | provider `:709-786` | A right main answer can be replaced by a worse one; window 5 then also loses it (it compares the first raw answer's make). | e2e: calls recorded per scan; raw vs verify vs final |
| 6 | **Uncontrolled pairwise order** (`Math.random`, `:955-964`). | provider | The same photo can give different results. | e2e test-retest on 20 photos (two passes) |
| 7 | **Pairwise output cut at 384 tokens** (`:1095`) for a long JSON schema. | provider | Truncated JSON falls back to raw-text parsing. | e2e: recorded responses (truncation visible) |
| 8 | **Confidence is a fixed formula, not calibrated.** Image quality defaults to 0.90 because the model's own confidence sits in `pass2` and is never read (`provider:900`); "identified" needs overall ≥ 0.78, separation ≥ 0.15 and no contradictions (`confidenceEngine.ts:154`). | confidence engine | A clean right match lands at "probable"; one contradiction drops the model. | calibration study (ECE, reliability table) |
| 9 | **Rejection rules**: the prompt tells the model to reject buses and semis; filename words such as "room" or "cat" count as non-car (`quality/qualityGate.ts`, rarely relevant: the app sends `scan.jpg`). | prompt, quality gate | Commercial vehicles can be rejected. | open-set and commercial segments |
| 10 | **Catalogue coverage**: 133 `vehicleDatabase.ts` entries (mostly exotics), 150 registry variants, 136 fingerprints; make aliases only for Mercedes, Aston, Rolls, Bentley; 11 Indian commuter models excluded. `reference_image_ids` exist but are unused; v1 has no image retrieval. | data | Everything outside the catalogue can at best be an "AI guess" (window 5). | per-segment results, in / not in catalogue |
| 11 | **Prompt examples are supercars** ("Huracán EVO, 911 Carrera, DBS Superleggera, 650S", `provider:394`). | prompt | Possible bias towards exotic names on ordinary cars. | P0 / P1 (no examples) vs production on everyday cars |

## 3. Tests today

The 15 offline scanner tests use hand-written JSON and evidence fixtures, with `executeCloudflareRequest` patched; **none
replays a recorded real model response**. Known failures (unchanged): `test_m4_csl_collapse_prevention` (9 assertions,
e.g. Mustang and NSX get null), `test_registry_and_prompt_invariants` (1), `test_fine_grained_regression` ("Porsche 911"
resolves to a missing id). Phase 1 records real responses (e2e harness) so window 6 can add replay fixtures.

## 4. What is already measured (stored 2026-11-27 runs, re-analysed with the new code, no new calls)

`docs/ui-migration/recognition/baseline-2026-11-27.md` (41 photos: the owner's 21 and 20 rare Wikimedia cars; P0 prompt).

| | Llama 3.2 11B (production model) | Llama 4 Scout |
|---|---|---|
| Exact model | 70.7 % [55.5–82.4] (29/41) | 46.3 % [32.1–61.3] (19/41) |
| Make | 85.4 % [71.6–93.1] (35/41) | 82.9 % [68.7–91.5] (34/41) |
| p50 / p95 latency | 3.7 / 5.7 s | 5.5 / 7.9 s |
| Neurons per correct identification | 41 | 85.5 |

- Paired difference: Llama 3.2 − Scout = +24.4 points [7.3, 41.5], exact McNemar p = 0.021 (13 vs 3 discordant photos).
- They agreed on 15/41; Llama 3.2 was right in 14 of those (93.3 % [70.2–98.8]); both were wrong once (Revuelto called Sián).
  When they disagreed, Llama 3.2 was right in 15/26 (57.7 %) and Scout in 5/26. **Agreement raised precision and cost
  coverage**: it is a signal, not proof.
- Scout scores 19/41 here against 18/41 in the first report: the new scorer accepts make aliases and accents
  (Mercedes-AMG, Sián). Llama 3.2's numbers are unchanged.
- These are hard supercars only, provider-only (simple prompt, not the production pipeline), with no held-out set. They say
  nothing yet about everyday, regional, commercial, night or damaged photos, or about what the production pipeline adds or
  loses. That is what the phase 1 runs measure.
