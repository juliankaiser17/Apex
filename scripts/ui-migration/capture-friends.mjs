#!/usr/bin/env node
// Visual diff for Friends and Chat (work queue item 6; F10; png/Friends.png, png/Chat.png): the real app at "/" (offline,
// NEW_UI on), a signed-in FIXTURE user, Supabase REST answered by a local stub with FIXTURE spotters named as in the
// mockups (7 friends, 2 requests, follow state as drawn; a conversation with the mockup's lines). Opened with real taps:
// Feed › Friends, then Message on @nightdrive (no photo: the initial, B-11). The board is the Feed's Friends sub-tab
// (DECISIONS D15), so the app column also shows the Feed header and sub-tabs.
// Writes docs/ui-migration/visual-diff/friends/*.png. Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5199 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/friends');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';
const id = i => `00000000-0000-4000-8000-${String(4000 + i).padStart(12, '0')}`;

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

const FRIENDS = ['nightdrive', 'apexlane', 'kerbside', 'midnightrun', 'lowandslow', 'boostbox', 'tarmac'];
const FOLLOWING = new Set(['nightdrive', 'apexlane', 'midnightrun', 'boostbox', 'tarmac']);
const REQUESTS = ['redline_r', 'gearhead'];
const LEVELS = [33, 41, 36, 29, 31, 28, 27];
const CITIES = ['London', 'Manchester', 'London', null, 'Leeds', 'London', null];
const people = {};
FRIENDS.forEach((n, i) => (people[id(i)] = { id: id(i), username: n, avatar_url: '', level: LEVELS[i], city: CITIES[i] }));
REQUESTS.forEach((n, i) => (people[id(20 + i)] = { id: id(20 + i), username: n, avatar_url: '', level: 22 - i, city: null }));
const graph = [
  ...FRIENDS.map((_, i) => ({ id: `f${i}`, sender_id: i % 2 ? ME : id(i), receiver_id: i % 2 ? id(i) : ME, status: 'accepted' })),
  ...REQUESTS.map((_, i) => ({ id: `r${i}`, sender_id: id(20 + i), receiver_id: ME, status: 'pending' })),
];
const NIGHT = id(0);
const today = new Date();
const t = (h, m) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).toISOString();
// the server answers newest first
const history = [
  { id: 'c4', sender_id: NIGHT, content: 'That card is clean. Good luck on the hunt.', created_at: t(0, 3), read_at: null },
  { id: 'c3', sender_id: NIGHT, content: 'Hunting it tomorrow.', created_at: t(0, 2), read_at: null },
  { id: 'c2', sender_id: ME, content: 'Underground garage near the hotel. It left around 7.', created_at: t(0, 1), read_at: t(0, 2) },
  { id: 'c1', sender_id: NIGHT, content: 'Saw your F40 post. Where was this?', created_at: t(0, 0), read_at: null },
].map(m => ({ ...m, conversation_id: 'conv-fixture', client_nonce: null }));
const idsIn = q => (q.match(/id=in\.\(([^)]*)\)/)?.[1] || '').split(',').filter(Boolean);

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
    const url = new URL(req.url());
    const table = url.pathname.split('/rest/v1/')[1];
    const q = decodeURIComponent(url.search);
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
    const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (table === 'friend_requests' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...headers, 'content-range': '*/2' }, body: '' });
    if (table === 'friend_requests') return json(graph);
    if (table === 'profiles') return json(idsIn(q).map(x => people[x]).filter(Boolean));
    if (table === 'follows') return json(FRIENDS.map((n, i) => (FOLLOWING.has(n) ? { following_id: id(i) } : null)).filter(Boolean));
    if (table === 'rpc/get_or_create_direct_conversation') return json({ conversation_id: 'conv-fixture' });
    if (table === 'messages' && req.method() === 'GET') return json(history);
    return route.fulfill({ status: 204, headers, body: '' });
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(me => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me, username: 'you', level: 24, avatarUrl: '' } });
    s.setActiveTab('social');
  }, ME);
  await page.locator('[aria-label="Feed sections"] [role="tab"]:has-text("Friends")').first().click({ timeout: 10000 }); // real taps
  await page.waitForSelector('[data-testid="friends-board"][data-status="ready"]', { timeout: 10000 });
  await page.waitForTimeout(800);
  const ref = await sharp(path.join(REF, 'Friends.png')).png().toBuffer();
  const refMeta = await sharp(ref).metadata();
  written.push(await pair('friends-screen.png', ref, await page.screenshot({ animations: 'disabled' }), 'png/Friends.png', 'Feed › Friends, FIXTURE data (390×844 @2x)'));
  // the board alone next to the mockup below its title row (the part this item ports 1:1)
  // (not scrolled: the Feed header is sticky and would cover the top of the board)
  const b2 = await page.locator('[data-testid="friends-board"]').boundingBox();
  const shot = await page.screenshot({ animations: 'disabled', clip: { x: 0, y: Math.max(0, b2.y - 8), width: 390, height: Math.min(844 - Math.max(0, b2.y - 8), 680) } });
  const refBoard = await sharp(ref).extract({ left: 0, top: 184, width: refMeta.width, height: Math.min(1360, refMeta.height - 184) }).png().toBuffer();
  written.push(await pair('friends-board.png', refBoard, shot, 'png/Friends.png below the title row', 'the board'));
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; };
    return { search: y('.fr-search'), seg: y('[data-testid="friends-board"] [role="tablist"]'), segItem: y('[data-testid="friends-board"] [role="tab"]'), banner: y('[data-testid="fr-banner"]'), row: y('[data-testid="fr-row"]'), av: y('.fr-av'), pill: y('.fr-pill'), hit: y('[data-testid="fr-message"]') };
  })));
  // Requests (no mockup: the app only)
  await page.locator('[data-testid="fr-banner"]').click();
  await page.waitForTimeout(1500);
  const rq = await page.screenshot({ animations: 'disabled', clip: { x: 0, y: Math.max(0, b2.y - 8), width: 390, height: 420 } });
  await sharp(rq).png().toFile(path.join(OUT, 'friends-requests.png'));
  written.push('docs/ui-migration/visual-diff/friends/friends-requests.png');
  await page.locator('[data-testid="friends-board"] [role="tab"]').first().click();
  await page.waitForTimeout(300);
  // Chat with @nightdrive (no photo: the initial)
  await page.locator('[data-testid="fr-row"]:has-text("@nightdrive") [data-testid="fr-message"]').click();
  await page.waitForSelector('[data-testid="chat"][data-status="ready"]', { timeout: 10000 });
  await page.waitForTimeout(600);
  const chatRef = await sharp(path.join(REF, 'Chat.png')).png().toBuffer();
  written.push(await pair('chat-screen.png', chatRef, await page.screenshot({ animations: 'disabled' }), 'png/Chat.png', 'Chat, FIXTURE data (390×844 @2x)'));
  console.log('chat metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    return { top: y('.ch-top'), av: y('.ch-av'), bubble: y('.ch-bubble'), mine: y('.ch-bubble--me'), input: y('.ch-input'), send: y('.ch-send'), bar: y('.ch-bar') };
  })));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
