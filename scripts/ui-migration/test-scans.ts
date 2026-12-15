// Scans left (Update 1, plan 2026-12-11): offline unit tests for the pure logic. No network, no browser, no Supabase.
// Run: npm run test:scans
import { countdown, localFreeCap, outOfScansCopy, parseQuota, quotaView, scanCopy, scanLimitInputs, scansLeftLine, tierCaps, type ScanQuota } from '../../src/features/scans/scanQuota';
import type { AppConfig } from '../../src/features/update/appConfig';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const NOW = Date.parse('2026-12-11T18:48:00Z');
const RESET = '2026-12-12T00:00:00+00:00';
const MRESET = '2027-01-01T00:00:00+00:00';
const OFF: AppConfig = { minSupportedVersionCode: null, scanTiersLive: false };
const LIVE: AppConfig = { minSupportedVersionCode: null, scanTiersLive: true, scanCaps: { freeDaily: 5, proDaily: 20, proMonthly: 300 } };
const LIVE_NO_CAPS: AppConfig = { minSupportedVersionCode: null, scanTiersLive: true };

// the real get_my_scan_quota() answer shape
const raw = (o: Record<string, unknown> = {}) => ({ is_pro: false, used: 2, cap: 5, remaining: 3, used_month: 9, month_cap: null, remaining_month: null,
  resets_at: RESET, month_resets_at: MRESET, ...o });
const q = (o: Record<string, unknown> = {}) => parseQuota(raw(o)) as ScanQuota;

// ---------- caps ----------
check('tierCaps: server caps win', eq(tierCaps({ ...LIVE, scanCaps: { freeDaily: 3, proDaily: 15, proMonthly: 200 } }), { freeDaily: 3, proDaily: 15, proMonthly: 200 }));
check('tierCaps: no caps in config → SCAN_TIERS 5 / 20 / 300', eq(tierCaps(LIVE_NO_CAPS), { freeDaily: 5, proDaily: 20, proMonthly: 300 }));
check('tierCaps: one missing cap → only that one falls back', eq(tierCaps({ ...LIVE, scanCaps: { freeDaily: 4, proDaily: null, proMonthly: 250 } }), { freeDaily: 4, proDaily: 20, proMonthly: 250 }));
check('tierCaps: cap 0 is kept (kill switch), not replaced', tierCaps({ ...LIVE, scanCaps: { freeDaily: 0, proDaily: null, proMonthly: null } }).freeDaily === 0);

// ---------- parse ----------
check('parse: real answer', eq(q(), { isPro: false, used: 2, cap: 5, remaining: 3, usedMonth: 9, monthCap: null, remainingMonth: null, resetsAt: RESET, monthResetsAt: MRESET }));
check('parse: not an object / missing fields → null', parseQuota(null) === null && parseQuota('x') === null && parseQuota(raw({ is_pro: 'no' })) === null && parseQuota(raw({ resets_at: 'soon' })) === null);
check('parse: missing cap (no apex_settings key) → cap / remaining null', (() => { const x = q({ cap: null, remaining: null }); return x.cap === null && x.remaining === null; })());

// ---------- view ----------
check('tiers off → no view (today\'s behaviour)', quotaView(q(), OFF) === null);
check('no answer → no view', quotaView(null, LIVE) === null);
check('server has no cap → no view', quotaView(q({ cap: null, remaining: null }), LIVE) === null);
check('free 5, 2 used → 3 left today', eq(quotaView(q(), LIVE), { left: 3, scope: 'day', resetsAt: RESET, isPro: false, cap: 5 }));
check('free 5, 5 used → 0 left today', quotaView(q({ used: 5, remaining: 0 }), LIVE)?.left === 0);
check('free, fresh day → 5 left', quotaView(q({ used: 0, remaining: 5 }), LIVE)?.left === 5);
const pro = (o: Record<string, unknown>) => q({ is_pro: true, cap: 20, month_cap: 300, ...o });
check('pro 20 a day, 2 used, plenty of month → 18 left today', eq(quotaView(pro({ used: 2, remaining: 18, used_month: 40, remaining_month: 260 }), LIVE), { left: 18, scope: 'day', resetsAt: RESET, isPro: true, cap: 20 }));
check('pro, month tighter (12 left this month) → month scope, month reset, cap 300',
  eq(quotaView(pro({ used: 2, remaining: 12, used_month: 288, remaining_month: 12 }), LIVE), { left: 12, scope: 'month', resetsAt: MRESET, isPro: true, cap: 300 }));
check('pro, both 0 at once → day scope (resets sooner)', quotaView(pro({ used: 20, remaining: 0, used_month: 300, remaining_month: 0 }), LIVE)?.scope === 'day');
check('pro month used up, day not → 0 left this month', (() => { const v = quotaView(pro({ used: 3, remaining: 0, used_month: 300, remaining_month: 0 }), LIVE); return v?.left === 0 && v.scope === 'month'; })());

