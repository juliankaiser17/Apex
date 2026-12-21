/**
 * D65: the app's funnel log and app-version report (src/features/funnel/funnelLog.ts), offline with a fake RPC.
 * Run: tsx scripts/ui-migration/test-funnel.ts (npm run test:funnel, with the PGlite SQL test)
 */
import { readFileSync } from 'node:fs';
import {
  __setFunnelTestHooks,
  funnelShapeOk,
  logFunnel,
  offeringError,
  offeringFailReason,
  reportAppVersion,
  type AppInfo,
} from '../../src/features/funnel/funnelLog';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const tick = () => new Promise(r => setTimeout(r, 0));

// a tiny localStorage for reportAppVersion
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

type Call = { fn: string; args: Record<string, unknown> };
let calls: Call[] = [];
let failNext = 0;
let now = Date.UTC(2026, 11, 21, 10, 0, 0);
let info: AppInfo = { build: 39, versionName: '1.1.3', platform: 'android' };
const reset = () => {
  calls = [];
  failNext = 0;
  __setFunnelTestHooks({
    sink: async (fn, args) => {
      if (failNext > 0) {
        failNext--;
        throw new Error('offline');
      }
      calls.push({ fn, args });
    },
    info: async () => info,
    now: () => now,
  });
};

// ── shapes: the same rule as the table's check ──
check('trial_seen: no plan/result/reason', funnelShapeOk('trial_seen', {}) && !funnelShapeOk('trial_seen', { plan: 'annual' }));
check('try_tapped / purchase_tapped: a plan only', funnelShapeOk('try_tapped', { plan: 'annual' }) && funnelShapeOk('purchase_tapped', { plan: 'monthly' }) && !funnelShapeOk('purchase_tapped', { result: 'success' }));
check('purchase_result: needs an outcome kind, never trial/no_trial', funnelShapeOk('purchase_result', { plan: 'annual', result: 'cancelled' }) && !funnelShapeOk('purchase_result', { plan: 'annual' }) && !funnelShapeOk('purchase_result', { result: 'trial' }));
check('offering_loaded: trial / no_trial only', funnelShapeOk('offering_loaded', { result: 'trial' }) && funnelShapeOk('offering_loaded', { result: 'no_trial' }) && !funnelShapeOk('offering_loaded', { result: 'success' }) && !funnelShapeOk('offering_loaded', {}));
check('offering_failed: a reason code only', funnelShapeOk('offering_failed', { reason: 'timeout' }) && !funnelShapeOk('offering_failed', {}) && !funnelShapeOk('offering_failed', { reason: 'timeout', result: 'failed' }));
check('unknown values refused', !funnelShapeOk('offering_failed', { reason: 'Network error 503' as never }) && !funnelShapeOk('purchase_result', { result: 'refunded' as never }));

// ── reasons ──
check('own reason codes kept', offeringFailReason(offeringError('x', 'billing_disabled')) === 'billing_disabled' && offeringFailReason(offeringError('x', 'no_current_offering')) === 'no_current_offering');
check('a store timeout → timeout', offeringFailReason(new Error('Loading plans timed out after 15 s')) === 'timeout');
check('anything else → sdk_error', offeringFailReason(new Error('BillingClient unavailable')) === 'sdk_error' && offeringFailReason(null) === 'sdk_error' && offeringFailReason('boom') === 'sdk_error');
check('a made-up reason on an error is not trusted', offeringFailReason(Object.assign(new Error('x'), { funnelReason: 'my text' })) === 'sdk_error');

// ── logFunnel ──
{
  reset();
  const queued = logFunnel('purchase_result', 'onboarding', { plan: 'annual', result: 'success' });
  await tick();
  await tick();
  check('queued and sent', queued && calls.length === 1 && calls[0].fn === 'log_funnel_event', calls);
  check('only fixed fields, build from the app', JSON.stringify(calls[0]?.args) === JSON.stringify({ p_step: 'purchase_result', p_source: 'onboarding', p_plan: 'annual', p_result: 'success', p_app_build: 39, p_reason: null }), calls[0]?.args);
  check('the same event again within the hour: not sent', logFunnel('purchase_result', 'onboarding', { plan: 'annual', result: 'success' }) === false);
  logFunnel('purchase_result', 'onboarding', { plan: 'annual', result: 'cancelled' });
  logFunnel('purchase_result', 'plans', { plan: 'annual', result: 'success' });
  await tick();
  await tick();
  check('another result or source is sent', calls.length === 3, calls.length);
  now += 60 * 60 * 1000;
  logFunnel('purchase_result', 'onboarding', { plan: 'annual', result: 'success' });
  await tick();
  await tick();
  check('an hour later it is sent again', calls.length === 4, calls.length);
}
{
  reset();
  check('unknown step refused', logFunnel('paywall_hacked' as never, 'onboarding') === false);
  check('unknown source refused', logFunnel('plans_seen', 'push_notification' as never) === false);
  check('wrong shape refused', logFunnel('plans_seen', 'plans', { result: 'success' }) === false);
  await tick();
  check('nothing sent for refused events', calls.length === 0, calls);
}
{
  reset();
  failNext = 1;
  let threw = false;
  try {
    logFunnel('offering_failed', 'onboarding', { reason: 'timeout' });
    await tick();
    await tick();
  } catch {
    threw = true;
  }
  check('an RPC error never reaches the caller', !threw && calls.length === 0);
  logFunnel('offering_failed', 'onboarding', { reason: 'timeout' });
  await tick();
  await tick();
  check('after a failed send the next one tries again', calls.length === 1 && calls[0].args.p_reason === 'timeout', calls);
}
{
  reset();
  __setFunnelTestHooks({ sink: () => { throw new Error('sync throw'); } });
  let threw = false;
  try {
    logFunnel('trial_seen', 'onboarding');
    await tick();
  } catch {
    threw = true;
  }
  check('a sink that throws at once never reaches the caller', !threw);
}
{
  reset();
  info = { build: null, versionName: null, platform: 'web' };
  logFunnel('plans_seen', 'settings');
  await tick();
  await tick();
  check('web: app_build null', calls[0]?.args.p_app_build === null, calls);
  info = { build: 39, versionName: '1.1.3', platform: 'android' };
}

