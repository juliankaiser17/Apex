// Update 1 onboarding + trial paywall: offline unit tests for the pure logic (plan 2026-12-10).
// Run: npm run test:onboarding   (tsx; no network, no browser, no Supabase)
import { formatZeroPrice, monthlyLine, nextStep, notifVariant, notifCopy, sellStep, stepsFrom, trialBadge, trialFinePrint, type FlowCtx } from '../../src/features/onboarding/flow';
import { normalizeAnswers, pendingKey, retryPendingAnswers, rpcArgs, submitAnswers, type RpcFn } from '../../src/features/onboarding/onboardingAnswers';
import { readFileSync } from 'node:fs';
import { CONFIG_CACHE_KEY, needsUpdate, parseConfig, resolveConfig, updateGateActive } from '../../src/features/update/appConfig';
import { NO_PERKS_LINE, PRO_PERKS, SCAN_TIERS, visiblePerks } from '../../src/features/pro/proPerks';
import { markTrialOfferSeen, offerSeenKey, shouldShowTrialOffer, type OfferCtx } from '../../src/features/pro/trialOffer';
import { reminderAt, shouldKeepReminder, syncReminder, TRIAL_REMINDER_ID, type EntitlementInfo } from '../../src/features/pro/trialReminderLogic';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

class MemKV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
class BrokenKV {
  getItem(): string | null { throw new Error('no storage'); }
  setItem() { throw new Error('no storage'); }
  removeItem() { throw new Error('no storage'); }
}

// ---------- flow ----------
const base: FlowCtx = { monetization: true, signedIn: true, isPro: false, offering: 'ready', trialEligible: true, plansRequested: false };
const OLD = ['profile_setup', 'cam_perm', 'loc_perm', 'notif_perm', 'celebration'];

check('flag off: exactly the old order', eq(stepsFrom({ ...base, monetization: false }), OLD), stepsFrom({ ...base, monetization: false }));
check('flag off: old order for a guest too', eq(stepsFrom({ ...base, monetization: false, signedIn: false }), OLD));
check('flag off: no trial, plans or questions even when eligible',
  !stepsFrom({ ...base, monetization: false }).some(s => ['trial', 'plans', 'interests', 'frequency'].includes(s)));
check('new user, eligible: trial → notifications → questions → camera → location → celebration',
  eq(stepsFrom(base), ['profile_setup', 'trial', 'notif_perm', 'interests', 'frequency', 'cam_perm', 'loc_perm', 'celebration']), stepsFrom(base));
check('"See all plans" → plans, then notifications',
  eq(stepsFrom({ ...base, plansRequested: true }), ['profile_setup', 'trial', 'plans', 'notif_perm', 'interests', 'frequency', 'cam_perm', 'loc_perm', 'celebration']));
check('plans Back (skip) continues to notifications', nextStep('plans', base) === 'notif_perm');
check('not eligible for a trial: plans, no trial screen',
  eq(stepsFrom({ ...base, trialEligible: false }), ['profile_setup', 'plans', 'notif_perm', 'interests', 'frequency', 'cam_perm', 'loc_perm', 'celebration']));
check('already Pro: no trial, no plans', !stepsFrom({ ...base, isPro: true }).some(s => s === 'trial' || s === 'plans'));
check('offering failed: no trial, no plans, onboarding continues',
  eq(stepsFrom({ ...base, offering: 'error' }), ['profile_setup', 'notif_perm', 'interests', 'frequency', 'cam_perm', 'loc_perm', 'celebration']));
check('offering still loading: trial screen (it waits, then re-routes)', sellStep({ ...base, offering: 'loading' }) === 'trial');
check('guest: no trial, plans or questions',
  eq(stepsFrom({ ...base, signedIn: false }), ['profile_setup', 'notif_perm', 'cam_perm', 'loc_perm', 'celebration']));
check('trial started (now Pro) → notifications', nextStep('trial', { ...base, isPro: true }) === 'notif_perm');
check('plansRequested but Pro now → notifications, not plans', nextStep('trial', { ...base, isPro: true, plansRequested: true }) === 'notif_perm');
check('notification copy: trial started → reminder promise', notifVariant(true) === notifCopy.trial && /remind/i.test(notifVariant(true).title));
check('notification copy: no trial → no trial promise', notifVariant(false) === notifCopy.general && !/trial/i.test(JSON.stringify(notifVariant(false))));

