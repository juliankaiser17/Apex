#!/usr/bin/env node
// D49 redesign: before/after screenshots at 375×812, offline (every non-localhost request aborted; offline-browser.mjs).
// Never opens the scanner. Usage: node scripts/ui-migration/redesign-shots.mjs before|after [light|dark]
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const label = process.argv[2] || 'before';
const theme = process.argv[3] || '';
const out = path.join('docs/ui-migration/visual-diff/redesign', theme ? `${label}-${theme}` : label);
fs.mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const env = await startOffline({ port: 5198 });
try {
  const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(t => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture Spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      if (t) localStorage.setItem('apex.theme', t);
      localStorage.setItem('apex.devCorrections', '1');
      const base = { rarityScore: 80, horsepower: 986, topSpeedKmH: 340, zeroToHundredSec: 2.5, xpEarned: 180, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
      const cards = [
        { ...base, id: 'shot-1', cardNumber: '#APX-1', make: 'Ferrari', model: 'SF90 Spider', rarity: 'mythic' },
        { ...base, id: 'shot-2', cardNumber: '#APX-2', make: 'Porsche', model: '911 GT3', rarity: 'legendary', horsepower: 503, topSpeedKmH: 318, zeroToHundredSec: 3.4, xpEarned: 120 },
        { ...base, id: 'shot-3', cardNumber: '#APX-3', make: 'BMW', model: 'M3', rarity: 'epic', horsepower: 473, topSpeedKmH: 290, zeroToHundredSec: 4.1, xpEarned: 80 },
        { ...base, id: 'shot-4', cardNumber: '#APX-4', make: 'Toyota', model: 'Corolla', rarity: 'common', horsepower: 140, topSpeedKmH: 180, zeroToHundredSec: 9.8, xpEarned: 25 },
      ];
      if (!localStorage.getItem('apex_garage_cards_fixture-user')) {
        localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
        localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
      }
    } catch { /* ignore */ }
  }, theme);
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await sleep(1500);
  const shot = async name => { await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log(`saved ${out}/${name}.png`); };
  await shot('home');
  await page.evaluate(() => window.scrollTo(0, 700));
  await sleep(600);
  await shot('home-scrolled');
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await page.click('button[aria-label="Garage"]');
  await sleep(1200);
  await shot('garage');
  await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage.find(c => c.id === 'shot-1')); });
  await sleep(1500);
  await shot('card-detail');
  // "Wrong car?" sheet, when the corrections flag is on for this dev run (apex.devCorrections)
  const wrongCar = page.locator('[data-testid="wrong-car"]').first();
  if (await wrongCar.count()) {
    await wrongCar.click();
    await sleep(1000);
    await shot('correction-sheet');
    await page.keyboard.press('Escape');
    await sleep(500);
  }
  await page.evaluate(() => window.useApexStore.getState().setSelectedCardForDetail(null));
  await sleep(500);
  await page.evaluate(async () => {
    const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
    const s = window.useApexStore.getState();
    window.__closeReveal = mountReveal(s.garage.find(c => c.id === 'shot-2'));
  });
  await sleep(2500);
  await shot('reveal');
  await page.evaluate(() => window.__closeReveal?.());
  for (const [tab, name] of [['Feed', 'feed'], ['Map', 'map']]) {
    await page.click(`button[aria-label="${tab}"]`);
    await sleep(1500);
    await shot(name);
  }
  await page.click('button[aria-label="Home"]');
  await sleep(600);
  await page.click('[data-testid="header-gear"]');
  await sleep(1200);
  await shot('settings');
  for (const kind of ['live', 'analysing']) {
    await page.evaluate(async k => {
      const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx');
      window.__closeOverlay = mountScanOverlay(k);
    }, kind);
    await sleep(1200);
    await shot(`scan-${kind}`);
    await page.evaluate(() => window.__closeOverlay?.());
  }
  await ctx.close();
} finally {
  await env.close();
}
