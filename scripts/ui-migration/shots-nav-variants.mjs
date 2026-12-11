#!/usr/bin/env node
// D53 tab bar variants (TEMPORARY, until the owner's pick): Home / Feed / Garage / Map / Profile at 375×812 for each
// variant in navVariant.ts, plus one strip per variant (the five screens side by side). Offline: every non-localhost
// request is aborted (offline-browser.mjs). Never opens the scanner.
// Usage: node scripts/ui-migration/shots-nav-variants.mjs
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const OUT = 'docs/ui-migration/visual-diff/profile';
const VARIANTS = ['current', 'replace-map', 'replace-feed', 'header-avatar'];
const SCREENS = [['home', 'Home'], ['social', 'Feed'], ['garage', 'Garage'], ['map', 'Map'], ['profile', 'Profile']];
const TITLES = {
  current: 'Today (no Profile tab)',
  'replace-map': '1: Profile replaces Map (Map button in the Home header)',
  'replace-feed': '2: Profile replaces Feed (Feed button in the Home header)',
  'header-avatar': '3: Bar unchanged, avatar top right on every screen',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const env = await startOffline({ port: 5199 });
try {
  for (const variant of VARIANTS) {
    const dir = path.join(OUT, `nav-${variant}`);
    fs.mkdirSync(dir, { recursive: true });
    const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript(v => {
      try {
        localStorage.setItem('apex_onboarding_v2_completed', 'true');
        localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'kai_spots', displayName: 'Kai' }));
        localStorage.setItem('apex.newUi', '1');
        localStorage.setItem('apex.navVariant', v);
        localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
        const base = { rarityScore: 80, horsepower: 986, topSpeedKmH: 340, zeroToHundredSec: 2.5, xpEarned: 180, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
        const cards = [
          { ...base, id: 'shot-1', cardNumber: '#APX-1', make: 'Ferrari', model: 'SF90 Spider', rarity: 'mythic' },
          { ...base, id: 'shot-2', cardNumber: '#APX-2', make: 'Porsche', model: '911 GT3', rarity: 'legendary' },
          { ...base, id: 'shot-3', cardNumber: '#APX-3', make: 'BMW', model: 'M3', rarity: 'epic' },
          { ...base, id: 'shot-4', cardNumber: '#APX-4', make: 'Toyota', model: 'Corolla', rarity: 'common' },
        ];
        localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
        localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
      } catch { /* ignore */ }
    }, variant);
    await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
    await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
    // the dev-only "AUTH: …" badge (not in release builds) would cover the bar's right end
    await page.evaluate(() => { for (const el of document.querySelectorAll('button, div')) if (/^AUTH: /.test(el.textContent || '') && el.className.includes('fixed')) el.style.display = 'none'; });
    await sleep(1500);
    for (const [tab, name] of SCREENS) {
      await page.evaluate(t => { window.scrollTo(0, 0); window.useApexStore.getState().setActiveTab(t); }, tab);
      await sleep(tab === 'map' ? 1800 : 1200);
      await page.screenshot({ path: path.join(dir, `${name.toLowerCase()}.png`) });
    }
    console.log(`saved ${dir}/ (5 screens)`);
    await ctx.close();
  }

  // one strip per variant: the five screens side by side, with a title
  const ctx = await env.newContext({ viewport: { width: 5 * 375 + 6 * 16, height: 812 + 90 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const variant of VARIANTS) {
    const imgs = SCREENS.map(([, name]) => {
      const b64 = fs.readFileSync(path.join(OUT, `nav-${variant}`, `${name.toLowerCase()}.png`)).toString('base64');
      return `<figure><img src="data:image/png;base64,${b64}"><figcaption>${name}</figcaption></figure>`;
    }).join('');
    await page.setContent(`<!doctype html><html><head><style>
      body{margin:0;padding:16px;background:#eee;font:600 20px system-ui,sans-serif;color:#111}
      h1{margin:0 0 12px;font-size:22px} .row{display:flex;gap:16px} figure{margin:0}
      img{display:block;width:375px;height:812px;border:1px solid #ccc} figcaption{display:none}
    </style></head><body><h1>${TITLES[variant]}</h1><div class="row">${imgs}</div></body></html>`);
    await sleep(300);
    const file = path.join(OUT, `nav-${variant}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`saved ${file}`);
  }
  await ctx.close();
} finally {
  await env.close();
}
