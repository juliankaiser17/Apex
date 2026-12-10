// 375 px screenshots of the Update 1 onboarding + trial paywall screens (plan 2026-12-10). Offline: the shared harness
// aborts every non-localhost request. Writes docs/ui-migration/visual-diff/onboarding/*.png.
// Run: node scripts/ui-migration/shots-onboarding-pro.mjs
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const H = await startOffline({ port: 5198 });
const OUT = path.join(H.repo, 'docs/ui-migration/visual-diff/onboarding');
fs.mkdirSync(OUT, { recursive: true });
const UID = '00000000-0000-4000-8000-00000000b001';
const results = [];
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  results.push(name);
};

async function page(init, arg) {
  const ctx = await H.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.addInitScript(init, arg);
  await p.goto(`${H.origin}/`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  return { p, ctx };
}

const appInit = () => {
  localStorage.setItem('apex_onboarding_v2_completed', 'true');
  localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture Spotter' }));
  localStorage.setItem('apex.newUi', '1');
  localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
};

// 1. Screens with a store-like offering ($8.99 / $59.99, 7-day trial)
for (const [kind, name, opts] of [
  ['trial', 'trial', {}],
  ['plans', 'plans-eligible', {}],
  ['plans-no-trial', 'plans-not-eligible', {}],
  ['plans', 'plans-eligible-scan-tiers-live', { scanTiersLive: true }],
  ['interests', 'question-interests', {}],
  ['frequency', 'question-frequency', {}],
  ['update', 'update-required', {}],
]) {
  const { p, ctx } = await page(appInit);
  await p.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await p.evaluate(async ([k, o]) => {
    const { mountOnboardingPro } = await import('/src/dev/ui/mountOnboardingPro.tsx');
    mountOnboardingPro(k, o);
  }, [kind, opts]);
  await p.waitForSelector('[data-testid="dev-onboarding-pro-root"] img, [data-testid="dev-onboarding-pro-root"] h1', { timeout: 10000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="dev-onboarding-pro-root"] img')].every(i => i.complete), null, { timeout: 10000 });
  await p.waitForTimeout(400);
  await shot(p, name);
  await ctx.close();
}

// 2. Real onboarding, notifications step: general wording (guest) and trial wording (account that bought the trial)
{
  const { p, ctx } = await page(() => {
    localStorage.setItem('apex.newUi', '1');
    localStorage.setItem('apex.monetization', '1');
    localStorage.setItem('apex.onboarding.checkpoint', JSON.stringify({ step: 'notif_perm', accountKey: 'guest' }));
  });
  await p.waitForSelector('[data-testid="ob-notif-title"]', { timeout: 20000 });
  await p.waitForTimeout(500);
  await shot(p, 'notifications-general');
  await ctx.close();
}
{
  const { p, ctx } = await page(uid => {
    localStorage.setItem('apex.newUi', '1');
    localStorage.setItem('apex.monetization', '1');
    localStorage.setItem('apex.onboarding.checkpoint', JSON.stringify({ step: 'notif_perm', accountKey: uid }));
    localStorage.setItem(`apex.onboarding.trialBought.${uid}`, JSON.stringify({ trial: { value: 7, unit: 'day' }, at: Date.now() }));
  }, UID);
  await p.waitForTimeout(1500);
  await p.evaluate(uid => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ authStatus: 'AUTHENTICATED', onboardingCompleted: false, user: { ...s.user, id: uid } });
  }, UID);
  await p.waitForSelector('[data-testid="ob-notif-title"]:has-text("remind you")', { timeout: 20000 });
  await p.waitForTimeout(500);
  await shot(p, 'notifications-trial');
  await ctx.close();
}

// 3. Existing-user offer (real host; dev mock offering, labelled test prices)
{
  const { p, ctx } = await page(appInit);
  await p.evaluate(() => {
    localStorage.setItem('apex.monetization', '1');
    localStorage.setItem('apex.proBilling', '1');
  });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await p.evaluate(async uid => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ authStatus: 'AUTHENTICATED', user: { ...s.user, id: uid } });
    localStorage.setItem(`apex_last_streak_popup_${uid}`, new Date().toDateString());
    const { useProStatus } = await import('/src/features/pro/proStatus.ts');
    useProStatus.setState({ userId: uid, isPro: false, expiresAt: null, checked: true });
  }, UID);
  await p.waitForSelector('[data-testid="trial-offer"] [data-testid="ob-try"]', { timeout: 20000 });
  await p.waitForTimeout(600);
  await shot(p, 'existing-user-offer');
  const seen = await p.evaluate(uid => {
    document.querySelector('[data-testid="ob-not-now"]').click();
    return new Promise(r => setTimeout(() => r({ seen: localStorage.getItem(`apex.trialOffer.v1.${uid}`) !== null, open: !!document.querySelector('[data-testid="trial-offer"]') }), 800));
  }, UID);
  console.log(`existing-user offer: Not now → seen=${seen.seen}, still open=${seen.open}`);
  await ctx.close();
}

console.log(`blocked hosts: ${[...H.blocked].join(', ') || 'none'}`);
console.log(`wrote ${results.length}: ${results.join(', ')}`);
await H.close();
