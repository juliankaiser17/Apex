#!/usr/bin/env node
// D52 small fixes: 375×812 screenshots, offline (every non-localhost request aborted). Home (Daily spotlight once,
// quests list without it), Garage (rarity chips and list rows on the shared D49 dot) and the card view (one close
// action). Uses the store's seeded quests and a fixture garage. Never opens the scanner.
// Usage: node scripts/ui-migration/shots-d52-fixes.mjs
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const OUT = 'docs/ui-migration/visual-diff/profile/d52';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`saved ${OUT}/${name}.png`);
};

const env = await startOffline({ port: 5202 });
try {
  const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'nightshift_spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      const base = { rarityScore: 80, horsepower: 500, topSpeedKmH: 300, zeroToHundredSec: 3.5, xpEarned: 100, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
      const cards = [
        ['Ferrari', 'F40', 'mythic'], ['Porsche', '911 GT3', 'legendary'], ['BMW', 'M3', 'epic'],
        ['Audi', 'RS6', 'rare'], ['Honda', 'Civic Type R', 'uncommon'], ['Toyota', 'Corolla', 'common'],
      ].map(([make, model, rarity], i) => ({ ...base, id: `d-${i}`, cardNumber: `#APX-${i}`, make, model, rarity }));
      localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
      localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
    } catch { /* ignore */ }
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await page.evaluate(() => { for (const el of document.querySelectorAll('button, div')) if ((el.textContent || '').startsWith('AUTH: ') &&String(el.className).includes('fixed')) el.style.display = 'none'; });

  // Home: scroll to the spotlight + quests
  await sleep(1200);
  const info = await page.evaluate(() => {
    const qs = window.useApexStore.getState().dailyQuests;
    const rows = [...document.querySelectorAll('section[aria-label="Quests"] article, section[aria-label="Quests"] [role="button"]')].map(e => e.textContent?.slice(0, 40));
    return { spotlight: qs[0]?.title, quests: qs.map(q => q.title), rows };
  });
  console.log(JSON.stringify(info));
  await page.evaluate(() => document.querySelector('section[aria-label="Daily spotlight"]')?.scrollIntoView({ block: 'start' }));
  await sleep(500);
  await shot(page, 'home-spotlight-once');

  // Garage: chips + list
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('garage'));
  await sleep(1200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await shot(page, 'garage-dots');
  await page.evaluate(() => window.useApexStore.setState({ garageViewMode: 'list' }));
  await sleep(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'garage-dots-list');

  // Card view: one close action
  await page.evaluate(() => {
    const s = window.useApexStore.getState();
    s.setSelectedCardForDetail(s.garage[0]);
  });
  await page.waitForSelector('[data-testid="card-close"]', { timeout: 8000 });
  await sleep(900);
  const closers = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => /close|return|back/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)).map(b => (b.getAttribute('aria-label') || b.textContent || '').trim()));
  console.log('close controls:', JSON.stringify(closers));
  await shot(page, 'card-one-close');
  await page.evaluate(() => window.scrollTo(0, 5000));
  await page.evaluate(() => { for (const el of document.querySelectorAll('.fixed.inset-0')) el.scrollTo(0, 5000); });
  await sleep(500);
  await shot(page, 'card-one-close-bottom');
  await ctx.close();
} finally {
  await env.close();
}
