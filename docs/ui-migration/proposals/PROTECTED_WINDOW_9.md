# Protected-change window 9: CarNET-first recognition, Play Integrity monitor mode, admin key (0a + 0b + window 9)

> Owner grants (2026-12-13):
> - The CarNET-first task: "protected window for the scanner/API files involved; plan first, wait for my OK". The plan
>   was approved.
> - "Before starting window 9, confirm the three pre-release fixes (admin key, Play Integrity monitor mode,
>   local-rarity privacy) are done and on update1/polish; if not, do those first."
> - "I approve --no-verify only for the window 9 commits in the same pattern as window 8; ask me before using it."
>
> Owner, 2026-12-13: "guard lifted. Yes: my --no-verify approval covers 0a (admin key) and 0b (Play Integrity
> wiring) together with window 9, in the same commit pattern as window 8 … Keep CARNET_ENABLED=false and Play
> Integrity in monitor mode only."
>
> Status: **landed** (see PROGRESS, "window 9 landed"). Edits as in section 3 below, plus one unprotected fix found by
> the new handler test: `carnetClient.ts` now enforces `CARNET_TIMEOUT_MS` with a race, so a request that ignores
> its abort can no longer hold a scan for 20 s. Before the lift, the unprotected work was committed in:
>
> | Commit | What |
> |---|---|
> | `a6efbbe` | 0c local-rarity privacy (SQL) |
> | `429f854` | CarNET server modules + budget migration |
> | `d44349b` | Play Integrity plugin package, server monitor, `integrity_events` migration, header helper, CarNET credit line + e2e |
>
> Nothing calls them yet. This window wires them in and fixes the admin route. 0a and 0b are in this window
> because they touch the same protected files. **Your `--no-verify` OK for window 9 would cover them only if you say
> so.**

## Files (5 protected; nothing else protected changes)
| File | Edit |
|---|---|
| `api/admin/ai-control.js` | **0a.** `ADMIN_API_KEY` only, 32+ characters, else 503. `x-admin-key` header only, compared in constant time. |
| `src/api/analyze.ts` | **W9:** CarNET path before the pipeline; merge for multi-variant generations; `recognition_source` / `credit`; `recognition_path` log. **0b:** Play Integrity monitor alongside. **Both:** 2 headers in the CORS list. |
| `api/analyze.js` | esbuild output of the above (`analyze.ts` only; see "Bundle"). |
| `src/services/aiVisionService.ts` | Sends `X-Apex-App-Build` + `X-Apex-Integrity` (helper `scanRequestHeaders.ts`). Passes `recognition_source` through `parseBackendResponse`. |
| `src/components/scanner/ScannerModal.tsx` | 2 lines: keep `recognition_source` on the new card and pass it to `DiscoveryReveal`. |

**Not touched:**
- `src/ai-engine/**`, the registry, `vehicleDatabase.ts`, scan RPCs, `record_car_scan`.
- `playIntegrityService.ts` and `verifyIntegrity.ts`: only their exports are used.
- The protected Android Java folder and `android/app/build.gradle`. The plugin is a local package in
  `native/play-integrity` that the release shell picks up from this repo's plugin list after `npm install` and the
  Android sync.

## Owner steps (guard lift, as in window 8)
1. In `.claude/settings.json`, remove these deny lines:
   - `"Edit(/api/admin/**)"`
   - `"Edit(/src/api/analyze.ts)"`
   - `"Edit(/api/analyze.js)"`
   - `"Edit(/src/services/aiVisionService.ts)"`
   - `"Edit(/src/components/scanner/ScannerModal.tsx)"`
2. In `docs/ui-migration/PROTECTED_FILES.md`, comment out the same 5 lines (`api/admin/**`, `src/api/analyze.ts`,
   `api/analyze.js`, `src/services/aiVisionService.ts`, `src/components/scanner/ScannerModal.tsx`).
3. Restart Claude Code and say "guard lifted".

## Claude, after the lift
1. Make exactly the edits below. `git diff --stat` must show only those 5 protected files, plus `PROGRESS.md`,
   `DECISIONS.md` (D57) and this file.
