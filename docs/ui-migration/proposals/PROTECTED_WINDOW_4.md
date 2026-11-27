# Protected-change window 4: show the AI's guess for cars outside the catalogue

> Owner request (2026-11-27): "I want something that can guess out of its catalogue as well."
> Read-only trace done 2026-11-27. Nothing changed yet. Three protected files; the guard lift is in §5.

## 1. What happens today (traced)
1. **The AI does name the car.** `cloudflareVisionProvider.ts` keeps the AI's own answer as `rawMake` / `rawModel` and puts it in the result as `canonicalResult.raw_provider_identity` (line 1338), for example "Lamborghini Countach".
2. **The catalogue check then throws the name away** by design (lines 912–917: "The raw VLM guess is never a valid fallback"). If the catalogue can't confirm a model, the result becomes `status: 'uncertain'` with the make only.
3. **The server response builder** `formatScanResponse` (`src/api/analyze.ts:252`) already has a **"not in catalogue"** outcome (`status: 'not_in_catalogue'`) with these properties:
   - `in_catalogue: false` and `collectible_eligible: false`;
   - **all specs zeroed, `rarity: 'common'`** (lines 384–397);
   - the text "Spotted X! This vehicle is not currently in Apex's launch collectible catalogue."
   Only the v2 pipeline uses it. Production runs v1, so it never appears.
4. **The app** already handles `not_in_catalogue`: `aiVisionService.ts:669` passes the name and marks it not collectible. `ScannerModal.tsx` mints a card from it. With the server's zeroed specs, the card has **no specs** and **Common rarity** (line 496 falls back to the server's `'common'`).
5. Problem in `ScannerModal.tsx`: its progress texts would say "Lamborghini Countach **Confirmed**" (line 475) and "Model Family Architecture **Confirmed**" (line 481). Untrue for a guess.

## 2. The change (small; the AI's guess is only ever labelled as a guess)
### A. `src/api/analyze.ts` (and the same lines by hand in `api/analyze.js`, the esbuild bundle; `scripts/build_api.mjs` is never-run)
- `function formatScanResponse` becomes `export function formatScanResponse`, so it can be tested offline.
- At the top of `formatScanResponse`, before `resolvedStatus`, add the guess rule. It applies only when **all** of these hold:
  - v1 result (`!v2`);
  - `canon.status === 'uncertain'` or `canon.specificity_level === 'make'`;
  - the AI's `raw_provider_identity` starts with the **same make** the scanner settled on;
  - what follows is a real model name: not empty, not "Unknown", "uncertain", "null" or "N/A", and at most 60 characters.

  Then:
  - `resolvedStatus = 'not_in_catalogue'`;
  - model = the AI's model text;
  - `reason` = "AI guess: {Make Model}. Not verified by the Apex catalogue, so it has no specs or rarity yet."

  Everything else stays as the existing `not_in_catalogue` path already works: specs 0, rarity common, not collectible, no canonical id.
- **Unchanged:**
  - rejected or not-a-car results;
  - provider errors and quota exhaustion (their raw identity is "Unknown");
  - a different make (when the scanner corrected the make, the raw guess is ignored);
  - every identified catalogue car;
  - the whole v2 pipeline.

### B. `src/components/scanner/ScannerModal.tsx`: honest progress texts only
- If `aiResult.status === 'not_in_catalogue'`:
  - stage 2: "{Make Model} · AI guess";
  - stage 3: "Not in the catalogue yet · no specs".
- No change to minting, rarity, the image pipeline, timeouts or the offline fallback.

### C. Outside the guard (same session, not protected)
- `RelicCard` / card detail: a small "AI guess" tag when `identificationStatus === 'not_in_catalogue'`.

## 3. What the user sees
"**Lamborghini Countach** · AI guess", no horsepower, top speed or value, Common rarity and Common XP.
Catalogue cars are exactly as before.

## 4. Tests (all offline)
- New `scripts/ui-migration/test-ai-guess.ts` (tsx, no-network preload). It calls the exported `formatScanResponse` with fixture results:
  - Countach-style uncertain result with raw "Lamborghini Countach" → `not_in_catalogue`, model "Countach", specs 0, rarity common, not collectible, no canonical id;
  - raw "Unknown" → unchanged uncertain;
  - raw guess of a different make → unchanged;
  - raw "Lamborghini Model Uncertain" → unchanged;
  - an identified catalogue car → byte-identical to before;
  - rejected / not-a-car → unchanged;
  - quota exhausted → unchanged;
  - v2 result → unchanged.
- The same test run against `api/analyze.js` (the bundle), to prove the hand edit matches.
- `npm run test:scanner` must stay **12/15 = baseline**. Also `tsc -b`, lint, `test:ui:e2e`, and `node --check api/analyze.js`.

## 5. Lifting the guard (owner) for exactly these three files
1. `.claude/settings.json`, in `permissions.deny`, delete these three lines. **Match them by text, not line number**: deleting one shifts the others.
   - `"Edit(/src/api/analyze.ts)",` (currently line 11)
   - `"Edit(/api/analyze.js)",` (currently line 13)
   - `"Edit(/src/components/scanner/ScannerModal.tsx)",` (currently line 32)
2. `docs/ui-migration/PROTECTED_FILES.md`, in the protected block, put `# ` at the **start** of these three lines (not at the end):
   - `src/api/analyze.ts …` (line 23)
   - `api/analyze.js …` (line 25)
   - `src/components/scanner/ScannerModal.tsx …` (line 48)
3. **Restart Claude Code** (permission rules are read at session start), then say **"guard lifted"**.
4. I do the whole window in **one turn**:
   - edit, then run all the checks;
   - put the guard back: `git checkout -- .claude/settings.json docs/ui-migration/PROTECTED_FILES.md`;
   - commit A (code + test), commit B (checksums + BASE_COMMIT), commit C (GUARD_COMMIT).

   If any check fails, I revert the three files, put the guard back, and report instead.
5. Check afterwards: `git diff .claude/settings.json docs/ui-migration/PROTECTED_FILES.md` prints nothing.

## 6. Accuracy benchmark (separate; needs your OK and photos)
`scripts/scan-verify/benchmark-open.mjs` (new, outside the guard). It is a **dry run** unless run with `--live --cap=4000`.
- **Input:** a folder of labelled photos of cars **outside** the catalogue, plus a few inside it as a control. Labels are in the file names, for example `Lamborghini__Countach__LP5000QV__1985.jpg`.
- **What it does:** sends each photo to Cloudflare with Llama 3.2 11B (today's model) and Llama 4 Scout. It asks for make, model, generation and year, plus guessed horsepower, top speed and 0–100, then compares them with the labels and sourced specs.
- **Report:**
  - make, model and generation accuracy;
  - how often each model is confidently wrong;
  - average spec error;
  - neurons per photo, measured.
- **Safety:** it stops when the neuron cap is reached (default 4,000 ≈ 12 photos per model at ~165 neurons each), so users keep most of the free allowance. Run it after 00:00 UTC.
- **Needs:**
  - your explicit OK (project rule 6 forbids live AI scripts by default);
  - 20–30 labelled photos (your own, or Wikimedia Commons files I list for your OK first);
  - the Cloudflare credentials already in `.env.local`, read by the script and never printed.
- **Outcome:** whether guessed specs are good enough to show as "AI estimate", and whether Llama 4 Scout is worth its ~2× cost.
