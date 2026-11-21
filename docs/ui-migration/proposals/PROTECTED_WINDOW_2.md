# Protected-change window 2: retire the open scan endpoint, and the daily scan cap that really works (A3.1, A3.2) — PROPOSAL, NOT APPLIED

Status: written 2026-11-21, waiting for the owner's OK. Nothing below has been edited. Migration it depends on:
`db/migrations/2026-11-21_cost_guards.sql` (tested offline; owner applies). DECISIONS D24, D26.

## 1. In short
0. **Server, `/api/scans/ingest`** (`api/scans/ingest.js`, protected, bundle-only): answers 410 "retired" instead of
   sending any caller's image to the AI with no sign-in, no limit and no budget (review fix 1). The app never calls it
   (it scans through `/api/analyze`; `/api/scans/status` and `/api/scans/correct` stay as they are).
1. **Server, `/api/analyze`** (`src/api/analyze.ts` + its bundle `api/analyze.js`, protected): one call to the new
   `consume_scan_quota` before any AI call counts the scan on the server and checks the per-user daily cap (free 10,
   Pro 30) and the global daily budget, atomically, across all instances. It replaces the read of a counter nobody
   wrote. **Fails closed:** if the quota cannot be checked, no AI call ("Scanner is busy, try again later").
2. **Phone, free-scan gate** (`src/utils/scanLimit.ts`, protected): `FREE_DAILY_SCAN_LIMIT` 3 → 10, so the phone stops
   at the same number as the server (today the phone stops at 3 and the server says 10).
3. **Phone, busy text** (`src/services/aiVisionService.ts`, protected, optional): "Scanner busy, please try
   tomorrow!" → "Scanner is busy, try again later." (the brief's wording; the budget is a daily one, but a provider
   429 is usually minutes).
4. Even **without** this window, applying the migration already makes the existing analyze limits real (30 a minute,
   120 an hour, 300 a day per user / IP; 5,000 a day for guests; the idempotency key), because the function they
   call starts to exist. No deploy needed for that part.
5. The scanner suite must stay 12/15 (offline). The window runs in one turn, as window 1.

## 2. Order (each step needs the previous one)
1. You apply `2026-11-21_cost_guards.sql` (guide `db/APPLY_cost_guards.md`) and paste the check output.
2. You confirm in Vercel → Settings → Environment Variables (names only, never paste values) that
   `SUPABASE_SERVICE_ROLE_KEY` is set for Production. Without it `consume_scan_quota` cannot be called and, with this
   window, every signed-in scan would answer "Scanner is busy".
3. Optional env values (defaults in brackets): `USER_DAILY_SCAN_CAP` [10], `PRO_DAILY_SCAN_CAP` [30],
   `GLOBAL_DAILY_SCAN_BUDGET` [500], `GUEST_DAILY_SCAN_CAP` [3 per IP], `GUEST_DAILY_SCAN_BUDGET` [100, all guests,
   inside the global budget], `IP_DAILY_SCAN_CAP` [100 per IP, all accounts]. This is the kill switch: set `GLOBAL_DAILY_SCAN_BUDGET=0` to stop all AI scans
   ("Scanner is busy") without a code change (a redeploy applies new env values). `VISION_SCANNING_ENABLED=false`
   still works as before (maintenance message).
4. You lift the guard for exactly the files below (section 5), restart, say "guard lifted".
5. I apply the diffs, run the scanner suite (must be 12/15), the gate, put the guard back, commit (A: code; B: new
   checksums + BASE_COMMIT; C: GUARD_COMMIT), as in window 1.
6. You deploy to Vercel (server part) and ship the next app release (phone part).

## 3. The diffs

### 3.0 `api/scans/ingest.js` — retire the open AI endpoint (review fix 1)
Replace the whole `handler` function at the end of the file (it starts with `async function handler(req, res) {`
right after the `// api/scans/ingest.ts` comment and the `config` object, and ends just before `export {`):

```diff
 async function handler(req, res) {
-  if (req.method !== "POST") {
-    return res.status(405).json({ error: "Method not allowed: Must be POST." });
-  }
-  const { imageDataUrl, userId, idempotencyKey, priority, fileName, multiFrames } = req.body || {};
-  if (!imageDataUrl || typeof imageDataUrl !== "string") {
-    return res.status(400).json({ error: "Missing or invalid imageDataUrl." });
-  }
-  const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "127.0.0.1";
-  try {
-    const response = await apexEngine.ingestScan({
-      imageDataUrl,
-      userId: userId || "anon_user",
-      idempotencyKey,
-      priority: priority || "HIGH",
-      fileName,
-      clientIp,
-      multiFrames
-    });
-    return res.status(202).json({
-      success: true,
-      scan_id: response.scanId,
-      status: response.status,
-      queue_position: response.queuePosition,
-      estimated_wait_ms: response.estimatedWaitMs,
-      is_cached_hit: response.isCachedHit,
-      result: response.result,
-      trace_id: response.traceId
-    });
-  } catch (err) {
-    return res.status(500).json({
-      error: "Scan ingestion failed.",
-      message: err?.message
-    });
-  }
+  // Retired (DECISIONS D26, review fix 1): this endpoint sent any caller's image to the AI with no sign-in, no limit
+  // and no budget. The app scans through /api/analyze only, so nothing calls it. The engine above is left as it is.
+  res.setHeader("Cache-Control", "no-store");
+  return res.status(410).json({
+    error: "This endpoint is retired. Scans go through /api/analyze.",
+    code: "ENDPOINT_RETIRED"
+  });
 }
```
`node --check api/scans/ingest.js` must pass; `git diff --stat api/scans/ingest.js` must show only this function.
A new offline test (`scripts/ui-migration/test-ingest-retired.mjs`, written in the window) imports the handler with
`fetch` replaced by a function that throws, calls it with a POST body, and expects 410 and no `fetch` call.