2. **Bundle:** build `api/analyze.js` from `src/api/analyze.ts` alone with esbuild, using `build_api.mjs`'s options
   (bundle, node, esm, packages external). `build:api` itself also rewrites the 3 other bundles, so it is not used.
   - Checked 2026-12-13: a fresh build of today's source equals the committed bundle except that the decision-V6
     block moves and `const` becomes `var`.
   - It also drops 3 unused exports (`decisionV6`, `scannerDecisionMode`, `agreesViaCatalogue`; nothing imports them
     from the bundle).
   - `test-ai-guess.ts` checks source = bundle.
3. **Gates:**
   - `test:scanner` 12/15 = baseline (the same 3).
   - New and earlier tests: `test-carnet.ts`, `test-carnet-budget-sql.mjs`, `test-integrity-monitor.ts`,
     `test-admin-key.mjs`, `test-ai-guess.ts`, and the handler test below.
   - Type check, lint, e2e parts 1 + 2, build + bundle audit. The audit must find no CarNET key or Google
     service-account text in the client bundle; the header names and credit text are expected.
4. **Handler test:** `scripts/ui-migration/test-analyze-carnet.ts` runs `/api/analyze`'s handler with the engine and
   network stubbed:
   - **flag off:** response bytes identical to today, no CarNET, no database call;
   - **flag on:**
     - single variant: CarNET answer with the credit, the pipeline not called;
     - multi-variant agree / disagree;
     - 429 / 5xx / timeout / bad JSON / gated: today's pipeline answers, `recognition_source: 'pipeline'`;
   - **integrity monitor:** never changes the response.
5. Re-protect:
   - restore the 5 deny lines and the PROTECTED_FILES.md lines;
   - regenerate checksums;
   - update `BASELINE.md`;
   - `check:protected` OK.

   Commits, as in window 8: the window commit (`--no-verify`, **asked first**), then checksums + BASE_COMMIT
   (`--no-verify`, asked), then GUARD_COMMIT (normal).
6. Record in PROGRESS.md and DECISIONS D57. No push, no deploy.

## The edits

### 0a `api/admin/ai-control.js` (handler at the end of the file)
```js
// api/admin/ai-control.ts
import { createHash as adminKeyHash, timingSafeEqual as adminKeyEqual } from "node:crypto";
function adminKeyMatches(given, expected) {
  return adminKeyEqual(adminKeyHash("sha256").update(String(given)).digest(), adminKeyHash("sha256").update(String(expected)).digest());
}
async function handler(req, res) {
  const adminSecret = String(process.env.ADMIN_API_KEY || "").trim();
  if (adminSecret.length < 32) {
    return res.status(503).json({ error: "Admin API is disabled." });
  }
  const given = req.headers["x-admin-key"];
  const reqKey = typeof given === "string" ? given.trim() : "";
  if (!reqKey || !adminKeyMatches(reqKey, adminSecret)) {
    return res.status(401).json({ error: "Unauthorized: Valid admin credentials required." });
  }
  // … unchanged from here
```
- `test-admin-key.mjs` fails 4/10 today: `Authorization` opens it, the service-role key works as a fallback, and a
  short key is accepted. It must pass 10/10 after the edit.
- No app code calls this route.
- **You:** set `ADMIN_API_KEY` (32+ random characters) in Vercel only if you want the route; otherwise it stays off
  (503).

### `src/api/analyze.ts`
- **CORS allow-headers:** `'Content-Type, Authorization, apikey, x-client-info, x-apex-app-build, x-apex-integrity'`.
  This is for the web app; native builds use `CapacitorHttp`, so there is no preflight.
- **Imports:**
  - `carnetConfig`, `appBuildFrom` from `./carnet/carnetConfig`;
  - `tryCarnet`, `carnetScanResult`, `mergeMultiVariant`, `withSource` from `./carnet/carnetPath`;
  - `monitorIntegrity` from `./integrity/playIntegrityMonitor`.
