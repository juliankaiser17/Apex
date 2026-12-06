# Protected-change window 7: monthly scan limit message in `/api/analyze`

> Owner grant (2026-12-06, Update 1): "add a separate code (USER_MONTHLY_LIMIT_EXCEEDED) and fix the /api/analyze
> message so it says the monthly limit resets on the 1st. I grant a protected window for /api/analyze ONLY for that
> error-code/message mapping. No other scanner changes."
>
> Status: **done 2026-12-06** (owner: "guard lifted"; start commit `404074c`; guard lines restored after the edit).
> Tests: `test-scan-quota.mjs` 39/39 (monthly scenario added), `test-ai-guess.ts` ALL PASSED, `test:scanner` 12/15 =
> baseline. Not deployed.
> Window 6 is the scan-verify window in DECISIONS D46.

## Why
`2026-12-06_scan_tiers.sql` refuses the 301st Pro scan of a calendar month with the new code
`USER_MONTHLY_LIMIT_EXCEEDED` (`scope: "month"`, `cap` = month cap, `resets_at` = 1st of next month, UTC).
`/api/analyze` answers every refusal code it does not know with 503 "Scanner is busy". So without this change a Pro
user at the monthly cap would see "Scanner is busy" instead of the real reason.

## Change: one line added to `limitText`, nothing else
`src/api/analyze.ts` (line 719):
```diff
     const limitText: Record<string, string> = {
       USER_DAILY_LIMIT_EXCEEDED: `You have reached your daily scan limit of ${quota?.cap} scans. Limit resets tomorrow.`,
+      USER_MONTHLY_LIMIT_EXCEEDED: `You have reached your monthly scan limit of ${quota?.cap} scans. Limit resets on the 1st.`,
       GUEST_DAILY_LIMIT_EXCEEDED: 'Sign in to keep scanning today.',
```
`api/analyze.js` (line 41317, the esbuild output; the same hand edit as windows 4 and 5):
```diff
     const limitText = {
       USER_DAILY_LIMIT_EXCEEDED: `You have reached your daily scan limit of ${quota?.cap} scans. Limit resets tomorrow.`,
+      USER_MONTHLY_LIMIT_EXCEEDED: `You have reached your monthly scan limit of ${quota?.cap} scans. Limit resets on the 1st.`,
       GUEST_DAILY_LIMIT_EXCEEDED: "Sign in to keep scanning today.",
```
The existing 429 response then carries it unchanged: `{ error, code: "USER_MONTHLY_LIMIT_EXCEEDED", cap: 300, isPro,
resetsAt: <1st of next month>, retryAfter: 86400 }`. `retryAfter` stays 86400 (not part of the grant); the app does not
read it for scans.

Not changed: the daily message, the guest / IP messages, the 503 path, the quota call and its arguments, the AI path.
The app (`src/`) has no code map for these refusals; it shows the server's `error` text.

## Order with the database
This build must be **deployed on Vercel before `scan_tiers` is applied** (see `db/APPLY_scan_tiers.md`). Deployed
alone it changes nothing: today's `consume_scan_quota` never returns the new code.

## Steps
Owner:
1. In `.claude/settings.json` remove the two deny lines `Edit(/src/api/analyze.ts)` and `Edit(/api/analyze.js)`.
2. In `docs/ui-migration/PROTECTED_FILES.md` comment out the lines for `src/api/analyze.ts` and `api/analyze.js`.
3. Restart Claude Code and say "guard lifted".

Claude:
4. Make exactly the two one-line edits above. `git diff` must show 2 files, 1 added line each.
5. Run `npm run test:scanner` (expect 12/15 = baseline) and the analyze bundle tests from windows 4 / 5
   (`scripts/ui-migration/test-ai-guess.ts`, source and bundle identical).
6. Re-protect: restore the deny lines and PROTECTED_FILES.md, regenerate checksums, update `BASELINE.md`
   (BASE_COMMIT / GUARD_COMMIT), `npm run check:protected` OK. `--no-verify` only with the owner's OK.
7. Record in PROGRESS.md. No push, no deploy.
