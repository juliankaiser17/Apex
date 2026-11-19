#!/usr/bin/env node
// Visual diff for the new post composer (work queue item 7; F07; png/PostComposer.png): the real app at "/" (offline,
// NEW_UI and COMPOSER_EXTRAS on), a signed-in FIXTURE user in London (Settings › Location: approximate), a FIXTURE
// Legendary Ferrari F40 in the garage. Opened with a real tap on the Feed header's Upload; two photos picked through
// the file input (the mockup's sample photos from design-source/assets); storage and REST answered by a local stub,
// the second upload held open so it shows as uploading, as in the mockup. Writes docs/ui-migration/visual-diff/
// composer/*.png. Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5202 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(env.repo, 'docs/ui-migration/design-source/assets');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/composer');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';
const CARD = '00000000-0000-4000-8000-00000000f040';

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
  await ctx.addInitScript(me => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'you', displayName: 'You' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex.composerExtras', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    } catch { /* ignore */ }
  }, ME);
  const page = await ctx.newPage();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range' };
  let uploads = 0;
  await page.route('**/storage/v1/object/**', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: '' });
    uploads += 1;
    if (uploads === 2) return; // held open: shows as uploading, as in the mockup
    const p = new URL(route.request().url()).pathname.split('/object/')[1];
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ Key: p, Id: `fixture-${uploads}` }) });
  });
  await page.route('**/rest/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([]) }));
  await page.route('**/__fixture__/f40.jpg', route => route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(path.join(ASSETS, 'f40_card.jpg')) }));
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(([me, card]) => {
    const s = window.useApexStore.getState();
    const f40 = { ...s.garage[0], id: card, make: 'Ferrari', model: 'F40', rarity: 'legendary', imageUrl: '/__fixture__/f40.jpg', cardNumber: '#APX-0042', xpEarned: 1200 };
    window.useApexStore.setState({ user: { ...s.user, id: me, username: 'you', city: 'London', avatarUrl: '' }, garage: [f40, ...s.garage.filter(c => c.id !== card)], locationDisplayMode: 'radius' });
    s.setActiveTab('social');
  }, [ME, CARD]);
  await page.waitForSelector('[data-testid="feed-header"] button', { timeout: 10000 });
  await page.locator('[data-testid="feed-header"] button').click(); // real tap on Upload
  await page.waitForSelector('[data-testid="composer"]', { timeout: 10000 });
  await page.setInputFiles('[data-testid="cp-file"]', [path.join(ASSETS, 'f40_wide.jpg'), path.join(ASSETS, 'jesko_wide.jpg')]);
  await page.waitForSelector('[data-testid="cp-tile"][data-status="done"]', { timeout: 10000 });
  await page.locator('[data-testid="composer"] [role="radio"]:has-text("4:5")').click();
  await page.locator('[data-testid="cp-caption"]').fill('F40 outside the hotel tonight. Pop-ups up, engine warm. @nightdrive you were right about this spot #ferrari');
  await page.locator('[data-testid="cp-caption"]').evaluate(e => e.blur());
  await page.locator('[data-testid="cp-car"]').click();
  await page.locator('[data-testid="cp-pick-card"]').first().click();
  await page.waitForSelector('[data-testid="cp-picker"]', { state: 'detached', timeout: 5000 });
  await page.locator('[data-testid="cp-location"]').click();
  await page.locator('[data-testid="cp-alt"]').fill('Red Ferrari F40 parked in an underground garage');
  await page.locator('[data-testid="cp-alt"]').evaluate(e => e.blur());
  await page.evaluate(() => { document.querySelector('.cp-body').scrollTop = 0; });
  await page.waitForTimeout(700);
  const ref = await sharp(path.join(REF, 'PostComposer.png')).png().toBuffer();
  const refMeta = await sharp(ref).metadata();
  const top = await sharp(ref).extract({ left: 0, top: 0, width: refMeta.width, height: Math.min(1688, refMeta.height) }).png().toBuffer();
  written.push(await pair('composer-top.png', top, await page.screenshot({ animations: 'disabled' }), 'png/PostComposer.png (top 844)', 'Upload › composer, FIXTURE data'));
  // the whole scrolling page: the sheet's body grown to its content height
  const full = await page.evaluate(() => {
    const body = document.querySelector('.cp-body');
    return Math.ceil(96 + body.scrollHeight);
  });
  await page.setViewportSize({ width: 390, height: full });
  await page.waitForTimeout(500);
  written.push(await pair('composer-full.png', ref, await page.screenshot({ animations: 'disabled' }), 'png/PostComposer.png (full)', 'the whole composer'));
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    return { top: y('.cp-top'), pill: y('.cp-pill'), tile: y('.cp-tile'), add: y('.cp-add'), chip: y('.cp-chip'), text: y('.cp-text'), car: y('.cp-car'), mini: y('.cp-mini'), row: y('.cp-row'), seg: y('.cp-seg'), alt: y('.cp-input'), draft: y('.cp-draft'), post: y('.cp-post') };
  })));
  await page.setViewportSize({ width: 390, height: 844 });
  // the discard confirmation (no mockup)
  await page.locator('[data-testid="cp-close"]').click();
  await page.waitForSelector('[data-testid="cp-confirm"]', { timeout: 5000 });
  await page.waitForTimeout(400);
  await sharp(await page.screenshot({ animations: 'disabled' })).png().toFile(path.join(OUT, 'composer-discard.png'));
  written.push('docs/ui-migration/visual-diff/composer/composer-discard.png');
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
