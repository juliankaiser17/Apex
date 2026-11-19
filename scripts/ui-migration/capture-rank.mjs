#!/usr/bin/env node
// Visual diff for the Rank board (work queue item 5; F10; png/Rank.png): the real app at "/" (offline, NEW_UI on), a
// signed-in FIXTURE user (level 24, Hypercar Hunter, London), Supabase REST answered by a local stub with ten FIXTURE
// spotters and "213 ahead of you"; opened with real taps (Profile → Rank), City scope as in the mockup. The board is
// the Feed's Ranks sub-tab (DECISIONS D14), so the app column also shows the Feed header and sub-tabs.
// Writes docs/ui-migration/visual-diff/rank/*.png. Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5198 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/rank');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';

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

const NAMES = ['apexlane', 'nightdrive', 'kerbside', 'midnightrun', 'lowandslow', 'boostbox', 'redline_r', 'tarmac', 'gearhead', 'pitlane'];
const LEVELS = [41, 39, 36, 33, 31, 29, 28, 27, 26, 25];
const rows = NAMES.map((n, i) => ({ id: `00000000-0000-4000-8000-${String(2000 + i).padStart(12, '0')}`, username: n, avatar_url: '', level: LEVELS[i], xp: 1200 - i * 90, total_spots: 140 - i * 9 }));

const written = [];
try {
  const ctx = await env.newContext();
  await ctx.addInitScript(me => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'you', displayName: 'You' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    } catch { /* ignore */ }
  }, ME);
  const page = await ctx.newPage();
  await page.route('**/rest/v1/**', async route => {
    const req = route.request();
    const table = new URL(req.url()).pathname.split('/rest/v1/')[1];
    const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
    if (table === 'profiles' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/213' }, body: '' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(table === 'profiles' ? rows : []) });
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(me => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me, username: 'you', level: 24, xp: 3420, totalSpots: 48, driverTitle: 'Hypercar Hunter', city: 'London', country: 'United Kingdom', avatarUrl: '' } });
    s.setActiveTab('profile');
  }, ME);
  await page.waitForFunction(() => /#214/.test(document.querySelector('[data-testid="pf-rank"]')?.innerText || ''), null, { timeout: 10000 });
  await page.click('[data-testid="pf-rank"]'); // real taps, as users get there
  await page.waitForSelector('[data-testid="rank-board"][data-status="ready"]', { timeout: 10000 });
  await page.click('[data-testid="rank-board"] [role="tab"]:has-text("City")');
  await page.waitForSelector('[data-testid="rank-board"][data-scope="city"][data-status="ready"]', { timeout: 10000 });
  await page.waitForTimeout(800);
  const ref = await sharp(path.join(REF, 'Rank.png')).png().toBuffer();
  const refMeta = await sharp(ref).metadata();
  const refTop = await sharp(ref).extract({ left: 0, top: 0, width: refMeta.width, height: Math.min(1688, refMeta.height) }).png().toBuffer();
  written.push(await pair('rank-screen.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Rank.png', 'Feed › Ranks, FIXTURE data (390×844 @2x)'));
  // the board alone next to the mockup below its title row (the part this item ports 1:1)
  const box = await page.locator('[data-testid="rank-board"]').boundingBox();
  await page.evaluate(y => window.scrollTo(0, y - 8), box.y);
  await page.waitForTimeout(400);
  const b2 = await page.locator('[data-testid="rank-board"]').boundingBox();
  const shot = await page.screenshot({ animations: 'disabled', clip: { x: 0, y: Math.max(0, b2.y - 8), width: 390, height: Math.min(844 - Math.max(0, b2.y - 8), 700) } });
  const refBoard = await sharp(ref).extract({ left: 0, top: 200, width: refMeta.width, height: Math.min(1400, refMeta.height - 200) }).png().toBuffer();
  written.push(await pair('rank-board.png', refBoard, shot, 'png/Rank.png below the title row', 'the board'));
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; };
    return { seg: y('[data-testid="rank-board"] [role="tablist"]'), segItem: y('[data-testid="rank-board"] [role="tab"]'), me: y('[data-testid="rk-me"]'), row: y('[data-testid="rk-row"]'), av: y('.rk-av') };
  })));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
