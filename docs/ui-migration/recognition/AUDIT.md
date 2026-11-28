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

## Window 6 replay verification (2026-11-27, offline, zero neurons)
**Inputs:**
- `scripts/scan-verify/replay.ts`: the recorded P0 answers played through the unmodified handler. Outputs: `REPLAY_BASELINE*.csv`, `REPLAY_BASELINE_summary.json`.
- `scripts/scan-verify/replay-probes.ts`: **SYNTHETIC** observation text, one rule changed per probe. Output: `REPLAY_PROBES.json`.

**Verdicts:**
- **H1 same-make ties: CONFIRMED.** On the dev split the classifier gave make-only for 26 of 26 car photos (0 right models after the classifier; 9 shown today, all rescued by window 5), including all 9 raw-correct catalogue cars (Bugatti Chiron, Divo, McLaren P1, Lexus LFA, Koenigsegg Agera RS, Maserati MC20, Ferrari F40, Ford GT, Rolls-Royce Phantom).
  - Reasons: "exact tie" 14, "no model-specific evidence" 12.
  - Caveat: the replay has no observation text, so this is the worst case. The real-world rate is NOT MEASURED (needs the live run card).
- **H1b wording dependency: CONFIRMED (probe P1).** The same F40 described in plain words ended make-only; described with the fingerprint's exact phrases ("pop-up headlights", "triple central exhaust", "naca ducts", "tall rectangular rear wing") it gave "probable Ferrari F40".
- **H2 keyword locks: CONFIRMED harmful in probes.**
  - P2: adding "quad round tail lamps" to the F40 probe dropped it to make-only ("Severe architectural contradiction").
  - P3: adding "taxi roof sign" did the same.
  - P4: "rear-hinged coach doors" on a Rolls-Royce Phantom changed the reason to "Severe architectural contradiction". The Phantom was make-only either way (it has no fingerprint), so the coach rule's own harm is not isolated.
  - The keyword lists are `hierarchicalClassifier.ts:238-297` (21 makes), `:304-305` (livery / taxi) and `:350` (coach / bus).
  - How often each rule fires on real scans: NOT MEASURED. The replay has no observation text, so 0 firings there.
- **H3 verifier overwrite: NOT CONFIRMED as an overwrite (P5).** With a suspicious answer, Verify A ran in all three variants (verifier echoes F40, says F50, or answers off-topic). The final answer was identical every time: make-only, "Severe architectural contradiction", caused by the "spindle grille" phrase used to trigger suspicion.
  - The verifier's reply had no effect on the outcome, and no case of a reply replacing a right answer was seen.
  - Untested: Verify A on a raw answer whose evidence does not also contradict.
- **H4 order sensitivity: order random CONFIRMED; outcome flip NOT SHOWN (P6, 1 probe).**
  - `Math.random() < 0.5` at `cloudflareVisionProvider.ts:955/959/964`. Over 20 seeds the F40 / LaFerrari order varied: 22 calls F40 first, 18 LaFerrari first.
  - Even a position-biased verifier stub that picked LaFerrari 9 times left the final at "probable F40" in 40 of 40 runs.
- **H5 confidence: CONFIRMED.** Across 26 dev scans with Llama confidence from 0.0 to 1.0, the response's `overall_score` took only 2 values (0.472, 0.607). Llama's own confidence is also not useful: 8 wrong raw answers had confidence 0.8–0.9, overlapping the right ones (0.8–1.0), so it can't be calibrated from this data.
- **H6 catalogue gate: CONFIRMED as a downstream effect.**
  - Window 5 rescues an agreed guess as `not_in_catalogue` even for **catalogue** cars: MC20, F40, Ford GT and Phantom come back with no specs and Common rarity.
  - The rescued guess also carries the generation text "Unknown" ("Maserati MC20 Unknown"), and `ScannerModal.tsx:453` passes it to the card.
  - Make casing is lost ("Mclaren F1").

**What would fix what, from this data:**
- "Keep the raw answer when uncontradicted" (mission §4a fix 1) would raise wrong-but-confident on dev from 1 to 8. The 7 raw-wrong answers that name a model are Roma → 812 Superfast, Revuelto → Sián, SF90 → F8, Egoista → Sesto Elemento, CCXR → "Cobra Cobrastyle", XJ13 → XKSS and Utopia → Zonda. That fails the release gate, so the agreement check has to stay.
- With agreement kept, the 9 dev make-only cases are limited by the second opinion: Scout named a different car in 8 of 9. AMG One is a naming mismatch, "AMG One" vs "Project One".
- Tonight's safe changes improve depth and correctness of what is shown, not coverage.