// ---------- copy ----------
check('countdown 5h 12m', countdown(RESET, NOW) === '5h 12m');
check('countdown under an hour / past → minutes / 0m', countdown(RESET, Date.parse('2026-12-11T23:15:00Z')) === '45m' && countdown(RESET, Date.parse('2026-12-12T01:00:00Z')) === '0m');
const line = (o: Record<string, unknown>, c = LIVE) => scansLeftLine(quotaView(o.is_pro ? pro(o) : q(o), c)!, NOW, 'en-GB');
check('line: "3 scans left today"', line({}) === '3 scans left today');
check('line: singular "1 scan left today"', line({ used: 4, remaining: 1 }) === '1 scan left today');
check('line: 0 → "No scans left today · resets in 5h 12m"', line({ used: 5, remaining: 0 }) === 'No scans left today · resets in 5h 12m');
check('line: Pro month-bound → "12 scans left this month"', line({ is_pro: true, used: 2, remaining: 12, used_month: 288, remaining_month: 12 }) === '12 scans left this month');
check('line: Pro month 0 → "No scans left this month · resets on 1 Jan"', line({ is_pro: true, used: 3, remaining: 0, used_month: 300, remaining_month: 0 }) === 'No scans left this month · resets on 1 Jan');
const out = (o: Record<string, unknown>) => outOfScansCopy(quotaView(o.is_pro ? pro(o) : q(o), LIVE)!, NOW, 'en-GB');
check('out of scans, free: title + "Free: 5 a day · resets in 5h 12m"', eq(out({ used: 5, remaining: 0 }), { title: "You're out of scans for today", line: 'Free: 5 a day · resets in 5h 12m' }));
check('out of scans, Pro day: "Pro: 20 a day · …"', out({ is_pro: true, used: 20, remaining: 0, used_month: 100, remaining_month: 200 }).line === 'Pro: 20 a day · resets in 5h 12m');
check('out of scans, Pro month: "300 scans a month · resets on 1 Jan"',
  eq(out({ is_pro: true, used: 3, remaining: 0, used_month: 300, remaining_month: 0 }), { title: "You're out of scans this month", line: '300 scans a month · resets on 1 Jan' }));
check('out of scans follows a changed server cap (free 3)', outOfScansCopy(quotaView(q({ cap: 3, used: 3, remaining: 0 }), { ...LIVE, scanCaps: { freeDaily: 3, proDaily: 20, proMonthly: 300 } })!, NOW).line.startsWith('Free: 3 a day'));

const old = scanCopy(OFF);
check('copy, tiers off: exactly today\'s strings (30 / 10)',
  old.homeProEntry === '30 scans a day instead of 10' && old.proBenefit === '30 scans a day' && old.proBenefitFree === 'Free: 10 a day' && old.proConfirmed === 'Your 30 scans a day are on.'
  && old.proNotYet === 'Payment done. Google Play is still confirming it. Your 30 scans a day turn on by themselves when it does.'
  && old.settingsProRow(true) === '30 scans a day' && old.settingsProRow(false) === '30 scans a day instead of 10'
  && old.subscriptionActive === '30 scans a day' && old.subscriptionUntil('1 Jan') === 'Active until 1 Jan · 30 scans a day'
  && old.profileActive === 'Active · 30 scans a day' && old.scanLimitButton === 'GET APEX PRO · 30 A DAY', old);
const now = scanCopy(LIVE);
check('copy, tiers live: 20 / 5 everywhere', now.homeProEntry === '20 scans a day instead of 5' && now.proBenefit === '20 scans a day' && now.proBenefitFree === 'Free: 5 a day'
  && now.settingsProRow(false) === '20 scans a day instead of 5' && now.subscriptionUntil('1 Jan') === 'Active until 1 Jan · 20 scans a day'
  && now.profileActive === 'Active · 20 scans a day', now);
check('copy follows the server caps (free 3, Pro 15)', scanCopy({ ...LIVE, scanCaps: { freeDaily: 3, proDaily: 15, proMonthly: 300 } }).homeProEntry === '15 scans a day instead of 3');
check('copy, tiers live but no caps in config → SCAN_TIERS', scanCopy(LIVE_NO_CAPS).homeProEntry === '20 scans a day instead of 5');
check('no "30" or "10" in the live copy', !/\b(30|10)\b/.test(JSON.stringify([now.homeProEntry, now.proBenefit, now.proConfirmed, now.proNotYet, now.profileActive])));

// ---------- the scanner's local cap (owner change, 2026-12-11) ----------
check('local free cap: tiers live → server free cap (5)', localFreeCap(LIVE) === 5);
check('local free cap: tiers live, cached caps 6 → 6', localFreeCap({ ...LIVE, scanCaps: { freeDaily: 6, proDaily: 20, proMonthly: 300 } }) === 6);
check('local free cap: tiers off → null (legacy 10 stays)', localFreeCap(OFF) === null);

// ---------- what scanLimit.ts is told (window 8) ----------
check('inputs: tiers live + fresh count → server left 3, local cap 5', eq(scanLimitInputs(q(), true, LIVE), { server: { left: 3, resetsAt: RESET }, localCap: 5 }));
check('inputs: free at 0 → server left 0', scanLimitInputs(q({ used: 5, remaining: 0 }), true, LIVE).server?.left === 0);
check('inputs: Pro, month tighter → left = month, month reset', eq(scanLimitInputs(q({ is_pro: true, used: 2, cap: 20, remaining: 18, used_month: 296, month_cap: 300, remaining_month: 4 }), true, LIVE).server, { left: 4, resetsAt: MRESET }));
check('inputs: only the phone copy (not fresh) → no server count, local cap 5 (tiers live + offline at start)', eq(scanLimitInputs(q(), false, LIVE), { server: null, localCap: 5 }));
check('inputs: RPC failed, no copy → no server count, local cap 5', eq(scanLimitInputs(null, false, LIVE), { server: null, localCap: 5 }));
check('inputs: tiers off → nothing (legacy 10)', eq(scanLimitInputs(q(), true, OFF), { server: null, localCap: null }));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