// ---------- prices and fine print ----------
check('zero price USD', formatZeroPrice('USD', 'en-US') === '$0.00', formatZeroPrice('USD', 'en-US'));
check('zero price GBP', formatZeroPrice('GBP', 'en-GB') === '£0.00', formatZeroPrice('GBP', 'en-GB'));
check('zero price INR', formatZeroPrice('INR', 'en-IN') === '₹0.00', formatZeroPrice('INR', 'en-IN'));
check('zero price USD on a UK phone is "$0.00", not "US$0.00"', formatZeroPrice('USD', 'en-GB') === '$0.00', formatZeroPrice('USD', 'en-GB'));
check('zero price: unknown currency code does not throw', typeof formatZeroPrice('NOTACODE', 'en-US') === 'string');
const week = { value: 7, unit: 'day' } as const;
check('fine print (USD)', trialFinePrint(week, '$59.99') === '7 days free, then $59.99/year. Auto-renews. Cancel anytime in Google Play.', trialFinePrint(week, '$59.99'));
check('fine print (GBP) uses the store string as given', trialFinePrint(week, '£49.99').includes('then £49.99/year'));
check('fine print (INR)', trialFinePrint(week, '₹4,900.00').includes('then ₹4,900.00/year'));
check('fine print: 1-week trial is singular', trialFinePrint({ value: 1, unit: 'week' }, '$59.99').startsWith('1 week free'));
check('badge "7 days free"', trialBadge(week) === '7 days free');
check('monthly line', monthlyLine('$8.99') === '$8.99/month, billed today');

// ---------- answers ----------
check('answers: unknown ids dropped, duplicates removed, sorted',
  eq(normalizeAnswers({ interests: ['crowns', 'hunting', 'crowns', 'nope'], frequency: 'weekends' }), { interests: ['crowns', 'hunting'], frequency: 'weekends' }));
check('answers: unknown frequency → null', normalizeAnswers({ interests: [], frequency: 'hourly' }).frequency === null);
check('answers: rpc args shape', eq(rpcArgs({ interests: ['friends'], frequency: 'daily' }), { p_interests: ['friends'], p_spotting_frequency: 'daily' }));

const calls: unknown[] = [];
const ok: RpcFn = async (_n, a) => { calls.push(a); return { error: null }; };
const missing: RpcFn = async () => ({ error: { code: 'PGRST202', message: 'Could not find the function' } });
const offline: RpcFn = async () => { throw new TypeError('Failed to fetch'); };
const invalid: RpcFn = async () => ({ error: { code: '22023', message: 'invalid_interest' } });
const U = 'uid-1';
{
  const kv = new MemKV();
  check('answers saved → "saved", nothing pending', (await submitAnswers(U, { interests: ['hunting'], frequency: 'daily' }, ok, kv)) === 'saved' && kv.getItem(pendingKey(U)) === null);
}
{
  const kv = new MemKV();
  const r = await submitAnswers(U, { interests: ['hunting'], frequency: 'daily' }, missing, kv);
  check('function not deployed → kept on the phone', r === 'pending' && kv.getItem(pendingKey(U)) !== null);
  const r2 = await retryPendingAnswers(U, ok, kv);
  check('next launch: pending answers sent and cleared', r2 === 'saved' && kv.getItem(pendingKey(U)) === null && eq(calls.at(-1), { p_interests: ['hunting'], p_spotting_frequency: 'daily' }));
  check('nothing pending → retry does nothing', (await retryPendingAnswers(U, ok, kv)) === null);
}
{
  const kv = new MemKV();
  check('offline (fetch throws) → pending', (await submitAnswers(U, { interests: [], frequency: null }, offline, kv)) === 'pending');
}
{
  const kv = new MemKV();
  kv.setItem(pendingKey(U), 'x');
  check('validation refusal → dropped, not retried', (await submitAnswers(U, { interests: ['hunting'], frequency: 'daily' }, invalid, kv)) === 'dropped' && kv.getItem(pendingKey(U)) === null);
}
{
  const kv = new MemKV();
  kv.setItem(pendingKey(U), '{not json');
  check('corrupt pending copy → dropped', (await retryPendingAnswers(U, ok, kv)) === 'dropped' && kv.getItem(pendingKey(U)) === null);
}
check('no storage: saving still resolves', (await submitAnswers(U, { interests: [], frequency: null }, missing, new BrokenKV())) === 'dropped');

