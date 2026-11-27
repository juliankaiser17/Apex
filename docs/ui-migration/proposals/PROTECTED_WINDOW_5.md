# Protected-change window 5: a second AI model checks every "AI guess"

> Owner request (2026-11-27): "do Window 5: the two-model check for AI guesses from PROGRESS.md".
> Owner decisions in that session:
> 1. **Show the guess only when both models agree**; otherwise the result is make-only.
> 2. **If Scout errors or times out, that counts as no agreement.**
>
> Guard lifted by the owner for `src/api/analyze.ts`, `api/analyze.js` and `ScannerModal.tsx`. `ScannerModal.tsx` was
> not edited: its window-4 texts ("· AI guess", "Not in the catalogue yet · no specs") stay true.
> Start commit `adb4815`.

## Why
Window 4 shows Llama 3.2's own model name when the catalogue confirms only the make. The 2026-11-27 benchmarks (41 photos):
- Llama 3.2 alone was right 29/41 (71 %).
- When Llama 4 Scout named the same car, the guess was right 14/15 (93 %).

The agreement rule replayed on those 41 pairs gives 15 guesses shown, 14 right. The miss is the Revuelto, which both models called a Sián. The other 26 photos get make-only.

## Change (`src/api/analyze.ts`, the same hand edit in `api/analyze.js`)
- **New exports:**
  - `carNameKey`;
  - `secondOpinionAgrees(make, model, scout)`: same make, or the same first word (Mercedes-Benz / Mercedes-AMG); model equal, or one contained in the other as whole words (at least 2 characters), after removing a repeated make; "unknown", "uncertain" and empty never agree;
  - `askSecondOpinion(image, { accountId, token, timeoutMs, fetchImpl })`;
  - `SECOND_OPINION_MODEL` = `@cf/meta/llama-4-scout-17b-16e-instruct`.
- **The Scout call:**
  - Cloudflare's OpenAI-compatible `/ai/v1/chat/completions`, the request shape the benchmark used live;
  - a JSON-only make / model prompt that never contains Llama's answer; `max_tokens` 60, temperature 0.1, and an abort timeout;
  - returns null on any problem; never logs the token or the photo.
- **`formatScanResponse(r, { aiGuessConfirmed })`:** the AI guess appears only with `aiGuessConfirmed === true`. Without it, the response is exactly the pre-window-4 make-only result. New reason text: "AI guess: X. Two AI models agreed, but it is not verified by the Apex catalogue, so it has no specs or rarity yet."
- **Handler:**
  - Scout is called **only** when `aiGuessModelFor` finds a guess. Catalogue cars, rejects, provider errors and v2 make no extra call.
  - Time limit `min(10 s, 30 s − time since the request started)`; the check is skipped below 2 s.
  - One log line, `[api/analyze] ai_guess_check`: `{ agreed, ms, scout, reason: agree | disagree | timeout | error | no_credentials }`.
  - The image-hash cache keeps the final answer.
- **New kill switch:** `AI_GUESS_ENABLED=false` turns the guess path off: no Scout call, make only.

## Cost and time
- Only scans on the guess path pay for the check: about 40–50 neurons each (Scout measured at 38–53 per call).
- About 5.5 s at the median, 9.2 s at worst in the benchmark.

## Tests (offline)
- `scripts/ui-migration/test-ai-guess.ts` (source and bundle, no-network preload): 130 PASS, 0 FAIL:
  - window-4 cases with confirmation;
  - the same cases without it, which give make only;
  - the agreement table from the benchmark pairs;
  - the Scout call with a stub fetch: replies, HTTP 500, bad JSON, timeout, no credentials, nothing secret logged;
  - source and bundle identical.
- `test:scanner` 12/15 = baseline.
