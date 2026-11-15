#!/usr/bin/env node
// Visual diff for the Notifications & hunts drawer (item 2, fix brief F03): the real app at "/" (offline, onboarded
// fixture user, NEW_UI on) with clearly-labelled FIXTURE store state matching the mockup's two hunts (a Legendary one
// with the design pack's F40 photo, a Rare one without a photo) and one unread hunt notification, next to
// png/Notifications.png at 390×844 @2x. Writes docs/ui-migration/visual-diff/notifications/*.png. Never presses the
// scanner shutter; nothing leaves localhost (fixture images are served from the design pack).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5193 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(env.repo, 'docs/ui-migration/design-source/assets');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/notifications');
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
  await ctx.route('**/__fixture__/**', route => {
    const f = path.join(ASSETS, path.basename(new URL(route.request().url()).pathname));
    return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'image/jpeg' }) : route.abort();
  });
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
  await page.waitForTimeout(2000);
  await page.evaluate(origin => {
    const s = window.useApexStore.getState();
    const base = { cardId: 'fixture', radiusKm: 1, startedAt: new Date().toISOString(), participantsCount: 3, city: 'Fixture', status: 'active' };
    const hunts = [
      { ...base, id: 'fx-f40', carName: 'Ferrari F40', make: 'Ferrari', model: 'F40', rarity: 'legendary', latApprox: 48.1478, lngApprox: 11.575, expiresAt: new Date(Date.now() + 272500).toISOString(), imageUrl: `${origin}/__fixture__/f40_card.jpg` },
      { ...base, id: 'fx-911', carName: 'Porsche 911 Carrera', make: 'Porsche', model: '911 Carrera', rarity: 'rare', latApprox: 48.1442, lngApprox: 11.575, expiresAt: new Date(Date.now() + 730500).toISOString(), imageUrl: '' },
    ];
    window.useApexStore.setState({
      user: { ...s.user, latitude: 48.137, longitude: 11.575 },
      activeHunts: hunts,
      notifications: [{ id: 'fx-n1', title: 'FIXTURE hunt', message: 'FIXTURE', type: 'hunt', timestamp: 'now', read: false, huntId: 'fx-f40' }, ...s.notifications],
    });
  }, env.origin);
  await page.click('[data-testid="app-header"] button[aria-label^="Notifications"]'); // a real tap, as users open it
  await page.waitForSelector('[role="dialog"][aria-labelledby="ntf-title"]', { timeout: 5000 });
  await page.waitForTimeout(900); // slide-in + image decode
  const shot = await page.screenshot({ animations: 'disabled' });
  written.push(await pair('notifications.png', await sharp(path.join(REF, 'Notifications.png')).png().toBuffer(), shot, 'png/Notifications.png', 'drawer, FIXTURE hunts (390×844 @2x)'));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