### 3.1 `src/api/analyze.ts` — replace the whole block that starts with the comment
`// 4.1 Server-Side User Daily Scan Cap Enforcement` and ends just before
`// 4.2 Global Daily Free-Tier Budget Guard (Enforced BEFORE any AI provider call)` with:

```ts
  // 4.1 Scan quota, counted on the server for every scan, atomically, before any AI provider call (A3.1 / A3.2,
  // DECISIONS D24, D26 fix 2): per-user daily cap (Pro cap when the webhook has set Pro), guests per IP and from a
  // guest pool inside the global budget, every scan per IP across accounts, and the global daily budget.
  // Fails closed: if the quota cannot be checked, no AI call is made.
  {
    const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
    const freeCap = pipelineConfig.freeTierBudgets.userDailyScanCap;
    const proCap = num(process.env.PRO_DAILY_SCAN_CAP, 30);
    const globalCap = pipelineConfig.freeTierBudgets.globalDailyScanBudget;
    const guestIpCap = num(process.env.GUEST_DAILY_SCAN_CAP, 3);
    const guestPoolCap = num(process.env.GUEST_DAILY_SCAN_BUDGET, 100);
    const ipCap = num(process.env.IP_DAILY_SCAN_CAP, 100);
    let quota: { allowed?: boolean; code?: string; cap?: number | null; is_pro?: boolean; remaining?: number | null; resets_at?: string } | null = null;
    if (supabase) {
      try {
        const { data, error } = await supabase.rpc('consume_scan_quota', {
          p_user_id: authenticatedUserId,
          p_client_ip: clientIp,
          p_free_cap: freeCap,
          p_pro_cap: proCap,
          p_global_cap: globalCap,
          p_guest_ip_cap: guestIpCap,
          p_guest_pool_cap: guestPoolCap,
          p_ip_cap: ipCap
        });
        if (!error && data && typeof data.allowed === 'boolean') {
          quota = data;
        } else if (error) {
          console.warn('[api/analyze] scan quota check failed:', error.message);
        }
      } catch (err: any) {
        console.warn('[api/analyze] scan quota check error:', err?.message);
      }
    }
    const limitText: Record<string, string> = {
      USER_DAILY_LIMIT_EXCEEDED: `You have reached your daily scan limit of ${quota?.cap} scans. Limit resets tomorrow.`,
      GUEST_DAILY_LIMIT_EXCEEDED: 'Sign in to keep scanning today.',
      GUEST_BUDGET_EXHAUSTED: 'Sign in to keep scanning today.',
      IP_DAILY_LIMIT_EXCEEDED: 'Too many scans from this network today. Try again tomorrow.'
    };
    if (!quota || (!quota.allowed && !limitText[quota.code || ''])) {
      return res.status(503).json({
        error: 'Scanner is busy, try again later.',
        code: 'SCANNER_BUSY',
        maintenance: false
      });
    }
    if (!quota.allowed) {
      return res.status(429).json({
        error: limitText[quota.code as string],
        code: quota.code,
        cap: quota.cap ?? null,
        isPro: quota.is_pro === true,
        resetsAt: quota.resets_at,
        retryAfter: 86400
      });
    }
    if (typeof quota.remaining === 'number') {
      res.setHeader('X-Scans-Remaining', String(quota.remaining));
    }
  }

```

Not changed: the old in-memory counter in 4.2 stays as a second net (per instance, 500 by default, never stricter
than the global budget). The old block's log line printed the user id; the new lines print no id (A4 "logs").

### 3.2 `api/analyze.js` (the esbuild bundle Vercel runs) — the same change by hand
`scripts/build_api.mjs` is on the never-run list (it rewrites every bundle). So the same block is replaced by hand:
the lines from `  if (authenticatedUserId && supabase) {` (the one followed by
`const { data: prof } = await supabase.from("profiles").select("daily_scans_count, daily_scans_reset_at")`) to the
`  }` just before `  if (!checkAndConsumeFreeTierGlobalBudget()) {` become the JavaScript of 3.1 (the same code
without the type annotation on `quota` and with `err?.message` for `err: any`). After the edit, `git diff --stat
api/analyze.js` must show only that block (about 30 lines out, 45 in), and `node --check api/analyze.js` must pass.

