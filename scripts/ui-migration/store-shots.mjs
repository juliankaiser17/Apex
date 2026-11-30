#!/usr/bin/env node
// Google Play phone screenshots for the plain light redesign (D49): 1080×1920 (9:16; Play allows at most 2:1).
// Offline (offline-browser.mjs aborts every non-localhost request). Sample garage built from the app's own photos in
// public/. The dev-only auth badge is hidden. Never opens the camera or the scanner.
// Usage: node scripts/ui-migration/store-shots.mjs   ->  docs/store/screenshots/redesign/
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const out = 'docs/store/screenshots/redesign';
fs.mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const base = { scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.93, identificationStatus: 'identified', city: 'Hong Kong', country: 'HK', latApprox: 0, lngApprox: 0, originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], bodyStyle: 'Coupe' };
const CARDS = [
  { ...base, id: 'st-1', cardNumber: '#APX-0001', make: 'Bugatti', model: 'Chiron', rarity: 'mythic', rarityScore: 99, horsepower: 1500, topSpeedKmH: 420, zeroToHundredSec: 2.4, xpEarned: 900, yearEstimate: '2021', releasedYear: '2016', imageUrl: '/bugatti-chiron.png', marketValueLowUsd: 3000000, marketValueHighUsd: 3600000, createdAt: '2026-11-28T10:00:00Z' },
  { ...base, id: 'st-2', cardNumber: '#APX-0002', make: 'Ferrari', model: '458 Spider', rarity: 'legendary', rarityScore: 88, horsepower: 562, topSpeedKmH: 320, zeroToHundredSec: 3.0, xpEarned: 420, yearEstimate: '2013', releasedYear: '2011', bodyStyle: 'Convertible', imageUrl: '/docs/store/assets/spot_ferrari458_blurred.jpg', marketValueLowUsd: 220000, marketValueHighUsd: 280000, createdAt: '2026-11-27T10:00:00Z' },
  { ...base, id: 'st-3', cardNumber: '#APX-0003', make: 'Porsche', model: '911 Carrera S (997)', rarity: 'epic', rarityScore: 70, horsepower: 385, topSpeedKmH: 302, zeroToHundredSec: 4.5, xpEarned: 180, yearEstimate: '2010', releasedYear: '2008', imageUrl: '/docs/store/assets/spot_porsche997_blurred.jpg', marketValueLowUsd: 55000, marketValueHighUsd: 75000, createdAt: '2026-11-26T10:00:00Z' },
  { ...base, id: 'st-4', cardNumber: '#APX-0004', make: 'Toyota', model: 'GR Supra', rarity: 'rare', rarityScore: 55, horsepower: 382, topSpeedKmH: 250, zeroToHundredSec: 4.1, xpEarned: 90, yearEstimate: '2021', releasedYear: '2019', imageUrl: '/docs/store/assets/spot_supra_blurred.jpg', marketValueLowUsd: 50000, marketValueHighUsd: 60000, createdAt: '2026-11-25T10:00:00Z' },
];

async function boot(env, theme) {
  const ctx = await env.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 8 / 3, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(([cards, theme]) => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'store-user', username: 'hk_spotter', displayName: 'HK Spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_store-user', new Date().toDateString());
      localStorage.setItem('apex.theme', theme);
      localStorage.setItem('apex_garage_cards_store-user', JSON.stringify(cards));
      localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
    } catch { /* ignore */ }
  }, [CARDS, theme]);
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  // a believable profile for the listing: level 4-ish progress, a short streak
  await page.evaluate(() => window.useApexStore.setState(s => ({ user: { ...s.user, xp: 1590, username: 'hk_spotter', city: 'Hong Kong', streak: 6, currentStreak: 6 } })));
  await sleep(1500);
  return { ctx, page };
}

const hideDev = page => page.evaluate(() => {
  for (const b of document.querySelectorAll('button')) if (/AUTH:/.test(b.textContent || '')) b.style.display = 'none';
  // the Pro row is a purchase prompt, not a feature: keep it out of the listing shots
  document.querySelector('[data-testid="home-pro-entry"]')?.style.setProperty('display', 'none');
});
const shot = async (page, name) => {
  await hideDev(page);
  await sleep(200);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`saved ${out}/${name}.png`);
};

const env = await startOffline({ port: 5201 });
try {
  // light theme
  let { ctx, page } = await boot(env, 'light');
  await shot(page, '01_home');

  await page.evaluate(async () => {
    const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
    const s = window.useApexStore.getState();
    window.__closeReveal = mountReveal(s.garage.find(c => c.id === 'st-1'));
  });
  await sleep(3000);
  await shot(page, '02_new_find');
  await page.evaluate(() => window.__closeReveal?.());
  await sleep(400);

  await page.evaluate(async () => {
    const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx');
    window.__closeOverlay = mountScanOverlay('analysing', '/docs/store/assets/spot_ferrari458_blurred.jpg', { make: 'Ferrari', model: '458 Spider', horsepower: 562, topSpeedKmH: 320 });
  });
  await sleep(1500);
  await shot(page, '03_scan');
  await page.evaluate(() => window.__closeOverlay?.());
  await sleep(300);

  await page.click('button[aria-label="Garage"]');
  await sleep(1500);
  await shot(page, '04_garage');

  await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage.find(c => c.id === 'st-2')); });
  await sleep(1800);
  await shot(page, '05_card');
  await page.evaluate(() => window.useApexStore.getState().setSelectedCardForDetail(null));
  await ctx.close();

  // dark theme
  ({ ctx, page } = await boot(env, 'dark'));
  await shot(page, '06_home_dark');
  await ctx.close();

  // feature graphic, 1024×500 (docs/store/feature-graphic.html)
  const fctx = await env.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  const fpage = await fctx.newPage();
  await fpage.goto(`${env.origin}/docs/store/feature-graphic.html`, { waitUntil: 'load' });
  await fpage.evaluate(() => document.fonts.ready);
  await sleep(800);
  await fpage.locator('#fg').screenshot({ path: 'docs/store/feature_graphic_1024x500_redesign.png' });
  console.log('saved docs/store/feature_graphic_1024x500_redesign.png');
  await fctx.close();
} finally {
  await env.close();
}