// ---------- app config, minimum version ----------
const NOCAPS = { freeDaily: null, proDaily: null, proMonthly: null };
check('config parse', eq(parseConfig({ min_supported_version_code: 33, scan_tiers_live: true }), { minSupportedVersionCode: 33, scanTiersLive: true, scanCaps: NOCAPS }));
check('config parse: bad values → absent / false', eq(parseConfig({ min_supported_version_code: 'x', scan_tiers_live: 'true' }), { minSupportedVersionCode: null, scanTiersLive: false, scanCaps: NOCAPS }));
check('config parse: scan caps (0 is a real cap; text / negative / fraction → null)',
  eq(parseConfig({ scan_cap_free_daily: 5, scan_cap_pro_daily: 0, scan_cap_pro_monthly: 300 })?.scanCaps, { freeDaily: 5, proDaily: 0, proMonthly: 300 })
  && eq(parseConfig({ scan_cap_free_daily: '5', scan_cap_pro_daily: -1, scan_cap_pro_monthly: 2.5 })?.scanCaps, NOCAPS));
check('config parse: not an object → null', parseConfig(null) === null && parseConfig('x') === null);
{
  const kv = new MemKV();
  const fresh = resolveConfig({ minSupportedVersionCode: 33, scanTiersLive: true }, kv);
  check('fresh config: build 32 < 33 → update needed', needsUpdate(32, fresh));
  check('fresh config: build 33 → fine', !needsUpdate(33, fresh));
  check('fresh config: build 40 → fine', !needsUpdate(40, fresh));
  check('unknown build (web) → never blocked', !needsUpdate(null, fresh));
  const offlineRes = resolveConfig(null, kv);
  check('offline: never blocked, even after a fresh 33 was seen', !needsUpdate(32, offlineRes));
  check('offline: scan_tiers_live falls back to the last known value (true)', offlineRes.config.scanTiersLive === true);
  check('cache holds only the scan flag and caps (never the minimum)', eq(JSON.parse(kv.getItem(CONFIG_CACHE_KEY)!), { scanTiersLive: true, scanCaps: NOCAPS }));
}
{
  const kv = new MemKV();
  resolveConfig({ minSupportedVersionCode: null, scanTiersLive: true, scanCaps: { freeDaily: 6, proDaily: 25, proMonthly: 400 } }, kv);
  const off = resolveConfig(null, kv);
  check('offline: last scan caps come from the cache', !off.fresh && eq(off.config.scanCaps, { freeDaily: 6, proDaily: 25, proMonthly: 400 }));
}
check('offline, nothing cached: scan_tiers_live false', resolveConfig(null, new MemKV()).config.scanTiersLive === false);
check('no storage: still resolves to defaults', resolveConfig(null, new BrokenKV()).config.scanTiersLive === false);
check('fresh config with no minimum → never blocked', !needsUpdate(1, resolveConfig({ minSupportedVersionCode: null, scanTiersLive: false }, new MemKV())));
check('update gate: active on Android in every build (no monetization flag needed)', updateGateActive('android'));
check('update gate: off on web and iOS (no versionCode)', !updateGateActive('web') && !updateGateActive('ios'));
{
  const gateSrc = readFileSync(new URL('../../src/features/update/UpdateGate.tsx', import.meta.url), 'utf8');
  check('UpdateGate does not read the monetization flag', !/isMonetizationEnabled|VITE_MONETIZATION_ENABLED/.test(gateSrc) && gateSrc.includes('updateGateActive('));
}

// ---------- perks ----------
check('SCAN_TIERS = 5 / 20 / 300 (scan_tiers.sql)', eq(SCAN_TIERS, { freeDaily: 5, proDaily: 20, proMonthly: 300 }));
check('scan_tiers_live false: no perk shown (no limits advertised)', visiblePerks({ minSupportedVersionCode: null, scanTiersLive: false }).length === 0);
check('scan_tiers_live true: only the scans perk', eq(visiblePerks({ minSupportedVersionCode: null, scanTiersLive: true }).map(p => p.id), ['scans']));
check('scans perk text: 20 a day, free 5 (no caps in config → SCAN_TIERS)', eq(visiblePerks({ minSupportedVersionCode: null, scanTiersLive: true })[0], { id: 'scans', title: '20 scans a day', detail: 'Free: 5 a day' }));
check('scans perk text follows the server caps', eq(visiblePerks({ minSupportedVersionCode: null, scanTiersLive: true, scanCaps: { freeDaily: 3, proDaily: 15, proMonthly: null } })[0], { id: 'scans', title: '15 scans a day', detail: 'Free: 3 a day' }));
check('perks with ready false stay hidden (scanner, rank cosmetics)',
  !visiblePerks({ minSupportedVersionCode: null, scanTiersLive: true }).some(p => p.id === 'scanner' || p.id === 'rank_cosmetics'));
check('no "coming soon" anywhere in the perks', !/coming soon/i.test(JSON.stringify(PRO_PERKS.map(p => [p.title(SCAN_TIERS), p.detail(SCAN_TIERS)]))));
check('neutral line when nothing is ready', NO_PERKS_LINE === 'Pro unlocks more scans and upcoming perks');

