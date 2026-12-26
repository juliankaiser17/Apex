# Window 12: Claude only where Anthropic allows it

**Status (2026-12-25): dropped by the owner** ("Drop the country check"). The edit was applied, tested and taken out again. Before Haiku is
switched on, unsupported countries must be kept out some other way: the committed `api/analyze.js` has no country check at all.

**Why:** Anthropic's Supported Regions Policy (effective 2026-11-12) does not list Hong Kong, Macao or mainland China. It
covers people using Claude while they are there. https://www.anthropic.com/legal/supported-regions

**What players notice:** nothing. Outside the listed countries, or when the country is unknown, today's scanner answers.

## The one protected edit: `src/api/analyze.ts`
```diff
   const haiku = await tryClaude({
-    cfg: claudeConfig(), appBuild, bytes: imageBytes, imageSha256, db: supabase, startedMs: requestStartMs, format: formatScanResponse
+    cfg: claudeConfig(), appBuild, bytes: imageBytes, imageSha256, db: supabase, startedMs: requestStartMs, format: formatScanResponse,
+    country: req.headers['x-vercel-ip-country'] // Claude is not offered everywhere (claude/regions.ts)
   });
```
The exact text is `COUNTRY_EDIT` in `scripts/ui-migration/haiku-protected-edits.mjs`; the tests build the app with it in memory.

Already written, not protected: the country list (`src/api/claude/regions.ts`) and the check at the top of `tryClaude()`.
**Safe by default:** without this edit no country arrives, so Haiku answers nobody, even with `CLAUDE_SCAN_ENABLED=true`.

## Order
1. The owner lifts the guard for `src/api/analyze.ts`. Claude applies the edit, runs every test, re-protects.
2. The owner runs `npm run build:api` (`api/analyze.js`) and Claude re-protects it.
3. Then the remaining steps of `PROTECTED_WINDOW_11.md`.

## Limits
- The country comes from the IP address (Vercel's header), so a VPN can hide it. It is not stored or logged.
- Ukraine is left out: some of its regions are excluded and the check only sees the country.
- It does not make a Hong Kong **company** allowed: the policy also excludes companies based there or majority-owned from
  there, wherever their users are. Ask Anthropic or a lawyer before setting one up.
- The list is a copy. Compare it with the page before launch and when Anthropic announces a change.
