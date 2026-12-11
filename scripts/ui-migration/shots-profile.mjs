#!/usr/bin/env node
// Profile + ranks (D52 / D53): 375×812 screenshots, offline (every non-localhost request aborted). The rank comes from
// a fixture set on the rank store (the RPC is offline here); the cover photo is the owner's own F40 photo
// (design-source/assets/f40_hero.jpg, D52), served by the dev server for this capture only. Never opens the scanner.
// Usage: node scripts/ui-migration/shots-profile.mjs
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const OUT = 'docs/ui-migration/visual-diff/profile';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PHOTO = '/@fs/' + path.resolve('docs/ui-migration/design-source/assets/f40_hero.jpg').replace(/\\/g, '/');

const env = await startOffline({ port: 5201 });
try {
  for (const kind of ['full', 'empty']) {
    const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript(([k, photo]) => {
      try {
        localStorage.setItem('apex_onboarding_v2_completed', 'true');
        localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'nightshift_spotter', displayName: 'Kai' }));
        localStorage.setItem('apex.newUi', '1');
        localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
        const base = { rarityScore: 80, horsepower: 986, topSpeedKmH: 340, zeroToHundredSec: 2.5, xpEarned: 180, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
        const cards = k === 'empty' ? [] : [
          { ...base, id: 'p-1', cardNumber: '#APX-1', make: 'Ferrari', model: 'F40', rarity: 'mythic', imageUrl: photo },
          { ...base, id: 'p-2', cardNumber: '#APX-2', make: 'Porsche', model: '911 GT3', rarity: 'legendary' },
          { ...base, id: 'p-3', cardNumber: '#APX-3', make: 'BMW', model: 'M3', rarity: 'epic' },
          { ...base, id: 'p-4', cardNumber: '#APX-4', make: 'Toyota', model: 'Corolla', rarity: 'common' },
        ];
        localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
        localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
      } catch { /* ignore */ }
    }, [kind, PHOTO]);
    await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
    await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
    await page.evaluate(() => { for (const el of document.querySelectorAll('button, div')) if (/^AUTH: /.test(el.textContent || '') && String(el.className).includes('fixed')) el.style.display = 'none'; });
    await page.evaluate(async k => {
      const { useRank } = await import('/src/features/rank/rankClient.ts');
      const ends = new Date(Date.now() + 41 * 86400000 - 3600000).toISOString();
      useRank.setState({
        userId: 'fixture-user', fresh: true,
        mine: k === 'empty' ? { points: 0, rank: null, tier: null } : { points: 2140, rank: 'Hunter', tier: 2 },
        season: { id: 's1', name: 'Season 1', startsAt: '2026-12-10T16:00:00Z', endsAt: ends },
      });
      window.useApexStore.getState().setActiveTab('profile');
    }, kind);
    await sleep(1500);
    await page.screenshot({ path: path.join(OUT, `profile-${kind}.png`) });
    console.log(`saved ${OUT}/profile-${kind}.png`);
    if (kind === 'full') {
      await page.evaluate(() => window.scrollTo(0, 520));
      await sleep(600);
      await page.screenshot({ path: path.join(OUT, 'profile-full-scrolled.png') });
      console.log(`saved ${OUT}/profile-full-scrolled.png`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.click('[data-testid="pf-plate"]');
      await page.waitForSelector('[data-testid="rank-ladder"]', { timeout: 5000 });
      await sleep(800);
      await page.screenshot({ path: path.join(OUT, 'rank-ladder.png') });
      console.log(`saved ${OUT}/rank-ladder.png`);
      await page.evaluate(() => document.querySelector('.rk-ladder-root')?.scrollTo(0, 2000));
      await sleep(400);
      await page.screenshot({ path: path.join(OUT, 'rank-ladder-earn.png') });
      console.log(`saved ${OUT}/rank-ladder-earn.png`);
    }
    await ctx.close();
  }
} finally {
  await env.close();
}
