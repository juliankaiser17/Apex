#!/usr/bin/env node
// Visual diff for the Map "Nearby cars" sheet (work queue item 8b; F08; png/MapSheet_Peek / Half / Full): the real app
// at "/" (offline, NEW_UI on), a signed-in FIXTURE user at a FIXTURE position in London (browser geolocation set by the
// test), FIXTURE garage cards around it (two with the mockup's sample photos) and one FIXTURE hunt. Opened on the Map
// tab; the sheet is moved with its own expand button (peek → half → full). Map tiles are blocked offline (only item 12
// may load them), so the map behind is plain. Writes docs/ui-migration/visual-diff/nearby/*.png.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5206 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const ASSETS = path.join(env.repo, 'docs/ui-migration/design-source/assets');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/nearby');
fs.mkdirSync(OUT, { recursive: true });
const ME = '00000000-0000-4000-8000-0000000000aa';
const AT = { latitude: 51.5074, longitude: -0.1278 };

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
  const ctx = await env.newContext({ geolocation: AT, permissions: ['geolocation'] });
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
  await page.route('**/__fixture__/f40.jpg', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(path.join(ASSETS, 'f40_wide.jpg')) }));
  await page.route('**/__fixture__/jesko.jpg', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(path.join(ASSETS, 'jesko_wide.jpg')) }));
  await page.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(([me, at]) => {
    const s = window.useApexStore.getState();
    const base = s.garage[0] || {};
    const ago = h => new Date(Date.now() - h * 3600000).toISOString();
    const card = (i, make, model, rarity, dLat, dLng, h, img = '') => ({ ...base, id: `fixture-near-${i}`, make, model, rarity, imageUrl: img, latApprox: at.latitude + dLat, lngApprox: at.longitude + dLng, isPublic: true, privacyLevel: 'public_blurred', createdAt: ago(h), city: 'London' });
    const garage = [
      card(1, 'Ferrari', 'F40', 'legendary', 0.008, 0.012, 2.2, '/__fixture__/f40.jpg'),
      card(2, 'Porsche', '911 Carrera', 'rare', 0.005, -0.006, 0.4),
      card(3, 'Lamborghini', 'Huracán', 'epic', -0.015, 0.016, 1.1),
      card(4, 'BMW', 'M340i', 'uncommon', -0.003, 0.004, 0.2),
      card(5, 'Koenigsegg', 'Jesko Absolut', 'mythic', 0.02, -0.018, 3.4, '/__fixture__/jesko.jpg'),
      card(6, 'Honda', 'Civic', 'common', 0.002, 0.002, 0.05),
      card(7, 'Mercedes-AMG', 'C63', 'rare', -0.011, -0.01, 0.7),
      card(8, 'Audi', 'S4', 'uncommon', 0.012, 0.01, 5),
    ];
    const hunt = { id: 'fixture-hunt', cardId: 'fixture-near-1', carName: 'Ferrari F40', make: 'Ferrari', model: 'F40', rarity: 'legendary', latApprox: at.latitude + 0.008, lngApprox: at.longitude + 0.012, radiusKm: 2, startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 222000).toISOString(), participantsCount: 1, city: 'London', imageUrl: '/__fixture__/f40.jpg', status: 'active' };
    window.useApexStore.setState({ user: { ...s.user, id: me, latitude: at.latitude, longitude: at.longitude, city: 'London' }, garage, feedPosts: [], activeHunts: [hunt] });
    s.setActiveTab('map');
  }, [ME, AT]);
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="peek"]', { timeout: 20000 });
  await page.waitForTimeout(1200);
  const shot = async (file, ref, name) => {
    await page.waitForTimeout(500);
    written.push(await pair(file, await sharp(path.join(REF, ref)).png().toBuffer(), await page.screenshot({ animations: 'disabled' }), `png/${ref}`, name));
  };
  await shot('nearby-peek.png', 'MapSheet_Peek.png', 'peek');
  await page.click('[data-testid="nb-toggle"]');
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]');
  await shot('nearby-half.png', 'MapSheet_Half.png', 'half');
  await page.click('[data-testid="nb-toggle"]');
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="full"]');
  await shot('nearby-full.png', 'MapSheet_Full.png', 'full');
  console.log('metrics', JSON.stringify(await page.evaluate(() => {
    const r = sel => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const area = document.querySelector('.nb-area').getBoundingClientRect();
    return { area: [Math.round(area.top), Math.round(area.height)], sheetTop: Math.round(document.querySelector('.nb-sheet').getBoundingClientRect().top), title: r('.nb-h'), chip: r('.nb-chip'), row: r('[data-testid="nb-row"]'), thumb: r('.nb-thumb') };
  })));
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log('blocked hosts:', [...env.blocked].join(', ') || 'none');
