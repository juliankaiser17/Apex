#!/usr/bin/env node
// Visual diff for other users' Profile (work queue item 4b; F10; png/Profile.png, same layout): the real app at "/"
// (offline, NEW_UI on), a FIXTURE post in the Feed whose avatar is tapped, Supabase REST answered by a local stub
// (labelled FIXTURE rows; photos are the design pack's sample photos), next to png/Profile.png at 390 px @2x.
// Writes docs/ui-migration/visual-diff/profile/public-*.png. Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5196 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(env.repo, 'docs/ui-migration/design-source/assets');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/profile');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';
const THEM = '00000000-0000-4000-8000-0000000000bb';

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

async function capture(found) {
  const ctx = await env.newContext();
  await ctx.route('**/__fixture__/*', route => {
    const f = path.join(ASSETS, path.basename(new URL(route.request().url()).pathname));
    return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'image/jpeg' }) : route.abort();
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'you', displayName: 'You' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
    } catch { /* ignore */ }
  });
  const page = await ctx.newPage();
  const fx = n => `${env.origin}/__fixture__/${n}`;
  const card = (id, make, model, rarity, xp, img) => ({ id, make, model, rarity, image_url: img, card_number: `#FIXTURE-${id}`, scanned_at: '2026-11-01T00:00:00Z', xp_earned: xp });
  const row = { id: THEM, username: 'apex_rival', display_name: 'FIXTURE Rival', avatar_url: '', level: 24, xp: 3420, total_spots: 48, created_at: '2025-03-04T10:00:00Z' };
  await page.route('**/rest/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split('/rest/v1/')[1];
    const q = decodeURIComponent(url.search);
    const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }; // counts are read from content-range
    const json = (body, headers = {}) => route.fulfill({ status: 200, contentType: 'application/json', headers: { ...cors, ...headers }, body: JSON.stringify(body) });
    if (table === 'profiles') return json(found ? [row] : []);
    if (table === 'garage' && q.includes(THEM))
      return json([card('1', 'Koenigsegg', 'Jesko Absolut', 'mythic', 2500, fx('jesko_hero.jpg')), card('2', 'Ferrari', 'F40', 'legendary', 1200, fx('f40_card.jpg')), card('3', 'Lamborghini', 'Huracán', 'epic', 700, '')], { 'content-range': '0-2/12' });
    if (table === 'posts' && q.includes(`user_id=eq.${THEM}`))
      return json(['f40_wide.jpg', 'jesko_wide.jpg', 'f40_card.jpg', 'jesko_hero.jpg', 'f40_scan.jpg', 'f40_hero.jpg'].map((p, i) => ({ id: `rp${i}`, caption: '', likes_count: 0, comments_count: 0, created_at: '2026-11-01T00:00:00Z', media_type: 'image', media_url: fx(p) })));
    if (table === 'follows' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/1204' }, body: '' });
    return json([]);
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(([me, them]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString()); // keyed by user id
    const s = window.useApexStore.getState();
    const post = { id: 'fixture-rival-post', user: { id: them, username: 'apex_rival', avatarUrl: '', level: 24 }, mediaType: 'image', mediaUrl: '', caption: 'FIXTURE', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z' };
    window.useApexStore.setState({ user: { ...s.user, id: me }, feedPosts: [post] });
    s.setActiveTab('social');
  }, [ME, THEM]);
  await page.locator('button:has-text("@apex_rival")').first().click({ timeout: 10000 }); // a real tap, as users get there
  await page.waitForSelector(`[data-testid="public-profile"][data-status="${found ? 'ready' : 'notFound'}"]`, { timeout: 10000 });
  await page.waitForTimeout(1200); // entrance, photos, progress fill
  return { ctx, page };
}

const written = [];
try {
  const ref = await sharp(path.join(REF, 'Profile.png')).png().toBuffer();
  const refTop = await sharp(ref).extract({ left: 0, top: 0, width: 780, height: 1688 }).png().toBuffer();
  let { ctx, page } = await capture(true);
  written.push(await pair('public-top.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Profile.png (top 844 px)', 'another user, FIXTURE data (390×844 @2x)'));
  // the layer scrolls inside itself, so grow the viewport to its full height for the full-length shot
  const h = await page.evaluate(() => document.querySelector('.pf-layer').scrollHeight);
  await page.setViewportSize({ width: 390, height: h });
  await page.waitForTimeout(400);
  const full = await page.screenshot({ animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  written.push(await pair('public-full.png', ref, full, 'png/Profile.png (full length)', 'another user, full length'));
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(`[data-testid="public-profile"] ${sel}`); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    return { avatar: y('.pf-avatar'), handle: y('.pf-handle'), level: y('.pf-level'), stats: y('.pf-stats'), actions: y('.pf-actions'), friend: y('.pf-friend'), rarest: y('.pf-rarest'), grid: y('.pf-grid') };
  })));
  await ctx.close();
  ({ ctx, page } = await capture(false));
  written.push(await pair('public-notfound.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Profile.png (sample data)', 'profile not found (not mocked)'));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