- **After the image-hash cache check, before `apexEngine.ingestScan`:**
  ```ts
  // Window 9 (D57) + Part 0b. CARNET_ENABLED and INTEGRITY_MODE are off by default; off = today's response bytes.
  const carnetCfg = carnetConfig();
  const appBuild = appBuildFrom(req.headers['x-apex-app-build']);
  const integrityHeader = req.headers['x-apex-integrity'];
  const integrityP = monitorIntegrity({
    token: typeof integrityHeader === 'string' ? integrityHeader : null, imageSha256, appBuild,
    minAppBuild: carnetCfg.minAppBuild, userId: authenticatedUserId, db: supabase
  }).then(r => { if (r.mode !== 'off') console.log('[api/analyze] integrity', { tier: r.tier, reason: r.reason, ms: r.ms }); return r; });
  const carnet = await tryCarnet({ cfg: carnetCfg, appBuild, bytes: imageBytes, imageSha256, db: supabase });
  if (carnet.path !== 'off') console.log('[api/analyze] recognition_path', { path: carnet.path, reason: carnet.reason, prob: carnet.prob, ms: carnet.ms });
  if (carnet.answer && carnet.answer.ids.length === 1) {
    const r = carnetScanResult(carnet.answer.ids[0], carnet.answer, imageSha256, false);
    if (r) {
      const responsePayload = withSource(formatScanResponse(r), 'carnet');
      scanResultImageCache.set(versionedCacheKey, { responsePayload, timestamp: Date.now() });
      await integrityP;
      return res.status(200).json(responsePayload);
    }
  }
  ```
- **In the success branch, after the decision-V6 block, before the debug trace:**
  ```ts
  if (carnet.answer && carnet.answer.ids.length > 1) {
    const merged = mergeMultiVariant(responsePayload, carnet.answer, imageSha256, formatScanResponse);
    console.log('[api/analyze] carnet_variant', { agreed: merged.agreed });
    responsePayload = merged.payload;
  } else if (carnet.path !== 'off') {
    responsePayload = withSource(responsePayload, 'pipeline');
  }
  ```
  and `await integrityP;` right before `return res.status(200).json(responsePayload);`.
- **Order of checks:** login, the per-user scan quota and the rate limits run before CarNET, exactly as today, so a
  CarNET answer counts as a scan.

### `src/services/aiVisionService.ts`
- `import { scanRequestHeaders } from './scanRequestHeaders';`
- Before `executePost`: `const extraHeaders = await scanRequestHeaders(photoDataUrl);` (≤ ~600 ms, never throws).
  In `executePost`, `Object.assign(headers, extraHeaders);` after the `Authorization` line.
- `AiIdentificationPayload`: `recognition_source?: string;`.
  `parseBackendResponse`'s main return gets
  `recognition_source: typeof r.recognition_source === 'string' ? r.recognition_source : undefined,`.

### `src/components/scanner/ScannerModal.tsx`
- Next to `(newCard as any).canonicalVehicleId = …`:
  `(newCard as any).recognitionSource = aiResult?.recognition_source || null;`
- `<DiscoveryReveal … recognitionSource={(createdCard as any).recognitionSource ?? null}`

  `DiscoveryReveal` already shows the "Powered by CarNET" link when the source is `'carnet'` (`d44349b`, e2e passed).

## Behaviour notes
- **"Variant uncertain"** (a multi-variant generation where the pipeline disagrees or is unsure):
  - the server answers `identified_model`, base record of the generation, no trim, still collectible;
  - the app's status list has no `identified_model`, so it shows it as `uncertain`, with "Try Another Angle for Exact
    Trim". Today's pipeline `identified_model` answers already look like this.
- **The image-hash cache** keeps a CarNET answer for 24 h like any other. If an old build sent the very same photo,
  it would get that answer without a visible credit. This is accepted; identical photo bytes from two builds are
  practically impossible.
- **Latency:**
  - a CarNET answer takes about 0.6 s (p50) plus the slot wait (≤ 1.5 s);
  - on a fallback, CarNET adds at most `CARNET_MAX_WAIT_MS` + `CARNET_TIMEOUT_MS` (≈ 4 s) inside the 35 s budget;
  - the integrity check runs alongside and is capped at 1.5 s.

## For you before turning anything on
| What | Steps |
|---|---|
| CarNET | Apply `2026-12-14_carnet_budget.sql`. Deploy with `CARNET_ENABLED=false` and `CARNET_API_KEY`. Accuracy test. Then `CARNET_ENABLED=true`. |
| Play Integrity | Apply `2026-12-14_integrity_events.sql`. Cloud project `487589193595` is linked and built into the plugin (no `capacitor.config.ts` edit); create the service account in that project. Set `PLAY_INTEGRITY_SA_JSON` and `INTEGRITY_MODE=monitor` (`APPLY_integrity_events.md`). |
| Admin route | `ADMIN_API_KEY` (32+ characters), or leave it unset to keep the route off. |
| Release 1.1.0 / 33 | `npm install ./native/play-integrity`. Build. Your Android sync. Re-baseline. Gradle. |
