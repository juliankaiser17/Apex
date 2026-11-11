#!/usr/bin/env node
// Phase 0 baseline screenshots of the CURRENT (old) UI at 390x844 @2x.
// - starts Vite programmatically on 127.0.0.1 (vite.config.ts is protected and only read)
// - aborts EVERY non-localhost request (no production Supabase, tiles, fonts or AI calls)
// - seeds localStorage with a tiny, clearly-labelled FIXTURE garage that uses only the design pack's
//   correctly-matched sample photos (Ferrari F40, Koenigsegg Jesko Absolut) served via route interception
// - never presses the scanner shutter
// Usage: node scripts/ui-migration/capture-baseline.mjs [--out docs/ui-migration/baseline]
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

const argv = process.argv.slice(2);
const OUT = path.resolve(REPO, argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : 'docs/ui-migration/baseline');
const SHOTS = path.join(OUT, 'screens');
const COMPARE = path.join(OUT, 'compare');
const REF = path.join(REPO, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(REPO, 'docs/ui-migration/design-source/assets');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(COMPARE, { recursive: true });
const PORT = 5199;
const ORIGIN = `http://127.0.0.1:${PORT}`;

// ---- fixtures (labelled; values are the design pack's sample specs for these exact cars) ----
const now = new Date().toISOString();
const card = (o) => ({
  cardNumber: '#FIXTURE', generation: '', trim: '', yearEstimate: '', color: '', bodyStyle: 'coupe',
  rarityScore: 50, originCountry: '', interestingFact: 'FIXTURE (Phase 0 baseline screenshot)', briefHistory: 'FIXTURE',
  modsDetected: [], latApprox: 0, lngApprox: 0, city: 'Fixture', country: 'Fixture', xpEarned: 0,
  marketValueLowUsd: 0, marketValueHighUsd: 0, scanValidated: true, isPublic: false, huntTriggered: false,
  privacyLevel: 'private_hidden', aiConfidence: 0.95, createdAt: now, identificationStatus: 'identified',
  specificityLevel: 'variant', serverRecorded: false, ...o,
});
const FIXTURE_GARAGE = [
  card({ id: 'fixture-jesko', cardNumber: '#FIXTURE-0007', make: 'Koenigsegg', model: 'Jesko Absolut', rarity: 'mythic', rarityScore: 99,
    topSpeedKmH: 531, horsepower: 1600, zeroToHundredSec: 2.5, torqueNm: 1106, kerbWeightKg: 1420, engine: '5.0L twin-turbo V8',
    originCountry: 'Sweden', xpEarned: 2500, imageUrl: `${ORIGIN}/__fixture__/jesko_hero.jpg` }),
  card({ id: 'fixture-f40', cardNumber: '#FIXTURE-0042', make: 'Ferrari', model: 'F40', rarity: 'legendary', rarityScore: 95,
    topSpeedKmH: 324, horsepower: 478, zeroToHundredSec: 4.2, torqueNm: 577, kerbWeightKg: 1254, engine: '2.9L twin-turbo V8',
    productionYears: '1987–1992', originCountry: 'Italy', xpEarned: 1200, imageUrl: `${ORIGIN}/__fixture__/f40_card.jpg` }),
];
const FIXTURE_USER = { id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture Spotter' };

function seedScript({ onboarded, garage }) {
  return `(() => { try {
    localStorage.clear();
    ${onboarded ? `localStorage.setItem('apex_onboarding_v2_completed','true');
    localStorage.setItem('apex_user_session', ${JSON.stringify(JSON.stringify(FIXTURE_USER))});` : ''}
    ${garage ? `localStorage.setItem('apex_garage_cards', ${JSON.stringify(JSON.stringify(FIXTURE_GARAGE))});` : ''}
  } catch (e) {} })();`;
}

const S = (name, opts, act, ref) => ({ name, ...opts, act, ref });
const store = (fnBody) => async (p) => p.evaluate(fnBody);
const click = (loc) => async (p) => { await loc(p).first().click({ timeout: 4000 }); };
const seq = (...fns) => async (p) => { for (const f of fns) { await f(p); await p.waitForTimeout(700); } };
const FX = { onboarded: true, garage: true };
const EMPTY = { onboarded: true, garage: false };

const SCREENS = [
  S('01-onboarding-auth', { onboarded: false, garage: false }, null, null),
  S('02-home-empty', EMPTY, null, 'Main.png'),
  S('03-home', FX, null, 'Main.png'),
  S('04-home-scrolled-230', FX, async p => p.evaluate(() => { const s = [...document.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)); (s || document.scrollingElement).scrollTo(0, 230); }), 'Main_scrolled.png'),
  S('05-home-scrolled-430', FX, async p => p.evaluate(() => { const s = [...document.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)); (s || document.scrollingElement).scrollTo(0, 430); }), 'Main_scrolled_far.png'),
  S('06-home-mastery-modal', FX, click(p => p.getByLabel('Your level')), null),
  S('07-home-timed-quest-modal', FX, click(p => p.locator('section[aria-label="Quests"] button')), null),
  S('08-streak-modal', FX, store(() => window.useApexStore.getState().setStreakModalOpen(true)), null),
  S('09-notifications', FX, store(() => window.useApexStore.getState().setNotificationModalOpen(true)), 'Notifications.png'),
  S('10-settings', FX, store(() => window.useApexStore.getState().setSettingsModalOpen(true)), 'Settings.png'),
  S('11-map', FX, store(() => window.useApexStore.getState().setActiveTab('map')), 'Map.png'),
  S('12-map-city-search', FX, seq(store(() => window.useApexStore.getState().setActiveTab('map')), click(p => p.getByText(/search/i))), null),
  S('13-garage-empty', EMPTY, store(() => window.useApexStore.getState().setActiveTab('garage')), 'Garage.png'),
  S('14-garage', FX, store(() => window.useApexStore.getState().setActiveTab('garage')), 'Garage.png'),
  S('15-card-detail-overview', FX, store(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); }), 'CardTears.png'),
  S('16-card-detail-specs', FX, seq(store(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); }), click(p => p.getByText(/^specs$/i))), null),
  S('17-card-detail-mods', FX, seq(store(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); }), click(p => p.getByText(/^mods$/i))), null),
  S('18-card-detail-history', FX, seq(store(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); }), click(p => p.getByText(/^history$/i))), null),
  S('19-feed-activity', FX, store(() => window.useApexStore.getState().setActiveTab('social')), 'Feed.png'),
  S('20-feed-ranks', FX, seq(store(() => window.useApexStore.getState().setActiveTab('social')), click(p => p.getByRole('tab', { name: /ranks/i }))), null),
  S('21-feed-friends', FX, seq(store(() => window.useApexStore.getState().setActiveTab('social')), click(p => p.getByRole('tab', { name: /friends/i }))), null),
  S('22-feed-profile', FX, seq(store(() => window.useApexStore.getState().setActiveTab('social')), click(p => p.getByRole('tab', { name: /profile/i }))), null),
  S('23-feed-create-sheet', FX, seq(store(() => window.useApexStore.getState().setActiveTab('social')), click(p => p.getByLabel('Create Post'))), null),
  S('24-scanner', FX, store(() => window.useApexStore.getState().setScannerOpen(true)), 'Scanner.png'),
  S('25-level-up', FX, store(() => window.useApexStore.setState({ levelUpLevel: 5 })), null),
  S('26-coin-shop', FX, store(() => window.useApexStore.getState().toggleCoinShop(true)), null),
  S('27-enthusiast', FX, store(() => window.useApexStore.getState().toggleEnthusiastModal(true)), null),
  S('28-skin-shop', FX, store(() => window.useApexStore.getState().openSkinShop('fixture-f40')), null),
  S('29-hunt-alert', FX, store(() => { const s = window.useApexStore.getState(); s.triggerMockHunt(s.garage[1]); }), null),
  S('30-hunt-screen', FX, store(() => { const s = window.useApexStore.getState(); s.triggerMockHunt(s.garage[1]); const st = window.useApexStore.getState(); const h = st.activeHuntAlert || (st.activeHunts || [])[0]; if (h) st.openHuntModal(h); }), null),
];

