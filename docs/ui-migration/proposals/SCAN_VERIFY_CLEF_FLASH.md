# Proposal: second-opinion verification with Cloudflare `clef-flash` (B1)

> **Plan only.** Nothing is deployed and no production setting changes (owner brief: "do not deploy or modify production yet").
> The protected scanner (`src/ai-engine/**`, `src/api/analyze.ts`, `api/**` bundles) is **not changed**.
> Facts checked on developers.cloudflare.com on 2026-11-26 (model page, pricing, limits).

## 1. Why
Gemini was removed (Gemini API terms: no unpaid use for UK/EEA/CH users, none in services likely used by under-18s). It was the scanner's second opinion when Cloudflare's Llama 3.2 11B was unsure. Without it:
- a Cloudflare failure means "Scanner is busy";
- an unsure result stays "Model uncertain".

The owner saw this with a Lamborghini Countach. That one is a separate cause: the classic Countach is **not in the catalogue**. See §8.

## 2. What clef-flash is
- **Type:** a 9B multimodal **decision** model. It takes a *state* (text or JSON), up to **4 images** (PNG/JPEG/WebP, ≤ 4 MiB each, no URLs) and **1–64 typed questions** (`choice`, `score`, `noul`), and answers each question with probabilities.
- **Limits:** a 24,576-token context; each image costs at most 1,024 tokens.
- **Price:** $0.038 per million input tokens (3,455 neurons per million). **Output is not charged.**
- **Data:** zero data retention. Not marked beta.
- **Not checked yet:**
  - the exact image field format (`schema-input.json` not fetched);
  - the licence on Hugging Face (not read).
- **What it cannot do:** it **cannot name a car by itself**. It can only choose among options we give it. So it cannot replace Gemini as a fallback identifier. It can only confirm or reject the protected scanner's own candidates.

## 3. Costs and the free-tier guarantee
- **Free allocation:** 10,000 neurons per day (both plans), reset at 00:00 UTC.
  - On **Workers Free** (the owner's plan), running out is a **hard stop**: requests fail and are never billed.
  - On **Workers Paid**, overage is billed at $0.011 per 1,000 neurons.
- **Estimated cost per check:** 1,024 image tokens plus about 500 tokens of state and questions ≈ 1.5k tokens ≈ **5 neurons**.
- **Estimated cost of today's Llama scan:** about 25–40 neurons. Not measured yet; the response `usage` will tell.
- The main scanner and verification **share** the same 10k neurons per day.

Guards in this design:
1. Kill switch `VERIFY_ENABLED` (default **off**).
2. A server-side daily cap, `VERIFY_DAILY_NEURON_CAP` (default 1,500, about 15 % of the pool), counted in a new `consume_ai_budget('verify', est)` RPC. It **fails closed** ("skipped").
3. Verification only for the cases in §4.
4. Actual `usage` is logged per call.
5. Workers Free remains the final hard stop.

## 4. When to verify (client rule, `src/features/scanVerify/shouldVerify.ts`)
Run it only when one of these holds:
- the status is not `identified` / `identified_model`;
- `calibrated_confidence.overall` is below the threshold;
- there are 2 or more candidates, or any contradictions;
- the rarity is epic, legendary or mythic.

Raw `*_score` values are **not** trusted, because they default to 0.95 when missing (`analyze.ts:315`).

## 5. Design (all new files, outside the protected set)
| File | Role |
|---|---|
| `api/verify-vehicle.js` | Vercel function in plain JS with its own small build (not `scripts/build_api.mjs`, which is protected). Bearer auth (pattern: `src/api/account/delete.ts`), kill switch, budget RPC, calls `@cf/cloudflare/clef-flash`. |
| `docs/ui-migration/db/migrations/…_ai_budget.sql` | `consume_ai_budget(kind, units)` with a daily cap; plus `scan_verifications` (scan id, candidates, answer, probabilities, neurons, latency), owner and admin read. |
| `src/features/scanVerify/{shouldVerify,verifyClient}.ts` | The rule above; calls the function after a result arrives. `src/features` is allowed to call `/api` (lint boundary). |
| `scripts/scan-verify/benchmark.mjs` | Dry run by default. `--live` only with the owner's OK, a neuron cap and the labelled photo set. |

What it asks clef-flash:
- `choice best_match` over the scanner's candidate ids plus `none_of_these`;
- `score year_range_plausible`;
- `score variant_plausible`.

The state carries make, model, generation, variant and years per candidate. The image is the same downscaled JPEG the scanner used.

**It never changes the protected result's make, model, variant or year.** Its output is a separate signal.

## 6. Phases
- **B1 (offline):**
  - schema adapter and unit tests on recorded responses;
  - the benchmark script, dry run.
- **B2 (shadow):** log agreement only; nothing shown to users.
- **B3 (UI, only if B2 shows value):**
  - "Verified" when it agrees with high probability;
  - "Needs another look" when it picks `none` with high probability.

## 7. Accuracy risks
- A 9B decision model may not separate close generations or years (for example 996 vs 997). That would cause false "none" answers, which is why phase B2 only logs.
- It makes more "uncertain" outcomes possible. It must never upgrade specificity.
- **Benchmark gap:** no "173-car dataset" was found in the repo. Found instead:
  - 178 recorded cases without images;
  - a 923-entry golden manifest whose images are missing;
  - 21 real photos.
  **Owner:** where is the labelled set (OQ-L8)?
- **Licences:** read the Meta Llama 3.2 licence and acceptable-use policy (we were told it has an EU multimodal clause; UNVERIFIED), and the clef-flash licence.

## 8. Separate item (owner's Countach report): uncatalogued cars
- The classic Countach is not in the 150-variant catalogue (only the 2022 LPI 800-4, with no reference images). So "Model uncertain" is the designed, honest result.
- **Proposal** (protected scanner, guard window):
  - show "Make Model · not in the catalogue yet" when the AI is sure of a model that the catalogue lacks: no specs, no rarity, no value;
  - log these to grow the catalogue by demand.
- Not started. It waits for the owner after the legal sprint.
