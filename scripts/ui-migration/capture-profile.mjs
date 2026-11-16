#!/usr/bin/env node
// Visual diff for the Profile screen (item 4, fix brief F10): the real app at "/" (offline, onboarded fixture user,
// NEW_UI on) with clearly-labelled FIXTURE store state like the mockup's (level 24, 12 cards, a 12-day streak,
// 4 badges, 6 posts; photos are the design pack's own sample photos, served by route interception), opened with real
// taps (Home gear → Settings avatar), next to png/Profile.png at 390 px @2x. A second pair shows a new user's empty
// states (not mocked). Writes docs/ui-migration/visual-diff/profile/*.png.
// Never presses the scanner shutter; nothing leaves localhost.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5195 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(env.repo, 'docs/ui-migration/design-source/assets');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/profile');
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

async function openProfile(seed) {
  const ctx = await env.newContext();
  // registered after the offline guard, so it wins for the fixture photos only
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
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  if (seed) await page.evaluate(seed, env.origin);
  await page.click('[data-testid="header-gear"]'); // real taps, as users get there (D3)
  await page.click('[data-testid="settings-avatar"]');
  await page.waitForSelector('[data-testid="new-profile"]', { timeout: 10000 });
  await page.waitForTimeout(1200); // fade-in, photos, progress fill
  return { ctx, page };
}

// FIXTURE state shaped like the mockup's sample data
const fixture = origin => {
  const fx = n => `${origin}/__fixture__/${n}`;
  const card = (id, make, model, rarity, rarityScore, xpEarned, imageUrl) => ({ id, make, model, rarity, rarityScore, xpEarned, imageUrl, cardNumber: `#FIXTURE-${id}`, createdAt: new Date().toISOString() });
  const s = window.useApexStore.getState();
  const user = { ...s.user, level: 24, xp: 3420, totalSpots: 48, streakDays: 12, streakLastAt: new Date(Date.now() - 86400000).toISOString(), driverTitle: 'Hypercar Hunter', avatarUrl: '' };
  const garage = [
    card('fx-1', 'Koenigsegg', 'Jesko Absolut', 'mythic', 99, 2500, fx('jesko_hero.jpg')),
    card('fx-2', 'Ferrari', 'F40', 'legendary', 95, 1200, fx('f40_card.jpg')),
    card('fx-3', 'Lamborghini', 'Huracán', 'epic', 88, 700, ''),
    ...Array.from({ length: 9 }, (_, i) => card(`fx-c${i}`, 'Fixture', `Common ${i + 1}`, 'common', 10, 50, '')),
  ];
  const badges = s.badges.map((b, i) => ({ ...b, isUnlocked: i < 4 }));
  const photos = ['f40_wide.jpg', 'jesko_wide.jpg', 'f40_card.jpg', 'jesko_hero.jpg', 'f40_scan.jpg', 'f40_hero.jpg'];
  const feedPosts = photos.map((p, i) => ({ id: `fx-post-${i}`, user: { id: user.id, username: user.username, avatarUrl: '', level: 24 }, mediaType: 'image', mediaUrl: fx(p), caption: `FIXTURE post ${i + 1}`, likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString() }));
  window.useApexStore.setState({ user, garage, badges, feedPosts });
};

const written = [];
try {
  const ref = await sharp(path.join(REF, 'Profile.png')).png().toBuffer();
  const refTop = await sharp(ref).extract({ left: 0, top: 0, width: 780, height: 1688 }).png().toBuffer();

  let { ctx, page } = await openProfile(fixture);
  written.push(await pair('profile-top.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Profile.png (top 844 px)', 'Profile, FIXTURE data (390×844 @2x)'));
  written.push(await pair('profile-full.png', ref, await page.screenshot({ animations: 'disabled', fullPage: true }), 'png/Profile.png (full length)', 'Profile, FIXTURE data, full page'));
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const y = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + window.scrollY), Math.round(r.width), Math.round(r.height)]; };
    return { avatar: y('.pf-avatar'), handle: y('.pf-handle'), title: y('.pf-title'), level: y('.pf-level'), stats: y('.pf-stats'), actions: y('.pf-actions'), rarest: y('.pf-rarest'), chips: y('.pf-chips'), grid: y('.pf-grid'), gear: y('[data-testid="pf-gear"]') };
  })));
  // D10 (not mocked): the same profile once the user has written a display name, a bio and a dream car
  await page.evaluate(() => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, displayName: 'FIXTURE Name', bio: 'FIXTURE bio: weekend spotter, mostly Italian classics.', favoriteBrand: 'Ferrari', favoriteCar: 'F40' } });
  });
  await page.waitForTimeout(300);
  written.push(await pair('profile-about.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Profile.png (top 844 px)', 'with display name, bio, dream car (D10, not mocked)'));
  await ctx.close();

  // D10 (a) (not mocked): the "Profile appearance" row in the new Settings, and the window it opens
  ({ ctx, page } = await openProfile(null));
  await page.click('[data-testid="pf-edit"]');
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 5000 });
  await page.locator('[data-testid="settings-appearance"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(500);
  const rowShot = await page.screenshot({ animations: 'disabled' });
  await page.click('[data-testid="settings-appearance"]');
  await page.waitForSelector('text=Customize Identity', { timeout: 8000 });
  await page.waitForTimeout(600);
  written.push(await pair('settings-appearance.png', rowShot, await page.screenshot({ animations: 'disabled' }), 'Settings: the new "Profile appearance" row (not mocked)', 'the window it opens (old Customize window, kept until rebuilt)'));
  await ctx.close();

  ({ ctx, page } = await openProfile(null));
  written.push(await pair('profile-empty.png', refTop, await page.screenshot({ animations: 'disabled' }), 'png/Profile.png (sample data)', 'new user: empty states (not mocked)'));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
