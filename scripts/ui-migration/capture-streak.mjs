#!/usr/bin/env node
// Visual diff for the Daily streak sheet (item 3, fix brief F05): the real app at "/" (offline, onboarded fixture
// user, NEW_UI on) with clearly-labelled FIXTURE store state like the mockup's (a 12-day streak, today not claimed
// yet), opened with a real tap on the header streak pill, next to png/StreakModal.png at 390×844 @2x. A second pair
// shows the state after pressing Claim (not mocked). Writes docs/ui-migration/visual-diff/streak/*.png.
// Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5194 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/streak');
fs.mkdirSync(OUT, { recursive: true });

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
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString()); // opened by the tap below instead
    } catch { /* ignore */ }
  });
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    const s = window.useApexStore.getState();
    // FIXTURE: a 12-day streak, last claimed yesterday
    window.useApexStore.setState({ user: { ...s.user, streakDays: 12, streakLastAt: new Date(Date.now() - 86400000).toISOString() } });
  });
  await page.click('[data-testid="app-header"] button[aria-label^="Daily streak"]'); // a real tap, as users open it
  await page.waitForSelector('[role="dialog"][aria-labelledby="stk-title"]', { timeout: 5000 });
  await page.waitForTimeout(900); // slide-in
  const ref = await sharp(path.join(REF, 'StreakModal.png')).png().toBuffer();
  written.push(await pair('streak.png', ref, await page.screenshot({ animations: 'disabled' }), 'png/StreakModal.png', 'sheet, FIXTURE 12-day streak (390×844 @2x)'));
  await page.click('[data-testid="stk-claim"]');
  await page.waitForSelector('[data-testid="stk-claim"][data-status="idle"][aria-disabled="true"]', { timeout: 5000 });
  // The fixture user's first 1,000 XP also raises the old Level Up modal over the sheet; dismiss it for the picture.
  await page.evaluate(() => window.useApexStore.setState({ levelUpLevel: null }));
  await page.waitForTimeout(600);
  written.push(await pair('streak-claimed.png', ref, await page.screenshot({ animations: 'disabled' }), 'png/StreakModal.png (not claimed)', 'after Claim (state not mocked)'));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
