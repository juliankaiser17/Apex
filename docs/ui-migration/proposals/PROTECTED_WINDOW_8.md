# Protected-change window 8: the scanner's scan count follows the server (`src/utils/scanLimit.ts` only)

> Owner grant (2026-12-11, Update 1 scans-left): "Protected window for src/utils/scanLimit.ts ONLY: Same exported
> names and signatures; ScannerModal and useApexStore untouched. When scan_tiers_live is on: use get_my_scan_quota()
> (5 free / 20 Pro / 300 per month from the server). Refresh it on app open, after each scan, and when Pro status
> changes. When it's off, or the RPC fails/offline: today's local 10-scan behaviour, unchanged."
> Plan approval change: "when no fresh server snapshot exists but the cached app config says scan_tiers_live = true,
> count locally against the cached free cap (tierCaps(config), i.e. 5), not the legacy 10. Use the legacy 10 only when
> tiers are off or no config has ever been loaded."
> "Ask me before any --no-verify commits."
>
> Status: **edit made and tested 2026-12-11, then parked as `PROTECTED_WINDOW_8.patch`** (owner: "guard lifted";
> start commit `48b81c5`; guard lines restored after the edit). Tests with the edit in place: `test-scan-limit.ts`
> 20/20, `test:scans` 42/42, `test:scanner` 12/15 = baseline (same 3), `test:ui:e2e` 77/77.
> It could not be committed without `--no-verify`, and the session's stop hook refuses to end with a protected file
> changed. So the diff was saved to `PROTECTED_WINDOW_8.patch` and the working tree put back:
> - `scanLimit.ts` and `PROTECTED_CHECKSUMS.txt` to HEAD;
> - the bridge in `scanQuotaClient.ts` and the `package.json` line too, since they need the new exports.
>
> **To land it, on the owner's OK for `--no-verify`:**
> 1. `git apply docs/ui-migration/proposals/PROTECTED_WINDOW_8.patch`, with the guard lifted again (it writes `scanLimit.ts`).
> 2. Commit with `--no-verify`.
> 3. Commit the re-protect (BASE_COMMIT → that commit) with `--no-verify`.
> 4. Move GUARD_COMMIT.

## Why
The server enforces 5 free / 20 Pro a day and 300 Pro a month (`consume_scan_quota`, live since 2026-12-10).
The scanner still counts on the phone against 10.
- It shows "N free scans left today" from that local count (`ScannerModal.tsx:761`).
- Its shutter gate (`canStartFreeScan()` → `canStartScan(user)`) opens the out-of-scans screen only at the local 10th.

A free user at 5 therefore gets the scanner's error message instead of the out-of-scans screen. A Pro user is never
gated at all, because `isPremium` lifts the gate.

## Change: `src/utils/scanLimit.ts` only
- Same exports, same signatures. `FREE_DAILY_SCAN_LIMIT` stays exported as 10.
- Two setters are added. They are plain module values: no network, no store import.
- `ScannerModal.tsx`, `useApexStore.ts` and `aiVisionService.ts` are untouched.

