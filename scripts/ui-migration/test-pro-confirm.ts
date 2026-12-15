/**
 * Pro confirmation after a purchase or restore (2026-12-16): offline checks with a fake clock.
 * Run: tsx scripts/ui-migration/test-pro-confirm.ts (part of npm run test:onboarding)
 */
import { readFileSync } from 'node:fs';
import { CONFIRM_WINDOW_MS, RESTORE_SCREEN_WAIT_MS, confirmDelays, watchUntilPro, type WatchDeps } from '../../src/features/pro/proConfirm';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

/** A fake run: `proAt` = the check number (1-based) that first sees Pro; Infinity = never. */
function fake(opts: { proAt?: number; invalidAt?: number; restartAfterCheck?: number; throwAt?: number } = {}) {
  let checks = 0;
  let slept = 0;
  let restartPending = false;
  const deps: WatchDeps = {
    check: async () => {
      checks++;
      if (opts.restartAfterCheck === checks) restartPending = true;
      if (opts.throwAt === checks) throw new Error('network');
      return checks >= (opts.proAt ?? Infinity);
    },
    sleep: async ms => {
      slept += ms;
    },
    stillValid: () => !(opts.invalidAt !== undefined && checks >= opts.invalidAt),
    takeRestart: () => {
      const r = restartPending;
      restartPending = false;
      return r;
    },
  };
  return { deps, stats: () => ({ checks, slept }) };
}

const d = confirmDelays();
const total = d.reduce((a, b) => a + b, 0);

// ── Schedule ──
check('the whole check lasts about 2 minutes (≤ 120 s, ≥ 110 s)', total <= CONFIRM_WINDOW_MS && total >= 110_000, total);
check('first re-check within 2 s', d[0] <= 2000, d[0]);
check('checks get slower, never faster', d.every((x, i) => i === 0 || x >= d[i - 1]), d);
check('at least 6 checks inside the first 15 s (the webhook usually lands in seconds)',
  d.reduce((acc, x) => { acc.t += x; if (acc.t <= 15_000) acc.n++; return acc; }, { t: 0, n: 1 }).n >= 6);
check('a shorter window cuts the schedule', confirmDelays(10_000).reduce((a, b) => a + b, 0) <= 10_000);
check('Restore waits 15 s on screen, less than the whole check', RESTORE_SCREEN_WAIT_MS === 15_000 && RESTORE_SCREEN_WAIT_MS < CONFIRM_WINDOW_MS);

// ── The watch ──
{
  const f = fake({ proAt: 1 });
  const ok = await watchUntilPro(d, f.deps);
  check('Pro already on: true at once, no waiting', ok && f.stats().checks === 1 && f.stats().slept === 0, f.stats());
}
{
  const f = fake({ proAt: 4 });
  const ok = await watchUntilPro(d, f.deps);
  check('Pro on at the 4th check: true after the first three delays', ok && f.stats().checks === 4 && f.stats().slept === d[0] + d[1] + d[2], f.stats());
}
{
  // The case from 2026-12-15: the webhook landed ~40 s after the purchase. The old 12 s check had given up.
  const at40 = (() => { let t = 0; for (let i = 0; i < d.length; i++) { t += d[i]; if (t >= 40_000) return i + 2; } return Infinity; })();
  const f = fake({ proAt: at40 });
  const ok = await watchUntilPro(d, f.deps);
  check('Pro landing ~40 s later is still seen (old check stopped at 12 s)', ok && f.stats().slept >= 40_000 && f.stats().slept <= 60_000, f.stats());
}
{
  const f = fake();
  const ok = await watchUntilPro(d, f.deps);
  check('never Pro: false after the full schedule, one check per step', !ok && f.stats().checks === d.length + 1 && f.stats().slept === total, f.stats());
}
{
  const f = fake({ invalidAt: 3 });
  const ok = await watchUntilPro(d, f.deps);
  check('signed out or switched account: stops at once', !ok && f.stats().checks === 3, f.stats());
}
{
  const f = fake({ throwAt: 2, proAt: 3 });
  const ok = await watchUntilPro(d, f.deps);
  check('a failed check counts as "not yet", the watch goes on', ok && f.stats().checks === 3, f.stats());
}
{
  const f = fake({ restartAfterCheck: 6 });
  const ok = await watchUntilPro(d, f.deps);
  check('a second purchase or restore starts the schedule over', !ok && f.stats().checks > d.length + 1 && f.stats().slept > total, f.stats());
}

// ── Wiring (source checks) ──
const status = readFileSync('src/features/pro/proStatus.ts', 'utf8');
const sheet = readFileSync('src/features/pro/ProPaywallSheet.tsx', 'utf8');
const flow = readFileSync('src/features/onboarding/usePurchaseFlow.ts', 'utf8');
check('restore waits RESTORE_SCREEN_WAIT_MS on screen', status.includes('await waitForServerPro(RESTORE_SCREEN_WAIT_MS)'));
check('the wait races the shared background check', status.includes('Promise.race([watchServerPro(), sleep(screenMs)'));
check('a running check is restarted, not doubled', /if \(watch && watch\.uid === uid\) \{\s*watch\.restart = true;\s*return watch\.promise;/.test(status));
check('the paywall waits the whole window (default)', sheet.includes('await waitForServerPro();'));
check('onboarding purchase starts the background check', flow.includes('void waitForServerPro().catch'));
check('no old fixed-count waits left', !/waitForServerPro\(\d/.test(status + sheet + flow));
const quota = readFileSync('src/features/scans/scanQuotaClient.ts', 'utf8');
check('the scan count reloads when Pro changes', /useProStatus\.subscribe\(s => \{\s*if \(s\.isPro === pro\) return;\s*pro = s\.isPro;\s*void loadScanQuota\(\);/.test(quota));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
