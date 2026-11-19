#!/usr/bin/env node
// Visual record for the share sheet (work queue item 8; F09; source_dc/Feed.dc.html "Share" sheet, which has no PNG):
// the real app at "/" (offline, NEW_UI on), a signed-in FIXTURE user, one FIXTURE post in the Feed; opened with a real
// tap on the post's Share, then "Send to a friend". REST answered by a local stub. Writes
// docs/ui-migration/visual-diff/share/*.png and prints the measured sizes. Nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5204 });
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/share');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';
const POST = '00000000-0000-4000-8000-0000000000dd';
const FRIEND = '00000000-0000-4000-8000-0000000000cc';
const written = [];
try {
  const ctx = await env.newContext();
  await ctx.addInitScript(me => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'you' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    } catch { /* ignore */ }
  }, ME);
  const page = await ctx.newPage();
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
  await page.route('**/rest/v1/**', route => {
    const u = new URL(route.request().url());
    const table = u.pathname.split('/rest/v1/')[1];
    const q = decodeURIComponent(u.search);
    const body = table === 'posts' && q.includes('allow_sharing') ? { allow_sharing: true }
      : table === 'friend_requests' ? [{ id: 'f', sender_id: ME, receiver_id: FRIEND, status: 'accepted' }]
      : table === 'profiles' ? [{ id: FRIEND, username: 'nightdrive', avatar_url: '', level: 33, city: 'London' }]
      : [];
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(([me, id]) => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({
      user: { ...s.user, id: me, username: 'you' },
      feedPosts: [{ id, user: { id: 'x', username: 'apexlane', avatarUrl: '/__fixture__/a.jpg', level: 41 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'FIXTURE post', likesCount: 3, commentsCount: 1, isLiked: false, createdAt: '2026-11-19T10:00:00Z' }],
    });
    s.setActiveTab('social');
  }, [ME, POST]);
  await page.locator('[data-testid="feed-share"]').first().click({ timeout: 10000 });
  await page.waitForSelector('[data-testid="share-sheet"][data-allowed="true"]', { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'share-sheet.png'), animations: 'disabled' });
  written.push('docs/ui-migration/visual-diff/share/share-sheet.png');
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return [Math.round(r.left), Math.round(r.width), Math.round(r.height), s.fontSize, s.fontFamily.split(',')[0]]; };
    return { sheet: y('.ui-sheet'), title: y('#sh-title'), row: y('.sh-row') };
  })));
  await page.locator('[data-testid="sh-friend"]').click();
  await page.waitForSelector('[data-testid="sh-friend-row"]', { timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'share-friends.png'), animations: 'disabled' });
  written.push('docs/ui-migration/visual-diff/share/share-friends.png');
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
