#!/usr/bin/env node
// Every screen of the app, light and dark, 1080×1920, offline (offline-browser.mjs aborts every non-localhost
// request, so server-backed lists show their offline / empty states). Sample garage with plate-blurred photos.
// Never presses the scanner shutter: the scan views are the dev mounts of the overlays.
// Usage: node scripts/ui-migration/all-screens.mjs [light|dark]  ->  docs/ui-migration/visual-diff/all-screens/{light,dark}/
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const ROOT = 'docs/ui-migration/visual-diff/all-screens';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const base = { scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.93, identificationStatus: 'identified', city: 'Hong Kong', country: 'HK', latApprox: 0, lngApprox: 0, originCountry: 'X', interestingFact: 'One of the fastest production cars ever built.', briefHistory: 'x', modsDetected: [], bodyStyle: 'Coupe' };
const A = '/docs/store/assets/';
const CARDS = [
  { ...base, id: 'st-1', cardNumber: '#APX-0001', make: 'Bugatti', model: 'Chiron', rarity: 'mythic', rarityScore: 99, horsepower: 1500, topSpeedKmH: 420, zeroToHundredSec: 2.4, xpEarned: 900, yearEstimate: '2021', releasedYear: '2016', imageUrl: '/bugatti-chiron.png', marketValueLowUsd: 3000000, marketValueHighUsd: 3600000, createdAt: '2026-11-28T10:00:00Z' },
  { ...base, id: 'st-2', cardNumber: '#APX-0002', make: 'Ferrari', model: '458 Spider', rarity: 'legendary', rarityScore: 88, horsepower: 562, topSpeedKmH: 320, zeroToHundredSec: 3.0, xpEarned: 420, yearEstimate: '2013', releasedYear: '2011', bodyStyle: 'Convertible', imageUrl: `${A}spot_ferrari458_blurred.jpg`, marketValueLowUsd: 220000, marketValueHighUsd: 280000, createdAt: '2026-11-27T10:00:00Z' },
  { ...base, id: 'st-3', cardNumber: '#APX-0003', make: 'Porsche', model: '911 Carrera S (997)', rarity: 'epic', rarityScore: 70, horsepower: 385, topSpeedKmH: 302, zeroToHundredSec: 4.5, xpEarned: 180, yearEstimate: '2010', releasedYear: '2008', imageUrl: `${A}spot_porsche997_blurred.jpg`, marketValueLowUsd: 55000, marketValueHighUsd: 75000, createdAt: '2026-11-26T10:00:00Z' },
  { ...base, id: 'st-4', cardNumber: '#APX-0004', make: 'Toyota', model: 'GR Supra', rarity: 'rare', rarityScore: 55, horsepower: 382, topSpeedKmH: 250, zeroToHundredSec: 4.1, xpEarned: 90, yearEstimate: '2021', releasedYear: '2019', imageUrl: `${A}spot_supra_blurred.jpg`, marketValueLowUsd: 50000, marketValueHighUsd: 60000, createdAt: '2026-11-25T10:00:00Z' },
];

async function open(env, theme, { onboarded = true } = {}) {
  const ctx = await env.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 8 / 3, reducedMotion: 'reduce', hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(([cards, theme, onboarded]) => {
    try {
      localStorage.setItem('apex.theme', theme);
      localStorage.setItem('apex.newUi', '1');
      if (!onboarded) return;
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'store-user', username: 'hk_spotter', displayName: 'HK Spotter' }));
      localStorage.setItem('apex_last_streak_popup_store-user', new Date().toDateString());
      localStorage.setItem('apex.devCorrections', '1');
      localStorage.setItem('apex_garage_cards_store-user', JSON.stringify(cards));
      localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
    } catch { /* ignore */ }
  }, [CARDS, theme, onboarded]);
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  if (onboarded) {
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
    await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
    await page.evaluate(() => window.useApexStore.setState(s => ({ user: { ...s.user, xp: 1590, username: 'hk_spotter', city: 'Hong Kong' } })));
  }
  await sleep(2500);
  return { ctx, page };
}