// ---- run ----
const server = await createServer({ root: REPO, logLevel: 'error', server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const manifest = [];
const blockedHosts = new Map();

for (const sc of SCREENS) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    permissions: ['camera'], locale: 'en-US', timezoneId: 'UTC',
  });
  await ctx.addInitScript(seedScript(sc));
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/__fixture__/')) {
      const f = path.join(ASSETS, path.basename(u.pathname));
      return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'image/jpeg' }) : route.abort();
    }
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return route.continue();
    blockedHosts.set(u.hostname, (blockedHosts.get(u.hostname) || 0) + 1);
    return route.abort('blockedbyclient');
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  let status = 'captured', note = '';
  try {
    await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
    await page.waitForTimeout(2500); // boot splash + first render
    if (sc.act) { await sc.act(page); await page.waitForTimeout(1500); }
  } catch (e) { status = 'partial'; note = `action failed: ${String(e.message).split('\n')[0]}`; }
  const file = path.join(SHOTS, `${sc.name}.png`);
  try { await page.screenshot({ path: file, fullPage: false }); } catch (e) { status = 'failed'; note += ` screenshot failed: ${e.message}`; }
  if (sc.name === '03-home' || sc.name === '14-garage' || sc.name === '19-feed-activity') {
    try { await page.screenshot({ path: path.join(SHOTS, `${sc.name}-fullpage.png`), fullPage: true }); } catch { /* ignore */ }
  }
  manifest.push({ screen: sc.name, file: path.relative(OUT, file).replace(/\\/g, '/'), status, note, reference: sc.ref, pageErrors: errors.slice(0, 5) });
  console.log(`${status.padEnd(8)} ${sc.name}${note ? '  -- ' + note : ''}${errors.length ? `  [${errors.length} page errors]` : ''}`);
  await ctx.close();
}
await browser.close();
await server.close();

