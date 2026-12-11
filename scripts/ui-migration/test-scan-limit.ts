/**
 * Window 8 (2026-12-11): src/utils/scanLimit.ts follows the server's count while scan_tiers_live is on.
 * Drives it the way the app does: scanLimitInputs(quota, fresh, config) → setServerScanQuota / setLocalFreeCap.
 * Run: npx tsx scripts/ui-migration/test-scan-limit.ts
 */
import {
  FREE_DAILY_SCAN_LIMIT, canStartScan, getFreeScansRemaining, getScansUsedToday, setLocalFreeCap, setServerScanQuota, todayDateString,
} from '../../src/utils/scanLimit';
import { parseQuota, scanLimitInputs, type ScanQuota } from '../../src/features/scans/scanQuota';
import type { AppConfig } from '../../src/features/update/appConfig';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

const OFF: AppConfig = { minSupportedVersionCode: null, scanTiersLive: false };
const LIVE: AppConfig = { minSupportedVersionCode: null, scanTiersLive: true, scanCaps: { freeDaily: 5, proDaily: 20, proMonthly: 300 } };
const LIVE_NO_CAPS: AppConfig = { minSupportedVersionCode: null, scanTiersLive: true };
const LATER = new Date(Date.now() + 5 * 3600e3).toISOString();
const PAST = new Date(Date.now() - 60e3).toISOString();
const q = (o: Record<string, unknown> = {}) => parseQuota({ is_pro: false, used: 2, cap: 5, remaining: 3, used_month: 9, month_cap: null,
  remaining_month: null, resets_at: LATER, month_resets_at: LATER, ...o }) as ScanQuota;

/** What the app does on every quota / config change (scanQuotaClient.pushToScanLimit). */
const apply = (quota: ScanQuota | null, fresh: boolean, cfg: AppConfig) => {
  const { server, localCap } = scanLimitInputs(quota, fresh, cfg);
  setServerScanQuota(server);
  setLocalFreeCap(localCap);
};
const reset = () => { setServerScanQuota(null); setLocalFreeCap(null); };

const today = todayDateString();
const free = (used: number, date = today) => ({ isPremium: false, freeScansUsedToday: used, freeScansResetDate: date });
const premium = (used = 0) => ({ isPremium: true, freeScansUsedToday: used, freeScansResetDate: today });

// ---------- 1. tiers off / never set: identical to before window 8 ----------
reset();
check('exports: FREE_DAILY_SCAN_LIMIT is still 10', FREE_DAILY_SCAN_LIMIT === 10);
const legacy = Array.from({ length: 12 }, (_, used) => [getFreeScansRemaining(free(used)), canStartScan(free(used))]);
check('no inputs: 0–11 used → 10 − used, blocked from 10', legacy.every(([left, ok], used) => left === Math.max(0, 10 - used) && ok === used < 10), legacy);
check('no inputs: yesterday\'s 10 do not count today', getFreeScansRemaining(free(10, '2000-01-01')) === 10 && canStartScan(free(10, '2000-01-01')) && getScansUsedToday(free(10, '2000-01-01')) === 0);
check('no inputs: Premium may always scan', canStartScan(premium(50)));
apply(q(), true, OFF);
check('tiers off (even with a fresh server count) → unchanged 10', getFreeScansRemaining(free(4)) === 6 && canStartScan(free(9)) && !canStartScan(free(10)) && canStartScan(premium(99)));

// ---------- 2. tiers live, fresh server count ----------
apply(q(), true, LIVE);
check('live: server 2 of 5 used → 3 left, local count ignored', getFreeScansRemaining(free(9)) === 3 && canStartScan(free(9)));
apply(q({ used: 5, remaining: 0 }), true, LIVE);
check('live: server 5 of 5 → 0 left, blocked', getFreeScansRemaining(free(0)) === 0 && !canStartScan(free(0)));
apply(q({ is_pro: true, used: 20, cap: 20, remaining: 0, month_cap: 300, used_month: 120, remaining_month: 180 }), true, LIVE);
check('live: Pro at 20 a day → blocked even with isPremium', !canStartScan(premium()) && getFreeScansRemaining(premium()) === 0);
apply(q({ is_pro: true, used: 3, cap: 20, remaining: 17, month_cap: 300, used_month: 300, remaining_month: 0 }), true, LIVE);
check('live: Pro at 300 a month → blocked', !canStartScan(premium()));
apply(q({ is_pro: true, used: 3, cap: 20, remaining: 17, month_cap: 300, used_month: 290, remaining_month: 10 }), true, LIVE);
check('live: Pro, month tighter → 10 left, may scan', getFreeScansRemaining(premium()) === 10 && canStartScan(premium()));
apply(q({ used: 5, remaining: 0, resets_at: PAST }), true, LIVE);
check('live: an answer past its reset time is ignored → local count against 5', canStartScan(free(0)) && getFreeScansRemaining(free(2)) === 3);

// ---------- 3. tiers live, no fresh answer: local count against the cached free cap ----------
apply(q(), false, LIVE);
check('live + offline at app start (phone copy only) → local 5 a day', getFreeScansRemaining(free(0)) === 5 && canStartScan(free(4)) && !canStartScan(free(5)));
apply(null, false, LIVE);
check('live + RPC failed, no copy → local 5 a day', getFreeScansRemaining(free(1)) === 4 && !canStartScan(free(5)));
check('live + offline: Premium stays ungated on the phone (server enforces)', canStartScan(premium(30)));
apply(null, false, LIVE_NO_CAPS);
check('live, no caps in the config → SCAN_TIERS free 5', getFreeScansRemaining(free(0)) === 5);
apply(null, false, { ...LIVE, scanCaps: { freeDaily: 3, proDaily: 20, proMonthly: 300 } });
check('live, cached free cap 3 → local 3 a day', !canStartScan(free(3)) && canStartScan(free(2)));

// ---------- 4. account switch / tiers turned off again ----------
apply(q({ used: 5, remaining: 0 }), true, LIVE);
apply(null, false, LIVE); // another account: the client drops the old count (quota null, not fresh)
check('account switch: the old account\'s 0 does not block the new one', canStartScan(free(0)) && getFreeScansRemaining(free(0)) === 5);
apply(q({ used: 5, remaining: 0 }), true, OFF);
check('tiers turned off again → legacy 10', getFreeScansRemaining(free(5)) === 5 && canStartScan(free(5)));

// ---------- 5. bad input to the setters ----------
setServerScanQuota({ left: Number.NaN, resetsAt: null });
setLocalFreeCap(-1);
check('setters ignore NaN / negative → legacy 10', getFreeScansRemaining(free(0)) === 10);
setLocalFreeCap(2.5);
check('setters ignore a non-integer cap', getFreeScansRemaining(free(0)) === 10);
reset();

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