// ---------- existing-user trial offer ----------
const oc: OfferCtx = { monetization: true, uid: U, onboardingCompleted: true, proChecked: true, isPro: false };
{
  const kv = new MemKV();
  check('existing user: offer shown once', shouldShowTrialOffer(oc, kv));
  markTrialOfferSeen(U, kv);
  check('after dismissal: not shown again', !shouldShowTrialOffer(oc, kv) && kv.getItem(offerSeenKey(U)) !== null);
  check('another account on the same phone: still shown', shouldShowTrialOffer({ ...oc, uid: 'uid-2' }, kv));
}
check('never for Pro', !shouldShowTrialOffer({ ...oc, isPro: true }, new MemKV()));
check('never before the Pro answer arrives', !shouldShowTrialOffer({ ...oc, proChecked: false }, new MemKV()));
check('never for guests', !shouldShowTrialOffer({ ...oc, uid: null }, new MemKV()));
check('never with the flag off', !shouldShowTrialOffer({ ...oc, monetization: false }, new MemKV()));
check('never during onboarding', !shouldShowTrialOffer({ ...oc, onboardingCompleted: false }, new MemKV()));
check('no storage: not shown (a dismissal could not be remembered)', !shouldShowTrialOffer(oc, new BrokenKV()));

// ---------- trial reminder ----------
{
  const start = new Date('2026-12-10T12:00:00Z');
  const at7 = reminderAt(start, { value: 7, unit: 'day' });
  check('reminder: 7-day trial → day 5 (2 days before the end)', at7?.toISOString() === '2026-12-15T12:00:00.000Z', at7?.toISOString());
  check('reminder: 1-week trial → day 5', reminderAt(start, { value: 1, unit: 'week' })?.toISOString() === '2026-12-15T12:00:00.000Z');
  check('reminder: 3-day trial → day 1', reminderAt(start, { value: 3, unit: 'day' })?.toISOString() === '2026-12-11T12:00:00.000Z');
  check('reminder: 2-day trial → none', reminderAt(start, { value: 2, unit: 'day' }) === null);

  const inTrial = { active: true, willRenew: true, periodType: 'TRIAL' };
  check('keep: in trial and will renew', shouldKeepReminder(inTrial, true));
  check('remove: trial cancelled (will-renew off)', !shouldKeepReminder({ ...inTrial, willRenew: false }, true));
  check('remove: trial turned into a paid period', !shouldKeepReminder({ ...inTrial, periodType: 'NORMAL' }, true));
  check('remove: Pro ended (entitlement inactive)', !shouldKeepReminder({ active: false, willRenew: false, periodType: null }, false));
  check('store answer wins over a lagging server "not Pro" right after purchase', shouldKeepReminder(inTrial, false, true));
  check('store unknown, server not Pro, scheduled long ago → remove', !shouldKeepReminder(null, false, false));
  check('store unknown, server not Pro yet, just scheduled → keep (webhook lag)', shouldKeepReminder(null, false, true));
  check('store unknown, server unknown → keep', shouldKeepReminder(null, null));

  const fakeNotifier = (info: EntitlementInfo, serverPro: boolean | null, recentlyScheduled = false) => {
    const pending = new Set([TRIAL_REMINDER_ID]);
    return {
      pending,
      deps: {
        serverPro,
        recentlyScheduled,
        getInfo: async () => info,
        pendingIds: async () => [...pending],
        cancel: async (id: number) => { pending.delete(id); },
      },
    };
  };
  {
    const n = fakeNotifier({ ...inTrial, willRenew: false }, true);
    const r = await syncReminder(n.deps);
    check('trial cancelled → reminder removed', r === 'removed' && !n.pending.has(TRIAL_REMINDER_ID));
  }
  {
    const n = fakeNotifier(inTrial, true);
    check('still in trial → reminder kept', (await syncReminder(n.deps)) === 'kept' && n.pending.has(TRIAL_REMINDER_ID));
  }
  {
    const n = fakeNotifier({ active: false, willRenew: false, periodType: null }, false);
    check('Pro ended → reminder removed', (await syncReminder(n.deps)) === 'removed' && n.pending.size === 0);
  }
  {
    const n = fakeNotifier(null, null);
    n.deps.getInfo = async () => { throw new Error('offline'); };
    check('store throws (offline) → kept', (await syncReminder(n.deps)) === 'kept');
  }
  {
    const n = fakeNotifier(inTrial, true);
    n.pending.clear();
    check('nothing scheduled → nothing to do', (await syncReminder(n.deps)) === 'none');
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
