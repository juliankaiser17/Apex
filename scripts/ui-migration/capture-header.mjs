#!/usr/bin/env node
// Visual diff for the shared header (item 1, fix brief F04): the real app at "/" (offline, onboarded fixture user,
// NEW_UI on), top 120 px at 390×844 @2x, next to the same crop of png/Main.png (Home) and png/Feed.png (Feed), plus
// the full 844 px views for context. Writes docs/ui-migration/visual-diff/header/*.png. Never presses the scanner.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5194 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/header');
fs.mkdirSync(OUT, { recursive: true });
const CROP = 240; // 120 css px @2x

const label = (text, width) =>
  Buffer.from(`<svg width="${width}" height="44" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1b1d21"/><text x="16" y="29" font-family="Arial" font-size="20" fill="#eeeeec">${text}</text></svg>`);

async function pair(file, refBuf, ourBuf, refName, ourName) {
  const [r, o] = await Promise.all([sharp(refBuf).metadata(), sharp(ourBuf).metadata()]);
  const colW = Math.max(r.width, o.width);
  await sharp({ create: { width: colW * 2 + 24, height: 44 + Math.max(r.height, o.height), channels: 4, background: '#2a2a2e' } })
    .composite([
      { input: label(`Reference: ${refName}`, colW), left: 0, top: 0 },
      { input: label(`New UI: ${ourName}`, colW), left: colW + 24, top: 0 },
      { input: refBuf, left: 0, top: 44 },
      { input: ourBuf, left: colW + 24, top: 44 },
    ])
    .png()
    .toFile(path.join(OUT, file));
  return path.relative(env.repo, path.join(OUT, file)).replace(/\\/g, '/');
}

const written = [];
try {
  const ctx = await env.newContext();
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture Spotter', streakDays: 3 }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString()); // no daily streak popup
    } catch { /* ignore */ }
  });
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(2500);
  for (const [tab, refFile, testId] of [['home', 'Main.png', 'app-header'], ['social', 'Feed.png', 'feed-header']]) {
    await page.evaluate(t => window.useApexStore.getState().setActiveTab(t), tab);
    await page.waitForSelector(`[data-testid="${testId}"]`, { timeout: 10000 });
    await page.waitForTimeout(800);
    const shot = await page.screenshot({ animations: 'disabled' });
    const refPath = path.join(REF, refFile);
    const crop = buf => sharp(buf).extract({ left: 0, top: 0, width: 780, height: CROP }).png().toBuffer();
    written.push(await pair(`${tab}-header.png`, await crop(refPath), await crop(shot), `png/${refFile} (top 120 px)`, `${tab} tab (top 120 px)`));
    written.push(await pair(`${tab}-full.png`, await sharp(refPath).png().toBuffer(), shot, `png/${refFile}`, `${tab} tab, old body below (390×844 @2x)`));
  }
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