async function run(env, theme) {
  const dir = path.join(ROOT, theme);
  fs.rmSync(dir, { recursive: true, force: true }); // only this script's own output
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  const failed = [];
  const hideDev = page => page.evaluate(() => {
    for (const b of document.querySelectorAll('button')) if (/AUTH:/.test(b.textContent || '')) b.style.display = 'none';
  });
  const shot = async (page, name) => {
    await hideDev(page);
    await sleep(250);
    const file = path.join(dir, `${String(++n).padStart(2, '0')}_${name}.png`);
    await page.screenshot({ path: file });
    console.log(`saved ${file}`);
  };
  const step = async (page, name, fn) => {
    try {
      await fn();
      await shot(page, name);
    } catch (e) {
      failed.push(`${name}: ${String(e.message || e).split('\n')[0]}`);
    }
  };
  // reload between screens: a window left open can never block the next capture
  const home = async page => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
    await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
    await page.evaluate(() => window.useApexStore.setState(s => ({ user: { ...s.user, xp: 1590, username: 'hk_spotter', city: 'Hong Kong' } })));
    await sleep(1500);
  };

  // sign-in (fresh user)
  {
    const { ctx, page } = await open(env, theme, { onboarded: false });
    await step(page, 'sign_in', async () => { await sleep(3000); });
    await ctx.close();
  }

  const { ctx, page } = await open(env, theme);
  await step(page, 'home', async () => {});
  await step(page, 'home_scrolled', async () => { await page.evaluate(() => window.scrollTo(0, 700)); await sleep(600); });
  await step(page, 'home_missions', async () => { await page.click('section[aria-label="Quests"] button:has-text("missions")'); await sleep(500); });
  await home(page);
  await step(page, 'level', async () => { await page.click('section[aria-label="Your level"]'); await sleep(1200); });
  await home(page);
  await step(page, 'quest', async () => {
    await page.click('section[aria-label="Quests"] button:has-text("quests")');
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.locator('section[aria-label="Quests"] article').first().click();
    await sleep(1200);
  });
  await home(page);
  await step(page, 'notifications', async () => { await page.click('[data-testid="app-header"] button[aria-label^="Notifications"]'); await page.waitForSelector('[role="dialog"][aria-labelledby="ntf-title"]', { timeout: 5000 }); await sleep(800); });
  await home(page);
  await step(page, 'streak', async () => { await page.click('[data-testid="app-header"] button[aria-label^="Daily streak"]'); await sleep(1500); });
  await home(page);
  await step(page, 'settings', async () => { await page.click('[data-testid="header-gear"]'); await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 }); await sleep(800); });
  await step(page, 'settings_scrolled', async () => {
    await page.evaluate(() => { const el = document.querySelector('[data-testid="new-settings"]'); const sc = [el, ...el.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible'); (sc || el).scrollTop = 900; });
    await sleep(600);
  });
  await step(page, 'profile', async () => {
    await page.evaluate(() => { const el = document.querySelector('[data-testid="new-settings"]'); const sc = [el, ...el.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible'); (sc || el).scrollTop = 0; });
    await page.click('[data-testid="settings-avatar"]');
    await page.waitForSelector('[data-testid="new-profile"]', { timeout: 10000 });
    await sleep(1200);
  });
  await page.keyboard.press('Escape');
  await sleep(500);
  await page.keyboard.press('Escape');
  await home(page);

  await step(page, 'garage', async () => { await page.click('button[aria-label="Garage"]'); await sleep(1500); });
  await step(page, 'card_detail', async () => { await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage.find(c => c.id === 'st-1')); }); await sleep(1800); });
  await step(page, 'card_back', async () => { await page.evaluate(() => [...document.querySelectorAll('[data-rarity]')].find(e => e.closest('.fixed'))?.click()); await sleep(1500); });
  await step(page, 'wrong_car', async () => {
    await page.evaluate(() => [...document.querySelectorAll('[data-rarity]')].find(e => e.closest('.fixed'))?.click());
    await sleep(900);
    await page.locator('[data-testid="wrong-car"]').first().click();
    await sleep(1000);
  });
  await home(page);

  await step(page, 'new_find', async () => {
    await page.evaluate(async () => {
      const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
      window.__close = mountReveal(window.useApexStore.getState().garage.find(c => c.id === 'st-2'));
    });
    await sleep(3000);
  });
  await page.evaluate(() => window.__close?.());
  await step(page, 'scan_camera', async () => {
    await page.evaluate(async () => { const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx'); window.__close = mountScanOverlay('live', '/docs/store/assets/spot_ferrari458_blurred.jpg'); });
    await sleep(1200);
  });
  await page.evaluate(() => window.__close?.());
  await step(page, 'scan_analysing', async () => {
    await page.evaluate(async () => { const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx'); window.__close = mountScanOverlay('analysing', '/docs/store/assets/spot_ferrari458_blurred.jpg'); });
    await sleep(1200);
  });
  await page.evaluate(() => window.__close?.());
  await step(page, 'scan_result', async () => {
    await page.evaluate(async () => { const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx'); window.__close = mountScanOverlay('analysing', '/docs/store/assets/spot_ferrari458_blurred.jpg', { make: 'Ferrari', model: '458 Spider', horsepower: 562, topSpeedKmH: 320 }); });
    await sleep(1200);
  });
  await page.evaluate(() => window.__close?.());

  await step(page, 'feed', async () => { await page.click('button[aria-label="Feed"]'); await sleep(2000); });
  await step(page, 'feed_ranks', async () => { await page.locator('[role="tab"]:has-text("Ranks")').first().click(); await sleep(2000); });
  await step(page, 'feed_friends', async () => { await page.locator('[role="tab"]:has-text("Friends")').first().click(); await sleep(2000); });
  await step(page, 'post_composer', async () => {
    await page.locator('[role="tab"]:has-text("Activity")').first().click().catch(() => {});
    await sleep(600);
    await page.locator('button[aria-label="Upload a photo or video"]').first().click();
    await sleep(1500);
  });
  await home(page);
  await step(page, 'map', async () => { await page.click('button[aria-label="Map"]'); await sleep(2500); });

  await ctx.close();
  return failed;
}

const themes = process.argv[2] && !process.argv[2].startsWith('--') ? [process.argv[2]] : ['light', 'dark'];
const env = await startOffline({ port: 5203 });
try {
  if (!process.argv.includes('--overview')) {
    for (const theme of themes) {
      const failed = await run(env, theme);
      if (failed.length) console.log(`${theme}: could not capture -> ${failed.join(' | ')}`);
    }
  }
  // overview sheet per theme: every screen on one image (all-screens/overview_<theme>.png)
  for (const theme of themes) {
    const dir = path.join(ROOT, theme);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    const cells = files.map(f => `<figure><img src="/${dir.split(path.sep).join('/')}/${f}"><figcaption>${f.replace(/\.png$/, '').replace(/_/g, ' ')}</figcaption></figure>`).join('');
    const dark = theme === 'dark';
    const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:${dark ? '#000' : '#fff'};font:600 14px system-ui;color:${dark ? '#ddd' : '#333'}}.g{display:grid;grid-template-columns:repeat(6,270px);gap:18px;padding:24px}figure{margin:0}img{width:270px;border-radius:12px;border:1px solid #8884;display:block}figcaption{margin-top:6px}</style><div class="g">${cells}</div>`;
    const sheet = path.join(ROOT, `overview_${theme}.html`);
    fs.writeFileSync(sheet, html);
    const c = await env.newContext({ viewport: { width: 1788, height: 800 }, deviceScaleFactor: 1 });
    const p = await c.newPage();
    await p.goto(`${env.origin}/${sheet.split(path.sep).join('/')}`, { waitUntil: 'load' });
    await sleep(500);
    await p.screenshot({ path: path.join(ROOT, `overview_${theme}.png`), fullPage: true });
    fs.rmSync(sheet);
    console.log(`saved ${path.join(ROOT, `overview_${theme}.png`)}`);
    await c.close();
  }
} finally {
  await env.close();
}