// ── reportAppVersion ──
{
  reset();
  store.clear();
  const uid = 'd168e77d-fae0-4eb4-85e7-466a65cac6e8';
  check('first report sent', (await reportAppVersion(uid)) === true && calls.length === 1);
  check('fields: build, version name, platform only', JSON.stringify(calls[0]?.args) === JSON.stringify({ p_build: 39, p_version_name: '1.1.3', p_platform: 'android' }), calls[0]?.args);
  check('same day: not sent again', (await reportAppVersion(uid)) === false && calls.length === 1);
  info = { build: 40, versionName: '1.1.4', platform: 'android' };
  check('a new build the same day: sent', (await reportAppVersion(uid)) === true && calls.length === 2);
  now += 24 * 60 * 60 * 1000;
  check('the next day: sent', (await reportAppVersion(uid)) === true && calls.length === 3);
  check('another account: sent', (await reportAppVersion('00000000-0000-4000-8000-0000000000aa')) === true && calls.length === 4);
  check('not a user id: nothing', (await reportAppVersion('guest')) === false && calls.length === 4);
  failNext = 1;
  now += 24 * 60 * 60 * 1000;
  check('an RPC error: false, never throws', (await reportAppVersion(uid)) === false);
  check('…and is tried again next time', (await reportAppVersion(uid)) === true);
}

// ── the wiring (source checks: what each hook sends, and never error text) ──
{
  const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const billing = src('src/features/pro/billing.ts');
  const buy = billing.slice(billing.indexOf('export async function purchase('), billing.indexOf('async function purchaseFromStore'));
  check('purchase(): purchase_tapped before the store, purchase_result with the kind after',
    /logFunnel\('purchase_tapped'[\s\S]*purchaseFromStore\(pkg\)[\s\S]*logFunnel\('purchase_result', source, \{ plan: pkg\.kind, result: r\.kind \}\)/.test(buy), buy);
  check('loadOffering(): offering_loaded trial/no_trial, offering_failed with a code', /offering_loaded[\s\S]*'trial' : 'no_trial'/.test(billing) && /offering_failed', source, \{ reason: offeringFailReason\(err\) \}/.test(billing) && /'no_packages'/.test(billing));
  check('billing refusals carry their code', /offeringError\('Purchases are temporarily unavailable\.', 'billing_disabled'\)/.test(billing) && /'no_current_offering'\)/.test(billing));
  const screens = src('src/features/onboarding/ProScreens.tsx');
  check('TrialScreen: trial_seen and try_tapped; PlansScreen: plans_seen', /logFunnel\('trial_seen', flow\.source\)/.test(screens) && /logFunnel\('try_tapped', flow\.source, \{ plan: 'annual' \}\)/.test(screens) && /logFunnel\('plans_seen', flow\.source\)/.test(screens));
  check('ScanLimitPaywall and OutOfScansLayer: out_of_scans_seen', /logFunnel\('out_of_scans_seen', 'out_of_scans'\)/.test(src('src/components/scanner/ScanLimitPaywall.tsx')) && /logFunnel\('out_of_scans_seen', 'out_of_scans'\)/.test(src('src/features/scans/OutOfScansLayer.tsx')));
  check('onboarding: offering_failed when it skips the trial for an error', /purchaseFlow\.state === 'error' && purchaseFlow\.failReason\) logFunnel\('offering_failed', 'onboarding'/.test(src('src/components/onboarding/OnboardingModal.tsx')));
  check('sources: onboarding / plans / out_of_scans / paywall sheet', /\}, 'onboarding'\);/.test(src('src/components/onboarding/OnboardingModal.tsx')) && /\}, 'plans'\);/.test(src('src/features/pro/TrialOfferLayer.tsx')) && /\}, 'out_of_scans'\);/.test(src('src/features/scans/OutOfScansLayer.tsx')) && /=== 'scan_cap' \? 'out_of_scans' : 'settings'/.test(src('src/features/pro/ProPaywallSheet.tsx')));
  check('app version reported after sign-in', /if \(id\) void reportAppVersion\(id\)/.test(src('src/features/pro/proStatus.ts')));
  const all = [billing, screens, src('src/features/pro/ProPaywallSheet.tsx'), src('src/components/onboarding/OnboardingModal.tsx')].join('\n');
  const logged = all.match(/logFunnel\([^)]*\)/g) ?? [];
  check('no logFunnel call passes a message, price or error text', logged.length >= 8 && logged.every(c => !/message|price|errorDetail|describeBillingError|String\(/.test(c)), logged);
}

console.log(`\n${passed}/${passed + failed} passed`);
if (failed) process.exit(1);