### 3.3 `src/utils/scanLimit.ts`
```diff
-export const FREE_DAILY_SCAN_LIMIT = 3;
+export const FREE_DAILY_SCAN_LIMIT = 10;
```
Pro users: the phone already lets `isPremium` users scan without its gate. Since review fix 4 nothing sets it (the
mock "Enthusiast" purchase is gone and `src/features/pro/mockPremiumReset.ts` clears an old value); the Pro build
(Part C) will set it from the server's entitlement (`apex_entitlements`, review fix 8), so the phone gate never stops
a Pro user before the server's 30, and a value set by hand on a phone still stops at the server's 10.

### 3.4 `src/services/aiVisionService.ts` (optional; text only)
Two lines, both `reason: 'Scanner busy, please try tomorrow!'` / `? 'Scanner busy, please try tomorrow!'`
→ `'Scanner is busy, try again later.'`.

## 4. What is true after the window
| Rule (brief A3.1 / A3.2) | After | Checked by |
|---|---|---|
| No AI call without sign-in, cap and budget | Yes: `/api/scans/ingest` answers 410; `/api/analyze` is the only scan door | `test-ingest-retired.mjs`, `node --check` |
| The counter increments on every scan on the server | Yes: `consume_scan_quota` runs once per `/api/analyze` request that passes validation, before the cache and any AI call | PGlite 69/69 (`test-cost-guards-sql.mjs`); scanner suite 12/15 |
| Over-cap requests are rejected before any AI call | Yes (429 `USER_DAILY_LIMIT_EXCEEDED`) | same |
| Free 10 / Pro 30 | Yes; Pro read from `apex_entitlements` (`is_pro` + `pro_expires_at`, webhook only, C6; review fix 8), the count from `apex_scan_usage` (not readable by anyone) | PGlite: Pro allowed at 11, refused at 31, expired Pro = 10 |
| A user cannot reset their own counter | Yes: the count is in `apex_scan_usage` (no app access), profiles cannot be deleted by the app (fix 7), and the profile guard keeps xp / coins for app writes | PGlite |
| Global daily budget across all instances, configurable | Yes (`GLOBAL_DAILY_SCAN_BUDGET`, UTC day); answer "Scanner is busy, try again later." | PGlite: 4th of 3 refused, not counted for the user |
| Guests | 3 a day per IP and 100 a day for all guests together (inside the global budget); a guest with no IP is refused. A capped user who drops the sign-in token gets only those 3 | PGlite (fix 2) |
| Guests cannot starve signed-in users | The guest pool is part of the global budget, so at least 400 of 500 stay for signed-in users | PGlite (fix 2) |
| One network cannot farm accounts | Every scan also counts per IP across accounts (100 a day; shared networks: raise `IP_DAILY_SCAN_CAP`) | PGlite (fix 2) |

**Known limits (written down, not hidden):** a scan that fails at the AI provider still counts (no refund; simpler
and safe for the bill); the day is the UTC day (resets at 01:00 in London in winter, 08:00 in Hong Kong).

## 5. Lifting the guard for exactly these files (owner) — by text, not line numbers
1. `.claude/settings.json`, in `permissions.deny`, delete these whole lines (search for the text):
   - `"Edit(/src/api/analyze.ts)",`
   - `"Edit(/api/analyze.js)",`
   - `"Edit(/src/utils/scanLimit.ts)",`
   - `"Edit(/src/services/aiVisionService.ts)",` (only if you approve 3.4)
   - and **replace** the line `"Edit(/api/scans/**)",` with these two lines (so `correct.js` and `status.js` stay
     protected and only `ingest.js` is lifted):
     `"Edit(/api/scans/correct.js)",`
     `"Edit(/api/scans/status.js)",`
2. `docs/ui-migration/PROTECTED_FILES.md`, in the `protected` block, put `# ` at the **start** of these lines (search
   for the text at the line start):
   - `src/api/analyze.ts                    # /api/analyze: …`
   - `api/analyze.js                        # esbuild output …`
   - `src/utils/scanLimit.ts                # client free-scan gate …`
   - `src/services/aiVisionService.ts       # identifyVehicleWithAi …` (only with 3.4)
   - and **replace** the line that starts with `api/scans/**` with these three lines:
     `api/scans/correct.js                  # bundle-only`
     `api/scans/status.js                   # bundle-only`
     `# api/scans/ingest.js                 # lifted for window 2`
3. Restart Claude Code, then say "guard lifted". I check that the hook allows exactly these files and still denies
   the others before editing anything.
4. Put back inside the window: `git checkout -- .claude/settings.json docs/ui-migration/PROTECTED_FILES.md`.