// ---- side-by-side compare images (reference left, current baseline right) ----
for (const m of manifest) {
  if (!m.reference || m.status === 'failed') continue;
  const refFile = path.join(REF, m.reference);
  const cur = path.join(OUT, m.file);
  if (!fs.existsSync(refFile) || !fs.existsSync(cur)) continue;
  const H = 1688;
  const a = await sharp(refFile).resize({ height: H, fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const b = await sharp(cur).resize({ height: H, fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const gap = 24;
  await sharp({ create: { width: a.info.width + b.info.width + gap, height: H, channels: 3, background: '#30333a' } })
    .composite([{ input: a.data, left: 0, top: 0 }, { input: b.data, left: a.info.width + gap, top: 0 }])
    .png().toFile(path.join(COMPARE, `${m.screen}__REF-${m.reference.replace('.png', '')}__vs__CURRENT.png`));
  m.compare = `compare/${m.screen}__REF-${m.reference.replace('.png', '')}__vs__CURRENT.png`;
}

fs.writeFileSync(path.join(OUT, 'screens-manifest.json'), JSON.stringify({
  capturedAt: new Date().toISOString(), viewport: '390x844 @2x (isMobile, hasTouch)', network: 'all non-localhost requests aborted',
  blockedHosts: Object.fromEntries(blockedHosts), screens: manifest,
}, null, 2) + '\n');
console.log(`\n${manifest.filter(m => m.status === 'captured').length}/${manifest.length} captured. Blocked hosts: ${[...blockedHosts.keys()].join(', ') || 'none'}`);
