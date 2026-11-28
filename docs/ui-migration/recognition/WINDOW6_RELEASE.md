# Window 6 release packet

**Verdict: NO-GO for `SCANNER_DECISION_V6=on`. Recommended: `shadow` once the patch is applied and deployed, otherwise `off`.**

**Why not on:**
- The gate requires held-out raw-right → make-only to drop. It stayed 6 → 6, and held-out model accuracy stayed 5/14 → 5/14.
- Wrong-but-confident, calls per scan and the schema all pass.
- V6 on is safe, but on held-out it only fixes display (no "Unknown" generation, "McLaren" spelling).

**Why shadow:**
- It is byte-identical for users (golden test, 0 / 41 differ).
- It logs the raw model answer next to the shown answer on every real scan, at zero neurons. That is the evidence the next fix needs.

## The scanner is unchanged until the owner acts
Nothing is deployed and nothing is pushed. Branch `scanner/window6`, protected files untouched. The other release work goes ahead independently.

## Steps (owner)
1. **Lift the guard** for `src/api/analyze.ts` and `api/analyze.js` only (`WINDOW6_PROPOSAL.md`, "Guard lift"), then restart Claude Code.
2. **Apply the patch:** `node scripts/scan-verify/window6/apply-window6.mjs .`, then the tests listed in the proposal.
3. **Put the guard back**, then commit A / B / C as in window 5.
4. **Vercel:** add the environment variable `SCANNER_DECISION_V6` = `shadow` (Production), then redeploy (the usual deploy). No app build: the change is server-only, and the client ignores the extra log line.
5. **Smoke test on a real device** (5 scans):

| Scan | Expected |
|---|---|
| Everyday car (e.g. a Golf) | the same result as before the deploy |
| Supercar in the catalogue | the same as before |
| Car outside the catalogue | the same as before (AI guess or make only) |
| Bad, blurry photo | the same as before |
| Not a car (a toy) | the same as before |

   For each scan, check the Vercel function logs for one `[api/analyze] decision_v6` line.
6. **After about a week of shadow logs:** count `raw` (the model's answer) vs `old.model == null` to get the real make-only rate, then decide on the live run card and the classifier changes.

## Rollback
Set `SCANNER_DECISION_V6` to `off` (or delete it) and redeploy: about 2–3 minutes for a Vercel redeploy. Backup: `git revert <window 6 commit A>`.