```diff
 import type { UserProfile } from '../types/apex';

 export const FREE_DAILY_SCAN_LIMIT = 10;

+/**
+ * Window 8 (2026-12-11, scan tiers). Set by src/features/scans/scanQuotaClient.ts; nothing here reads the network or a store.
+ * - server: the server's count (get_my_scan_quota) while scan_tiers_live is on and this session has an answer. It then
+ *   decides for free and Pro alike (Pro: the smaller of today's and this month's). Ignored once its reset time passes.
+ * - localCap: the free cap from the (cached) app config while scan_tiers_live is on, for counting on the phone when there
+ *   is no server answer (offline at start, RPC failed).
+ * Both unset (tiers off, or no config ever loaded): exactly the old behaviour, 10 a day, Premium unlimited.
+ */
+export type ServerScanQuota = { left: number; resetsAt: string | null };
+let serverQuota: ServerScanQuota | null = null;
+let localCap: number | null = null;
+
+export function setServerScanQuota(q: ServerScanQuota | null): void {
+  serverQuota = q && Number.isFinite(q.left) ? q : null;
+}
+
+export function setLocalFreeCap(cap: number | null): void {
+  localCap = typeof cap === 'number' && Number.isInteger(cap) && cap >= 0 ? cap : null;
+}
+
+function currentServerQuota(): ServerScanQuota | null {
+  if (!serverQuota) return null;
+  const t = serverQuota.resetsAt ? Date.parse(serverQuota.resetsAt) : NaN;
+  return Number.isFinite(t) && Date.now() >= t ? null : serverQuota;
+}
+
 /** Local calendar-day string, e.g. "2026-11-04" — used to detect day rollover. */
 export function todayDateString(): string {
 ...
 export function getFreeScansRemaining(user: Pick<UserProfile, 'freeScansUsedToday' | 'freeScansResetDate'>): number {
-  return Math.max(0, FREE_DAILY_SCAN_LIMIT - getScansUsedToday(user));
+  const server = currentServerQuota();
+  if (server) return Math.max(0, server.left);
+  return Math.max(0, (localCap ?? FREE_DAILY_SCAN_LIMIT) - getScansUsedToday(user));
 }

 export function canStartScan(user: Pick<UserProfile, 'isPremium' | 'freeScansUsedToday' | 'freeScansResetDate'>): boolean {
-  return Boolean(user.isPremium) || getFreeScansRemaining(user) > 0;
+  const server = currentServerQuota();
+  if (server) return server.left > 0;
+  return Boolean(user.isPremium) || getFreeScansRemaining(user) > 0;
 }
```

### What it does, case by case
| State | Count shown in the scanner (free users) | Shutter gate |
|---|---|---|
| tiers off, or no config ever loaded | 10 − local count (today) | today: Premium always, free until 10 |
| tiers live, server answer this session | server's `remaining` | server's left > 0, for free and Pro |
| tiers live, offline or RPC failed (cached config) | 5 − local count | Premium always, free until 5 |
| server answer older than its reset time | falls back to the row above until the next answer | same |

- The Pro gate follows the server only while there is a fresh answer. A Pro user at 20 a day or at 300 a month then
  gets the out-of-scans screen (Pro variant, no upsell) instead of the scanner's error.
- Offline, Pro stays ungated on the phone, as today. The server still enforces.

## The bridge (unprotected, `src/features/scans/scanQuotaClient.ts`)
- `scanLimitInputs(quota, fresh, config)` in `scanQuota.ts` is pure and unit-tested in `test:scans`.
- The client subscribes to `useScanQuota` and `useAppConfig`, then calls `setServerScanQuota(server)` and
  `setLocalFreeCap(localCap)`.
- The app-config store now starts from the phone's cached copy (`appConfigClient.ts`). So "tiers live + offline at app
  start" counts against 5 from the first frame.
- The quota is refreshed on app open, on resume, when the scanner opens, after each scan (with one counted off at
  once), and when Pro status changes. An account switch drops the old account's count.

## Not in this window (scanner-rebuild phase, noted in PROGRESS)
On a server quota refusal, open `ScanLimitPaywall` instead of the message (`aiVisionService.ts` + `ScannerModal.tsx`).

## Steps
Owner:
1. In `.claude/settings.json`, remove the deny line `"Edit(/src/utils/scanLimit.ts)"`.
2. In `docs/ui-migration/PROTECTED_FILES.md`, comment out the line for `src/utils/scanLimit.ts`.
3. Restart Claude Code and say "guard lifted".

Claude:
4. Make exactly the edit above. `git diff --stat` must show `src/utils/scanLimit.ts` and nothing else protected.
5. Wire the bridge in `scanQuotaClient.ts`. Add `scripts/ui-migration/test-scan-limit.ts`:
   - flag off = identical to today: 0–10 used, day rollover, Premium;
   - server 5 / 2 left / 0;
   - Pro day and month (Pro at 0 blocked);
   - stale answer past its reset ignored;
   - RPC failure → local;
   - tiers live + offline at start → local 5 a day;
   - tiers off → 10.
6. Run `npm run test:scanner` (expect 12/15 = baseline) and `test:scans`, `test:onboarding`, type check, lint.
7. Re-protect:
   - restore the deny line and the PROTECTED_FILES.md line;
   - regenerate checksums;
   - update `BASELINE.md` (BASE_COMMIT / GUARD_COMMIT);
   - `npm run check:protected` OK.

   `--no-verify` only with the owner's OK.
8. Record window 8 in PROGRESS.md. No push, no merge, no deploy.
