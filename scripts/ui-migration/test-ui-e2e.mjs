#!/usr/bin/env node
// P1 browser tests for the new UI primitives on the dev gallery (/dev/ui). Brief 4A.8 and section 10.
// Offline: Vite on 127.0.0.1 and every non-localhost request aborted (offline-browser.mjs). No scanner, no network.
// Usage: npm run test:ui:e2e   (exit 1 if any test fails)
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const tests = [];
const test = (name, fn, opts = {}) => tests.push({ name, fn, opts });
const sleep = ms => new Promise(r => setTimeout(r, ms));
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const infiniteRunning = page =>
  page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length);
// infinite animations are paused off-screen (usePauseOffscreen), so bring the looping demos into view first
const showLoops = async page => {
  await page.locator('#demo-scan').scrollIntoViewIfNeeded();
  await sleep(400);
};

const DEMOS = ['demo-tokens', 'demo-button', 'demo-press', 'demo-like', 'demo-scan', 'demo-controls', 'demo-sheet', 'demo-skeleton', 'screen-main-quests', 'screen-settings', 'screen-feed-post', 'demo-overlays', 'demo-progress'];

test('gallery renders every demo with no console errors', async ({ page, errors }) => {
  const ids = await page.$$eval('section[data-demo], section[id]', els => els.map(e => e.id));
  for (const id of DEMOS) assert(ids.includes(id), `missing demo #${id}`);
  assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
});

test('infinite animations run without reduced motion (sanity)', async ({ page }) => {
  await showLoops(page);
  const n = await infiniteRunning(page);
  assert(n >= 3, `expected the scan button loops to run, got ${n}`);
});

test('reduced motion (OS setting): no running infinite animations', async ({ page }) => {
  await page.click('[data-testid="btn-success"]'); // a spinner too
  await showLoops(page);
  const n = await infiniteRunning(page);
  assert(n === 0, `${n} infinite animations still running`);
}, { context: { reducedMotion: 'reduce' } });

test('reduced motion (app setting): no running infinite animations', async ({ page }) => {
  await page.click('[data-testid="reduce-motion"]');
  await showLoops(page);
  const n = await infiniteRunning(page);
  assert(n === 0, `${n} infinite animations still running`);
});

test('scan button pauses while the Scanner is open and when off-screen', async ({ page }) => {
  await showLoops(page);
  const scanRunning = () =>
    page.evaluate(() => document.querySelector('.ui-scan').getAnimations({ subtree: true }).filter(a => a.playState === 'running').length);
  assert((await scanRunning()) === 3, 'scan button should run 3 animations (breathing + 2 rings)');
  await page.click('[data-testid="scan-pause"]');
  await sleep(100);
  assert((await scanRunning()) === 0, 'scan animations still running while "Scanner open"');
  await page.click('[data-testid="scan-pause"]');
  await sleep(100);
  assert((await scanRunning()) === 3, 'scan animations did not resume');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(400);
  const paused = await page.getAttribute('.ui-scan', 'data-paused');
  assert(paused === 'true', `off-screen scan button not paused (data-paused=${paused})`);
});

test('primary button: idle → loading → success → idle, width constant', async ({ page }) => {
  const btn = page.locator('[data-testid="btn-success"]');
  const w = async () => (await btn.boundingBox()).width;
  const status = () => btn.getAttribute('data-status');
  const w0 = await w();
  await btn.click();
  await page.waitForSelector('[data-testid="btn-success"][aria-busy="true"]', { timeout: 1000 });
  const w1 = await w();
  await page.waitForSelector('[data-testid="btn-success"][data-status="success"]', { timeout: 3000 });
  const w2 = await w();
  const label = (await btn.textContent()).trim();
  await page.waitForSelector('[data-testid="btn-success"][data-status="idle"]', { timeout: 3000 });
  const w3 = await w();
  assert([w1, w2, w3].every(x => Math.abs(x - w0) < 0.5), `width changed: ${w0} → ${w1} → ${w2} → ${w3}`);
  assert(label === '✓ Done', `success label was "${label}"`);
  assert((await status()) === 'idle', 'did not return to idle');
});

test('outline button keeps its natural width through loading (locked, not fixed)', async ({ page }) => {
  const btn = page.locator('[data-testid="btn-outline"]');
  const w0 = (await btn.boundingBox()).width;
  await btn.click();
  await page.waitForSelector('[data-testid="btn-outline"][aria-busy="true"]', { timeout: 1000 });
  const w1 = (await btn.boundingBox()).width;
  assert(Math.abs(w1 - w0) < 0.5, `width changed while loading: ${w0} → ${w1}`);
});

test('error state: danger + shake, announced, then idle', async ({ page }) => {
  await page.click('[data-testid="btn-error"]');
  await page.waitForSelector('[data-testid="btn-error"][data-status="error"]', { timeout: 3000 });
  const anim = await page.$eval('[data-testid="btn-error"]', el => el.getAnimations().map(a => a.animationName));
  const live = await page.$eval('[data-testid="btn-error"] + [aria-live]', el => el.textContent);
  assert(anim.includes('shake'), `no shake animation (got ${anim})`);
  assert(live && live.length > 0, 'error was not announced');
  await page.waitForSelector('[data-testid="btn-error"][data-status="idle"]', { timeout: 3000 });
});

test('disabled button ignores presses', async ({ page }) => {
  await page.click('[data-testid="btn-disabled"]', { force: true });
  assert((await page.getAttribute('[data-testid="btn-disabled"]', 'data-status')) === 'idle', 'disabled button changed state');
  assert((await page.getAttribute('[data-testid="btn-disabled"]', 'aria-disabled')) === 'true', 'aria-disabled missing');
});

test('like: pop on every toggle, burst only on like', async ({ page }) => {
  const like = page.locator('#demo-like .ui-like-btn');
  await like.click();
  const burst = await page.locator('#demo-like [data-burst] .ui-like-particle').count();
  const pop = await page.locator('#demo-like svg[data-pop="true"]').count();
  assert((await like.getAttribute('aria-pressed')) === 'true', 'not liked');
  assert(burst === 6, `expected 6 burst particles, got ${burst}`);
  assert(pop === 1, 'no pop on like');
  assert((await page.textContent('#demo-like .ui-like-count')) === '1,249', 'count did not go up');
  await like.click();
  assert((await page.locator('#demo-like [data-burst]').count()) === 0, 'unlike showed a burst');
  assert((await page.locator('#demo-like svg[data-pop="true"]').count()) === 1, 'no pop on unlike');
});

test('switch: aria-checked flips and the knob moves 19 px (transform, not left)', async ({ page }) => {
  await page.click('[data-testid="toggle"]');
  await sleep(350);
  const checked = await page.getAttribute('[data-testid="toggle"]', 'aria-checked');
  const t = await page.$eval('[data-testid="toggle"] .ui-switch-knob', el => new DOMMatrix(getComputedStyle(el).transform).m41);
  assert(checked === 'true', 'switch not checked');
  assert(Math.abs(t - 19) < 0.5, `knob translateX ${t}`);
});

test('segmented thumb slides to the selected option', async ({ page }) => {
  await page.click('#demo-controls [role="radio"]:has-text("MPH")');
  await sleep(300);
  const x = await page.$eval('#demo-controls .ui-seg-thumb', el => new DOMMatrix(getComputedStyle(el).transform).m41);
  const checked = await page.getAttribute('#demo-controls [role="radio"]:has-text("MPH")', 'aria-checked');
  assert(checked === 'true' && x > 20, `thumb x=${x}, aria-checked=${checked}`);
});

test('tabs underline moves under the selected tab', async ({ page }) => {
  await page.click('#screen-main-quests [role="tab"]:has-text("Hard")');
  await sleep(300);
  const { x, left, scale, width } = await page.$eval('#screen-main-quests', root => {
    const tab = [...root.querySelectorAll('.ui-tab')].find(t => t.textContent === 'Hard');
    const m = new DOMMatrix(getComputedStyle(root.querySelector('.ui-tabs-line')).transform);
    return { x: m.m41, left: tab.offsetLeft, scale: m.a, width: tab.offsetWidth };
  });
  assert(Math.abs(x - left) < 1 && Math.abs(scale - width) < 1, `underline at ${x}/${scale}, tab at ${left}/${width}`);
});

test('sheet: opens, traps focus, Escape closes, focus returns', async ({ page }) => {
  await page.click('[data-testid="sheet-open"]');
  await page.waitForSelector('[role="dialog"]', { timeout: 2000 });
  await sleep(300);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
  assert(inside, 'focus left the sheet');
  assert((await page.getAttribute('[role="dialog"]', 'aria-modal')) === 'true', 'aria-modal missing');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 2000 });
  const back = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  assert(back === 'sheet-open', `focus returned to ${back}`);
});

test('sheet: Android back (history back) closes the top layer only', async ({ page }) => {
  await page.click('[data-testid="sheet-open"]');
  await page.waitForSelector('[role="dialog"]', { timeout: 2000 });
  await page.goBack();
  await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 2000 });
  assert(new URL(page.url()).pathname === '/dev/ui', `navigated away to ${page.url()}`);
});

test('drawer and modal close with Escape', async ({ page }) => {
  for (const id of ['drawer-open', 'modal-open']) {
    await page.click(`[data-testid="${id}"]`);
    await page.waitForSelector('[role="dialog"]', { timeout: 2000 });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 2000 });
  }
});

test('fonts (D49): self-hosted Manrope loads at every weight the app uses', async ({ page }) => {
  const res = await page.evaluate(async () => {
    const faces = ["400 14px 'Apex Manrope'", "500 16px 'Apex Manrope'", "600 16px 'Apex Manrope'", "700 16px 'Apex Manrope'"];
    await Promise.all(faces.map(f => document.fonts.load(f)));
    return faces.map(f => [f, document.fonts.check(f)]);
  });
  const missing = res.filter(([, ok]) => !ok).map(([f]) => f);
  assert(missing.length === 0, `not loaded: ${missing.join(', ')}`);
});

test('network: nothing but the old index.html CDN links was attempted', async ({ blocked }) => {
  const allowed = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com']);
  const other = [...blocked].filter(h => !allowed.has(h));
  assert(other.length === 0, `unexpected hosts: ${other.join(', ')}`);
});

// ── item 1: new Settings screen (fix brief F04 acceptance, first half) ──
test('settings (D54): Apex Pro · Privacy · Notifications · App · Help & legal · Account; binds real settings', async ({ page }) => {
  await page.goto(page.url().replace(/\/dev\/ui.*/, '/dev/ui?screen=settings'));
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 20000 });
  for (const sel of ['[role="radiogroup"][aria-label="Speed units"]', '[role="radiogroup"][aria-label="Privacy"]', 'button:has-text("Sign out")', 'button:has-text("Delete account")'])
    assert((await page.locator(sel).count()) === 1, `missing ${sel}`);
  assert((await page.locator('text=Allow comments').count()) === 0, '"Allow comments" must stay hidden (no backend, D2)');
  assert((await page.locator('text=15-minute').count()) === 0, 'mockup delay copy must not be shown (D2)');
  await page.click('[role="radiogroup"][aria-label="Speed units"] [role="radio"]:has-text("MPH")');
  const units = await page.evaluate(() => window.useApexStore.getState().user.speedUnits);
  assert(units === 'mph', `speed units in the store: ${units}`);
  // A2: two choices with the real behaviour; Exact is not offered (D19)
  const privacy = page.locator('[role="radiogroup"][aria-label="Privacy"] [role="radio"]');
  assert((await privacy.count()) === 2, `privacy choices: ${await privacy.count()}`);
  assert((await privacy.first().innerText()).includes('Approx. · ~1.5 km area, after 5 min') && (await privacy.nth(1).innerText()).includes('Hidden'), `privacy labels: ${await privacy.allInnerTexts()}`);
  assert((await page.locator('[role="radiogroup"][aria-label="Privacy"]:has-text("Exact")').count()) === 0, 'Exact is offered');
  await page.click('[role="radio"]:has-text("Hidden")');
  const mode = await page.evaluate(() => window.useApexStore.getState().locationDisplayMode);
  assert(mode === 'hidden', `location mode in the store: ${mode}`);
  // D54 sections, in order
  const labels = await page.locator('[data-settings-section]').evaluateAll(els => els.filter(e => e.textContent.trim()).map(e => e.dataset.settingsSection));
  assert(labels.join(',') === 'pro,privacy,notifications,app,help,account', `Settings order: ${labels.join(',')}`);
  assert((await page.locator('#settings-username, button[aria-expanded]:has-text("Driver title")').count()) === 0, 'profile fields are still in Settings');
  assert((await page.locator('[data-testid="settings-help"]').getAttribute('href')) === 'https://apexcars.app/help', 'help centre link');
  assert((await page.locator('[data-testid="settings-notif-state"], [data-testid="settings-notif-allow"]').count()) === 1, 'notifications row');
  await page.click('button:has-text("Delete account")');
  await page.waitForSelector('[role="dialog"]:has-text("Delete your account?")', { timeout: 2000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]:has-text("Delete your account?")', { state: 'detached', timeout: 2000 });
});

// ── item 1, second half: shared header and gear routing (fix brief F04 acceptance) ──
// The real app at "/", offline, onboarded fixture user, NEW_UI on. Nothing is pressed that reaches the scanner.
// D54: Home loads the feed on start and when the account changes; finish that before seeding posts
const settleFeed = page => page.evaluate(async () => { const m = await import('/src/features/feed/feedSync.ts'); await m.settleFeedSync?.(); });
const bootApp = async page => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture Spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex.motionTip', '1'); // D67: the one-time animations tip has its own test (test-home-street.mjs)
      // The app can open the streak sheet once a day by itself; keep it out of the other screens' tests.
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
    } catch { /* ignore */ }
  });
  await page.goto(page.url().replace(/\/dev\/ui.*/, '/'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  // D54: Home loads the feed shortly after start; finish that load now so a test's seeded posts are not replaced
  await settleFeed(page);
};

// ── fix/card-photos (2026-11-28): card photos disappeared after a restart ──
// Cause (reproduced): a restored photo is a session-only `blob:` address; the garage save wrote it to localStorage,
// and the next start only restored `indexeddb://` entries, so the card pointed at a dead address. The delayed restore
// also replaced the whole garage, dropping the server's photos ("all but one gone").
test('card photos (fix/card-photos): survive restarts; a dead saved address is restored; server photos are kept', async ({ page, errors }) => {
  await bootApp(page);
  const seed = async () => page.evaluate(async () => {
    await new Promise(r => { const d = indexedDB.deleteDatabase('apex_media_store'); d.onsuccess = d.onerror = d.onblocked = () => r(); });
    const c = document.createElement('canvas'); c.width = 64; c.height = 40; c.getContext('2d').fillRect(0, 0, 64, 40);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
    await new Promise((res, rej) => { const q = indexedDB.open('apex_media_store', 1); q.onupgradeneeded = () => q.result.createObjectStore('card_images'); q.onsuccess = () => { const tx = q.result.transaction('card_images', 'readwrite'); tx.objectStore('card_images').put(blob, 'photo-dead'); tx.objectStore('card_images').put(blob, 'photo-key'); tx.oncomplete = () => { q.result.close(); res(); }; }; q.onerror = () => rej(q.error); });
    const base = { cardNumber: '#APX-1', rarity: 'epic', rarityScore: 80, horsepower: 1, topSpeedKmH: 1, zeroToHundredSec: 3.8, xpEarned: 250, yearEstimate: '2020', releasedYear: '2020', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2 };
    // What an affected phone holds: one card saved with a dead `blob:` address, one with the durable key.
    const cards = [
      { ...base, id: 'photo-dead', make: 'Ferrari', model: 'F40', imageUrl: 'blob:http://localhost/00000000-dead-dead-dead-000000000000' },
      { ...base, id: 'photo-key', make: 'Porsche', model: '911', imageUrl: 'indexeddb://photo-key' },
    ];
    localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
    localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
  });
  const photosLoad = async () => page.evaluate(async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      const g = window.useApexStore.getState().garage.filter(c => c.id.startsWith('photo-'));
      const ok = await Promise.all(g.map(async c => { try { return (await fetch(c.imageUrl)).ok; } catch { return false; } }));
      if (g.length === 2 && ok.every(Boolean)) return true;
      await new Promise(r => setTimeout(r, 200));
    }
    return window.useApexStore.getState().garage.filter(c => c.id.startsWith('photo-')).map(c => `${c.id}=${c.imageUrl.slice(0, 20)}`).join(', ');
  });
  const restart = async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  };
  await seed();
  await restart();
  const first = await photosLoad();
  assert(first === true, `after start 1, photos do not load: ${first}`);
  // Restart twice more: the in-memory `blob:` addresses die each time and must be restored again.
  for (let i = 2; i <= 3; i++) {
    await restart();
    const again = await photosLoad();
    assert(again === true, `after start ${i}, photos do not load: ${again}`);
  }
  // A real save (a store action) while the garage holds restored `blob:` addresses: the saved list must not hold any.
  const saved = await page.evaluate(() => {
    const st = window.useApexStore;
    const held = st.getState().garage.filter(c => c.id.startsWith('photo-')).map(c => c.imageUrl.slice(0, 5));
    st.getState().updateCardInGarage('photo-key', {});
    const list = k => JSON.parse(localStorage.getItem(k) || '[]').filter(c => c.id.startsWith('photo-')).map(c => c.imageUrl);
    return { held, scoped: list('apex_garage_cards_fixture-user'), legacy: list('apex_garage_cards') };
  });
  assert(saved.held.every(u => u === 'blob:'), `test setup: expected restored blob: addresses in the store, got ${saved.held}`);
  for (const k of ['scoped', 'legacy'])
    assert(saved[k].length === 2 && saved[k].every(u => u.startsWith('indexeddb://')), `${k} save holds a non-durable address: ${saved[k].join(', ')}`);
  // ...and after that save plus a restart the photos still load.
  await restart();
  const afterSave = await photosLoad();
  assert(afterSave === true, `after save + restart, photos do not load: ${afterSave}`);
  // The delayed restore fills photos card by card: a server photo is kept, a stray card is not added.
  const merge = await page.evaluate(() => {
    const st = window.useApexStore;
    const before = st.getState().garage;
    const t = before[0];
    st.setState({ garage: [{ ...t, id: 'srv-A', imageUrl: 'data:image/jpeg;base64,/9j/SERVER' }, { ...t, id: 'loc-B', imageUrl: 'indexeddb://loc-B' }] });
    st.getState().rehydrateCardImages([{ ...t, id: 'srv-A', imageUrl: 'blob:x/a' }, { ...t, id: 'loc-B', imageUrl: 'blob:x/b' }, { ...t, id: 'stray-C', imageUrl: 'blob:x/c' }]);
    const g = st.getState().garage;
    st.setState({ garage: before });
    return { a: g.find(c => c.id === 'srv-A')?.imageUrl, b: g.find(c => c.id === 'loc-B')?.imageUrl, n: g.length };
  });
  assert(merge.a.startsWith('data:') && merge.b === 'blob:x/b' && merge.n === 2, `restore merge wrong: ${JSON.stringify(merge)}`);
  // Allowed: the seeded dead address tried before the restore replaces it (as on an affected phone), and this test's
  // own polling fetches of a not-yet-restored blob: / indexeddb:// address. Nothing else may error.
  assert(errors.filter(e => !/Failed to load resource|ERR_FILE_NOT_FOUND|Not allowed to load local resource: blob:|Fetch API cannot load (blob|indexeddb):/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('theme (D49): light by default; Settings switches to dark, which survives a restart; back to light', async ({ page }) => {
  await bootApp(page);
  const state = () => page.evaluate(() => ({
    attr: document.documentElement.dataset.theme,
    bg: getComputedStyle(document.body).backgroundColor,
    ui: getComputedStyle(document.querySelector('.apex-ui')).getPropertyValue('--bg').trim(),
  }));
  let s = await state();
  assert(s.attr === 'light' && s.bg === 'rgb(255, 255, 255)' && s.ui === '#ffffff', `default is not light: ${JSON.stringify(s)}`);
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  const group = page.locator('[role="radiogroup"][aria-label="Theme"]');
  assert((await group.count()) === 1, 'Settings has no Theme control');
  await group.locator('[role="radio"]:has-text("Dark")').click();
  s = await state();
  assert(s.attr === 'dark' && s.bg === 'rgb(0, 0, 0)' && s.ui === '#13151f', `dark not applied: ${JSON.stringify(s)}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  s = await state();
  assert(s.attr === 'dark', `dark not kept after a restart: ${JSON.stringify(s)}`);
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  await page.locator('[role="radiogroup"][aria-label="Theme"] [role="radio"]:has-text("Light")').click();
  s = await state();
  assert(s.attr === 'light' && s.ui === '#f2c55c', `back to light failed: ${JSON.stringify(s)}`);
});

test('header (F04, D54): Home header is the logo + search, notifications, messages; the Profile gear opens the NEW Settings', async ({ page, errors }) => {
  await bootApp(page);
  const monetization = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  const header = page.locator('[data-testid="app-header"]');
  for (const sel of ['[data-testid="header-logo"]', '[data-testid="header-search"]', 'button[aria-label^="Notifications"]', '[data-testid="header-inbox"]'])
    assert((await header.locator(sel).count()) === 1, `header missing ${sel}`);
  // D67: + (share a spot) moved here from the feed's row
  assert((await header.locator('button').count()) === 4 && (await header.locator('[data-testid="feed-share-spot"]').count()) === 1, 'the Home header has other buttons (streak, gear, avatar)');
  assert((await page.locator('button[aria-label="Your profile"]').count()) === 0, 'old profile icon is still rendered');
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  for (const sel of ['[role="radiogroup"][aria-label="Speed units"]', '[role="radiogroup"][aria-label="Privacy"]', '[data-testid="settings-help"]'])
    assert((await page.locator(sel).count()) === 1, `new Settings missing ${sel}`);
  // D54: Apex Pro · Privacy · Notifications · App · Help & legal · Account; profile and stats are on the Profile now
  const order = await page.locator('[data-settings-section]').evaluateAll(els => els.filter(e => e.textContent.trim()).map(e => e.dataset.settingsSection));
  assert(order.join(',') === 'pro,privacy,notifications,app,help,account', `Settings order: ${order.join(',')}`);
  for (const gone of ['#settings-username', '[data-testid="settings-stats"]', '[data-testid="settings-appearance"]', '[data-testid="settings-avatar"]'])
    assert((await page.locator(gone).count()) === 0, `still in Settings: ${gone}`);
  assert((await page.locator('text=Settings & Preferences').count()) === 0, 'old ProfileSettingsModal rendered');
  // Extra rows for the old screen's functions (D2)
  const expectedRows = monetization
    ? ['[data-testid="settings-coins"]', '[data-testid="settings-membership"], [data-testid="settings-pro"]', '[data-testid="settings-email"]', 'a:has-text("Privacy Policy")', 'a:has-text("Terms of Use")', 'button:has-text("Clear cache")', '[role="switch"][aria-label="Local sighting rarity"]']
    : ['[data-testid="settings-restore-purchases"]', '[data-testid="settings-email"]', 'a:has-text("Privacy Policy")', 'a:has-text("Terms of Use")', 'button:has-text("Clear cache")', '[role="switch"][aria-label="Local sighting rarity"]'];
  for (const sel of expectedRows)
    assert((await page.locator(sel).count()) === 1, `extra row missing ${sel}`);
  if (!monetization) {
    for (const hidden of ['[data-testid="settings-coins"]', '[data-testid="settings-membership"]', '[data-testid="settings-pro"]'])
      assert((await page.locator(hidden).count()) === 0, `monetisation row still shown when OFF: ${hidden}`);
  }
  const before = await page.evaluate(() => window.useApexStore.getState().localRarityEnabled);
  await page.click('[role="switch"][aria-label="Local sighting rarity"]');
  const after = await page.evaluate(() => window.useApexStore.getState().localRarityEnabled);
  assert(after === !before, `local rarity toggle: ${before} → ${after}`);
  if (monetization) {
    await page.click('[data-testid="settings-coins"]');
    await page.waitForSelector('[data-testid="new-settings"]', { state: 'detached', timeout: 3000 });
    const shop = await page.evaluate(() => window.useApexStore.getState().coinShopOpen);
    assert(shop === true, `coin shop did not open (coinShopOpen: ${shop})`);
  }
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('no mock purchases (review fix 4): no prices, no trial, no free coins; a saved mock premium is cleared', async ({ page, errors }) => {
  await bootApp(page);
  const monetization = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  // A premium flag the old mock saved on a phone is cleared as soon as it appears.
  await page.evaluate(() => {
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, isPremium: true, premiumUntil: '2099-01-01T00:00:00.000Z' } });
  });
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === false, null, { timeout: 3000 });
  assert((await page.evaluate(() => window.useApexStore.getState().user.premiumUntil)) === undefined, 'premiumUntil kept');
  const coinsBefore = await page.evaluate(() => window.useApexStore.getState().user.coins || 0);
  // The old mock itself, called directly, no longer adds coins (no packs exist).
  const mock = await page.evaluate(() => window.useApexStore.getState().purchaseCoinPack('coins_medium'));
  assert(mock.success === false, `the mock coin purchase still succeeds: ${JSON.stringify(mock)}`);
  assert((await page.evaluate(() => window.useApexStore.getState().user.coins || 0)) === coinsBefore, 'the mock added coins');
  if (monetization) {
    // Settings: the membership row says Pro is not available (no "upgrade").
    await openSettingsUi(page);
    await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
    if (await page.locator('[data-testid="settings-membership"]').count()) {
      const memberRow = await page.locator('[data-testid="settings-membership"]').innerText();
      assert(/isn't available yet/.test(memberRow) && !/upgrade/i.test(memberRow), `membership row: ${memberRow}`);
    } else {
      const proRow = await page.locator('[data-testid="settings-pro"]').innerText();
      assert(/Apex Pro/.test(proRow) && !/[₹$€£]\s?\d/.test(proRow), `pro row: ${proRow}`);
    }
    // Coins: balance and how to earn; no price, no buy button, no coins added.
    await page.click('[data-testid="settings-coins"]');
    const coins = page.locator('[data-testid="coins-sheet"]');
    await coins.waitFor({ timeout: 5000 });
    const coinsText = await coins.innerText();
    assert(!/\$\s?\d/.test(coinsText), `a price is shown: ${coinsText}`);
    assert(/aren't on sale yet/.test(coinsText) && /daily missions/.test(coinsText), `coins sheet text: ${coinsText}`);
    assert((await coins.locator('button').count()) === 1, 'the coins sheet has a button other than Close');
    await coins.locator('button[aria-label="Close"]').click();
    assert((await page.evaluate(() => window.useApexStore.getState().user.coins || 0)) === coinsBefore, 'coins changed');
    // Apex Pro: "not available yet", no price, no trial, no subscribe; nothing is granted.
    await page.evaluate(() => window.useApexStore.getState().toggleEnthusiastModal(true));
    const pro = page.locator('[data-testid="pro-not-available"]');
    await pro.waitFor({ timeout: 5000 });
    const proText = await pro.innerText();
    assert(/isn't available yet/.test(proText), `Pro sheet text: ${proText}`);
    assert(!/\$\s?\d|trial|month|subscribe/i.test(proText), `price, trial or subscribe wording: ${proText}`);
    await pro.locator('button:has-text("OK")').click();
    assert((await page.evaluate(() => window.useApexStore.getState().enthusiastModalOpen)) === false, 'Pro sheet still open');
  } else {
    // Monetisation OFF: even if store flags are toggled directly, no shop/paywall modals mount.
    await page.evaluate(() => {
      const s = window.useApexStore.getState();
      s.toggleEnthusiastModal(true);
      s.toggleCoinShop(true);
    });
    await sleep(150);
    assert((await page.locator('[data-testid="pro-not-available"]').count()) === 0, 'EnthusiastModal mounted while OFF');
    assert((await page.locator('[data-testid="coins-sheet"]').count()) === 0, 'CoinShopModal mounted while OFF');
    const openedPaywall = await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.openProPaywall('settings')));
    assert(openedPaywall === false && (await page.locator('[data-testid="pro-paywall"]').count()) === 0, 'paywall opened while OFF');
  }
  assert((await page.evaluate(() => window.useApexStore.getState().user.isPremium)) === false, 'premium was granted');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('home feed (D54): an old Feed jump shows Home with Home lit; "Share a spot…" opens the NEW composer (item 7)', async ({ page }) => {
  await bootApp(page);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('social'));
  await page.waitForSelector('[data-testid="feed-share-spot"]', { timeout: 10000 });
  assert((await page.locator('[data-testid="feed-header"]').count()) === 0, 'the old Feed header is still rendered');
  assert((await page.locator('button[aria-label="Your profile"]').count()) === 0, 'profile icon still on Feed');
  await page.locator('[data-testid="feed-share-spot"]').click();
  await page.waitForSelector('[data-testid="composer"]', { timeout: 5000 });
  assert((await page.locator('button[aria-label="Close creation menu"]').count()) === 0, 'the old create sheet opened');
});

// ── item 2: Notifications & hunts drawer (fix brief F03 acceptance: open, switch tabs, mark all read) ──
// Test-only store state: one live Legendary hunt with an unread hunt notification, plus the store's seeded items.
const seedHunts = page =>
  page.evaluate(() => {
    const s = window.useApexStore.getState();
    const hunt = {
      id: 'hunt-fixture-1', cardId: 'fixture-card', carName: 'Ferrari F40', make: 'Ferrari', model: 'F40', rarity: 'legendary',
      latApprox: 48.1478, lngApprox: 11.575, radiusKm: 1, startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 272000).toISOString(), participantsCount: 3, city: 'Fixture', imageUrl: '', status: 'active',
    };
    window.useApexStore.setState({
      user: { ...s.user, latitude: 48.137, longitude: 11.575 },
      activeHunts: [hunt],
      notifications: [
        { id: 'notif-hunt-fixture', title: 'Hunt live', message: 'Ferrari F40 nearby', type: 'hunt', timestamp: 'now', read: false, huntId: hunt.id },
        ...s.notifications,
      ],
    });
  });

test('notifications (F03): bell opens the new drawer; tabs filter; countdown ticks; mark all read', async ({ page, errors }) => {
  await bootApp(page);
  await enableDevHunts(page); // A4: Hunts are off by default; these tests cover the Hunt screens
  await seedHunts(page);
  await page.click('[data-testid="app-header"] button[aria-label^="Notifications"]');
  const drawer = page.locator('[role="dialog"][aria-labelledby="ntf-title"]');
  await drawer.waitFor({ timeout: 5000 });
  assert((await page.locator('text=Clear all').count()) === 1, 'Clear all (old function) missing');
  // All: both sections
  assert((await drawer.locator('[data-testid="hunt-card"]').count()) === 1, 'All: hunt card missing');
  assert((await drawer.locator('[data-testid="community-row"]').count()) >= 1, 'All: community rows missing');
  const label = await drawer.locator('[data-testid="hunt-card"] >> text=/Legendary hunt · 1\\.2 km/i').count();
  assert(label === 1, 'tier + distance label not "Legendary hunt · 1.2 km"');
  const c1 = await drawer.locator('[data-testid="hunt-countdown"]').textContent();
  await page.waitForTimeout(1200);
  const c2 = await drawer.locator('[data-testid="hunt-countdown"]').textContent();
  assert(/^\d\d:\d\d left$/.test(c1) && c1 !== c2, `countdown did not tick: "${c1}" → "${c2}"`);
  // Tabs
  await drawer.locator('[role="tab"]:has-text("Hunts")').click();
  assert((await drawer.locator('[data-testid="community-row"]').count()) === 0, 'Hunts tab shows community rows');
  assert((await drawer.locator('[data-testid="hunt-card"]').count()) === 1, 'Hunts tab lost the hunt');
  await drawer.locator('[role="tab"]:has-text("Community")').click();
  assert((await drawer.locator('[data-testid="hunt-card"]').count()) === 0, 'Community tab shows hunts');
  assert((await drawer.locator('[role="tab"][aria-selected="true"]').textContent()) === 'Community', 'tab selection');
  await drawer.locator('[role="tab"]:has-text("All")').click();
  // Mark all read
  assert((await drawer.locator('[data-testid="ntf-new"]').textContent()) === '2 new', 'expected "2 new"');
  await drawer.locator('button:has-text("Mark all read")').click();
  await page.waitForTimeout(400); // dots fade out over 180 ms
  assert((await drawer.locator('[data-testid="ntf-new"]').count()) === 0, '"N new" still shown');
  assert((await drawer.locator('.ntf-dot').count()) === 0, 'unread dots still shown');
  const unread = await page.evaluate(() => window.useApexStore.getState().notifications.filter(n => !n.read).length);
  assert(unread === 0, `store unread: ${unread}`);
  // the old NotificationCenterModal titles itself with an <h3>; the new drawer uses <h2 id="ntf-title">
  assert((await page.locator('h3:has-text("Notifications")').count()) === 0, 'old NotificationCenterModal rendered');
  assert((await page.locator('h2#ntf-title').count()) === 1, 'new drawer title missing');
  // Escape closes
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'detached', timeout: 3000 });
  const open = await page.evaluate(() => window.useApexStore.getState().notificationModalOpen);
  assert(open === false, 'store still has the drawer open');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('notifications (F03): Join closes the drawer and opens the existing hunt flow', async ({ page }) => {
  await bootApp(page);
  await enableDevHunts(page); // A4: Hunts are off by default; these tests cover the Hunt screens
  await seedHunts(page);
  await page.evaluate(() => window.useApexStore.getState().setNotificationModalOpen(true));
  const drawer = page.locator('[role="dialog"][aria-labelledby="ntf-title"]');
  await drawer.waitFor({ timeout: 5000 });
  await drawer.locator('button[aria-label="Join the hunt for Ferrari F40"]').click();
  await drawer.waitFor({ state: 'detached', timeout: 3000 });
  const state = await page.evaluate(() => {
    const s = window.useApexStore.getState();
    return { modal: s.activeHuntModal?.id, read: s.notifications.find(n => n.id === 'notif-hunt-fixture')?.read };
  });
  assert(state.modal === 'hunt-fixture-1', `activeHuntModal: ${state.modal}`);
  assert(state.read === true, 'hunt notification not marked read on Join');
});

// owner, 2026-11-29: the notifications drawer (and every sheet) closes with a swipe down anywhere, not only on the handle
test('notifications: swipe down anywhere on the drawer closes it; a short pull springs back', async ({ page }) => {
  await bootApp(page);
  const drawer = page.locator('[role="dialog"][aria-labelledby="ntf-title"]');
  const swipe = (dy, steps = 6) => page.evaluate(async ([dy, steps]) => {
    const el = document.querySelector('[role="dialog"][aria-labelledby="ntf-title"]');
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y0 = r.top + 140;
    const t = y => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    const fire = (type, y) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t(y)], changedTouches: [t(y)] }));
    fire('touchstart', y0);
    // ~30 ms per step, like a finger (a 1 ms synthetic swipe would count as a fast flick, which also closes)
    for (let i = 1; i <= steps; i++) { await new Promise(r => setTimeout(r, 30)); fire('touchmove', y0 + (dy * i) / steps); }
    fire('touchend', y0 + dy);
  }, [dy, steps]);
  await page.click('[data-testid="app-header"] button[aria-label^="Notifications"]');
  await drawer.waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
  await swipe(40);
  await page.waitForTimeout(500);
  assert((await drawer.count()) === 1, 'a short pull closed the drawer');
  await swipe(220);
  await drawer.waitFor({ state: 'detached', timeout: 3000 });
}, { context: { hasTouch: true } });

// Legal sprint A4: simulated Hunts are hidden by default: no Hunt cards / tab in the drawer, no Hunt screen, no map rows.
test('hunts hidden (A4): simulated Hunts never show without VITE_HUNTS', async ({ page }) => {
  await bootApp(page);
  await seedHunts(page);
  await page.evaluate(() => window.useApexStore.getState().setNotificationModalOpen(true));
  const drawer = page.locator('[role="dialog"][aria-labelledby="ntf-title"]');
  await drawer.waitFor({ timeout: 5000 });
  assert((await drawer.locator('[role="tab"]:has-text("Hunts")').count()) === 0, 'Hunts tab shown');
  assert((await drawer.locator('button[aria-label^="Join the hunt"]').count()) === 0, 'Hunt card shown');
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'detached', timeout: 3000 });
  // even an open Hunt in the store renders no Hunt screen
  await page.evaluate(() => { const s = window.useApexStore.getState(); s.openHuntModal(s.activeHunts[0]); });
  await sleep(600);
  assert((await page.locator('text=/First to verify|JOIN HUNT|Hunt open/i').count()) === 0, 'Hunt screen or banner shown');
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await sleep(1500);
  assert((await page.locator('[data-testid="nb-hunt"]').count()) === 0, 'Hunt row on the map');
  assert((await page.locator('text=/JOIN HUNT|First to verify/i').count()) === 0, 'Hunt text on the map');
});

test('notifications (F03): empty tab shows honest copy, no fake items', async ({ page }) => {
  await bootApp(page);
  await enableDevHunts(page); // A4: Hunts are off by default; these tests cover the Hunt screens
  await page.evaluate(() => window.useApexStore.setState({ activeHunts: [], notifications: [] }));
  await page.evaluate(() => window.useApexStore.getState().setNotificationModalOpen(true));
  const drawer = page.locator('[role="dialog"][aria-labelledby="ntf-title"]');
  await drawer.waitFor({ timeout: 5000 });
  assert((await drawer.locator('[data-testid="ntf-empty"]').textContent()) === 'No notifications yet.', 'All empty copy');
  await drawer.locator('[role="tab"]:has-text("Hunts")').click();
  assert((await drawer.locator('[data-testid="ntf-empty"]').textContent()) === 'No live hunts right now.', 'Hunts empty copy');
  assert((await drawer.locator('button:has-text("Mark all read")').isDisabled()), 'Mark all read should be disabled with nothing unread');
});

// ── item 3: Daily streak sheet (fix brief F05 acceptance: claim flow) ──
const STREAK_DIALOG = '[role="dialog"][aria-labelledby="stk-title"]';
/** FIXTURE: a 12-day streak last claimed yesterday, so today's bonus (day 13 → reward track day 6) is claimable. */
const seedStreak = page =>
  page.evaluate(() => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, streakDays: 12, streakLastAt: new Date(Date.now() - 86400000).toISOString(), coins: 100 } });
  });
const streakState = page =>
  page.evaluate(() => {
    const s = window.useApexStore.getState();
    return { days: s.user.streakDays, coins: s.user.coins, open: s.streakModalOpen };
  });
const upper = async loc => (await loc.innerText()).trim().toUpperCase();
// D54: Settings opens from the gear on your Profile (the Home header has no gear)
// D54: the Customize window opens from Profile › Edit profile › "Photo, name and bio"
async function openAppearanceUi(page) {
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  await page.evaluate(() => window.useApexStore.getState().streakModalOpen && window.useApexStore.getState().setStreakModalOpen(false));
  await page.locator('[data-testid="pf-edit"]').click({ timeout: 10000 });
  await page.locator('[data-testid="edit-appearance"]').click({ timeout: 8000 });
}
async function openSettingsUi(page) {
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  // the once-a-day streak sheet can open by itself for a newly set user; it is not what these tests check
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.useApexStore.getState().streakModalOpen && window.useApexStore.getState().setStreakModalOpen(false));
    try {
      await page.click('[data-testid="pf-gear"]', { timeout: 5000 });
      return;
    } catch (e) {
      if (i === 2) throw e;
    }
  }
}

const openStreakSheet = page => page.evaluate(() => window.useApexStore.getState().setStreakModalOpen(true));

test('streak (F05, D54): the new sheet; week strip, bonus, milestones; claim once; Escape closes', async ({ page, errors }) => {
  await bootApp(page);
  const monetization = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  await seedStreak(page);
  await openStreakSheet(page); // D67: a tap on the unclaimed box claims at once (test-home-street.mjs)
  const sheet = page.locator(STREAK_DIALOG);
  await sheet.waitFor({ timeout: 5000 });
  assert((await page.locator('text=Daily Spotting Streak').count()) === 0, 'old DailyStreakModal rendered');
  assert(await page.evaluate(sel => document.querySelector(sel).contains(document.activeElement), STREAK_DIALOG), 'focus is not inside the sheet');
  assert((await sheet.locator('[data-testid="stk-count"]').innerText()) === '12', 'streak count is not 12');
  // week strip: 7 days, today is the ring, the days of this week before today are claimed (the streak covers them)
  const todayIdx = (new Date().getDay() + 6) % 7;
  const days = await sheet.locator('[data-testid="stk-day"]').evaluateAll(els => els.map(e => ({ state: e.dataset.state, today: e.getAttribute('aria-current') === 'date' })));
  assert(days.length === 7, `week strip has ${days.length} days`);
  assert(days.findIndex(d => d.today) === todayIdx && days[todayIdx].state === 'today', `today is not the ring: ${JSON.stringify(days)}`);
  assert(days.filter(d => d.state === 'claimed').length === todayIdx, `claimed days: ${JSON.stringify(days)}`);
  assert(days.slice(todayIdx + 1).every(d => d.state === 'open'), 'a future day is not open');
  // bonus: the engine's reward for day 13 (track day 6), live reset countdown
  const reward = sheet.locator('[data-testid="stk-reward"]');
  assert((await upper(reward)) === (monetization ? '+1,000 XP · 200 COINS' : '+1,000 XP'), `reward: ${await upper(reward)}`);
  const reset = sheet.locator('[data-testid="stk-reset"]');
  const r1 = await reset.innerText();
  await sleep(1200);
  const r2 = await reset.innerText();
  assert(/^Resets in \d\d:\d\d:\d\d$/.test(r1) && r1 !== r2, `reset countdown did not tick: "${r1}" → "${r2}"`);
  // milestones: the real streak badges; 3 and 7 reached, 14 is next; no freeze row (flag off, B-9)
  const ms = await sheet.locator('[data-testid="stk-milestone"]').evaluateAll(els => els.map(e => `${e.dataset.state}:${e.innerText.replace(/\s+/g, ' ').trim()}`));
  assert(ms.length === 6 && ms.filter(m => m.startsWith('reached')).length === 2, `milestones: ${ms.join(' | ')}`);
  assert(/^next:14 days.*NEXT · 12 \/ 14/i.test(ms[2]), `next milestone: ${ms[2]}`);
  assert((await sheet.locator('text=/streak freeze/i').count()) === 0, 'freeze row shown although freezes do not work (B-9)');
  // claim: loading → success, store updated once
  const claim = sheet.locator('[data-testid="stk-claim"]');
  assert((await upper(claim)) === 'CLAIM', `Claim label: ${await upper(claim)}`);
  const box = await claim.boundingBox();
  assert(box.height >= 44, `Claim is ${box.height} px high`);
  await claim.click();
  await sheet.locator('[data-testid="stk-claim"][data-status="success"]').waitFor({ timeout: 2000 });
  let st = await streakState(page);
  assert(st.days === 13 && st.coins === 300, `after claim: ${JSON.stringify(st)}`);
  assert((await sheet.locator('[data-testid="stk-count"]').innerText()) === '13', 'count did not become 13');
  assert((await sheet.locator('[data-testid="stk-day"][aria-current="date"]').getAttribute('data-state')) === 'claimed', 'today is not marked claimed');
  assert((await upper(reward)) === (monetization ? '+2,500 XP · 500 COINS' : '+2,500 XP'), `tomorrow's reward (track day 7): ${await upper(reward)}`);
  assert(/^Available in \d\d:\d\d:\d\d$/.test(await reset.innerText()), 'claimed-state countdown');
  // idempotent: after the success hold the button is disabled; a second press and a direct call change nothing
  await sheet.locator('[data-testid="stk-claim"][data-status="idle"][aria-disabled="true"]').waitFor({ timeout: 4000 });
  assert((await upper(claim)) === 'CLAIMED TODAY', `claimed label: ${await upper(claim)}`);
  await claim.click({ force: true });
  const again = await page.evaluate(() => window.useApexStore.getState().claimDailyStreak().alreadyClaimed);
  st = await streakState(page);
  assert(again === true && st.days === 13 && st.coins === 300, `second claim changed state: ${JSON.stringify(st)}`);
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached', timeout: 3000 });
  assert((await streakState(page)).open === false, 'store still says the sheet is open');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// The once-a-day popup and streak notifications open the sheet through this store flag. (The popup itself cannot be
// tested in dev: under StrictMode its effect in App.tsx runs twice and cancels its own timer; pre-existing.)
test('streak (F05): the store flag opens the new sheet, not the old modal; a new user sees 0 and the day-1 bonus; Close closes it', async ({ page }) => {
  await bootApp(page);
  const monetization = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  await page.evaluate(() => window.useApexStore.getState().setStreakModalOpen(true));
  const sheet = page.locator(STREAK_DIALOG);
  await sheet.waitFor({ timeout: 5000 });
  assert((await page.locator('text=Daily Spotting Streak').count()) === 0, 'old DailyStreakModal rendered');
  assert((await sheet.locator('[data-testid="stk-count"]').innerText()) === '0', 'a user with no streak does not show 0');
  assert((await upper(sheet.locator('[data-testid="stk-reward"]'))) === (monetization ? '+100 XP · 25 COINS' : '+100 XP'), 'day 1 reward');
  await sheet.locator('button[aria-label="Close"]').click();
  await sheet.waitFor({ state: 'detached', timeout: 3000 });
});

// ── Profile (item 4, fix brief F10): the real app, NEW_UI on ──
const openProfile = async page => {
  // D54: Profile is a tab (the Settings profile card still opens it, checked in the Settings tests)
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  await page.waitForSelector('[data-testid="new-profile"]', { timeout: 10000 });
};
// FIXTURE store state (test only): 5 cards of mixed tiers, 2 unlocked badges, `posts` own posts + 1 from someone else
const seedProfile = async (page, posts = 2) => {
  await settleFeed(page);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  return page.evaluate(n => {
    const s = window.useApexStore.getState();
    const card = (id, model, rarity, rarityScore) => ({ id, make: 'Fixture', model, rarity, rarityScore, xpEarned: 100, imageUrl: '', cardNumber: `#FIXTURE-${id}`, createdAt: '2026-11-01T00:00:00Z' });
    // bio and dream car as the old Customize window stores them (it can put the brand inside the car name too)
    const user = { ...s.user, level: 5, xp: 10, streakDays: 12, streakLastAt: new Date(Date.now() - 86400000).toISOString(), driverTitle: 'Midnight Scout', bio: 'FIXTURE bio line', favoriteBrand: 'Ferrari', favoriteCar: 'Ferrari F40' };
    const post = (id, u) => ({ id, user: { id: u.id, username: u.username, avatarUrl: '', level: 1 }, mediaType: 'image', mediaUrl: '', caption: `FIXTURE ${id}`, likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z' });
    window.useApexStore.setState({
      user,
      garage: [card('c-common', 'Common', 'common', 5), card('c-epic', 'Epic', 'epic', 80), card('c-mythic', 'Mythic', 'mythic', 99), card('c-rare', 'Rare', 'rare', 60), card('c-legendary', 'Legendary', 'legendary', 95)],
      badges: s.badges.map((b, i) => ({ ...b, isUnlocked: i < 2 })),
      feedPosts: [...Array.from({ length: n }, (_, i) => post(`own-${i}`, user)), post('other-1', { id: 'someone-else', username: 'someone_else' })],
    });
  }, posts);
};

test('profile (F10, D52, D54): the NEW Profile; real data; cover, rank plate → ladder, rarest tiles, posts → post detail; stats → All stats (badges); Edit profile screen; gear → Settings; Garage', async ({ page, errors }) => {
  await bootApp(page);
  await seedProfile(page);
  await openProfile(page);
  assert((await page.locator('[data-testid="new-settings"]').count()) === 0, 'Settings did not close');
  assert((await page.locator('text=Customize Profile').count()) === 0, 'old profile screen rendered');
  assert((await page.locator('[data-testid="app-header"], [data-testid="feed-header"]').count()) === 0, 'another header is shown above the Profile');
  const pf = page.locator('[data-testid="new-profile"]');
  assert((await pf.locator('[data-testid="pf-handle"]').innerText()) === '@fixture_spotter', 'handle');
  assert((await upper(pf.locator('[data-testid="pf-title"]'))) === 'MIDNIGHT SCOUT', 'driver title');
  // D42: the level follows total XP (fixture: 10 XP = level 1)
  assert((await pf.locator('[data-testid="pf-level"]').innerText()) === 'L1', 'level');
  // D10: what the user wrote (display name, bio, dream car) is shown under the handle and title, above the level bar
  assert((await pf.locator('[data-testid="pf-name"]').innerText()) === 'Fixture Spotter', 'display name');
  assert((await pf.locator('[data-testid="pf-bio"]').innerText()) === 'FIXTURE bio line', 'bio');
  assert((await upper(pf.locator('[data-testid="pf-dream"]'))) === 'DREAM CAR FERRARI F40', `dream car: ${await upper(pf.locator('[data-testid="pf-dream"]'))}`);
  const order = await pf.locator('[data-testid="pf-title"], [data-testid="pf-about"], [data-testid="pf-level"]').evaluateAll(els => els.map(e => e.dataset.testid));
  assert(order.join(',') === 'pf-title,pf-about,pf-level', `identity order: ${order}`);
  assert(/^10 \/ [\d,]+ XP$/.test(await pf.locator('[data-testid="pf-xp"]').innerText()), `xp text: ${await pf.locator('[data-testid="pf-xp"]').innerText()}`);
  // stats: real values; no Followers tile for a guest (the count cannot be known)
  const stats = await pf.locator('[data-testid="pf-stats"] [data-stat]').evaluateAll(els => els.map(e => `${e.dataset.stat}:${e.querySelector('dd').innerText.trim()}`));
  assert(stats.join(' ') === 'spots:5 garage:5 streak:12d', `stats: ${stats.join(' ')}`);
  assert((await pf.locator('[data-stat="garage"] dt').innerText()).toUpperCase() === 'CARDS', 'the garage stat is labelled Cards (D52)');
  // D52 B: the cover names the rarest card (no photo in the fixture: grey cover, caption only); no avatar glow (D52 fix 1)
  assert(/Rarest find · Mythic/.test(await pf.locator('[data-testid="pf-cover-caption"]').innerText()), 'cover caption');
  assert((await pf.locator('.pf-glow').count()) === 0, 'the avatar glow is back');
  // D52 A: the rank plate (no server here: Rookie III, 0 RP); a tap opens the ladder, Escape closes it
  assert((await pf.locator('[data-testid="pf-plate-name"]').textContent()) === 'Rookie III', `plate: ${await pf.locator('[data-testid="pf-plate-name"]').innerText()}`);
  assert((await pf.locator('[data-testid="pf-plate-points"]').innerText()).replace(/\D/g, '') === '0', 'plate points');
  assert((await pf.locator('[data-testid="pf-rank"]').count()) === 0, 'the old XP Rank button is back');
  await pf.locator('[data-testid="pf-plate"]').click();
  await page.waitForSelector('[data-testid="rank-ladder"]', { timeout: 8000 });
  assert((await page.locator('[data-testid="rank-step-mine"]').count()) === 1, 'your step is not marked on the ladder');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="rank-ladder"]', { state: 'detached', timeout: 3000 });
  // rarest cards: the three highest tiers, in order, one big tile and two small; a tap opens the card detail
  const minis = pf.locator('[data-testid="pf-mini"]');
  const tiers = await minis.evaluateAll(els => els.map(e => e.dataset.tier));
  assert(tiers.join(',') === 'mythic,legendary,epic', `rarest tiers: ${tiers}`);
  const boxes = await minis.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  assert(boxes[0][0] > boxes[1][0] && boxes[1][0] === boxes[2][0] && boxes[1][1] * 2 <= boxes[0][1] + 12, `tile boxes: ${JSON.stringify(boxes)}`);
  await minis.first().click();
  assert((await page.evaluate(() => window.useApexStore.getState().selectedCardForDetail?.id)) === 'c-mythic', 'tap did not open the mythic card');
  await page.evaluate(() => window.useApexStore.getState().setSelectedCardForDetail(null));
  // D54: badges moved to All stats; posts: only the user's own, 3 columns, square
  assert((await pf.locator('[data-testid="pf-badge"], [data-testid="pf-badges-all"]').count()) === 0, 'badges are still on the Profile');
  assert((await upper(pf.locator('[data-testid="pf-posts-h"]'))) === 'POSTS · 2', 'posts label');
  const tiles = await pf.locator('[data-testid="pf-post"]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; }));
  assert(tiles.length === 2 && tiles.every(t => t[1] === t[2]) && tiles[1][0] - tiles[0][0] === tiles[0][1] + 6, `post tiles: ${JSON.stringify(tiles)}`);
  // D54: a post opens its detail screen
  await pf.locator('[data-testid="pf-post"]').first().click();
  await page.waitForSelector('[data-testid="layer-post"] [data-testid="post-detail"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="layer-post"]', { state: 'detached', timeout: 3000 });
  // D54: the stats row opens All stats (Verified / All); the unlocked badges are counted there
  await pf.locator('[data-testid="pf-stats-open"]').click();
  await page.waitForSelector('[data-testid="layer-stats"] [data-testid="all-stats"][data-scope="verified"]', { timeout: 8000 });
  assert((await page.locator('[data-testid="st-spots"] dd').innerText()) === '0', 'Verified counts cards the server never recorded');
  await page.locator('[data-testid="all-stats"] [role="tab"]:has-text("All")').click();
  assert((await page.locator('[data-testid="st-spots"] dd').innerText()) === '5', 'All does not count every garage card');
  assert(/^2 of \d+$/i.test(await page.locator('[data-testid="st-badges"] dd').innerText()), 'badge count in All stats');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="layer-stats"]', { state: 'detached', timeout: 3000 });
  // D54: Edit profile opens its own screen (handle, driver title, photo / name / bio); the gear opens Settings
  await pf.locator('[data-testid="pf-edit"]').click();
  await page.waitForSelector('[data-testid="layer-edit-profile"] [data-testid="edit-profile"] #settings-username', { timeout: 8000 });
  assert((await page.locator('[data-testid="new-settings"]').count()) === 0, 'Edit profile opened Settings');
  await page.click('[data-testid="edit-profile"] button[aria-expanded]:has-text("Driver title")');
  await page.click('[data-testid="edit-profile"] button[aria-pressed]:has-text("Hypercar Hunter")');
  assert((await page.evaluate(() => window.useApexStore.getState().user.driverTitle)) === 'Hypercar Hunter', 'driver title not saved from Edit profile');
  await page.locator('[data-testid="layer-edit-profile-back"]').click();
  await page.waitForSelector('[data-testid="layer-edit-profile"]', { state: 'detached', timeout: 3000 });
  await pf.locator('[data-testid="pf-gear"]').click();
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="new-settings"]', { state: 'detached', timeout: 3000 });
  const edit = await pf.locator('[data-testid="pf-edit"]').boundingBox();
  assert(edit.height >= 44, `Edit profile is ${edit.height} px high`);
  // Garage → opens the Garage tab
  await page.locator('[data-testid="pf-garage"]').click();
  assert((await page.evaluate(() => window.useApexStore.getState().activeTab)) === 'garage', 'Garage link did not open the Garage');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('profile (F10, D54): a new user sees honest empty states; All stats opens the badge showcase', async ({ page, errors }) => {
  await bootApp(page);
  // nothing written: no bio or dream car, and a display name that only repeats the handle
  await page.evaluate(() => { const s = window.useApexStore.getState(); window.useApexStore.setState({ user: { ...s.user, displayName: 'Fixture_Spotter', bio: '', favoriteCar: '', favoriteBrand: '' }, garage: [], feedPosts: [], badges: s.badges.map(b => ({ ...b, isUnlocked: false })) }); });
  await openProfile(page);
  const pf = page.locator('[data-testid="new-profile"]');
  assert((await pf.locator('[data-testid="pf-about"], [data-testid="pf-name"], [data-testid="pf-bio"], [data-testid="pf-dream"]').count()) === 0, 'empty name / bio / dream car lines are rendered');
  // D52: the empty cover asks for a first spot and opens the scanner path (button only checked, not pressed)
  assert(/Your first spot goes here/.test(await pf.locator('[data-testid="pf-cover-empty"]').innerText()), 'empty cover text');
  assert((await pf.locator('[data-testid="pf-cover-empty"] button:has-text("Scan a car")').count()) === 1, 'empty cover has no Scan button');
  for (const text of ['No cards yet. Scan a car to start your garage.', 'No posts yet.'])
    assert((await pf.locator(`text=${text}`).count()) === 1, `missing empty state "${text}"`);
  assert((await pf.locator('[data-testid="pf-mini"], [data-testid="pf-post"], [data-testid="pf-badge"]').count()) === 0, 'fake items in an empty profile');
  assert((await pf.locator('[data-stat="streak"] dd').innerText()) === '0d', 'streak of a new user');
  assert((await pf.locator('[data-stat="followers"]').count()) === 0, 'Followers tile shown for a guest');
  // D53: sharing is on (text + Play Store link through the system sheet; on the web: copy)
  assert((await pf.locator('[data-testid="pf-share"][aria-label="Share profile"]').count()) === 1, 'no share icon on the Profile');
  // polish (owner, 2026-12-13): the link is apexcars.app/get (Android → Play, iOS → waitlist), not the Play page
  await page.evaluate(() => { window.__shared = null; navigator.share = async d => { window.__shared = d; }; });
  await pf.locator('[data-testid="pf-share"]').click();
  await page.waitForFunction(() => window.__shared !== null, null, { timeout: 5000 });
  const shared = await page.evaluate(() => window.__shared);
  assert(shared.url === 'https://apexcars.app/get' && shared.text.endsWith('https://apexcars.app/get'), `rank share link: ${JSON.stringify(shared)}`);
  assert((await pf.locator('[data-testid="pf-friends"]').count()) === 0, 'a guest sees a friends count');
  await pf.locator('[data-testid="pf-stats-open"]').click();
  await page.waitForSelector('[data-testid="all-stats"]', { timeout: 8000 });
  assert(/^0 of \d+$/i.test(await page.locator('[data-testid="st-badges"] dd').innerText()), 'a new user has badges');
  await page.locator('[data-testid="st-badges-open"]').click();
  await page.waitForSelector('text=Apex Hall of Trophies', { timeout: 8000 }); // the old showcase (lazy chunk), kept until it is rebuilt
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// DECISIONS D10 (a) and "one profile": the old Customize window is reached from the new Settings, and the old Feed
// "Profile" sub-tab is gone when NEW_UI is on.
test('profile (D10, D54): Edit profile › "Photo, name and bio" opens the Customize window; a saved bio shows on the Profile; the feed has no Profile sub-tab', async ({ page, errors }) => {
  await bootApp(page);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  await page.locator('[data-testid="pf-edit"]').click({ timeout: 10000 });
  const row = page.locator('[data-testid="edit-appearance"]');
  await row.waitFor({ timeout: 8000 });
  assert((await row.boundingBox()).height >= 44, 'the Photo, name and bio row is under 44 px high');
  await row.click();
  await page.waitForSelector('text=Customize Identity', { timeout: 8000 });
  await page.waitForSelector('[data-testid="layer-edit-profile"]', { state: 'detached', timeout: 3000 }); // Edit profile closes first
  await page.fill('textarea[maxlength="180"]', 'FIXTURE bio written in the test');
  await page.click('button:has-text("Save Profile Identity")');
  await page.waitForSelector('text=Customize Identity', { state: 'detached', timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().user.bio)) === 'FIXTURE bio written in the test', 'the bio was not saved to the store');
  await openProfile(page);
  assert((await page.locator('[data-testid="pf-bio"]').innerText()) === 'FIXTURE bio written in the test', 'the saved bio is not on the Profile');
  // one profile (D54): the Profile tab; the old profile screen is not reachable from the feed
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('social'));
  await page.waitForTimeout(800);
  assert((await page.locator('[role="tab"]:has-text("Profile")').count()) === 0, 'the feed has a Profile sub-tab');
  assert((await page.locator('text=Customize Profile').count()) === 0, 'old profile screen reachable');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// OPEN_QUESTIONS B-10 (owner-approved 2026-11-17): saving the old Customize window keeps the dream car unless the
// user picks a showcase card there.
test('profile (B-10): a Customize save keeps the dream car; only an explicit showcase pick replaces it', async ({ page, errors }) => {
  await bootApp(page);
  await seedProfile(page); // 5 garage cards, favourite car "Ferrari F40", brand "Ferrari"
  // the old window renders <img src={imageUrl}>; an empty src is a React dev error, so give the FIXTURE cards a local path
  await page.evaluate(() => { const s = window.useApexStore.getState(); window.useApexStore.setState({ garage: s.garage.map(c => ({ ...c, imageUrl: '/__fixture__/card.jpg' })) }); });
  const openWindow = async () => {
    await openAppearanceUi(page);
    await page.waitForSelector('text=Customize Identity', { timeout: 8000 });
  };
  const save = async () => {
    await page.click('button:has-text("Save Profile Identity")');
    await page.waitForSelector('text=Customize Identity', { state: 'detached', timeout: 5000 });
  };
  const fav = () => page.evaluate(() => { const u = window.useApexStore.getState().user; return `${u.favoriteBrand}|${u.favoriteCar}`; });
  await openWindow();
  await page.fill('textarea[maxlength="180"]', 'FIXTURE bio only');
  await save();
  assert((await page.evaluate(() => window.useApexStore.getState().user.bio)) === 'FIXTURE bio only', 'the bio was not saved');
  assert((await fav()) === 'Ferrari|Ferrari F40', `a bio-only save changed the dream car to ${await fav()}`);
  await openWindow();
  await page.click('img[alt="Epic"]'); // an explicit showcase pick
  await save();
  assert((await fav()) === 'Fixture|Fixture Epic', `an explicit showcase pick did not set the dream car: ${await fav()}`);
  await openProfile(page);
  assert((await page.locator('[data-testid="new-profile"]').innerText()).includes('Fixture Epic'), 'the Profile does not show the picked dream car');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Review fix 8 (D26): the profile photo is uploaded to our own storage (the server keeps nothing else); no third-party
// preset pictures, no typed image links; a guest is told to sign in. Storage is answered by the local stub.
test('profile photo (review fix 8): uploaded to our storage, no presets or links, guests asked to sign in', async ({ page, errors }) => {
  await bootApp(page);
  const calls = await stubStorage(page);
  const openWindow = async () => {
    await openAppearanceUi(page);
    await page.waitForSelector('text=Customize Identity', { timeout: 8000 });
  };
  const save = async () => {
    await page.click('button:has-text("Save Profile Identity")');
    await page.waitForSelector('text=Customize Identity', { state: 'detached', timeout: 5000 });
  };
  // start without a photo (the fixture user has an old outside link, which the window may still show as theirs)
  await page.evaluate(() => { const s = window.useApexStore; s.setState({ user: { ...s.getState().user, avatarUrl: '' } }); });
  await openWindow();
  for (const label of ['Presets', 'Image Link', 'Apply'])
    assert((await page.locator(`button:has-text("${label}")`).count()) === 0, `"${label}" is still offered`);
  assert((await page.locator('[data-testid="customize-window"] img[src^="http"]').count()) === 0, 'the window still shows a picture from another server');
  // A guest (no account id) cannot upload.
  await page.locator('[data-testid="avatar-file"]').setInputFiles([JPG]);
  await page.waitForSelector('[data-testid="avatar-problem"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="avatar-problem"]').innerText()) === 'Sign in to add a profile photo.', 'guest message');
  assert(calls.length === 0, 'a guest upload reached storage');
  await save();
  // A signed-in user: the photo is re-encoded and stored in their own folder; its storage URL is what is saved.
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString()); // the daily popup's mark is per user id
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me, avatarUrl: '' } });
  }, ME);
  await openWindow();
  await page.locator('[data-testid="avatar-file"]').setInputFiles([JPG]);
  await page.waitForSelector('[data-testid="avatar-preview"]', { timeout: 8000 });
  const up = calls.filter(c => c.method === 'POST');
  assert(up.length === 1 && up[0].path.startsWith(`social-media/${ME}/avatar_`) && /\.(webp|jpg)$/.test(up[0].path), `upload: ${JSON.stringify(calls)}`);
  const src = await page.locator('[data-testid="avatar-preview"]').getAttribute('src');
  assert(src.includes(`/storage/v1/object/public/social-media/${ME}/avatar_`), `preview src: ${src}`);
  await save();
  assert((await page.evaluate(() => window.useApexStore.getState().user.avatarUrl)) === src, 'the storage URL was not saved');
  // Remove photo.
  await openWindow();
  await page.click(`button:has-text("Remove photo")`);
  assert((await page.locator('[data-testid="avatar-preview-empty"]').count()) === 1, 'no empty preview after Remove photo');
  await save();
  assert((await page.evaluate(() => window.useApexStore.getState().user.avatarUrl)) === '', 'the photo was not removed');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Item 4b (DECISIONS D13): other users' profiles. Supabase REST is answered by a local stub on the page (page routes
// win over the context's abort-everything route), so nothing leaves localhost; realtime sockets are closed unconnected.
const ME = '00000000-0000-4000-8000-0000000000aa';
const THEM = '00000000-0000-4000-8000-0000000000bb';
// Legal sprint A4: Hunts are hidden unless VITE_HUNTS=true; on the dev server a localStorage switch turns them on.
const enableDevHunts = page => page.evaluate(() => localStorage.setItem('apex.devHunts', '1'));
const stubRest = async (page, handle) => {
  const calls = [];
  await page.route('**/rest/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const call = { method: req.method(), table: url.pathname.split('/rest/v1/')[1], query: decodeURIComponent(url.search), accept: req.headers()['accept'] || '', body: req.postData() };
    calls.push(call);
    const r = (await handle(call)) ?? { body: call.method === 'GET' ? [] : null };
    const one = call.accept.includes('vnd.pgrst.object') && Array.isArray(r.body);
    if (one && r.body.length === 0) return route.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'no rows' }) });
    // cross-origin: the client reads counts from content-range only when CORS exposes it
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...r.headers };
    return route.fulfill({ status: r.status ?? (call.method === 'POST' ? 201 : 200), contentType: 'application/json', headers, body: r.body == null ? '' : JSON.stringify(one ? r.body[0] : r.body) });
  });
  return calls;
};
const THEM_ROW = { id: THEM, username: 'apex_rival', display_name: 'Rival Racer', avatar_url: '/__fixture__/rival.jpg', level: 12, xp: 1000, total_spots: 48, created_at: '2025-03-04T10:00:00Z' };
// D53: other users are read through get_public_profile() (server shape: privacy applied there; no created_at)
const themPublic = (o = {}) => {
  const visible = o.collection_visible !== false;
  const { created_at: _c, level, xp, total_spots, ...pub } = THEM_ROW;
  return { ...pub, rank: 'Hunter', rank_tier: 2, rank_points: 2140, profile_visibility: 'public', collection_visible: true, ...(visible ? { level, xp, total_spots, rarest_find: null, hide_collection_value: false } : {}), ...o };
};
const garageRow = (id, model, rarity) => ({ id, make: 'Fixture', model, rarity, image_url: '', card_number: `#FIXTURE-${id}`, scanned_at: '2026-11-01T00:00:00Z', xp_earned: 100 });
const openRival = async page => {
  await settleFeed(page);
  await page.evaluate(([id]) => {
    const s = window.useApexStore.getState();
    // local paths: the old feed card renders <img src>, and an empty src is a React dev error
    const post = { id: 'fixture-rival-post', user: { id, username: 'apex_rival', avatarUrl: '/__fixture__/a.jpg', level: 12 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'FIXTURE', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z' };
    window.useApexStore.setState({ feedPosts: [post, ...s.feedPosts.filter(p => p.id !== post.id)] });
    s.setActiveTab('social');
  }, [THEM]);
  await page.locator('button:has-text("@apex_rival")').first().click({ timeout: 10000 });
  await page.waitForSelector('[data-testid="public-profile"]', { timeout: 10000 });
};

test('profile (4b): an avatar in the Feed opens the NEW public profile; real data; follow, friend request, message, report, Escape', async ({ page, errors }) => {
  await bootApp(page);
  await page.evaluate(id => {
    // the once-a-day streak popup is keyed by user id: mark it shown for this id too, or it opens behind the profile
    localStorage.setItem(`apex_last_streak_popup_${id}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id } });
  }, ME);
  let failFollow = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'profiles' && c.method === 'GET') return { body: c.query.includes(THEM) ? [THEM_ROW] : [] };
    if (c.table === 'rpc/get_public_profile') return { status: 200, body: JSON.parse(c.body).p_user === THEM ? themPublic() : null };
    if (c.table === 'garage' && c.query.includes(THEM)) return { body: [garageRow('g1', 'Common', 'common'), garageRow('g2', 'Mythic', 'mythic'), garageRow('g3', 'Epic', 'epic'), garageRow('g4', 'Legendary', 'legendary')], headers: { 'content-range': '0-3/37' } };
    if (c.table === 'posts' && c.query.includes(`user_id=eq.${THEM}`)) return { body: [1, 2].map(i => ({ id: `rp${i}`, caption: `FIXTURE ${i}`, likes_count: 0, comments_count: 0, created_at: '2026-11-01T00:00:00Z', media_type: 'image', media_url: '' })) };
    if (c.table === 'follows' && c.method === 'HEAD') return { headers: { 'content-range': '*/12' } };
    if (c.table === 'follows' && c.method === 'POST' && failFollow) return { status: 500, body: { message: 'FIXTURE failure' } };
    if (c.table === 'follows' && c.method === 'DELETE') return { status: 204 };
    if (c.table === 'friend_requests' && c.method === 'POST') return { body: [{ id: 'fixture-fr-1' }] };
    if (c.table === 'friend_requests' && c.method === 'DELETE') return { status: 204 };
  });
  await openRival(page);
  const pp = page.locator('[data-testid="public-profile"]');
  await page.waitForSelector('[data-testid="public-profile"][data-status="ready"]', { timeout: 8000 });
  await page.waitForSelector('[data-testid="pf-follow"]', { timeout: 5000 });
  assert((await page.locator('text=Spotter Dossier').count()) === 0, 'the old public profile modal is rendered');
  assert((await pp.locator('[data-testid="pf-handle"]').innerText()) === '@apex_rival', 'handle');
  assert((await pp.locator('[data-testid="pf-name"]').innerText()) === 'Rival Racer', 'display name');
  assert((await pp.locator('[data-testid="pf-joined"]').innerText()) === 'Joined Mar 2025', 'joined');
  assert((await pp.locator('[data-testid="pf-level"]').innerText()) !== '', 'level');
  // D53: read through get_public_profile; the same read-only rank plate as your own Profile (no ladder from here)
  assert(calls.some(c => c.table === 'rpc/get_public_profile' && JSON.parse(c.body).p_user === THEM), 'not read through get_public_profile');
  assert((await pp.locator('[data-testid="pf-plate-name"]').textContent()) === 'Hunter II', `their plate: ${await pp.locator('[data-testid="pf-plate-name"]').innerText()}`);
  assert((await pp.locator('[data-testid="pf-plate-points"]').innerText()).replace(/\D/g, '') === '2140', 'their rank points');
  assert((await pp.locator('button[data-testid="pf-plate"]').count()) === 0, 'their plate opens something');
  assert((await pp.locator('[data-testid="pf-private"], [data-testid="pf-visibility"]').count()) === 0, 'a public profile says private');
  for (const [k, v] of [['spots', '48'], ['garage', '37'], ['followers', '12']])
    assert((await pp.locator(`[data-stat="${k}"] dd`).innerText()) === v, `${k} tile: ${await pp.locator(`[data-stat="${k}"] dd`).innerText()}`);
  assert((await pp.locator('[data-stat="streak"]').count()) === 0, 'a streak tile is shown for another user');
  const tiers = await pp.locator('[data-testid="pf-mini"]').evaluateAll(els => els.map(e => e.dataset.tier));
  assert(tiers.join(',') === 'mythic,legendary,epic', `rarest: ${tiers}`);
  assert((await pp.locator('[data-testid="pf-post"]').count()) === 2, 'posts');
  for (const bad of ['Yokohama', 'Porsche 911 GT3 RS', 'Local Area'])
    assert((await pp.locator(`text=${bad}`).count()) === 0, `invented value shown: ${bad}`);

  // Follow → Following → Follow; a failed write puts the state back
  const follow = pp.locator('[data-testid="pf-follow"]');
  assert((await follow.innerText()).toUpperCase() === 'FOLLOW', 'follow label');
  await follow.click();
  await page.waitForSelector('[data-testid="pf-follow"][aria-pressed="true"]', { timeout: 3000 });
  assert(calls.some(c => c.table === 'follows' && c.method === 'POST' && c.body.includes(THEM) && c.body.includes(ME)), 'no follow insert');
  await follow.click();
  await page.waitForSelector('[data-testid="pf-follow"][aria-pressed="false"]', { timeout: 3000 });
  assert(calls.some(c => c.table === 'follows' && c.method === 'DELETE'), 'no follow delete');
  failFollow = true;
  await follow.click();
  await page.waitForFunction(() => document.querySelector('[data-testid="pf-follow"]')?.getAttribute('aria-pressed') === 'false' && !document.querySelector('[data-testid="pf-follow"]')?.disabled, null, { timeout: 3000 });
  assert((await follow.innerText()).toUpperCase() === 'FOLLOW', 'a failed follow did not revert');

  // friend request: send, then cancel
  const friend = pp.locator('[data-testid="pf-friend"]');
  assert((await friend.getAttribute('data-friend')) === 'none', 'friend state');
  await friend.click();
  await page.waitForSelector('[data-testid="pf-friend"][data-friend="pending_sent"]:not([disabled])', { timeout: 3000 });
  await friend.click();
  await page.waitForSelector('[data-testid="pf-friend"][data-friend="none"]:not([disabled])', { timeout: 3000 });
  assert(calls.some(c => c.table === 'friend_requests' && c.method === 'DELETE' && c.query.includes('fixture-fr-1')), 'cancel did not delete the sent request');

  // report / block opens the existing moderation window
  await pp.locator('[data-testid="pf-moderation"]').click();
  await page.waitForSelector('text=Safety & Moderation', { timeout: 8000 });
  await page.keyboard.press('Escape'); // Escape closes the top layer first: the moderation window, then the profile
  await page.waitForSelector('text=Safety & Moderation', { state: 'detached', timeout: 3000 });
  assert((await pp.count()) === 1, 'Escape on the moderation window also closed the profile');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });

  // Message closes the profile and opens the existing DM window for this user
  await openRival(page);
  await page.waitForSelector('[data-testid="pf-message"]', { timeout: 8000 });
  await pp.locator('[data-testid="pf-message"]').click();
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });
  // item 6: the NEW Chat screen (the old DM window is not rendered); its channel is not stubbed here, so it says so
  await page.waitForSelector('[data-testid="chat"][data-status="error"]', { timeout: 8000 });
  assert((await page.locator('button[aria-label="Close messaging"]').count()) === 0, 'the old DM window is rendered');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('profile (4b): not found and offline are honest (no invented spotter); Retry; a guest sees no Follow', async ({ page, errors }) => {
  await bootApp(page);
  let mode = 'none';
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/get_public_profile') return { status: 200, body: mode === 'private' ? themPublic({ profile_visibility: 'private', collection_visible: false }) : themPublic() };
    if (c.table === 'garage') return { body: [garageRow('g9', 'Mythic', 'mythic')] };
    if (c.table !== 'profiles' || c.method !== 'GET') return undefined;
    if (mode === 'error') return { status: 500, body: { message: 'FIXTURE failure' } };
    return { body: mode === 'none' ? [] : [THEM_ROW] };
  });
  await openRival(page);
  await page.waitForSelector('[data-testid="public-profile"][data-status="notFound"]', { timeout: 8000 });
  const pp = page.locator('[data-testid="public-profile"]');
  assert((await pp.innerText()).includes('Profile not found'), 'not-found copy');
  for (const bad of ['Yokohama', 'LVL 8', '2,800', 'Porsche'])
    assert(!(await pp.innerText()).includes(bad), `invented value shown: ${bad}`);
  await pp.locator('[data-testid="pf-back"]').click();
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });

  mode = 'error';
  await openRival(page);
  await page.waitForSelector('[data-testid="public-profile"][data-status="error"]', { timeout: 8000 });
  mode = 'ok';
  await pp.locator('[data-testid="pf-retry"]').click();
  await page.waitForSelector('[data-testid="public-profile"][data-status="ready"]', { timeout: 8000 });
  // the fixture user is a guest (no account id): no Follow / Message / friend request, an honest line instead
  assert((await pp.locator('[data-testid="pf-follow"], [data-testid="pf-message"], [data-testid="pf-friend"]').count()) === 0, 'actions shown to a guest');
  assert((await pp.locator('[data-testid="pf-signin"]').count()) === 1, 'no sign-in line');
  assert((await pp.locator('[data-stat="followers"]').count()) === 0, 'a Followers tile is shown although the count could not be read');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });

  // D53: a private collection: rank plate and pill, no level, stats, cards or garage read
  mode = 'private';
  const garageReads = calls.filter(c => c.table === 'garage').length;
  await openRival(page);
  await page.waitForSelector('[data-testid="public-profile"][data-status="ready"]', { timeout: 8000 });
  assert((await pp.locator('[data-testid="pf-private"]').innerText()) === 'This collection is private.', 'private line');
  assert((await pp.locator('[data-testid="pf-visibility"]').innerText()) === 'Private', 'private pill');
  assert((await pp.locator('[data-testid="pf-plate-name"]').textContent()) === 'Hunter II', 'rank is hidden on a private profile');
  assert((await pp.locator('[data-testid="pf-stats"], [data-testid="pf-level"], [data-testid="pf-mini"], #pf-rarest-h').count()) === 0, 'stats, level or cards of a private collection are shown');
  assert(calls.filter(c => c.table === 'garage').length === garageReads, 'a private collection\'s garage was read');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('profile (F10): 1 and 200 posts render as a 3-column grid with lazy images', async ({ page }) => {
  await bootApp(page);
  await seedProfile(page, 1);
  await openProfile(page);
  const pf = page.locator('[data-testid="new-profile"]');
  assert((await pf.locator('[data-testid="pf-post"]').count()) === 1, '1 post');
  await seedProfile(page, 200);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pf-post"]').length === 200, null, { timeout: 5000 });
  assert((await upper(pf.locator('[data-testid="pf-posts-h"]'))) === 'POSTS · 200', 'posts label for 200');
  const cols = await pf.locator('[data-testid="pf-post"]').evaluateAll(els => new Set(els.map(e => Math.round(e.getBoundingClientRect().left))).size);
  assert(cols === 3, `${cols} columns`);
  const cv = await pf.locator('[data-testid="pf-post"]').first().evaluate(e => getComputedStyle(e).contentVisibility);
  assert(cv === 'auto', `content-visibility is ${cv}`);
});

// Item 5 (DECISIONS D14): the Rank board reads `profiles` (local stub), not the phone's own account list.
const FRIEND = '00000000-0000-4000-8000-0000000000cc';
// D53: the board reads public rank columns only (rank points, rank, tier), never others' level / XP / spots
const RANK_NAMES = ['Rookie', 'Spotter', 'Hunter', 'Tracker', 'Ace', 'Elite', 'Legend', 'Apex'];
const rankRow = (i, o = {}) => ({ id: `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`, username: `fixture_r${i}`, avatar_url: '', rank_points: Math.max(10, 30000 - i * 100), rank: RANK_NAMES[Math.max(0, 7 - Math.floor(i / 30))], rank_tier: 1 + (i % 3), ...o });
const syncBody = (points, rank, tier) => ({ rank_points: points, rank, rank_tier: tier, rank_changed: false, awarded: [], season: { id: 's1', name: 'Season 1', starts_at: '2026-12-10T16:00:00Z', ends_at: '2027-03-10T16:00:00Z' } });
// my rank as the server says it (sync RPC stubbed), then the Leaderboard layer (D54: Profile plate → ladder → Leaderboard)
const openBoard = async page => {
  await page.evaluate(async () => { const m = await import('/src/features/rank/rankClient.ts'); await m.syncRank(false); });
  await page.evaluate(async () => { const m = await import('/src/features/social/socialLayers.ts'); m.openRankBoard(); });
  await page.waitForSelector('[data-testid="layer-rank-board"][data-settled] [data-testid="rank-board"]', { timeout: 10000 });
  // rows fade in after the read: wait until they have text before a test reads them
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="rank-board"]');
    const r = b?.querySelector('[data-testid="rk-row"]');
    return b?.getAttribute('data-status') !== 'ready' || !r || r.textContent.trim().length > 0;
  }, null, { timeout: 5000 }).catch(() => {});
};
const asRanked = async page => {
  await page.evaluate(id => {
    localStorage.setItem(`apex_last_streak_popup_${id}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id, username: 'fixture_spotter', level: 5, xp: 10, totalSpots: 3, driverTitle: 'Midnight Scout', city: 'London', country: 'United Kingdom' }, friends: [] });
  }, ME);
};

test('rank (F10, item 5, D53, D54): the Leaderboard layer is the NEW board on rank points; real order; your row pinned at your server position; scopes; row opens the profile', async ({ page, errors }) => {
  await bootApp(page);
  await asRanked(page);
  let mode = 'ok';
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/sync_my_rank_points') return { status: 200, body: syncBody(2140, 'Hunter', 2) };
    if (c.table === 'rpc/get_public_profile') return { status: 200, body: themPublic() };
    // item 6 (D15): Friends = your accepted friends on the server, not the phone's list
    if (c.table === 'friend_requests' && c.method === 'GET') return { body: [{ sender_id: ME, receiver_id: FRIEND }] };
    if (c.table !== 'profiles') return undefined;
    if (c.method === 'HEAD') return { headers: { 'content-range': '*/213' } }; // 213 spotters ahead of you
    if (mode === 'error') return { status: 500, body: { message: 'FIXTURE failure' } };
    if (c.query.includes('id=eq.')) return { body: [THEM_ROW] }; // the public profile a row opens
    if (mode === 'empty') return { body: [] };
    if (mode === 'many') return { body: Array.from({ length: 200 }, (_, i) => rankRow(i)) };
    return { body: [rankRow(0, { username: 'apex_rival', id: THEM, rank_points: 31250, rank: 'Apex', rank_tier: 1 }), rankRow(1), rankRow(2), rankRow(3, { id: ME, username: 'fixture_spotter', rank_points: 2140, rank: 'Hunter', rank_tier: 2 })] };
  });
  await openBoard(page);
  const board = page.locator('[data-testid="rank-board"]');
  await page.waitForSelector('[data-testid="rank-board"][data-status="ready"]', { timeout: 10000 });
  assert(calls.some(c => c.table === 'rpc/sync_my_rank_points'), 'your rank was not synced from the server');
  // the read: ranked spotters only (rank points > 0), best first by rank points; no level / XP / spots of others
  const read = calls.find(c => c.table === 'profiles' && c.method === 'GET' && c.query.includes('order='));
  assert(read && /rank_points=gt\.0/.test(read.query) && /order=rank_points\.desc,username\.asc/.test(read.query), `board query: ${read?.query}`);
  assert(!/(^|[,=(])(level|xp|total_spots)([,)&]|$)/.test(decodeURIComponent(read.query.split('select=')[1]?.split('&')[0] || '')), `board reads level / XP / spots: ${read.query}`);
  const rows = board.locator('[data-testid="rk-row"]');
  // D68: places 1 to 3 are the name tags on the race, the list starts at 4
  const leaders = board.locator('[data-testid="rk-leader"]');
  assert((await leaders.count()) === 3 && (await rows.count()) === 1, 'top 3 and rows');
  await page.waitForFunction(() => (document.querySelector('[data-testid="rk-row"]')?.innerText || '').includes('@'), null, { timeout: 5000 }).catch(() => {});
  const first = await leaders.first().innerText();
  assert(first.includes('@apex_rival') && first.includes('31,250 RP') && /Apex/.test(await leaders.first().getAttribute('aria-label')), `place 1: ${first}`);
  const nColours = await leaders.evaluateAll(els => new Set(els.map(e => getComputedStyle(e.querySelector('.rk-n')).color)).size);
  assert(nColours === 1, `${nColours} position colours`);
  assert((await rows.first().getAttribute('aria-current')) === 'true' && (await rows.first().innerText()).includes('(you)'), 'your row is not marked');
  // your row pinned: server position (213 ahead + 1), your rank, your rank points
  const me = board.locator('[data-testid="rk-me"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="rk-me-rank"]')?.textContent === '214', null, { timeout: 5000 });
  assert(/Hunter II/.test(await me.locator('[data-testid="rk-me-sub"]').innerText()), `pinned sub line: ${await me.locator('[data-testid="rk-me-sub"]').innerText()}`);
  assert((await me.locator('[data-testid="rk-me-score"]').innerText()) === '2,140 RP', 'pinned score');
  assert(calls.some(c => c.table === 'profiles' && c.method === 'HEAD' && c.query.includes('rank_points=gt.2140')), 'your position is not counted on rank points');
  const hRow = await rows.first().boundingBox();
  assert(hRow.height >= 64, `row height ${hRow.height}`);
  // scopes: City and Country filter by your place; Friends = you + friends
  await board.locator('[role="tab"]:has-text("City")').click();
  await page.waitForSelector('[data-testid="rank-board"][data-scope="city"][data-status="ready"]', { timeout: 5000 });
  assert((await board.locator('[data-testid="rk-caption"]').innerText()) === 'London · Season 1 · rank points', `city caption: ${await board.locator('[data-testid="rk-caption"]').innerText()}`);
  assert(calls.some(c => c.method === 'GET' && c.query.includes('city=ilike.London')), 'no city filter');
  await board.locator('[role="tab"]:has-text("Country")').click();
  await page.waitForSelector('[data-testid="rank-board"][data-scope="country"][data-status="ready"]', { timeout: 5000 });
  assert(calls.some(c => c.method === 'GET' && /country=ilike\.United(\+| )Kingdom/.test(c.query)), 'no country filter');
  await board.locator('[role="tab"]:has-text("Friends")').click();
  await page.waitForSelector('[data-testid="rank-board"][data-scope="friends"][data-status="ready"]', { timeout: 5000 });
  assert(calls.some(c => c.table === 'friend_requests' && c.query.includes('status=eq.accepted')), 'friends not read from the server');
  assert(calls.some(c => c.method === 'GET' && c.query.includes(`id=in.(${FRIEND},${ME})`)), `no friends filter: ${calls.filter(c => c.query.includes('id=in.')).map(c => c.query).join(' | ')}`);
  // 0 rows, 200 rows, a failed read with Retry
  mode = 'empty';
  await board.locator('[role="tab"]:has-text("Global")').click();
  await page.waitForSelector('[data-testid="rk-empty"]', { timeout: 5000 });
  mode = 'many';
  await board.locator('[role="tab"]:has-text("City")').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="rk-row"]').length === 197, null, { timeout: 5000 });
  assert((await rows.first().evaluate(e => getComputedStyle(e).contentVisibility)) === 'auto', 'rows are not content-visibility: auto');
  mode = 'error';
  await board.locator('[role="tab"]:has-text("Global")').click();
  await page.waitForSelector('[data-testid="rk-error"]', { timeout: 5000 });
  mode = 'ok';
  await board.locator('[data-testid="rk-retry"]').click();
  await page.waitForSelector('[data-testid="rank-board"][data-status="ready"]', { timeout: 5000 });
  // a leader opens the new public profile; your own row opens your Profile
  await leaders.first().click();
  await page.waitForSelector('[data-testid="public-profile"][data-status="ready"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });
  await rows.first().click();
  assert((await page.evaluate(() => window.useApexStore.getState().activeTab)) === 'profile', 'your row did not open your Profile');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('rank (D10, D53): a new user is Rookie III on the Profile and "Unranked" on the board; no place set → no city ranking; offline → Retry', async ({ page, errors }) => {
  await bootApp(page);
  await page.evaluate(() => { const s = window.useApexStore.getState(); window.useApexStore.setState({ user: { ...s.user, level: 1, xp: 0, totalSpots: 0, city: '', country: '' }, garage: [] }); });
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  await page.waitForSelector('[data-testid="new-profile"]', { timeout: 10000 });
  assert((await page.locator('[data-testid="pf-plate-name"]').textContent()) === 'Rookie III', `plate: ${await page.locator('[data-testid="pf-plate-name"]').innerText()}`);
  assert((await page.locator('[data-testid="pf-plate-points"]').innerText()).replace(/\D/g, '') === '0', 'plate points of a new user');
  await openBoard(page);
  const board = page.locator('[data-testid="rank-board"]');
  assert((await board.locator('[data-testid="rk-me-rank"]').innerText()) === '—', 'pinned rank of a new user');
  assert((await board.locator('[data-testid="rk-me-score"]').textContent()) === 'Unranked', 'pinned score of a new user');
  // offline in this test (no stub): the read fails honestly, no local list instead
  await page.waitForSelector('[data-testid="rk-error"]', { timeout: 10000 });
  assert((await board.locator('[data-testid="rk-row"]').count()) === 0, 'rows shown although the read failed');
  await board.locator('[role="tab"]:has-text("City")').click();
  await page.waitForSelector('[data-testid="rank-board"][data-scope="city"][data-status="blocked"]', { timeout: 3000 });
  assert((await board.locator('[data-testid="rk-caption"]').innerText()).startsWith('Your city is not set'), 'city caption without a city');
  // offline: the Feed's own load (D43, the board sits on the Feed tab) fails the same honest way
  assert(errors.filter(e => !/Error fetching feed posts/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D55: Home's first entry staggers the Today cards and posts 1–3 once per app session (CSS, compositor only); not on a
// tab return or For you ↔ Friends; a card works during it; reduced motion = one fade, no transform.
test('home entry (D55): stagger once per session; not on tab return or feed tab switch; clickable during it; reduced motion fades', async ({ page, errors }) => {
  await bootApp(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await sleep(400);
  const enterHome = reset => page.evaluate(async r => {
    const e = await import('/src/features/home/homeEntry.ts');
    const s = window.useApexStore.getState();
    s.setActiveTab('garage');
    await new Promise(res => setTimeout(res, 300));
    if (r) e.resetHomeEntryForTests();
    const u = { id: 'someone-else', username: 'someone_else', avatarUrl: '', level: 3 };
    const post = id => ({ id, user: u, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: `FIXTURE ${id}`, likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z' });
    window.useApexStore.setState({ feedPosts: ['p1', 'p2', 'p3', 'p4', 'p5'].map(post) });
    window.useApexStore.getState().setActiveTab('home');
  }, reset);
  // the entry animations running on Home: [testid or post index, animationName, delay]
  const running = () => page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[data-testid="today-strip"] > .hm-card, .feed-posts > *')) {
      for (const a of el.getAnimations()) if (a.animationName?.startsWith('hm-in')) out.push([el.dataset.testid?.replace(/^feed-post$/, "") || `post${[...el.parentNode.children].indexOf(el) + 1}`, a.animationName, a.effect.getTiming().delay]);
    }
    return out;
  });
  // 1. first entry: cards wave in with shrinking gaps, posts 1–3 rise, post 4+ never animates
  await enterHome(true);
  await page.waitForSelector('[data-testid="today-strip"].hm-enter', { timeout: 3000 });
  await page.waitForSelector('.feed-posts > :nth-child(4)', { timeout: 3000 });
  const a1 = await running();
  const cards = a1.filter(r => r[0].startsWith('today-'));
  assert(cards.length >= 4 && cards[0][2] === 0 && cards[1][2] === 40 && cards[2][2] === 75 && cards[3][2] === 105, `card delays: ${JSON.stringify(cards)}`);
  assert(cards.every(r => r[1] === 'hm-in-x'), 'cards: translateX keyframes');
  const posts = a1.filter(r => r[0].startsWith('post'));
  assert(JSON.stringify(posts.map(r => [r[0], r[2]])) === JSON.stringify([['post1', 90], ['post2', 140], ['post3', 180]]), `posts: ${JSON.stringify(posts)}`);
  // 2. a card works during the entrance (no wait for the choreography)
  await page.click('[data-testid="today-spotlight"]');
  await page.locator('[role="dialog"]').first().waitFor({ timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.locator('[role="dialog"]').first().waitFor({ state: 'detached', timeout: 3000 }).catch(() => { });
  // the class goes once the items finished
  await page.waitForSelector('[data-testid="today-strip"]:not(.hm-enter)', { timeout: 3000 });
  assert((await page.locator('#hm-feed-panel-forYou.hm-enter').count()) === 0, 'feed kept the entry class');
  // 3. a tab return: nothing moves
  await enterHome(false);
  await page.waitForSelector('.feed-posts > :nth-child(3)', { timeout: 3000 });
  assert((await page.locator('.hm-enter').count()) === 0 && (await running()).length === 0, `animations on a tab return: ${JSON.stringify(await running())}`);
  // 4. For you ↔ Friends during a first entry ends it at once
  await enterHome(true);
  await page.waitForSelector('[data-testid="today-strip"].hm-enter', { timeout: 3000 });
  await page.click('#hm-feed-tab-friends');
  await sleep(50);
  assert((await page.locator('[id^="hm-feed-panel"].hm-enter').count()) === 0, 'the feed tab switch kept the entrance');
  // 5. reduced motion: one short fade, no transform, no delays
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => (await import('/src/features/feed/feedPages.ts')).setFeedTab('forYou'));
  await enterHome(true);
  await page.waitForSelector('[data-testid="today-strip"].hm-enter', { timeout: 3000 });
  const a5 = await running();
  assert(a5.length > 0 && a5.every(r => r[1] === 'hm-in-fade' && r[2] === 0), `reduced: ${JSON.stringify(a5)}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D55: after a purchase from the trial offer / out-of-scans plans, "Your free trial has started" (tick, fine print,
// what Pro includes, Start scanning). A paid plan says "Welcome to Apex Pro". A restore or a pending payment: nothing.
// (The mock offering cannot be bought, C0: the moment is opened with the purchase result the layers pass on.)
test('pro welcome (D55): trial started after a purchase; paid plan; none for restore or pending; Start scanning opens the scanner', async ({ page, errors }) => {
  await bootApp(page);
  const annual = { id: '$rc_annual', kind: 'annual', priceString: 'Test £29.99', price: 29.99, currency: 'GBP', trial: null, trialPeriod: { value: 7, unit: 'day' } };
  const monthly = { ...annual, id: '$rc_monthly', kind: 'monthly', priceString: 'Test £3.99', trialPeriod: null };
  const show = d => page.evaluate(async dd => { const m = await import('/src/features/pro/ProWelcome.tsx'); m.showProWelcome(dd); }, d);
  const W = '[data-testid="pro-welcome"]';
  // restore and pending: no moment
  await show({ trialStarted: false, pending: false, pkg: null });
  await show({ trialStarted: false, pending: true, pkg: null });
  await sleep(300);
  assert((await page.locator(W).count()) === 0, 'a welcome after a restore or a pending payment');
  // the trial
  await show({ trialStarted: true, pending: false, pkg: annual });
  await page.waitForSelector(W, { timeout: 5000 });
  assert((await page.locator('[data-testid="pro-welcome-title"]').innerText()) === 'Your free trial has started', 'trial title');
  assert((await page.locator('[data-testid="pro-welcome-fine"]').innerText()) === '7 days free, then Test £29.99/year. Auto-renews. Cancel anytime in Google Play.', `fine print: ${await page.locator('[data-testid="pro-welcome-fine"]').innerText()}`);
  assert((await page.locator(`${W} [data-testid="welcome-tick"]`).count()) === 1, 'tick');
  // nothing "coming soon": only perks the build delivers, else the plain line
  const body = await page.locator(W).innerText();
  assert(!/coming soon|faster scanner|badge styles/i.test(body), `unbuilt perks shown: ${body}`);
  assert((await page.locator('[data-testid="pro-welcome-perks"], [data-testid="pro-welcome-no-perks"]').count()) === 1, 'perks or the plain line');
  // the button works at once (no wait for the choreography)
  await page.locator('[data-testid="pro-welcome-start"]').click();
  await page.waitForSelector(W, { state: 'detached', timeout: 3000 });
  assert((await page.evaluate(() => window.useApexStore.getState().scannerOpen)) === true, 'Start scanning did not open the scanner');
  await page.evaluate(() => window.useApexStore.setState({ scannerOpen: false }));
  // a paid plan (no trial): "Welcome to Apex Pro", no trial fine print; back closes it
  await show({ trialStarted: false, pending: false, pkg: monthly });
  await page.waitForSelector(W, { timeout: 5000 });
  assert((await page.locator('[data-testid="pro-welcome-title"]').innerText()) === 'Welcome to Apex Pro', 'paid title');
  assert((await page.locator('[data-testid="pro-welcome-fine"]').count()) === 0, 'trial fine print on a paid plan');
  await page.evaluate(() => history.back());
  await page.waitForSelector(W, { state: 'detached', timeout: 3000 });
  // Start scanning mounts the scanner; the headless browser has no camera (as in the back-button test)
  const errs = errors.filter(e => !/NativeCamera|NotSupportedError|getUserMedia/.test(e));
  assert(errs.length === 0, `console errors: ${errs.slice(0, 2).join(' | ')}`);
});

// D53 / D55: rank points are paid by the server (sync RPC); the celebration waits for the scanner to close and sums one
// sync's awards: "+RP" as a compact card (auto-closes), a rank change as a sheet (See ladder / Done). The first load of
// an account never announces its old spots. A level-up is a line in it; the old LevelUpModal does not show (new UI).
test('rank moment (D53, D55): "+RP" card held while the scanner is open, auto-closes; rank change → sheet; level-up is a line; none on first load', async ({ page, errors }) => {
  await bootApp(page);
  await asRanked(page);
  let answer = syncBody(2140, 'Hunter', 2);
  await stubRest(page, c => (c.table === 'rpc/sync_my_rank_points' ? { status: 200, body: answer } : undefined));
  const sync = announce => page.evaluate(async a => { const m = await import('/src/features/rank/rankClient.ts'); await m.syncRank(a); }, announce);
  const M = '[data-testid="rank-moment"]', UP = '[data-testid="rank-up-sheet"]';
  // the number counts up (450 ms): wait for its end value
  const points = async want => (await page.waitForFunction(w => document.querySelector('[data-testid="rank-moment-points"]')?.textContent === w, want, { timeout: 2000 }).then(() => true, () => false)) || (await page.locator('[data-testid="rank-moment-points"]').textContent());
  // first load of the account (its past spots arrive at once): nothing
  answer = { ...syncBody(2140, 'Hunter', 2), awarded: [{ card_id: 'old', reason: 'spot', points: 2140 }] };
  await sync(true);
  assert((await page.locator(`${M}, ${UP}`).count()) === 0, 'a celebration for the first load');
  // a scan while the scanner is open (store flag only; the scanner is not opened): held until it closes
  await page.evaluate(() => window.useApexStore.setState({ scannerOpen: true }));
  answer = { ...syncBody(2165, 'Hunter', 2), awarded: [{ card_id: 'c1', reason: 'spot', points: 25 }] };
  await sync(true);
  assert((await page.locator(M).count()) === 0, 'the moment covered the scanner');
  await page.evaluate(() => window.useApexStore.setState({ scannerOpen: false }));
  await page.waitForSelector(M, { timeout: 3000 });
  const p1 = await points('+25 RP');
  assert(p1 === true, `points: ${p1}`);
  assert((await page.locator(`${M} [data-testid="rank-moment-sub"]`).innerText()) === 'rank points', 'sub line');
  assert((await page.locator(UP).count()) === 0, 'a sheet for points only');
  // no scrim: Home stays usable; it goes by itself after 2.6 s
  const box = await page.locator(M).boundingBox();
  assert(box && box.y > 400, `the card is not near the bottom (y ${box && box.y})`);
  await page.waitForSelector(M, { state: 'detached', timeout: 4500 });
  // a sync that crosses a tier: a sheet with the badge, the new rank and the points; Done closes
  answer = { ...syncBody(2645, 'Hunter', 1), rank_changed: true, awarded: [{ card_id: 'c2', reason: 'spot', points: 300 }, { card_id: 'c2', reason: 'first_model', points: 20 }, { card_id: 'c3', reason: 'spot', points: 120 }, { card_id: 'c3', reason: 'first_model', points: 20 }, { card_id: 'c4', reason: 'spot', points: 20 }] };
  await sync(true);
  await page.waitForSelector(UP, { timeout: 3000 });
  assert((await page.locator('[data-testid="rank-up-title"]').innerText()) === "You're now Hunter I", `title: ${await page.locator('[data-testid="rank-up-title"]').innerText()}`);
  assert((await page.locator('[data-testid="rank-up-points"]').innerText()) === '+480 RP · 2,645 RP', `points: ${await page.locator('[data-testid="rank-up-points"]').innerText()}`);
  assert((await page.locator(`${UP} .rk-badge`).getAttribute('data-tier')) === '1', 'badge tier');
  await sleep(3000);
  assert((await page.locator(UP).count()) === 1, 'the rank-up sheet closed by itself');
  await page.locator('[data-testid="rank-up-done"]').click();
  await page.waitForSelector(UP, { state: 'detached', timeout: 3000 });
  // nothing new: nothing
  answer = syncBody(2645, 'Hunter', 1);
  await sync(true);
  await sleep(300);
  assert((await page.locator(`${M}, ${UP}`).count()) === 0, 'a celebration for a sync that paid nothing');
  // level-up from the store (old XP level), then the scan's sync answers: the same card takes the points (ONE
  // celebration); no LevelUpModal. (The scanner is not opened here: scannerOpen would start its camera.)
  await page.evaluate(() => window.useApexStore.setState({ levelUpLevel: 12 }));
  assert((await page.evaluate(() => window.useApexStore.getState().levelUpLevel)) === null, 'levelUpLevel not taken by the moment');
  await page.waitForSelector(M, { timeout: 3000 });
  assert((await page.locator('[data-testid="rank-moment-level-only"]').innerText()) === 'Level 12 reached', 'level only first');
  answer = { ...syncBody(2670, 'Hunter', 1), awarded: [{ card_id: 'c5', reason: 'spot', points: 25 }] };
  await sync(true);
  assert((await page.locator(M).count()) === 1, 'two celebrations for one scan');
  const p2 = await points('+25 RP');
  assert(p2 === true, `level + points: points ${p2}`);
  assert((await page.locator(`${M} [data-testid="rank-moment-sub"]`).innerText()) === 'Level 12 reached', 'level + points: level line');
  assert((await page.locator('text=LEVEL UP!').count()) === 0, 'the old LevelUpModal showed');
  await page.locator(M).click();
  await page.waitForSelector(M, { state: 'detached', timeout: 3000 });
  // rank change + level: the sheet carries the level line; See ladder opens the ladder
  await page.evaluate(() => window.useApexStore.setState({ levelUpLevel: 13 }));
  await page.waitForSelector(M, { timeout: 3000 });
  assert((await page.locator('[data-testid="rank-moment-level-only"]').innerText()) === 'Level 13 reached', 'level only');
  answer = { ...syncBody(3200, 'Tracker', 3), rank_changed: true, awarded: [{ card_id: 'c6', reason: 'spot', points: 530 }] };
  await sync(true);
  await page.waitForSelector(UP, { timeout: 3000 });
  assert(await page.waitForSelector(M, { state: 'detached', timeout: 1000 }).then(() => true, () => false), 'the compact card stayed under the sheet');
  assert((await page.locator('[data-testid="rank-up-level"]').innerText()) === 'Level 13 reached', 'level line in the sheet');
  await page.locator('[data-testid="rank-up-ladder"]').click();
  await page.waitForSelector('[data-testid="rank-ladder"]', { timeout: 5000 });
  assert((await page.locator(UP).count()) === 0, 'the sheet stayed over the ladder');
  // the scannerOpen flag above mounts the scanner; the headless browser has no camera (as in the back-button test)
  const errs = errors.filter(e => !/NativeCamera|NotSupportedError|getUserMedia/.test(e));
  assert(errs.length === 0, `console errors: ${errs.slice(0, 2).join(' | ')}`);
});

// D53: Settings › Privacy: who can see your profile and hiding the collection value, saved only through
// save_profile_settings(); a refused save puts the old value back and says so; your Profile shows the pill.
test('privacy (D53): Settings › "Who can see your profile" + "Hide collection value" saved via save_profile_settings; failure reverts; Profile pill', async ({ page, errors }) => {
  await bootApp(page);
  await asRanked(page);
  let fail = false;
  const server = { profile_visibility: 'public', hide_collection_value: false }; // what the server holds
  const calls = await stubRest(page, c => {
    if (c.table === 'profiles' && c.method === 'GET' && c.query.includes('profile_visibility')) return { body: [{ ...server }] };
    if (c.table === 'rpc/save_profile_settings') {
      if (fail) return { status: 500, body: { message: 'FIXTURE failure' } };
      const b = JSON.parse(c.body);
      if (b.p_profile_visibility) server.profile_visibility = b.p_profile_visibility;
      if (typeof b.p_hide_collection_value === 'boolean') server.hide_collection_value = b.p_hide_collection_value;
      return { status: 200, body: { ok: true } };
    }
  });
  await page.evaluate(() => window.useApexStore.getState().setSettingsModalOpen(true));
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 8000 });
  const box = page.locator('[data-testid="profile-privacy"]');
  await box.scrollIntoViewIfNeeded();
  const group = box.locator('[role="radiogroup"][aria-label="Who can see your profile"]');
  for (let i = 0; i < 30 && !calls.some(c => c.table === 'profiles' && c.query.includes('profile_visibility')); i++) await sleep(100);
  await sleep(200);
  assert((await group.locator('[role="radio"][aria-checked="true"]').innerText()).includes('Everyone'), 'not public by default');
  await group.locator('[role="radio"]:has-text("Friends")').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="profile-privacy"] [role="radio"][aria-checked="true"]')?.textContent?.includes('Friends'), null, { timeout: 3000 });
  for (let i = 0; i < 20 && !calls.some(c => c.table === 'rpc/save_profile_settings'); i++) await sleep(100);
  const saved = calls.filter(c => c.table === 'rpc/save_profile_settings').map(c => JSON.parse(c.body));
  assert(saved.length === 1 && saved[0].p_profile_visibility === 'friends' && !('p_hide_collection_value' in saved[0]), `save: ${JSON.stringify(saved)}`);
  // hide collection value
  await box.locator('[aria-label="Hide collection value"]').click();
  for (let i = 0; i < 20 && calls.filter(c => c.table === 'rpc/save_profile_settings').length < 2; i++) await sleep(100);
  const second = JSON.parse(calls.filter(c => c.table === 'rpc/save_profile_settings')[1].body);
  assert(second.p_hide_collection_value === true && !('p_profile_visibility' in second), `hide save: ${JSON.stringify(second)}`);
  // a refused save: back to Friends, and an alert
  fail = true;
  await group.locator('[role="radio"]:has-text("Only me")').click();
  await page.waitForSelector('[data-testid="profile-privacy-note"][role="alert"]', { timeout: 3000 });
  assert((await group.locator('[role="radio"][aria-checked="true"]').innerText()).includes('Friends'), 'a refused save did not revert');
  // your Profile shows the pill
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="new-settings"]', { state: 'detached', timeout: 3000 });
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('profile'));
  await page.waitForSelector('[data-testid="pf-visibility"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="pf-visibility"]').innerText()) === 'Friends', 'Profile pill');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Item 6 (DECISIONS D15): Friends and Chat read the server (`friend_requests`, `follows`, `profiles`, `messages`;
// local stub), not the phone's own friend list.
const spotterRow = (id, username, o = {}) => ({ id, username, avatar_url: '', level: 9, city: null, ...o });
const R = i => `00000000-0000-4000-8000-${String(3000 + i).padStart(12, '0')}`;
const FRIEND_ROWS = { [FRIEND]: spotterRow(FRIEND, 'fixture_friend', { city: 'Leeds' }), [THEM]: spotterRow(THEM, 'apex_rival', { level: 12, avatar_url: '/__fixture__/rival.jpg' }), [R(1)]: spotterRow(R(1), 'fixture_r1'), [R(2)]: spotterRow(R(2), 'fixture_r2'), [R(3)]: spotterRow(R(3), 'fixture_r3') };
const friendGraph = () => [
  { id: 'fr-a', sender_id: ME, receiver_id: FRIEND, status: 'accepted' },
  { id: 'fr-b', sender_id: THEM, receiver_id: ME, status: 'accepted' },
  { id: 'fr-in-1', sender_id: R(1), receiver_id: ME, status: 'pending' },
  { id: 'fr-in-2', sender_id: R(2), receiver_id: ME, status: 'pending' },
  { id: 'fr-out-1', sender_id: ME, receiver_id: R(3), status: 'pending' },
];
const idsIn = q => (q.match(/id=in\.\(([^)]*)\)/)?.[1] || '').split(',').filter(Boolean);
// D54: Friends · Requests is a layer (opened from the Profile's friend count; old Feed jumps redirect to it)
const openFriends = async page => {
  await page.evaluate(() => import('/src/features/social/socialLayers.ts').then(m => m.openFriends()));
  await page.waitForSelector('[data-testid="layer-friends"][data-settled] [data-testid="friends-board"]', { timeout: 10000 });
};

test('friends (F10, item 6, D54): the Friends layer is the NEW board; server friends and requests; follow, message, accept / decline / cancel; search; 0 / 200 rows', async ({ page, errors }) => {
  await bootApp(page);
  await asRanked(page);
  let mode = 'ok';
  const calls = await stubRest(page, c => {
    if (c.table === 'friend_requests' && c.method === 'HEAD') return { headers: { 'content-range': '*/2' } };
    if (c.table === 'friend_requests' && c.method === 'GET') {
      if (mode === 'error') return { status: 500, body: { message: 'FIXTURE failure' } };
      if (mode === 'empty') return { body: [] };
      if (mode === 'many') return { body: Array.from({ length: 200 }, (_, i) => ({ id: `m${i}`, sender_id: ME, receiver_id: rankRow(i).id, status: 'accepted' })) };
      return { body: friendGraph() };
    }
    if (c.table === 'friend_requests') return { status: 204 };
    if (c.table === 'rpc/get_public_profile') return { status: 200, body: themPublic() }; // D53: a row opens the public profile through the RPC
    if (c.table === 'profiles' && c.method === 'GET') {
      if (c.query.includes('username=ilike')) return { body: c.query.includes('riv') ? [THEM_ROW] : [] };
      if (c.query.includes('id=eq.')) return { body: [THEM_ROW] }; // the public profile a row opens
      if (mode === 'many') return { body: idsIn(c.query).map((id, i) => spotterRow(id, `fixture_m${String(i).padStart(3, '0')}`)) };
      return { body: idsIn(c.query).map(id => FRIEND_ROWS[id]).filter(Boolean) };
    }
    if (c.table === 'follows' && c.method === 'GET' && c.query.includes('following_id=in.')) return { body: [{ following_id: FRIEND }] };
    if (c.table === 'follows' && c.method === 'DELETE') return { status: 204 };
  });
  await openFriends(page);
  const board = page.locator('[data-testid="friends-board"]');
  await page.waitForSelector('[data-testid="friends-board"][data-status="ready"]', { timeout: 10000 });
  assert((await page.locator('text="ADD FRIEND"').count()) === 0 && (await page.locator('text="MY FRIENDS"').count()) === 0, 'the old Friends tab is rendered');
  // the segmented counts come from the server
  const tabs = board.locator('[role="tab"]');
  assert((await upper(tabs.nth(0))) === 'FRIENDS · 2', `friends tab: ${await tabs.nth(0).innerText()}`);
  assert((await tabs.nth(1).locator('.ui-seg-badge').innerText()) === '2', 'requests badge');
  const read = calls.find(c => c.table === 'friend_requests' && c.method === 'GET');
  assert(read.query.includes(`or=(sender_id.eq.${ME},receiver_id.eq.${ME})`) && read.query.includes('status=in.(pending,accepted)'), `friends query: ${read.query}`);
  assert((await board.locator('[data-testid="fr-banner"]').innerText()).includes('@fixture_r1 and 1 other want to be friends'), 'banner');
  // rows: sorted by handle, 64 px, level · city, Message + Follow / Following pills (36 px pill, D69, 44 px target)
  const rows = board.locator('[data-testid="fr-friends"] [data-testid="fr-row"]');
  assert((await rows.count()) === 2, 'friend rows');
  assert((await rows.nth(0).innerText()).includes('@apex_rival') && (await rows.nth(1).innerText()).includes('L9 · Leeds'), `rows: ${await rows.allInnerTexts()}`);
  assert((await rows.first().boundingBox()).height >= 64, 'row height');
  const pill = await rows.first().locator('.fr-pill').first().boundingBox();
  const hit = await rows.first().locator('[data-testid="fr-message"]').boundingBox();
  assert(Math.round(pill.height) === 36 && Math.round(hit.height) === 44, `pill ${pill.height}, target ${hit.height}`);
  assert((await rows.nth(1).locator('[data-testid="fr-follow"]').getAttribute('aria-pressed')) === 'true', 'following state');
  for (const bad of ['Online', 'Last seen', 'Local Area'])
    assert((await board.locator(`text=${bad}`).count()) === 0, `invented value shown: ${bad}`);
  // Follow
  await rows.first().locator('[data-testid="fr-follow"]').click();
  await page.waitForSelector('[data-testid="fr-friends"] [data-testid="fr-row"]:first-child [data-testid="fr-follow"][aria-pressed="true"]', { timeout: 3000 });
  assert(calls.some(c => c.table === 'follows' && c.method === 'POST' && c.body.includes(THEM) && c.body.includes(ME)), 'no follow insert');
  // Message opens the NEW Chat; Escape closes it
  await rows.first().locator('[data-testid="fr-message"]').click();
  await page.waitForSelector('[data-testid="chat"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="chat"]', { state: 'detached', timeout: 3000 });
  // the row opens the public profile
  await rows.first().locator('.fr-who').click();
  await page.waitForSelector('[data-testid="public-profile"][data-status="ready"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });
  // requests: the banner opens the tab; Accept / Decline / Cancel write to the server
  await board.locator('[data-testid="fr-banner"]').click();
  await page.waitForSelector('[data-testid="friends-board"] [role="tab"][aria-selected="true"]:has-text("Requests")', { timeout: 3000 });
  assert((await board.locator('[data-testid="fr-request"]').count()) === 2 && (await board.locator('[data-testid="fr-sent"]').count()) === 1, 'request rows');
  await board.locator('[data-testid="fr-request"]').first().locator('[data-testid="fr-accept"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="fr-request"]').length === 1, null, { timeout: 3000 });
  assert(calls.some(c => c.table === 'friend_requests' && c.method === 'PATCH' && c.query.includes('id=eq.fr-in-1') && c.body.includes('accepted')), 'accept did not update the request');
  await board.locator('[data-testid="fr-decline"]').click();
  await page.waitForSelector('[data-testid="fr-request"]', { state: 'detached', timeout: 3000 });
  assert(calls.some(c => c.table === 'friend_requests' && c.method === 'DELETE' && c.query.includes('id=eq.fr-in-2')), 'decline did not delete the request');
  await board.locator('[data-testid="fr-cancel"]').click();
  await page.waitForSelector('[data-testid="fr-requests-empty"]', { timeout: 3000 });
  assert(calls.some(c => c.table === 'friend_requests' && c.method === 'DELETE' && c.query.includes('id=eq.fr-out-1')), 'cancel did not delete the sent request');
  assert((await upper(tabs.nth(0))) === 'FRIENDS · 3', 'the accepted friend is not in the count');
  // search: spotters by username (server), honest empty result
  await board.locator('[data-testid="fr-search"]').fill('@Riv');
  await page.waitForSelector('[data-testid="fr-results"] [data-testid="fr-row"]', { timeout: 5000 });
  const searchCall = calls.find(c => c.table === 'profiles' && c.query.includes('username=ilike'));
  assert(searchCall && /username=ilike\.[%*]riv[%*]/.test(searchCall.query) && searchCall.query.includes(`id=neq.${ME}`), `search query: ${searchCall?.query}`);
  await board.locator('[data-testid="fr-search"]').fill('zzq');
  await page.waitForSelector('[data-testid="fr-search-empty"]', { timeout: 5000 });
  await board.locator('[data-testid="fr-search"]').fill('');
  await page.waitForSelector('[data-testid="friends-board"][data-tab="requests"]', { timeout: 3000 });
  // 0 rows, 200 rows (content-visibility), a failed read with Retry
  const reopen = async () => {
    await page.locator('[data-testid="layer-friends-back"]').click();
    await page.waitForSelector('[data-testid="layer-friends"]', { state: 'detached', timeout: 5000 });
    await openFriends(page);
  };
  mode = 'empty';
  await reopen();
  await page.waitForSelector('[data-testid="fr-empty"]', { timeout: 5000 });
  assert((await board.locator('[data-testid="fr-banner"]').count()) === 0, 'banner without requests');
  mode = 'many';
  await reopen();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="fr-friends"] [data-testid="fr-row"]').length === 200, null, { timeout: 5000 });
  assert((await rows.first().evaluate(e => getComputedStyle(e).contentVisibility)) === 'auto', 'rows are not content-visibility: auto');
  mode = 'error';
  await reopen();
  await page.waitForSelector('[data-testid="fr-error"]', { timeout: 5000 });
  mode = 'ok';
  await board.locator('[data-testid="fr-retry"]').click();
  await page.waitForSelector('[data-testid="friends-board"][data-status="ready"]', { timeout: 5000 });
  assert((await rows.count()) === 2, 'rows after Retry');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('friends (F10, D54): a guest gets an honest line, no phone-only friends; full width in the layer', async ({ page, errors }) => {
  await bootApp(page);
  // a friend kept on this phone by the old tab is not shown as a server friend
  await page.evaluate(() => window.useApexStore.setState({ friends: [{ id: 'local-1', username: 'phone_only', displayName: 'P', avatarUrl: '', level: 3 }] }));
  await openFriends(page);
  await page.waitForSelector('[data-testid="friends-board"][data-status="guest"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="fr-guest"]').innerText()) === 'Sign in to add friends and send messages.', 'guest line');
  assert(await page.locator('[data-testid="fr-search"]').isDisabled(), 'search enabled for a guest');
  assert((await page.locator('text=phone_only').count()) === 0, 'a phone-only friend is shown');
  // full column width even with little content (the Feed column used to shrink to its content and centre it)
  const bx = await page.locator('[data-testid="friends-board"]').boundingBox();
  const vw = page.viewportSize().width;
  assert(Math.round(bx.x) === 20 && Math.round(bx.width) === Math.min(vw, 448) - 40, `board at ${bx.x} / ${bx.width}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('chat (F10, item 6, B-11): Message opens the NEW Chat; initial for no photo; day labels; bubbles; Seen; send, fail, retry; menu; Escape', async ({ page, errors }) => {
  await bootApp(page);
  await asRanked(page);
  const now = new Date();
  const at = (daysAgo, h, m) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m).toISOString();
  const todayEarly = new Date(Math.min(Date.now() - 60000, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 2).getTime() + 120000));
  const history = [
    // the server answers newest first (order=created_at.desc)
    { id: 'm3', conversation_id: 'conv-1', sender_id: ME, content: 'Underground garage near the hotel.', client_nonce: null, created_at: todayEarly.toISOString(), read_at: new Date(todayEarly.getTime() + 30000).toISOString() },
    { id: 'm2', conversation_id: 'conv-1', sender_id: FRIEND, content: 'Where was this?', client_nonce: null, created_at: at(1, 18, 5), read_at: null },
    { id: 'm1', conversation_id: 'conv-1', sender_id: FRIEND, content: 'Saw your F40 post.', client_nonce: null, created_at: at(1, 18, 4), read_at: null },
  ];
  let failSend = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'friend_requests' && c.method === 'GET') return { body: [{ id: 'fr-a', sender_id: ME, receiver_id: FRIEND, status: 'accepted' }] };
    if (c.table === 'profiles' && c.method === 'GET') return { body: c.query.includes('id=eq.') ? [THEM_ROW] : [FRIEND_ROWS[FRIEND]] };
    if (c.table === 'rpc/get_or_create_direct_conversation') return { status: 200, body: { conversation_id: 'conv-1' } };
    if (c.table === 'messages' && c.method === 'GET') return { body: history };
    if (c.table === 'messages' && c.method === 'PATCH') return { status: 204 };
    if (c.table === 'messages' && c.method === 'POST') return failSend ? { status: 500, body: { message: 'FIXTURE failure' } } : { body: [{ id: `srv-${calls.length}`, created_at: new Date().toISOString() }] };
  });
  await openFriends(page);
  await page.waitForSelector('[data-testid="fr-friends"] [data-testid="fr-message"]', { timeout: 10000 });
  await page.locator('[data-testid="fr-friends"] [data-testid="fr-message"]').first().click();
  const chat = page.locator('[data-testid="chat"]');
  await page.waitForSelector('[data-testid="chat"][data-status="ready"]', { timeout: 8000 });
  assert((await page.locator('button[aria-label="Close messaging"]').count()) === 0, 'the old DM window is rendered');
  // B-11: no photo → the initial, never an empty image
  assert((await chat.locator('.ch-av img').count()) === 0 && (await chat.locator('.ch-av').innerText()).toUpperCase() === 'F', `header avatar: ${await chat.locator('.ch-av').innerText()}`);
  assert((await chat.locator('.ch-h').innerText()) === '@fixture_friend' && (await chat.locator('.ch-sub').innerText()) === 'Level 9', 'header');
  // the latest 100, shown oldest first, with day labels; their unread messages are marked read
  assert(calls.some(c => c.table === 'messages' && c.method === 'GET' && c.query.includes('order=created_at.desc') && c.query.includes('limit=100')), 'history query');
  // D40: through mark_conversation_read (only the receiver's unread incoming messages; row security refuses a plain update)
  for (let i = 0; i < 20 && !calls.some(c => c.table === 'rpc/mark_conversation_read'); i++) await sleep(100);
  assert(calls.some(c => c.table === 'rpc/mark_conversation_read' && JSON.parse(c.body).p_conversation_id === 'conv-1'), 'their messages not marked read');
  const days = (await chat.locator('.ch-day').allInnerTexts()).map(s => s.toUpperCase());
  assert(days.join('|') === 'YESTERDAY|TODAY', `day labels: ${days}`);
  const texts = await chat.locator('.ch-bubble').allInnerTexts();
  assert(texts.join('|') === 'Saw your F40 post.|Where was this?|Underground garage near the hotel.', `order: ${texts}`);
  // bubbles: accent for mine (right), surface for theirs (left), Comments radii
  const st = await chat.locator('.ch-bubble').evaluateAll(els => els.map(e => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderBottomLeftRadius, s.borderBottomRightRadius, Math.round(e.getBoundingClientRect().right)]; }));
  // D69 street look by day: mine = accent (black), theirs = surface (light honey)
  assert(st[2][0] === 'rgb(7, 8, 10)' && st[0][0] === 'rgb(255, 233, 179)', `bubble colours ${st.map(s => s[0])}`);
  assert(st[0][1] === '5px' && st[2][2] === '5px' && st[2][3] > st[0][3], `bubble shape ${JSON.stringify(st)}`);
  assert((await upper(chat.locator('[data-testid="ch-state"]'))).startsWith('SEEN '), `seen: ${await chat.locator('[data-testid="ch-state"]').innerText()}`);
  // send: disabled when empty; shown at once; written with a nonce; "Sent"
  // empty: drawn as in the mockup (full accent) but marked unavailable, and a press sends nothing
  assert((await chat.locator('[data-testid="ch-send"]').getAttribute('aria-disabled')) === 'true', 'send not marked unavailable with an empty input');
  await chat.locator('[data-testid="ch-send"]').click({ force: true }); // Playwright waits on aria-disabled; a user's tap still lands
  assert(!calls.some(c => c.table === 'messages' && c.method === 'POST') && (await chat.locator('.ch-bubble').count()) === 3, 'an empty message was sent');
  await chat.locator('[data-testid="ch-input"]').fill('Hunting it tomorrow.');
  await chat.locator('[data-testid="ch-send"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="ch-mine"]')].some(e => e.textContent === 'Hunting it tomorrow.'), null, { timeout: 3000 });
  assert((await chat.locator('[data-testid="ch-input"]').inputValue()) === '', 'input not cleared');
  await page.waitForFunction(() => /^sent$/i.test(document.querySelector('[data-testid="ch-state"]')?.textContent || ''), null, { timeout: 3000 });
  const post = calls.find(c => c.table === 'messages' && c.method === 'POST');
  assert(post && post.body.includes('Hunting it tomorrow.') && post.body.includes('client_nonce') && post.body.includes('conv-1'), `send body ${post?.body}`);
  // a failed send keeps the text and offers a retry
  failSend = true;
  await chat.locator('[data-testid="ch-input"]').fill('Good luck on the hunt.');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="ch-resend"]', { timeout: 3000 });
  assert((await upper(chat.locator('[data-testid="ch-resend"]'))) === 'NOT SENT · TAP TO RETRY', 'failed label');
  failSend = false;
  await chat.locator('[data-testid="ch-resend"]').click();
  await page.waitForSelector('[data-testid="ch-resend"]', { state: 'detached', timeout: 3000 });
  assert((await chat.locator('.ch-bubble').count()) === 5, 'messages after retry');
  // composer: 50 px pill input and a round 50 px send button (D69)
  const inp = await chat.locator('[data-testid="ch-input"]').boundingBox();
  const snd = await chat.locator('[data-testid="ch-send"]').boundingBox();
  assert(Math.round(inp.height) === 50 && Math.round(snd.width) === 50 && Math.round(snd.height) === 50, `composer ${inp.height} ${snd.width}`);
  // "…" → View profile closes the chat and opens the profile; Escape
  await chat.locator('[data-testid="ch-more"]').click();
  await page.keyboard.press('Escape'); // the menu closes first
  await page.waitForSelector('[data-testid="ch-menu"]', { state: 'detached', timeout: 3000 });
  assert((await chat.count()) === 1, 'Escape on the menu closed the chat');
  await chat.locator('[data-testid="ch-more"]').click();
  await page.locator('[data-testid="ch-menu"] [role="menuitem"]:has-text("View profile")').click();
  await page.waitForSelector('[data-testid="chat"]', { state: 'detached', timeout: 3000 });
  await page.waitForSelector('[data-testid="public-profile"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 3000 });
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Item 7 (DECISIONS D16): the new post composer. Storage and REST answered by local stubs; files are FIXTURE bytes.
const CARD_ID = '00000000-0000-4000-8000-00000000f040';
// A real 16 × 12 JPEG (made once with sharp; inlined so the test needs no image library). Photos the browser cannot
// decode are refused since A1, so the upload tests need a decodable one; BROKEN_JPG checks the refusal.
const JPG = { name: 'fixture.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCMANVz/9k=', 'base64') };
const BROKEN_JPG = { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) };
const JPG2 = { ...JPG, name: 'fixture2.jpg' };
const stubStorage = async (page, opts = {}) => {
  const calls = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('**/storage/v1/object/**', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: '' });
    const p = decodeURIComponent(new URL(req.url()).pathname.split('/object/')[1]);
    calls.push({ method: req.method(), path: p });
    if (opts.fail?.()) return route.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: JSON.stringify({ message: 'FIXTURE failure' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(req.method() === 'DELETE' ? [] : { Key: p, Id: 'fixture' }) });
  });
  return calls;
};
const asComposer = async (page, extras = false) => {
  await page.evaluate(([id, card, ex]) => {
    localStorage.setItem(`apex_last_streak_popup_${id}`, new Date().toDateString());
    // on by default since the owner confirmed the migration (OQ-16); "0" is the switch back to today's columns
    if (ex) localStorage.removeItem('apex.composerExtras');
    else localStorage.setItem('apex.composerExtras', '0');
    const s = window.useApexStore.getState();
    const base = s.garage[0] || {};
    const f40 = { ...base, id: card, make: 'Ferrari', model: 'F40', rarity: 'legendary', imageUrl: '', cardNumber: '#FIXTURE-1', xpEarned: 1200 };
    const local = { ...base, id: 'local-card-1', make: 'Fixture', model: 'Local', rarity: 'common', imageUrl: '', cardNumber: '#FIXTURE-2' };
    window.useApexStore.setState({ user: { ...s.user, id, username: 'fixture_spotter', city: 'London' }, garage: [f40, local], locationDisplayMode: 'radius' });
    s.setActiveTab('social');
  }, [ME, CARD_ID, extras]);
};
const openComposer = async page => {
  await page.waitForSelector('[data-testid="feed-share-spot"]', { timeout: 10000 });
  await page.locator('[data-testid="feed-share-spot"]').click();
  await page.waitForSelector('[data-testid="composer"]', { timeout: 10000 });
};
const postBody = calls => JSON.parse(calls.find(c => c.table === 'posts' && c.method === 'POST')?.body || 'null');

test('composer (F07, item 7, COMPOSER_EXTRAS switched off): Upload opens the NEW composer; one photo, caption 500, tag a car; Post writes today\'s columns only; failure keeps it open', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, false);
  let failPost = true;
  const files = await stubStorage(page);
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.method === 'POST') return failPost ? { status: 500, body: { message: 'FIXTURE failure' } } : { body: [{ id: 'fixture-post-1', created_at: '2026-11-19T12:00:00Z' }] };
  });
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  assert((await page.locator('text=Choose how to document your find').count()) === 0, 'the old create sheet opened');
  // COMPOSER_EXTRAS off: one item, no crop, no options, no alt text
  assert((await upper(cp.locator('#cp-media-l'))) === 'MEDIA', 'media label without extras');
  assert((await cp.locator('[data-testid="cp-file"]').getAttribute('multiple')) === null, 'multiple files without extras');
  assert((await cp.locator('text=Options').count()) === 0 && (await cp.locator('[data-testid="cp-alt"]').count()) === 0 && (await cp.locator('[role="radio"]:has-text("4:5")').count()) === 0, 'extras shown with the flag off');
  assert((await cp.locator('text=Start a hunt').count()) === 0, 'Start a hunt is shown');
  // Post unavailable until a photo is uploaded
  assert(await cp.locator('[data-testid="cp-post"]').isDisabled(), 'Post enabled without media');
  await cp.locator('[data-testid="cp-file"]').setInputFiles([{ ...JPG, name: 'bad.gif', mimeType: 'image/gif' }]);
  assert((await cp.locator('[data-testid="cp-media-error"]').innerText()).startsWith('Use a JPEG'), 'no error for a GIF');
  // A1: a photo the browser cannot decode is not uploaded; the item goes and the reason is shown
  await cp.locator('[data-testid="cp-file"]').setInputFiles([BROKEN_JPG]);
  await page.waitForSelector('[data-testid="cp-media-error"]:has-text("supported")', { timeout: 5000 });
  assert((await cp.locator('[data-testid="cp-media-error"]').innerText()) === "This photo format isn't supported — try a JPEG or a screenshot", 'unsupported photo message');
  assert((await cp.locator('[data-testid="cp-tile"]').count()) === 0 && (await cp.locator('[data-testid="cp-post"]').isDisabled()), 'an undecodable photo stayed in the composer');
  assert(!files.some(f => f.method === 'POST'), `an undecodable photo was uploaded: ${files.map(f => f.path)}`);
  await cp.locator('[data-testid="cp-file"]').setInputFiles([JPG]);
  await page.waitForSelector('[data-testid="cp-tile"][data-status="done"]', { timeout: 5000 });
  assert(files.some(f => f.method === 'POST' && f.path.startsWith(`social-media/${ME}/`)), `upload path: ${files.map(f => f.path)}`);
  assert(files.some(f => f.method === 'POST' && /_fixture\.(webp|jpg)$/.test(f.path)) && files.some(f => f.method === 'POST' && /_fixture_thumb\.(webp|jpg)$/.test(f.path)), `re-encoded photo + thumbnail: ${files.map(f => f.path)}`);
  assert((await cp.locator('[data-testid="cp-add"]').count()) === 0, 'Add shown after the one allowed item');
  // caption: counter, 500 limit inline, highlights
  await cp.locator('[data-testid="cp-caption"]').fill('x'.repeat(501));
  assert((await cp.locator('[data-testid="cp-count"]').innerText()) === '501 / 500' && (await cp.locator('[data-testid="cp-post"]').isDisabled()), 'over the limit');
  assert((await cp.locator('[data-testid="cp-problem"]').innerText()) === 'The caption is 1 characters too long.', 'inline limit message');
  await cp.locator('[data-testid="cp-caption"]').fill('FIXTURE caption @someone #ferrari');
  assert((await cp.locator('.cp-hl .cp-acc').allInnerTexts()).join('|') === '@someone|#ferrari', 'highlights');
  // tag a car: a card not saved to the account cannot be linked
  await cp.locator('[data-testid="cp-car"]').click();
  await page.waitForSelector('[data-testid="cp-picker"]', { timeout: 5000 });
  assert(await page.locator('[data-testid="cp-pick-card"]').nth(1).isDisabled(), 'an unsynced card can be linked');
  await page.locator('[data-testid="cp-pick-card"]').first().click();
  await page.waitForSelector('[data-testid="cp-picker"]', { state: 'detached', timeout: 3000 });
  assert((await upper(cp.locator('.cp-car-h'))) === 'FERRARI F40' && (await upper(cp.locator('.cp-tier'))) === 'LEGENDARY', 'tagged car row');
  // legal sprint A5: Post stays disabled until the "no plates, faces or homes" check is on
  assert(await cp.locator('[data-testid="cp-post"]').isDisabled(), 'Post enabled without the safety check');
  assert(/number plates/.test(await cp.locator('[data-testid="cp-problem"]').innerText()), 'safety check reason not shown');
  await cp.locator('[data-testid="cp-safety"]').click();
  // a failed write: shown inline, the composer stays open with everything in it
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="cp-problem"]:has-text("Could not post")', { timeout: 5000 });
  assert((await cp.count()) === 1 && (await cp.locator('[data-testid="cp-caption"]').inputValue()) === 'FIXTURE caption @someone #ferrari', 'a failed post lost the composer');
  failPost = false;
  await cp.locator('[data-testid="cp-post-top"]').click(); // the header pill posts too
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 5000 });
  const body = postBody(calls);
  const row = Array.isArray(body) ? body[0] : body;
  assert(row.user_id === ME && row.car_id === CARD_ID && row.caption === 'FIXTURE caption @someone #ferrari' && row.media_type === 'image' && row.media_url.includes(`/social-media/${ME}/`), `post row ${JSON.stringify(row)}`);
  for (const k of ['visibility', 'comment_policy', 'allow_sharing', 'show_location', 'location_label'])
    assert(!(k in row), `extras column ${k} written with the flag off`);
  assert(!calls.some(c => c.table === 'post_media'), 'post_media written with the flag off');
  const first = await page.evaluate(() => window.useApexStore.getState().feedPosts[0]);
  assert(first.id === 'fixture-post-1' && first.card?.id === CARD_ID, `feed: ${first.id}`);
  // D67 (owner, 2026-12-28): a posted picture stays a picture, also with a tagged car; "Post" on a card posts the card
  const kindOf = () => page.evaluate(async () => (await import('/src/features/home/feedKinds.ts')).postKind(window.useApexStore.getState().feedPosts[0]));
  assert((await kindOf()) === 'photo', 'a picture with a tagged car became a card');
  const postNow = async () => {
    await page.waitForSelector('[data-testid="cp-tile"][data-status="done"]', { timeout: 8000 });
    if (await cp.locator('[data-testid="cp-post"]').isDisabled()) await cp.locator('[data-testid="cp-safety"]').click();
    await cp.locator('[data-testid="cp-post"]').click();
    await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 5000 });
  };
  await page.evaluate(async id => (await import('/src/features/header/feedUpload.ts')).requestFeedUpload({ carId: id, photoUrl: '/spot_supra.jpg' }), CARD_ID);
  await postNow();
  assert((await kindOf()) === 'card', 'Post on a card did not post the card');
  // a gallery picture that happens to be called card.jpg is still a picture
  await openComposer(page);
  await cp.locator('[data-testid="cp-file"]').setInputFiles([{ ...JPG, name: 'card.jpg' }]);
  await cp.locator('[data-testid="cp-car"]').click();
  await page.locator('[data-testid="cp-pick-card"]').first().click();
  await postNow();
  assert((await kindOf()) === 'photo', 'a picture called card.jpg became a card');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('composer (F07, COMPOSER_EXTRAS on by default): 2 photos, crop, alt text, location from privacy, comments, visibility, sharing → posts + post_media; a failed media write removes the post', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  let failMedia = true;
  await stubStorage(page);
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.method === 'POST') return { body: [{ id: 'fixture-post-2', created_at: '2026-11-19T12:00:00Z' }] };
    if (c.table === 'posts' && c.method === 'DELETE') return { status: 204 };
    if (c.table === 'post_media' && c.method === 'POST') return failMedia ? { status: 500, body: { message: 'FIXTURE failure' } } : { status: 201, body: null };
    if (c.table === 'profiles' && c.query.includes('username=ilike')) return { body: [{ username: 'nightdrive' }] };
  });
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  assert((await cp.getAttribute('data-extras')) === 'true', 'extras flag not on');
  await cp.locator('[data-testid="cp-file"]').setInputFiles([JPG, JPG2]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="cp-tile"][data-status="done"]').length === 2, null, { timeout: 5000 });
  assert((await upper(cp.locator('#cp-media-l'))) === 'MEDIA · 2 OF 10', 'media count');
  // crop and alt text belong to the selected item
  await cp.locator('[role="radio"]:has-text("4:5")').click();
  await cp.locator('[data-testid="cp-alt"]').fill('FIXTURE alt one');
  await cp.locator('[data-testid="cp-tile"]').nth(1).locator('.cp-tile-hit').click();
  assert((await cp.locator('[data-testid="cp-alt"]').inputValue()) === '' && (await cp.locator('.cp-chips [role="radio"][aria-checked="true"]').innerText()).toUpperCase() === 'ORIGINAL', 'item 2 shows item 1 settings');
  await cp.locator('[role="radio"]:has-text("16:9")').click();
  // suggestions: @ from the server, # from your garage
  const ta = cp.locator('[data-testid="cp-caption"]');
  await ta.click();
  await ta.pressSequentially('Seen with @nig');
  await page.waitForSelector('[data-testid="cp-suggestions"] button:has-text("@nightdrive")', { timeout: 5000 });
  await cp.locator('[data-testid="cp-suggestions"] button:has-text("@nightdrive")').click();
  await ta.pressSequentially('#fer');
  await cp.locator('[data-testid="cp-suggestions"] button:has-text("#ferrari")').click();
  assert((await ta.inputValue()) === 'Seen with @nightdrive #ferrari ', `caption: ${await ta.inputValue()}`);
  // location follows Settings › Location; hidden disables it and says why
  assert((await cp.locator('[data-testid="cp-location-text"]').innerText()).startsWith('Shown as: London, approx. · visible after 5 minutes'), 'location text');
  await page.evaluate(() => window.useApexStore.setState({ locationDisplayMode: 'hidden' }));
  await page.waitForFunction(() => document.querySelector('[data-testid="cp-location"]')?.getAttribute('aria-disabled') === 'true', null, { timeout: 3000 });
  assert((await cp.locator('[data-testid="cp-location-text"]').innerText()).startsWith('Hidden by your privacy setting'), 'hidden location text');
  await page.evaluate(() => window.useApexStore.setState({ locationDisplayMode: 'radius' }));
  await cp.locator('[data-testid="cp-location"]').click();
  await cp.locator('[data-testid="cp-sharing"]').click();
  await cp.locator('[aria-label="Who can comment"] [role="radio"]:has-text("Nobody")').click();
  await cp.locator('[aria-label="Visibility"] [role="radio"]:has-text("Friends")').click();
  await cp.locator('[data-testid="cp-safety"]').click(); // A5
  // a failed post_media write deletes the post row and keeps the composer
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="cp-problem"]:has-text("Could not post")', { timeout: 5000 });
  assert(calls.some(c => c.table === 'posts' && c.method === 'DELETE' && c.query.includes('id=eq.fixture-post-2')), 'the half-written post was not removed');
  failMedia = false;
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 5000 });
  const posts = calls.filter(c => c.table === 'posts' && c.method === 'POST').map(c => JSON.parse(c.body)).map(b => (Array.isArray(b) ? b[0] : b));
  const row = posts[posts.length - 1];
  assert(row.visibility === 'friends' && row.comment_policy === 'nobody' && row.allow_sharing === false && row.show_location === true && row.location_label === 'London' && row.location_precision === 'approx', `post row ${JSON.stringify(row)}`);
  const delay = (Date.parse(row.location_visible_at) - Date.now()) / 60000;
  assert(delay > 4 && delay <= 5.1, `location delay ${delay} min`);
  const media = JSON.parse(calls.filter(c => c.table === 'post_media' && c.method === 'POST').pop().body);
  assert(media.length === 2 && media[0].item_index === 0 && media[0].aspect === '4:5' && media[0].alt_text === 'FIXTURE alt one' && media[1].item_index === 1 && media[1].aspect === '16:9' && media[1].alt_text === null && media.every(m => m.post_id === 'fixture-post-2'), `post_media ${JSON.stringify(media)}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('composer (F07, COMPOSER_EXTRAS): 10-item limit, remove, drag to reorder (written in the new order); an old "exact" setting is saved as Approx. (D19)', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  const files = await stubStorage(page);
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.method === 'POST') return { body: [{ id: 'fixture-post-3', created_at: '2026-11-19T12:00:00Z' }] };
    if (c.table === 'post_media' && c.method === 'POST') return { status: 201, body: null };
  });
  await page.evaluate(() => window.useApexStore.setState({ locationDisplayMode: 'exact' }));
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  // 11 picked: 10 kept, the limit said inline
  await cp.locator('[data-testid="cp-file"]').setInputFiles(Array.from({ length: 11 }, (_, i) => ({ ...JPG, name: `fixture${i}.jpg` })));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="cp-tile"][data-status="done"]').length === 10, null, { timeout: 8000 });
  assert((await cp.locator('[data-testid="cp-media-error"]').innerText()) === 'You can add up to 10 items.', 'limit message');
  assert((await cp.locator('[data-testid="cp-add"]').count()) === 0 && (await upper(cp.locator('#cp-media-l'))) === 'MEDIA · 10 OF 10', 'Add shown at 10');
  // remove 8 (and their stored files): back to 2, Add returns
  for (let i = 0; i < 8; i++) await cp.locator('[data-testid="cp-remove"]').last().click();
  assert((await cp.locator('[data-testid="cp-tile"]').count()) === 2 && (await cp.locator('[data-testid="cp-add"]').count()) === 1, 'remove');
  for (let i = 0; i < 20 && !files.some(f => f.method === 'DELETE'); i++) await page.waitForTimeout(100); // removal is not awaited by the UI
  assert(files.some(f => f.method === 'DELETE'), 'removed files were not deleted from storage');
  // mark the items apart, then drag the second onto the first
  await cp.locator('[data-testid="cp-alt"]').fill('FIXTURE first');
  await cp.locator('[data-testid="cp-tile"]').nth(1).locator('.cp-tile-hit').click();
  await cp.locator('[data-testid="cp-alt"]').fill('FIXTURE second');
  await page.evaluate(() => { document.querySelector('.cp-body').scrollTop = 0; }); // typing the alt text scrolled the photos away
  await page.waitForTimeout(100);
  const a = await cp.locator('.cp-item').nth(1).boundingBox();
  const b = await cp.locator('.cp-item').nth(0).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  for (let s = 1; s <= 20; s++) {
    await page.mouse.move(a.x + a.width / 2 - ((a.x - b.x + 20) * s) / 20, a.y + a.height / 2);
    await page.waitForTimeout(16); // one frame per step, as a finger moves
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
  // an old screen's "exact" is no longer a mode (D19): it is saved as Approx., and the composer says so
  assert((await page.evaluate(() => window.useApexStore.getState().locationDisplayMode)) === 'radius', 'the old "exact" value was not turned into Approx.');
  assert((await cp.locator('[data-testid="cp-location-text"]').innerText()).startsWith('Shown as: London, approx. · visible after 5 minutes'), 'location text');
  assert(!(await cp.locator('[data-testid="cp-location-text"]').innerText()).includes('15'), 'a 15-minute delay is claimed');
  await cp.locator('[data-testid="cp-location"]').click();
  await cp.locator('[data-testid="cp-safety"]').click(); // A5
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 5000 });
  const post = JSON.parse(calls.find(c => c.table === 'posts' && c.method === 'POST').body);
  const row = Array.isArray(post) ? post[0] : post;
  const delay = (Date.parse(row.location_visible_at) - Date.now()) / 60000;
  assert(row.location_precision === 'approx' && delay > 4 && delay <= 5.1, `location ${row.location_precision} ${delay}`);
  const media = JSON.parse(calls.find(c => c.table === 'post_media' && c.method === 'POST').body);
  assert(media.length === 2 && media[0].alt_text === 'FIXTURE second' && media[1].alt_text === 'FIXTURE first', `order after drag: ${media.map(m => m.alt_text)}`);
  assert(row.media_url === media[0].media_url, 'posts.media_url is not the new first item');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('composer (F07): close with changes asks; Save draft keeps the text, Discard clears it; Escape; a guest cannot add media', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, false);
  await stubStorage(page);
  await stubRest(page, () => undefined);
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  // nothing written: closes at once
  await cp.locator('[data-testid="cp-close"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 3000 });
  await openComposer(page);
  await cp.locator('[data-testid="cp-caption"]').fill('FIXTURE draft text');
  // Escape asks first; Escape again closes only the question
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="cp-confirm"]', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="cp-confirm"]', { state: 'detached', timeout: 3000 });
  assert((await cp.count()) === 1, 'Escape on the question closed the composer');
  await cp.locator('[data-testid="cp-close"]').click();
  await page.locator('[data-testid="cp-confirm-draft"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 3000 });
  const draft = await page.evaluate(id => JSON.parse(localStorage.getItem(`apex.composerDraft.${id}`) || 'null'), ME);
  assert(draft?.caption === 'FIXTURE draft text', `draft ${JSON.stringify(draft)}`);
  await openComposer(page);
  // the draft is read back after the composer mounts: wait for it rather than reading the first frame
  await page.waitForFunction(() => document.querySelector('[data-testid="cp-caption"]')?.value === 'FIXTURE draft text', null, { timeout: 3000 }).catch(() => {});
  assert((await cp.locator('[data-testid="cp-caption"]').inputValue()) === 'FIXTURE draft text' && (await cp.locator('[data-testid="cp-notice"]').innerText()).startsWith('Draft restored'), 'draft not restored');
  await cp.locator('[data-testid="cp-close"]').click();
  await page.locator('[data-testid="cp-confirm-discard"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 3000 });
  assert((await page.evaluate(id => localStorage.getItem(`apex.composerDraft.${id}`), ME)) === null, 'Discard kept the draft');
  await openComposer(page);
  assert((await cp.locator('[data-testid="cp-caption"]').inputValue()) === '', 'Discard kept the text');
  await cp.locator('[data-testid="cp-close"]').click();
  await page.waitForSelector('[data-testid="composer"]', { state: 'detached', timeout: 3000 });
  // a guest: Add is disabled with an honest line
  await page.evaluate(() => { const s = window.useApexStore.getState(); window.useApexStore.setState({ user: { ...s.user, id: 'fixture-user' } }); });
  await openComposer(page);
  assert((await cp.locator('[data-testid="cp-add"]').isDisabled()) && (await cp.locator('[data-testid="cp-signin"]').innerText()) === 'Sign in to post.', 'guest can add media');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Item 8 (DECISIONS D17): the share sheet. REST answered by a local stub; navigator.share and the clipboard are
// replaced on the page where a case needs it. The link points at the public preview function (api/p/[id].js).
const POST_ID = '00000000-0000-4000-8000-0000000000dd';
const LINK = `https://apex-spotter.vercel.app/api/p/${POST_ID}`;
const seedSharePost = async (page, o = {}) => {
  // D43: the app loads an empty feed from the (stubbed, empty) server shortly after start; a load still in flight
  // can replace the seeded post, so seed again until the post stays on screen.
  for (let i = 0; ; i++) {
    await page.evaluate(([id, them, extra]) => {
      const s = window.useApexStore.getState();
      const post = { id, user: { id: them, username: 'apex_rival', avatarUrl: '/__fixture__/a.jpg', level: 12 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'FIXTURE', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z', ...extra };
      window.useApexStore.setState({ feedPosts: [post] });
      s.setActiveTab('social');
    }, [o.id ?? POST_ID, THEM, o.extra ?? {}]);
    try { await page.waitForSelector('[data-testid="feed-share"]', { timeout: 4000 }); } catch (e) { if (i >= 2) throw e; continue; }
    await page.waitForTimeout(1500);
    if (await page.locator('[data-testid="feed-share"]').count()) return;
    if (i >= 2) throw new Error('the seeded post did not stay in the feed');
  }
};
const openShare = async page => {
  await page.locator('[data-testid="feed-share"]').first().click();
  // the first open compiles the lazy chunk in the dev server (a release build loads it on pointerdown)
  await page.waitForSelector('[data-testid="share-sheet"]', { timeout: 20000 });
};
const toastText = page => page.locator('.ui-toast').last().innerText();

test('share (F09, item 8): Share opens the NEW sheet; Copy link (clipboard, fallback, failure); More… shared / cancelled / failed / unsupported; Escape', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  await stubRest(page, c => (c.table === 'posts' && c.query.includes('allow_sharing') ? { body: [{ allow_sharing: true }] } : undefined));
  await seedSharePost(page);
  const btn = page.locator('[data-testid="feed-share"]').first();
  assert((await btn.getAttribute('aria-label')) === 'Share', 'Share has no accessible name');
  await openShare(page);
  const sh = page.locator('[data-testid="share-sheet"]');
  await page.waitForSelector('[data-testid="share-sheet"][data-allowed="true"]', { timeout: 3000 });
  assert((await upper(sh.locator('#sh-title'))) === 'SHARE', 'title');
  const rows = await sh.locator('.sh-row').allInnerTexts();
  assert(rows.join('|') === 'Send to a friend|Copy link|More…', `rows: ${rows}`);
  assert((await sh.locator('text=Share to story').count()) === 0, 'Share to story shown before item 9');
  assert((await sh.locator('.sh-row').first().boundingBox()).height >= 56, 'row height');
  // Copy link → the clipboard, "Link copied", sheet closes
  await sh.locator('[data-testid="sh-copy"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await toastText(page)) === 'Link copied', 'copy toast');
  assert((await page.evaluate(() => navigator.clipboard.readText())) === LINK, 'clipboard');
  // fallback when the clipboard API fails; then a total failure stays open and says so
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); });
  await openShare(page);
  await page.locator('[data-testid="sh-copy"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await toastText(page)) === 'Link copied', 'fallback copy');
  await page.evaluate(() => { document.execCommand = () => false; });
  await openShare(page);
  await page.locator('[data-testid="sh-copy"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.ui-toast')].some(t => t.textContent === 'Could not copy the link'), null, { timeout: 3000 });
  assert((await page.locator('[data-testid="share-sheet"]').count()) === 1, 'sheet closed after a failed copy');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  // More…: the system share sheet (Web Share here; Capacitor Share in the app)
  await page.evaluate(() => {
    window.__shares = [];
    navigator.share = d => { window.__shares.push(d); return window.__shareMode === 'cancel' ? Promise.reject(Object.assign(new Error('Share canceled'), { name: 'AbortError' })) : window.__shareMode === 'error' ? Promise.reject(new Error('boom')) : Promise.resolve(); };
  });
  await openShare(page);
  await page.locator('[data-testid="sh-more"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  const shared = await page.evaluate(() => window.__shares[0]);
  assert(shared.url === LINK && shared.text.includes('@apex_rival'), `share data ${JSON.stringify(shared)}`);
  const toastsBefore = await page.locator('.ui-toast').count();
  await page.evaluate(() => { window.__shareMode = 'cancel'; });
  await openShare(page);
  await page.locator('[data-testid="sh-more"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  await sleep(300);
  assert(!(await page.locator('.ui-toast').allInnerTexts()).includes('Could not open sharing') || (await page.locator('.ui-toast').count()) <= toastsBefore, 'cancel shown as an error');
  await page.evaluate(() => { window.__shareMode = 'error'; });
  await openShare(page);
  await page.locator('[data-testid="sh-more"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.ui-toast')].some(t => t.textContent === 'Could not open sharing'), null, { timeout: 3000 });
  assert((await page.locator('[data-testid="share-sheet"]').count()) === 1, 'sheet closed after a failed share');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  // no Web Share support: the link is copied instead
  await page.evaluate(() => { delete navigator.share; navigator.share = undefined; navigator.clipboard.writeText = () => Promise.resolve(); });
  await openShare(page);
  await page.locator('[data-testid="sh-more"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await toastText(page)) === 'Link copied', 'unsupported share did not copy');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { permissions: ['clipboard-read', 'clipboard-write'] } });

test('share (F09): Send to a friend writes a DM with the link; sharing switched off; a phone-only post has no link', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  let allow = true;
  let failSend = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.query.includes('allow_sharing')) return { body: [{ allow_sharing: allow }] };
    if (c.table === 'friend_requests' && c.method === 'GET') return { body: [{ id: 'fr-a', sender_id: ME, receiver_id: FRIEND, status: 'accepted' }] };
    if (c.table === 'profiles' && c.method === 'GET') return { body: [FRIEND_ROWS[FRIEND]] };
    if (c.table === 'rpc/get_or_create_direct_conversation') return { status: 200, body: { conversation_id: 'conv-1' } };
    if (c.table === 'messages' && c.method === 'POST') return failSend ? { status: 500, body: { message: 'FIXTURE failure' } } : { status: 201, body: null };
  });
  await seedSharePost(page);
  await openShare(page);
  await page.locator('[data-testid="sh-friend"]').click();
  await page.waitForSelector('[data-testid="sh-friend-row"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="sh-friend-row"]').innerText()).includes('@fixture_friend'), 'friend row');
  failSend = true;
  await page.locator('[data-testid="sh-friend-row"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.ui-toast')].some(t => t.textContent === 'Could not send. Check your connection.'), null, { timeout: 3000 });
  failSend = false;
  await page.locator('[data-testid="sh-friend-row"]').click();
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await toastText(page)) === 'Sent to @fixture_friend', 'sent toast');
  const msg = JSON.parse(calls.filter(c => c.table === 'messages' && c.method === 'POST').pop().body);
  const m = Array.isArray(msg) ? msg[0] : msg;
  assert(m.conversation_id === 'conv-1' && m.sender_id === ME && m.content.endsWith(LINK) && m.client_nonce, `message ${JSON.stringify(m)}`);
  // the author switched sharing off: no link actions, an honest line
  allow = false;
  await openShare(page);
  await page.waitForSelector('[data-testid="sh-off"]', { timeout: 3000 });
  assert((await page.locator('[data-testid="share-sheet"] .sh-row').count()) === 0, 'link actions with sharing off');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached', timeout: 3000 });
  // an old phone-only post (no server id): no link
  await seedSharePost(page, { id: 'post-1700000000000' });
  await openShare(page);
  await page.waitForSelector('[data-testid="sh-nolink"]', { timeout: 3000 });
  assert((await page.locator('[data-testid="share-sheet"] .sh-row').count()) === 0, 'link actions without a link');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Item 8b (DECISIONS D18): the Map "Nearby cars" sheet. FIXTURE cards around a FIXTURE position (browser geolocation
// set for the test); map tiles and place lookups are blocked offline, which the Map handles itself.
const AT = { latitude: 51.5074, longitude: -0.1278 };
const seedNearby = async (page, n = 8, withHunt = true) => {
  await page.evaluate(([at, count, hunt]) => {
    localStorage.setItem('apex_last_streak_popup_00000000-0000-4000-8000-0000000000aa', new Date().toDateString());
    const s = window.useApexStore.getState();
    const base = s.garage[0] || {};
    const tiers = ['legendary', 'rare', 'epic', 'uncommon', 'mythic', 'common', 'rare', 'uncommon'];
    // all within 3 km: 24 cards at 0.0005° steps reach about 1.6 km
    const garage = Array.from({ length: count }, (_, i) => ({ ...base, id: `fixture-near-${i}`, make: 'Fixture', model: `Car ${i}`, rarity: tiers[i % 8], imageUrl: `/__fixture__/near${i}.jpg`, latApprox: at.latitude + 0.0005 * (i + 1), lngApprox: at.longitude + 0.0005 * (i + 1), isPublic: true, privacyLevel: 'public_blurred', createdAt: new Date(Date.now() - (i * 37 + 3) * 60000).toISOString(), city: 'London' }));
    const hunts = hunt ? [{ id: 'fixture-hunt', cardId: 'fixture-near-0', carName: 'Fixture Car 0', make: 'Fixture', model: 'Car 0', rarity: 'legendary', latApprox: at.latitude + 0.001, lngApprox: at.longitude + 0.001, radiusKm: 2, startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 240000).toISOString(), participantsCount: 1, city: 'London', imageUrl: '', status: 'active' }] : [];
    window.useApexStore.setState({ user: { ...s.user, id: '00000000-0000-4000-8000-0000000000aa', latitude: at.latitude, longitude: at.longitude, city: 'London' }, garage, feedPosts: [], activeHunts: hunts });
    s.setActiveTab('map');
  }, [AT, n, withHunt]);
  // a re-seed keeps the sheet where the last step left it: step it back to peek (Escape collapses one step)
  await page.waitForSelector('[data-testid="nearby-sheet"]', { timeout: 20000 });
  for (let i = 0; i < 3 && (await page.locator('[data-testid="nearby-sheet"]').getAttribute('data-snap')) !== 'peek'; i++) {
    await page.keyboard.press('Escape');
    await sleep(350);
  }
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="peek"]', { timeout: 5000 });
  await sleep(400);
};
const sheetTop = page => page.evaluate(() => Math.round(document.querySelector('[data-testid="nearby-sheet"]').getBoundingClientRect().top));
const areaBox = page => page.evaluate(() => { const r = document.querySelector('.nb-area').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; });
// a finger-paced drag on the handle
const dragHandle = async (page, dy, steps = 16) => {
  const h = await page.locator('[data-testid="nb-handle"]').boundingBox();
  const x = h.x + h.width / 2;
  const y0 = h.y + 12;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y0 + (dy * i) / steps);
    await sleep(16);
  }
  await page.mouse.up();
  await sleep(450);
};
const snapOf = page => page.locator('[data-testid="nearby-sheet"]').getAttribute('data-snap');

test('map sheet (F08, item 8b): peek → half → full → peek by dragging; flick; list scrolls only at full; pull down at the top collapses; Escape and back collapse one step', async ({ page, errors }) => {
  await bootApp(page);
  await enableDevHunts(page); // A4: Hunts are off by default; these tests cover the Hunt screens
  await seedNearby(page, 24);
  assert((await page.locator('text=Found nearby').count()) === 0, 'the old "Found nearby" panel is rendered');
  const area = await areaBox(page);
  // peek: ~112 px, only handle, title and count
  assert(Math.abs(area.bottom - (await sheetTop(page)) - 112) <= 2, `peek height ${area.bottom - (await sheetTop(page))}`);
  assert((await page.locator('[data-testid="nb-list"]').evaluate(e => getComputedStyle(e).visibility)) === 'hidden', 'list visible at peek');
  assert((await page.locator('[data-testid="nb-count"]').innerText()) === '24 within 3 km · 1 hunt open', `count: ${await page.locator('[data-testid="nb-count"]').innerText()}`);
  // slow drags settle on the nearest snap
  await dragHandle(page, -(area.h * 0.5 - 112));
  assert((await snapOf(page)) === 'half', `after drag up: ${await snapOf(page)}`);
  assert(Math.abs(area.bottom - (await sheetTop(page)) - Math.round(area.h * 0.5)) <= 3, 'half height');
  // at half the list does not scroll
  const list = page.locator('[data-testid="nb-list"]');
  assert((await list.evaluate(e => getComputedStyle(e).overflowY)) === 'hidden', 'list scrolls at half');
  await dragHandle(page, -(area.h - 164 - area.h * 0.5));
  assert((await snapOf(page)) === 'full', `after second drag: ${await snapOf(page)}`);
  assert(Math.abs((await sheetTop(page)) - (area.top + 164)) <= 3, `full leaves the Map header visible: top ${await sheetTop(page)}`);
  // at full the list scrolls, contained
  assert((await list.evaluate(e => getComputedStyle(e).overflowY)) === 'auto' && (await list.evaluate(e => getComputedStyle(e).overscrollBehaviorY)) === 'contain', 'list does not scroll at full');
  const lb = await list.boundingBox();
  await page.mouse.move(lb.x + lb.width / 2, lb.y + 100);
  await page.mouse.wheel(0, 400);
  await sleep(300);
  assert((await list.evaluate(e => e.scrollTop)) > 0, 'wheel did not scroll the list');
  // pulling down while the list is scrolled does not move the sheet; back at the top it collapses
  await list.evaluate(e => { e.scrollTop = 0; });
  await sleep(100);
  const sx = lb.x + lb.width / 2;
  const sy = lb.y + 90;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) { await page.mouse.move(sx, sy + (area.h * 0.45 * i) / 16); await sleep(16); }
  await page.mouse.up();
  await sleep(450);
  assert((await snapOf(page)) !== 'full', 'pulling down at the list top did not collapse');
  // a fast flick up goes one step
  await page.locator('[data-testid="nb-toggle"]').click(); // back to a known state: next step
  await sleep(350);
  const before = await snapOf(page);
  const order = ['peek', 'half', 'full'];
  // A flick is a speed (> 500 px/s over the last ~100 ms). A loaded machine can deliver the four mouse events too
  // slowly, and then the same 52 px is a slow drag that rightly settles back (failed this way twice, 2026-11-20,
  // with the sheet unchanged). Up to 3 tries: a real regression fails all of them; it must never jump two steps.
  let after = before;
  for (let attempt = 0; attempt < 3 && after === before; attempt++) {
    const h = await page.locator('[data-testid="nb-handle"]').boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + 12);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2, h.y - 8, { steps: 2 });
    await page.mouse.move(h.x + h.width / 2, h.y - 40, { steps: 2 });
    await page.mouse.up();
    await sleep(450);
    after = await snapOf(page);
  }
  assert(order.indexOf(after) === Math.min(2, order.indexOf(before) + 1), `flick from ${before} went to ${after}`);
  // Escape and Android back collapse one step each
  while ((await snapOf(page)) !== 'full') { await page.locator('[data-testid="nb-toggle"]').click(); await sleep(300); }
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]', { timeout: 2000 });
  await page.goBack();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="peek"]', { timeout: 2000 });
  assert((await page.evaluate(() => window.useApexStore.getState().activeTab)) === 'map', 'back left the Map');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

// D54 Map: "My map", no back button and no World toggle, city search top right; a nearby car opens the pin sheet (photo,
// car, rarity, whose spot, Open card), back closes it; "Hunts nearby" and the Hunts chip only while Hunts are on, and the
// button opens the sheet at full on the Hunts filter.
test('map (D54): "My map" + search top right; pin → bottom sheet, back closes; "Hunts nearby" only with the Hunts flag', async ({ page, errors }) => {
  await bootApp(page);
  await seedNearby(page, 8, false);
  assert((await upper(page.locator('[data-testid="map-title"]'))) === 'MY MAP', 'title');
  assert((await page.locator('[title="Back to Home"], [title="Search Global Cities & Radars"]').count()) === 0, 'old back / globe buttons');
  assert((await page.locator('text=/World|coming soon/i').count()) === 0, 'World toggle or "coming soon" shown');
  const sb = await page.locator('[data-testid="map-search"]').boundingBox();
  assert(sb && sb.x + sb.width > 375 - 40 && sb.y < 140 && sb.height >= 44, `search not top right: ${JSON.stringify(sb)}`);
  // Hunts off: no button, no chip
  assert((await page.locator('[data-testid="map-hunts"]').count()) === 0, 'Hunts nearby shown with Hunts off');
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="full"]');
  assert((await page.locator('.nb-chip:has-text("Hunts")').count()) === 0, 'Hunts chip shown with Hunts off');
  // a car → the pin sheet
  await page.locator('[data-testid="nb-row"]').first().click();
  const sheet = page.locator('[data-testid="map-pin-sheet"]');
  await sheet.waitFor({ timeout: 5000 });
  assert((await page.locator('.ui-sheet-handle').count()) >= 1, 'no drag handle');
  assert((await sheet.locator('[data-testid="map-pin-title"]').innerText()).length > 2 && /^(Common|Uncommon|Rare|Epic|Legendary|Mythic)$/.test(await sheet.locator('[data-testid="map-pin-rarity"]').innerText()), 'car / rarity');
  assert((await sheet.locator('[data-testid="map-pin-owner"]').innerText()) === 'Your spot', `owner: ${await sheet.locator('[data-testid="map-pin-owner"]').innerText()}`);
  await page.goBack(); // Android back
  await page.waitForSelector('[data-testid="map-pin-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await page.evaluate(() => window.useApexStore.getState().activeTab)) === 'map', 'back left the Map');
  // Open card opens the card detail
  await page.waitForSelector('[data-testid="nearby-sheet"]', { timeout: 5000 });
  if ((await page.locator('[data-testid="nearby-sheet"]').getAttribute('data-snap')) === 'peek') await page.locator('[data-testid="nb-toggle"]').click();
  await page.locator('[data-testid="nb-row"]').first().click();
  await page.locator('[data-testid="map-pin-open"]').click();
  await page.waitForFunction(() => !!window.useApexStore.getState().selectedCardForDetail, null, { timeout: 5000 });
  await page.evaluate(() => window.useApexStore.getState().setSelectedCardForDetail(null));
  // Hunts on: the button shows and opens the sheet at full on the Hunts filter
  await enableDevHunts(page);
  await seedNearby(page, 8);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await page.locator('[data-testid="map-hunts"]').click({ timeout: 10000 });
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="full"]', { timeout: 3000 });
  assert((await page.locator('.nb-chip[aria-checked="true"]').textContent()).trim() === 'Hunts', 'Hunts filter not picked'); // innerText is upper-cased by CSS
  assert((await page.locator('[data-testid="nb-hunt"]').count()) === 1 && (await page.locator('[data-testid="nb-row"]').count()) === 0, 'Hunts rows');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

// Legal sprint A6: the OpenStreetMap credit is shown clearly and never covered (it used to sit under the Nearby sheet).
test('map credit (A6): the OpenStreetMap credit is visible and uncovered at 320×640, 375×812 and 430×932', async ({ page }) => {
  await bootApp(page);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  for (const [w, h] of [[320, 640], [375, 812], [430, 932]]) {
    await page.setViewportSize({ width: w, height: h });
    const credit = page.locator('[data-testid="map-credit"]');
    await credit.waitFor({ timeout: 10000 });
    await sleep(500);
    const r = await credit.evaluate(a => {
      const b = a.getBoundingClientRect();
      const pts = [];
      for (let x = b.left + 3; x < b.right; x += 10) pts.push([x, b.top + b.height / 2]);
      const covered = pts.filter(([x, y]) => { const e = document.elementFromPoint(x, y); return !(e && a.contains(e)); }).length;
      return { text: a.innerText, covered, inView: b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth, size: parseFloat(getComputedStyle(a).fontSize), alpha: getComputedStyle(a).color };
    });
    assert(/OpenStreetMap contributors/.test(r.text), `credit text at ${w}: ${r.text}`);
    assert(r.covered === 0 && r.inView, `credit covered or off-screen at ${w}×${h}: ${JSON.stringify(r)}`);
    assert(r.size >= 11, `credit too small at ${w}: ${r.size}px`);
    if (w === 375) await page.screenshot({ path: 'docs/ui-migration/visual-diff/legal/map-credit-375.png' });
  }
  assert((await page.locator('.leaflet-control-attribution').count()) === 0, 'the old covered Leaflet credit box is still drawn');
});

test('map sheet (F08): rows, coarse times, filters, a car opens its spot on the map, a hunt opens the hunt; empty; 320×640 and 430×932', async ({ page, errors }) => {
  await bootApp(page);
  await enableDevHunts(page); // A4: Hunts are off by default; these tests cover the Hunt screens
  await seedNearby(page, 8);
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="full"]');
  const sh = page.locator('[data-testid="nearby-sheet"]');
  // the hunted car is one row (the hunt) first; then nearest first
  assert((await sh.locator('[data-testid="nb-hunt"]').count()) === 1 && (await sh.locator('[data-testid="nb-row"]').count()) === 7, 'rows');
  assert(/Hunt open · [34]:\d\d left/.test(await sh.locator('[data-testid="nb-hunt"]').innerText()), 'hunt countdown');
  const subs = await sh.locator('[data-testid="nb-row"] .nb-sub').allInnerTexts();
  assert(subs.every(x => /^\d+\.\d km · (Under 1 h ago|\d+ h ago)$/.test(x)), `subs: ${subs}`);
  assert(!(await sh.innerText()).match(/min ago|Just now/i), 'minutes shown');
  await sleep(350); // the sheet slides to full: measure after it settles
  const r0 = await sh.locator('[data-testid="nb-row"]').first().boundingBox();
  assert(Math.round(r0.height) >= 68, `row height ${r0.height}`);
  // filters
  const chip = name => sh.locator(`.nb-chip:has-text("${name}")`);
  await chip('Hunts').click();
  assert((await sh.locator('[data-testid="nb-hunt"]').count()) === 1 && (await sh.locator('[data-testid="nb-row"]').count()) === 0, 'Hunts filter');
  await chip('Legendary+').click();
  const leg = await sh.locator('.nb-tier').allTextContents(); // innerText is empty for rows the browser skips (content-visibility)
  assert(leg.length === 2 && leg.every(x => /legendary|mythic/i.test(x)), `Legendary+: ${leg}`);
  await chip('All').click();
  // a car: the sheet makes way for its spot card on the map
  await sh.locator('[data-testid="nb-row"]').first().click();
  await page.waitForSelector('[data-testid="map-pin-sheet"] [data-testid="map-pin-open"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="nearby-sheet"]').count()) === 0, 'sheet still shown over the spot card');
  await page.keyboard.press('Escape'); // D54: the pin sheet closes like every sheet
  await page.waitForSelector('[data-testid="map-pin-sheet"]', { state: 'detached', timeout: 3000 });
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="peek"]', { timeout: 5000 });
  // a hunt opens the hunt
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]');
  await sh.locator('[data-testid="nb-hunt"]').click();
  assert((await page.evaluate(() => window.useApexStore.getState().activeHuntModal?.id)) === 'fixture-hunt', 'the hunt did not open');
  await page.evaluate(() => window.useApexStore.setState({ activeHuntModal: null }));
  // no cars: an honest line
  await seedNearby(page, 0, false);
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nb-empty"]', { timeout: 3000 });
  assert((await page.locator('[data-testid="nb-count"]').innerText()) === '0 within 3 km', 'empty count');
  // small and large phones: the snaps fit the Map area, the header stays visible at full
  for (const [w, h] of [[320, 640], [430, 932]]) {
    await page.setViewportSize({ width: w, height: h });
    await seedNearby(page, 8);
    const area = await areaBox(page);
    assert(Math.abs(area.bottom - (await sheetTop(page)) - 112) <= 2, `${w}×${h} peek`);
    await page.locator('[data-testid="nb-toggle"]').click();
    await page.locator('[data-testid="nb-toggle"]').click();
    await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="full"]');
    await sleep(350);
    const area2 = await areaBox(page); // the old Map page can scroll on small phones: measure at the same moment
    const top = await sheetTop(page);
    const sw = await page.evaluate(() => document.querySelector('[data-testid="nearby-sheet"]').getBoundingClientRect().width);
    assert(Math.abs(top - (area2.top + 164)) <= 3 && Math.round(sw) === w, `${w}×${h} full: top ${top}, width ${sw}`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}×${h} scrolls sideways`);
  }
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

test('map sheet follow-ups (owner 2026-11-20): an empty list rests at peek; a searched city drives the count and distances; sharing switch labels (A2)', async ({ page, errors }) => {
  await bootApp(page);
  await seedNearby(page, 8, false);
  // the sharing switch (A2, now enforced by the server): Approx. / Hidden, the real behaviour, no Exact
  const approx = page.locator('[data-testid="loc-approx"]');
  assert((await approx.innerText()) === 'Approx.' && (await approx.getAttribute('aria-label')).startsWith('Approx. · ~1.5 km area, after 5 min.'), `Approx. label: ${await approx.getAttribute('aria-label')}`);
  assert((await page.locator('[data-testid="loc-exact"]').count()) === 0 && (await page.locator('[data-testid="loc-hidden"]').count()) === 1, 'choices');
  assert((await page.locator('[data-testid="loc-caption"]').innerText()) === '~1.5 km area, after 5 min', 'caption');
  // empty while expanded → back to peek
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]');
  await page.evaluate(() => window.useApexStore.setState({ garage: [], feedPosts: [] }));
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="peek"]', { timeout: 3000 });
  // a searched city far away: distances and the count are around it, and the count names it
  await seedNearby(page, 8, false);
  assert((await page.locator('[data-testid="nb-count"]').innerText()) === '8 within 3 km', 'count around you');
  assert((await page.locator('[data-testid="map-place"]').innerText()) === 'London', 'the Map header names your city');
  await page.locator('[data-testid="map-search"]').click(); // D54: city search top right
  await page.locator('div.cursor-pointer:has-text("Tokyo")').first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="nb-count"]')?.textContent === '0 within 3 km of Tokyo', null, { timeout: 8000 });
  await page.locator('[data-testid="nb-toggle"]').click();
  await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]');
  const sub = await page.locator('[data-testid="nb-row"] .nb-sub').first().textContent();
  const km = parseFloat(sub);
  assert(km > 5000, `distance not from Tokyo: ${sub}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

// A2 / B-8 (DECISIONS D22): the sharing setting is read from the server on start and every sign-in, saved through
// the RPC (a failure reverts and says so), an old screen's change is saved too, a guest's stays on the phone; your own
// cards are drawn at their recorded position (spot_locations), Hidden ones included. REST answered by local stubs.
test('location sharing (A2, B-8): read from the server, saved through the RPC, failure reverts; own spots at their recorded position', async ({ page, errors }) => {
  await bootApp(page);
  let failRpc = true;
  const calls = await stubRest(page, c => {
    // own row through get_my_profile(): location_sharing is not a public profiles column (allow-list, 2026-12-08)
    if (c.table === 'rpc/get_my_profile' && c.query.includes('select=location_sharing')) return { body: [{ location_sharing: 'hidden' }] };
    if (c.table === 'spot_locations') return { body: [{ card_id: 'fixture-own-1', lat: AT.latitude + 0.001, lng: AT.longitude + 0.001 }] };
    if (c.table === 'rpc/set_location_sharing') return failRpc ? { status: 500, body: { message: 'FIXTURE failure' } } : { status: 200, body: JSON.parse(c.body).p_mode };
  });
  await page.evaluate(([at, me]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    const base = s.garage[0] || {};
    // your own card: this phone's copy is 0.1° (about 11 km) away, the recorded position is about 130 m away;
    // marked Hidden (others never see it, you do)
    const own = { ...base, id: 'fixture-own-1', make: 'Fixture', model: 'Own', rarity: 'epic', imageUrl: '', latApprox: at.latitude + 0.1, lngApprox: at.longitude + 0.1, isPublic: false, privacyLevel: 'no_hunt_private', createdAt: new Date().toISOString(), city: 'London' };
    // someone else's Hidden card in the feed: never on your map
    const theirs = { ...own, id: 'fixture-theirs-1', model: 'Theirs', latApprox: at.latitude + 0.001, lngApprox: at.longitude + 0.001 };
    const post = { id: 'fixture-post-x', user: { id: 'someone', username: 'other', avatarUrl: '', level: 1 }, card: theirs, caption: '', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString(), comments: [] };
    // a different account first, then yours: the account change makes both syncs read the server (stubbed now)
    window.useApexStore.setState({ user: { ...s.user, id: 'fixture-guest', latitude: at.latitude, longitude: at.longitude, city: 'London' }, garage: [own], feedPosts: [post], activeHunts: [] });
    window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, id: me } });
    s.setActiveTab('map');
  }, [AT, ME]);
  // 1. the server's value is shown, mirrored into the old store field and kept on the phone
  await page.waitForFunction(() => document.querySelector('[data-testid="loc-hidden"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 8000 });
  assert(calls.some(c => c.table === 'rpc/get_my_profile' && c.query.includes('select=location_sharing')), 'the setting was not read from the server (get_my_profile)');
  assert(!calls.some(c => c.table === 'profiles' && c.query.includes('location_sharing')), 'location_sharing read straight from profiles (refused by the allow-list)');
  assert((await page.locator('[data-testid="loc-caption"]').innerText()) === 'never shown to others', 'Hidden caption');
  assert((await page.evaluate(() => window.useApexStore.getState().locationDisplayMode)) === 'hidden', 'store field not mirrored');
  assert((await page.evaluate(me => localStorage.getItem(`apex.locationSharing.${me}`), ME)) === 'hidden', 'phone copy');
  // 2. own spots: at the recorded position (≈130 m, so within 3 km), Hidden included; the other user's Hidden card is not shown
  await page.waitForFunction(() => document.querySelector('[data-testid="nb-count"]')?.textContent === '1 within 3 km', null, { timeout: 8000 });
  assert(calls.some(c => c.table === 'spot_locations' && c.query.includes(`user_id=eq.${ME}`)), 'own positions not read');
  // 3. a failed save reverts and says so
  await page.locator('[data-testid="loc-approx"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="loc-caption"]')?.textContent?.startsWith('Could not save'), null, { timeout: 5000 });
  assert((await page.locator('[data-testid="loc-hidden"]').getAttribute('aria-pressed')) === 'true', 'a failed save did not revert');
  assert((await page.locator('[data-testid="loc-caption"]').getAttribute('role')) === 'alert', 'the failure is not announced');
  // 4. a working save
  failRpc = false;
  await page.locator('[data-testid="loc-approx"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="loc-caption"]')?.textContent === '~1.5 km area, after 5 min', null, { timeout: 5000 });
  const rpcs = () => calls.filter(c => c.table === 'rpc/set_location_sharing').map(c => JSON.parse(c.body).p_mode);
  assert(rpcs().join() === 'approx,approx', `rpc calls: ${rpcs()}`);
  assert((await page.evaluate(me => localStorage.getItem(`apex.locationSharing.${me}`), ME)) === 'approx', 'phone copy after save');
  // 5. an old screen's change (the store setter) is saved too
  await page.evaluate(() => window.useApexStore.getState().setLocationDisplayMode('hidden'));
  await page.waitForFunction(() => document.querySelector('[data-testid="loc-hidden"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  for (let i = 0; i < 20 && rpcs().length < 3; i++) await sleep(100);
  assert(rpcs().join() === 'approx,approx,hidden', `rpc calls after the old screen: ${rpcs()}`);
  // 6. a guest: the phone only, no server call
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, id: 'fixture-guest' } }));
  await page.waitForFunction(() => document.querySelector('[data-testid="loc-approx"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }); // a guest starts at the default
  await page.locator('[data-testid="loc-hidden"]').click();
  await sleep(300);
  assert(rpcs().length === 3, 'a guest change called the server');
  assert((await page.evaluate(() => localStorage.getItem('apex.locationSharing.guest'))) === 'hidden', 'guest phone copy');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

// Part C core (DECISIONS D28): Apex Pro paywall behind VITE_MONETIZATION_ENABLED, with the mock offering (web build: RevenueCat is
// never loaded, buying is refused). Pro status read from the server's own entitlement row (REST stubbed).
test('monetisation OFF & ON: OFF hides all purchase/coin/skin UI while preserving entitlements & restore; ON enables Part C paywall', async ({ page, errors }) => {
  await page.addInitScript(() => {
    localStorage.setItem('apex.proBilling', '1');
    localStorage.setItem('apex.monetization', '1');
  });
  await bootApp(page);
  const monetizationOn = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  let entitlement = [];
  const calls = await stubRest(page, c => {
    if (c.table === 'apex_entitlements') return { body: entitlement };
    if (c.table === 'rpc/attach_referral') {
      const code = JSON.parse(c.body).p_code;
      return { status: 200, body: code === 'speedhk' ? { status: 'attached', handle: '@SpeedHK' } : { status: 'not_found' } };
    }
  });
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    const card = { cardNumber: '#APX-777', rarity: 'rare', rarityScore: 70, horsepower: 400, topSpeedKmH: 280, zeroToHundredSec: 4.1, xpEarned: 100, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-28T10:00:00Z', originCountry: 'Italy', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '', id: 'mon-test-card', make: 'Ferrari', model: 'Roma' };
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    s.setState({ user: { ...s.getState().user, id: me, freeScansUsedToday: 10, freeScansResetDate: today }, garage: [card] });
  }, ME);

  const checkScanLimitPaywall = async () => {
    await page.evaluate(async () => {
      const { mountScanLimitPaywall } = await import('/src/dev/ui/mountScanLimitPaywall.tsx');
      window.__closeScanLimit = mountScanLimitPaywall();
    });
    const root = page.locator('[data-testid="dev-scan-limit-root"]');
    await root.waitFor({ timeout: 5000 });
    const text = await root.innerText();
    const hasProBtn = (await root.locator('[data-testid="scan-cap-pro"]').count()) > 0;
    await page.evaluate(() => window.__closeScanLimit?.());
    await root.waitFor({ state: 'detached', timeout: 5000 });
    return { text, hasProBtn };
  };

  if (!monetizationOn) {
    // Hard build-time OFF (VITE_MONETIZATION_ENABLED=false): stale or localStorage flags cannot turn monetisation on.
    assert((await page.evaluate(() => import('/src/features/pro/billing.ts').then(m => m.isProBillingEnabled()))) === false, 'isProBillingEnabled bypassed VITE_MONETIZATION_ENABLED=false');
    assert((await page.locator('[data-testid="today-pro"]').count()) === 0, 'Home Pro entry shown when OFF');
    assert((await page.evaluate(() => window.useApexStore.getState().canStartFreeScan())) === false, '10 daily free scan limit broken for free user when OFF');
    const slOff = await checkScanLimitPaywall();
    assert(/10 free scans/i.test(slOff.text) && !slOff.hasProBtn, `ScanLimitPaywall showed Pro CTA when OFF: ${JSON.stringify(slOff)}`);
    // TimedQuestConfirmModal: coins hidden when OFF
    await page.locator('article').first().click();
    await page.waitForSelector('text=Completion Reward', { timeout: 5000 });
    assert((await page.locator('text=/\\+\\d+ Coins/i').count()) === 0, 'TimedQuestConfirmModal showed coins when OFF');
    await page.click('button:has-text("Cancel")');
    // Card Detail: Change Card Skin hidden when OFF
    await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); });
    await page.waitForSelector('button:has-text("Overview")', { timeout: 5000 });
    await page.click('button:has-text("History")');
    assert((await page.locator('button:has-text("Change Card Skin")').count()) === 0, 'Change Card Skin shown when OFF');
    await page.locator('[data-testid="card-close"]').click();
    // level-up (D55: the new UI shows it as a line in the rank moment, not the old LevelUpModal): no coins when OFF
    await page.evaluate(() => window.useApexStore.setState({ levelUpLevel: 5 }));
    await page.waitForSelector('[data-testid="rank-moment"]', { timeout: 5000 });
    assert((await page.locator('[data-testid="rank-moment"]').innerText()).includes('Level 5 reached'), 'level line missing');
    assert((await page.locator('text=LEVEL UP!').count()) === 0, 'the old LevelUpModal showed in the new UI');
    assert((await page.locator('text=/Coin/i').count()) === 0, 'a coin reward shown when OFF');
    await page.locator('[data-testid="rank-moment"]').click();
    await page.waitForSelector('[data-testid="rank-moment"]', { state: 'detached', timeout: 3000 });
    // Existing Pro subscriber: entitlement preserved (isPremium=true, scan limit lifted, active status + Manage + Restore in Settings, NO purchase UI)
    entitlement = [{ is_pro: true, pro_expires_at: '2099-01-31T00:00:00Z' }];
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === true, null, { timeout: 5000 });
    assert((await page.evaluate(() => window.useApexStore.getState().canStartFreeScan())) === true, 'existing Pro subscriber blocked at 10 scans when OFF');
    await openSettingsUi(page);
    await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
    assert((await page.locator('[data-testid="settings-pro-active"]').innerText()).trim() === 'Active', 'active Pro status missing in Settings when OFF');
    assert((await page.locator('[data-testid="settings-manage-subscription"]').getAttribute('href')) === 'https://play.google.com/store/account/subscriptions?package=org.juliankaiser.apex', 'Manage subscription link missing when OFF');
    assert((await page.locator('[data-testid="settings-restore-purchases"]').count()) === 1, 'Restore purchases missing in Settings when OFF');
    for (const forbidden of ['[data-testid="settings-coins"]', '[data-testid="settings-membership"]', '[data-testid="settings-pro"]'])
      assert((await page.locator(forbidden).count()) === 0, `purchase UI ${forbidden} shown when OFF`);
    // Restore purchases invokes safe non-purchase flow
    await page.click('[data-testid="settings-restore-purchases"]');
    await page.waitForFunction(() => /available in this build/i.test(document.body.innerText), null, { timeout: 5000 });
    // Expired row clears isPremium and hides settings-pro-active while keeping restore
    entitlement = [{ is_pro: true, pro_expires_at: '2020-01-01T00:00:00Z' }];
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === false, null, { timeout: 5000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="settings-pro-active"]'), null, { timeout: 5000 });
    assert((await page.locator('[data-testid="settings-restore-purchases"]').count()) === 1, 'Restore purchases disappeared for non-Pro');
    assert((await page.evaluate(() => import('/src/features/pro/billing.ts').then(m => m.purchase({ id: '$rc_monthly', kind: 'monthly', priceString: '£3.99', price: 3.99, currency: 'GBP', trial: null })))).kind === 'failed', 'purchase() allowed while OFF');
    assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
    return;
  }

  // ON configuration: Home entry (D34), ScanLimitPaywall Pro CTA, Card Skin button, Settings rows, and full Part C paywall
  const slOn = await checkScanLimitPaywall();
  assert(slOn.hasProBtn && /GET APEX PRO/i.test(slOn.text), `ScanLimitPaywall missing Pro CTA when ON: ${JSON.stringify(slOn)}`);
  await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); });
  await page.waitForSelector('button:has-text("History")', { timeout: 5000 });
  await page.click('button:has-text("History")');
  assert((await page.locator('button:has-text("Change Card Skin")').count()) === 1, 'Change Card Skin missing when ON');
  await page.locator('[data-testid="card-close"]').click();

  const homePro = page.locator('[data-testid="today-pro"]');
  await homePro.waitFor({ timeout: 8000 });
  assert(/Apex Pro/i.test(await homePro.innerText()), `home entry: ${await homePro.innerText()}`);
  await homePro.click();
  await page.locator('[data-testid="pro-paywall"] [data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/pro/home-entry-paywall.png' });
  await page.keyboard.press('Escape');
  await page.locator('[data-testid="pro-paywall"]').waitFor({ state: 'detached', timeout: 5000 });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/pro/home-entry.png' });
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  assert((await page.locator('[data-testid="settings-membership"]').count()) === 0, 'old membership row shown with billing on');
  const row = page.locator('[data-testid="settings-pro"]');
  assert(/Apex Pro/.test(await row.innerText()) && /Free/.test(await row.innerText()), `pro row: ${await row.innerText()}`);
  // 1. free user, mock offering
  await row.click();
  const pw = page.locator('[data-testid="pro-paywall"]');
  await pw.locator('[data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  assert(calls.some(c => c.table === 'apex_entitlements' && c.query.includes(`user_id=eq.${ME}`) && c.query.includes('is_pro')), 'entitlement not read from the server');
  const text = await pw.innerText();
  assert(/30 scans a day/i.test(text) && /Free: 10 a day/.test(text), `benefits: ${text}`);
  assert(!/xp boost|rarity boost|more xp/i.test(text) && /never buys XP/.test(text), 'Pro must not sell winning');
  const opts = pw.locator('[role="radio"]');
  assert((await opts.count()) === 2, 'two plans');
  assert((await opts.nth(0).getAttribute('data-testid')) === 'pw-opt-annual' && (await opts.nth(0).getAttribute('aria-checked')) === 'true', 'annual first and selected');
  assert((await pw.locator('[data-testid="pw-best"]').innerText()) === 'Best value · save 37%', `best value: ${await pw.locator('[data-testid="pw-best"]').innerText()}`);
  assert((await pw.locator('[data-testid="pw-buy"]').innerText()).trim().toLowerCase() === 'start free trial', 'trial button');
  fs.mkdirSync('docs/ui-migration/visual-diff/pro', { recursive: true });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/pro/paywall-free.png' });
  assert(/7-day free trial, then Test £29.99 \/ year/.test(await pw.locator('[data-testid="pw-renews"]').innerText()), 'trial line');
  await pw.locator('[data-testid="pw-opt-monthly"]').click();
  assert((await pw.locator('[data-testid="pw-buy"]').innerText()).trim().toLowerCase() === 'continue', 'monthly button');
  assert((await pw.locator('[data-testid="pw-renews"]').innerText()) === 'Renews automatically. Cancel anytime in Google Play.', 'renew text');
  // 2. no mock purchases: buying and restoring are refused, the sheet stays open, nothing is granted
  await pw.locator('[data-testid="pw-buy"]').click();
  await pw.locator('[data-testid="pw-error"]').waitFor({ timeout: 5000 });
  assert((await pw.locator('[data-testid="pw-error"]').innerText()) === 'Purchases aren’t available in this build.', 'mock purchase not refused');
  await pw.locator('[data-testid="pw-restore"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="pw-error"]')?.textContent?.includes('available in this build'), null, { timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().user.isPremium)) === false, 'isPremium set (it adds XP in the store)');
  assert((await pw.locator('[data-testid="pw-manage"]').getAttribute('href')) === 'https://play.google.com/store/account/subscriptions?package=org.juliankaiser.apex', 'manage link');
  assert((await pw.locator('a:has-text("Terms")').getAttribute('href')).endsWith('/terms.html') && (await pw.locator('a:has-text("Privacy")').getAttribute('href')).endsWith('/privacy.html'), 'legal links');
  // Creator Code (C5): the server answers; the app sends the trimmed text, nothing else
  await pw.locator('[data-testid="pw-code-toggle"]').click();
  await pw.locator('[data-testid="pw-code-input"]').fill('  nosuch ');
  await pw.locator('[data-testid="pw-code-apply"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="pw-code-msg"]')?.textContent === 'Code not found.', null, { timeout: 5000 });
  await pw.locator('[data-testid="pw-code-input"]').fill('speedhk');
  await pw.locator('[data-testid="pw-code-apply"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="pw-code-msg"]')?.textContent === 'Code applied: @SpeedHK.', null, { timeout: 5000 });
  const codeCalls = calls.filter(c => c.table === 'rpc/attach_referral').map(c => JSON.parse(c.body));
  assert(codeCalls.length === 2 && codeCalls[0].p_code === 'nosuch' && codeCalls[0].p_raw_referrer === null && codeCalls[1].p_code === 'speedhk', `attach calls: ${JSON.stringify(codeCalls)}`);
  assert(await pw.locator('[data-testid="pw-code-input"]').isDisabled(), 'input still editable after a code was applied');
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/pro/paywall-code.png' });
  await page.keyboard.press('Escape');
  await pw.waitFor({ state: 'detached', timeout: 5000 });
  // 3. server says Pro: the sheet shows it, the row says Active
  entitlement = [{ is_pro: true, pro_expires_at: '2099-01-31T00:00:00Z' }];
  await row.click();
  await pw.locator('[data-testid="pw-active"]').waitFor({ timeout: 8000 });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/pro/paywall-pro.png' });
  assert(/You have Apex Pro/i.test(await pw.innerText()) && /Active until/.test(await pw.locator('[data-testid="pw-active"]').innerText()), 'active state');
  assert((await pw.locator('[data-testid="pw-buy"]').count()) === 0, 'a Pro user is offered a purchase');
  assert(/Active/.test(await row.innerText()), `row after Pro: ${await row.innerText()}`);
  // window 3 (D31): server Pro sets isPremium (phone gate off; no XP bonus any more); a hand-set false is put back
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === true, null, { timeout: 5000 });
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, isPremium: false } }));
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === true, null, { timeout: 3000 });
  assert((await page.locator('[data-testid="today-pro"]').count()) === 0, 'Home still offers Pro to a Pro user');
  await page.keyboard.press('Escape');
  await pw.waitFor({ state: 'detached', timeout: 5000 });
  // 4. an expired row is not Pro
  entitlement = [{ is_pro: true, pro_expires_at: '2020-01-01T00:00:00Z' }];
  await row.click();
  await pw.locator('[data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  assert((await pw.locator('[data-testid="pw-active"]').count()) === 0, 'expired Pro shown as active');
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === false, null, { timeout: 5000 });
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, isPremium: true } }));
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === false, null, { timeout: 3000 }); // hand-set true is cleared
  await page.keyboard.press('Escape');
  await pw.waitFor({ state: 'detached', timeout: 5000 });
  // 5. switching to a guest clears Pro
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, id: 'fixture-guest' } }));
  await page.waitForFunction(() => /Free/.test(document.querySelector('[data-testid="settings-pro"]')?.textContent || ''), null, { timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().user.isPremium)) === false, 'a guest kept isPremium');
  // 6. a guest is asked to sign in, no plans loaded
  await row.click();
  await pw.locator('[data-testid="pw-guest"]').waitFor({ timeout: 5000 });
  assert((await pw.locator('[role="radio"]').count()) === 0, 'a guest sees plans');
  await page.keyboard.press('Escape');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D43: the Feed is fetched when the tab opens, not only at the end of sign-in.
test('feed (D43): opening the Feed tab loads the posts from the server', async ({ page, errors }) => {
  await bootApp(page);
  const POST = '00000000-0000-4000-8000-0000000000e9';
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.method === 'GET') return { body: [{ id: POST, caption: 'SERVER POST', likes_count: 0, comments_count: 0, created_at: new Date().toISOString(), media_type: 'image', media_url: '/__fixture__/p.jpg', thumbnail_url: null, profiles: { id: '00000000-0000-4000-8000-0000000000bb', username: 'apex_rival', avatar_url: '/__fixture__/a.jpg', level: 2 }, garage: null }] };
  });
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me }, feedPosts: [], activeTab: 'home' });
  }, ME);
  await sleep(2000); // the start-up load has happened; empty it again to prove the tab load
  await page.evaluate(() => window.useApexStore.setState({ feedPosts: [] }));
  const before = calls.filter(c => c.table === 'posts' && c.method === 'GET').length;
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await sleep(21000); // past the 20 s gap
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home')); // D54: the feed is on Home
  await page.waitForFunction(id => window.useApexStore.getState().feedPosts.some(p => p.id === id), POST, { timeout: 8000 });
  assert(calls.filter(c => c.table === 'posts' && c.method === 'GET').length > before, 'opening the Feed did not fetch posts');
  await page.locator('text=apex_rival').first().waitFor({ timeout: 5000 });
  assert((await page.locator('text=Nothing here yet').count()) === 0, 'still the empty state');
  // the caption the store drops is filled in from the server
  await page.waitForFunction(id => window.useApexStore.getState().feedPosts.find(p => p.id === id)?.caption === 'SERVER POST', POST, { timeout: 8000 })
    .catch(async () => { throw new Error(`caption not filled; caption queries: ${JSON.stringify(calls.filter(c => c.table === 'posts' && c.query.includes('caption') && !c.query.includes('likes_count')).map(c => c.query))}`); });
  await page.locator('text=SERVER POST').first().waitFor({ timeout: 5000 });
  assert(errors.filter(e => !/Failed to load resource|p\.jpg|a\.jpg/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D63: the server refuses the store's unnamed `profiles ( … )` (PGRST201, two links since post_likes); the feed still
// loads its first page through the paging query, which names the author link.
test('feed (D63): the store\'s feed query is refused (two posts-profiles links); Home still shows the posts', async ({ page, errors }) => {
  await bootApp(page);
  const POST = '00000000-0000-4000-8000-0000000000e8';
  const row = { id: POST, caption: 'NAMED LINK POST', likes_count: 0, comments_count: 0, created_at: new Date().toISOString(), media_type: 'image', media_url: '/__fixture__/p.jpg', thumbnail_url: null, profiles: { id: '00000000-0000-4000-8000-0000000000bb', username: 'apex_rival', avatar_url: '/__fixture__/a.jpg', level: 2 }, garage: null };
  const calls = await stubRest(page, c => {
    if (c.table !== 'posts' || c.method !== 'GET') return undefined;
    if (c.query.includes('profiles(')) return { status: 300, body: { code: 'PGRST201', message: "Could not embed because more than one relationship was found for 'posts' and 'profiles'", details: [], hint: null } };
    return { body: [row] };
  });
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me }, feedPosts: [], activeTab: 'map' });
  }, ME);
  await settleFeed(page);
  await page.evaluate(() => window.useApexStore.setState({ feedPosts: [] }));
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
  await page.waitForFunction(id => window.useApexStore.getState().feedPosts.some(p => p.id === id), POST, { timeout: 10000 })
    .catch(async () => { throw new Error(`no post; posts calls: ${JSON.stringify(calls.filter(c => c.table === 'posts').map(c => c.query.slice(0, 120)))}`); });
  await page.locator('text=NAMED LINK POST').first().waitFor({ timeout: 5000 });
  const posts = calls.filter(c => c.table === 'posts' && c.method === 'GET');
  assert(posts.some(c => c.query.includes('profiles(')), 'the store query was not tried (the test does not show the bug)');
  assert(posts.some(c => c.query.includes('profiles!posts_user_id_fkey(') && !c.query.includes('created_at=lt')), 'no first page with the named link');
  assert((await page.locator('text=Nothing here yet').count()) === 0, 'still the empty state');
  assert(errors.filter(e => !/Failed to load resource|p\.jpg|a\.jpg|Error fetching feed posts/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D41: a like is saved on the server and comes back after a restart; a refused save undoes the heart.
test('likes (D41): saved, read back after a feed reload, unlike deletes, a refused save reverts', async ({ page, errors }) => {
  await bootApp(page);
  const POST = '00000000-0000-4000-8000-0000000000e1';
  let stored = false;
  let failWrites = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'post_likes' && c.method === 'POST') { if (failWrites) return { status: 500, body: { message: 'FIXTURE' } }; stored = true; return { status: 201, body: null }; }
    if (c.table === 'post_likes' && c.method === 'DELETE') { stored = false; return { status: 204, body: null }; }
    if (c.table === 'post_likes' && c.method === 'GET') return { body: stored ? [{ post_id: POST }] : [] };
  });
  const setFeed = () => page.evaluate(([me, id]) => {
    const post = { id, user: { id: '00000000-0000-4000-8000-0000000000bb', username: 'apex_rival', avatarUrl: '/__fixture__/a.jpg', level: 3 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'LIKE ME', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString(), comments: [] };
    window.useApexStore.setState({ feedPosts: [post] }); // what the store does on every feed load: isLiked false
  }, [ME, POST]);
  // the feed is seeded BEFORE the tab opens: an empty Feed tab loads from the server (D43) and would replace it
  await setFeed();
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me } });
    s.setActiveTab('social');
  }, ME);
  await page.locator('[data-testid="feed-post"] .ui-like-btn').first().waitFor({ timeout: 10000 });
  const liked = () => page.evaluate(() => window.useApexStore.getState().feedPosts[0]?.isLiked);
  await page.evaluate(() => {
    // tap the heart through the same path the button uses
    const btn = document.querySelector("[data-testid=feed-post] .ui-like-btn");
    btn?.click();
  });
  for (let i = 0; i < 30 && !stored; i++) await sleep(100);
  const ins = calls.find(c => c.table === 'post_likes' && c.method === 'POST');
  assert(ins && JSON.parse(ins.body).post_id === POST && JSON.parse(ins.body).user_id === ME, `like not saved: ${ins?.body}`);
  // "restart": the feed reloads with isLiked false; the like is read back from the server
  await setFeed();
  await page.waitForFunction(() => window.useApexStore.getState().feedPosts[0]?.isLiked === true, null, { timeout: 5000 });
  // unlike deletes it
  await page.evaluate(() => document.querySelector("[data-testid=feed-post] .ui-like-btn")?.click());
  for (let i = 0; i < 30 && stored; i++) await sleep(100);
  assert(!stored && calls.some(c => c.table === 'post_likes' && c.method === 'DELETE' && c.query.includes(`post_id=eq.${POST}`) && c.query.includes(`user_id=eq.${ME}`)), 'unlike not deleted');
  // a refused save reverts the heart
  failWrites = true;
  await page.evaluate(() => document.querySelector("[data-testid=feed-post] .ui-like-btn")?.click());
  await sleep(800);
  assert((await liked()) === false, 'a refused like stayed on screen');
  assert(errors.filter(e => !/Failed to load resource|p\.jpg|a\.jpg|FIXTURE|500/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Legal sprint A2: a report is "received" only after the server saved it; block is saved on the server; guests refused.
test('moderation (A2): report shows success only after the server saved it; block persists; guest refused', async ({ page, errors }) => {
  await bootApp(page);
  const POST = '00000000-0000-4000-8000-0000000000c7';
  let reportMode = 'fail';
  let blocks = [];
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/submit_report') return reportMode === 'fail' ? { status: 500, body: { message: 'FIXTURE outage' } } : { body: { ok: true, id: '00000000-0000-4000-8000-0000000000f1', hidden: false } };
    if (c.table === 'rpc/block_user') { blocks = [{ user_id: THEM, username: 'apex_rival', avatar_url: null, blocked_at: new Date().toISOString() }]; return { body: { ok: true } }; }
    if (c.table === 'rpc/unblock_user') { blocks = []; return { body: { ok: true } }; }
    if (c.table === 'rpc/get_my_blocks') return { body: blocks };
  });
  const seed = () => page.evaluate(([me, them, id]) => {
    const post = { id, user: { id: them, username: 'apex_rival', avatarUrl: '/__fixture__/a.jpg', level: 3 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'REPORT ME', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString(), comments: [] };
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me, blockedUsers: [] }, feedPosts: [post] });
    s.setActiveTab('social');
  }, [ME, THEM, POST]);
  await seed();
  const flag = page.locator('[data-testid="feed-report"]').first();
  await flag.click();
  await page.locator('button:has-text("Report post")').click();
  await page.selectOption('[data-testid="mod-reason"]', 'privacy_plate_or_face');
  await page.fill('[data-testid="mod-details"]', 'plate readable');
  // 1. the server fails: an honest error, no "received"
  await page.click('[data-testid="mod-submit"]');
  await page.waitForSelector('[data-testid="mod-error"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="mod-success"]').count()) === 0, 'success shown although the server failed');
  assert((await page.locator('[data-testid="mod-submit"]').innerText()) === 'Try again', 'no retry after a failure');
  // 2. the server saves it: now "received"
  reportMode = 'ok';
  await page.click('[data-testid="mod-submit"]');
  await page.waitForSelector('[data-testid="mod-success"]', { timeout: 5000 });
  assert(/Report received/.test(await page.locator('[data-testid="mod-success"]').innerText()), 'success text');
  const sent = JSON.parse(calls.filter(c => c.table === 'rpc/submit_report').pop().body);
  assert(sent.p_target_type === 'post' && sent.p_target_id === POST && sent.p_reason_code === 'privacy_plate_or_face' && sent.p_details === 'plate readable', `report body: ${JSON.stringify(sent)}`);
  assert((await page.evaluate(() => localStorage.getItem('apex_moderation_reports'))) === null, 'still writes the phone-only report log');
  await page.waitForSelector('[data-testid="mod-success"]', { state: 'detached', timeout: 5000 });
  // 3. block: saved on the server, then hidden here; the Settings list shows the name; unblock goes to the server
  await flag.click();
  await page.locator('button:has-text("Block @apex_rival")').click();
  await page.click('[data-testid="mod-block-confirm"]');
  await page.waitForSelector('[data-testid="mod-success"]', { timeout: 5000 });
  assert(calls.some(c => c.table === 'rpc/block_user' && JSON.parse(c.body).p_user === THEM), 'block not sent to the server');
  await page.waitForSelector('[data-testid="mod-success"]', { state: 'detached', timeout: 5000 });
  assert(await page.evaluate(them => window.useApexStore.getState().user.blockedUsers.includes(them) && window.useApexStore.getState().feedPosts.length === 0, THEM), 'block not applied on the phone');
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  await page.click('button:has-text("Blocked users")');
  await page.waitForSelector('text=@apex_rival', { timeout: 5000 });
  await page.click('[data-testid="settings-unblock"]');
  for (let i = 0; i < 30 && !calls.some(c => c.table === 'rpc/unblock_user'); i++) await sleep(100);
  assert(calls.some(c => c.table === 'rpc/unblock_user' && JSON.parse(c.body).p_user === THEM), 'unblock not sent to the server');
  await page.waitForFunction(them => !window.useApexStore.getState().user.blockedUsers.includes(them), THEM, { timeout: 5000 })
    .catch(() => { throw new Error('unblock not applied on the phone'); });
  for (let i = 0; i < 5 && (await page.locator('[data-testid="new-settings"], .ui-scrim').count()); i++) { await page.keyboard.press('Escape'); await sleep(300); }
  await page.waitForSelector('[data-testid="new-settings"]', { state: 'detached', timeout: 5000 });
  // 4. a guest cannot report: an honest line, nothing sent
  const before = calls.filter(c => c.table === 'rpc/submit_report').length;
  await page.evaluate(([them, id]) => {
    const s = window.useApexStore.getState();
    const post = { id, user: { id: them, username: 'apex_rival', avatarUrl: '/__fixture__/a.jpg', level: 3 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'REPORT ME', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString(), comments: [] };
    window.useApexStore.setState({ user: { ...s.user, id: 'fixture-user' }, feedPosts: [post] });
    s.setActiveTab('social');
  }, [THEM, POST]);
  await page.locator('[data-testid="feed-report"]').first().click();
  await page.locator('button:has-text("Report post")').click();
  await page.click('[data-testid="mod-submit"]');
  await page.waitForSelector('[data-testid="mod-error"]', { timeout: 5000 });
  assert(/Sign in to report/.test(await page.locator('[data-testid="mod-error"]').innerText()), 'guest message');
  assert(calls.filter(c => c.table === 'rpc/submit_report').length === before, 'a guest report was sent');
  assert(errors.filter(e => !/Failed to load resource|p\.jpg|a\.jpg|FIXTURE|500/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Legal sprint A3: the moderation queue is only for admins; actions go to admin_act; restricted people are told.
test('moderation queue (A3): admin only; hide / suspend go to the server; suspension banner; warning acknowledged', async ({ page, errors }) => {
  await bootApp(page);
  let admin = false;
  let restriction = [];
  const REP = '00000000-0000-4000-8000-0000000000e9';
  let queue = [{ report_id: REP, created_at: new Date().toISOString(), status: 'open', target_type: 'post', target_id: '00000000-0000-4000-8000-0000000000d9', reason_code: 'child_safety', details: 'FIXTURE details', reporter_name: 'alice', target_user_id: THEM, target_username: 'apex_rival', reports_on_target: 2, preview: 'FIXTURE caption', media_url: null, hidden: true, restriction: null }];
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/apex_is_admin') return { status: 200, body: admin };
    if (c.table === 'rpc/admin_list_reports') return { status: 200, body: queue };
    if (c.table === 'rpc/admin_act') { queue = []; return { status: 200, body: { ok: true } }; }
    if (c.table === 'rpc/get_my_restrictions') return { status: 200, body: restriction };
    if (c.table === 'rpc/ack_my_warning') return { status: 204, body: null };
  });
  page.on('dialog', d => d.accept());
  const signIn = id => page.evaluate(([me]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me } });
  }, [id]);
  const openSettings = async () => {
    await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
    await openSettingsUi(page);
    await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  };
  const closeSettings = async () => {
    for (let i = 0; i < 5 && (await page.locator('[data-testid="new-settings"]').count()); i++) { await page.keyboard.press('Escape'); await sleep(300); }
  };
  // not an admin: no queue row
  await signIn(ME);
  await openSettings();
  await sleep(800);
  assert((await page.locator('[data-testid="settings-moderation"]').count()) === 0, 'queue shown to a non-admin');
  await closeSettings();
  // admin (a different account id, so the check runs again)
  admin = true;
  await signIn('00000000-0000-4000-8000-0000000000ad');
  await openSettings();
  await page.locator('[data-testid="settings-moderation"]').click({ timeout: 8000 });
  await page.waitForSelector('[data-testid="mod-queue"][data-status="ready"]', { timeout: 8000 });
  const item = page.locator('[data-testid="mq-item"]').first();
  assert(/Child safety concern/.test(await item.innerText()) && /FIXTURE caption/.test(await item.innerText()) && /2 reporters/.test(await item.innerText()), `queue item: ${await item.innerText()}`);
  await item.locator('[data-testid="mq-suspend"]').click();
  for (let i = 0; i < 30 && !calls.some(c => c.table === 'rpc/admin_act'); i++) await sleep(100);
  const sent = JSON.parse(calls.find(c => c.table === 'rpc/admin_act').body);
  assert(sent.p_report_id === REP && sent.p_action === 'suspend' && sent.p_days === 7, `admin_act body: ${JSON.stringify(sent)}`);
  await page.waitForSelector('[data-testid="mq-item"]', { state: 'detached', timeout: 5000 });
  await closeSettings();
  // a suspended person sees the banner
  restriction = [{ kind: 'suspend', until: new Date(Date.now() + 5 * 864e5).toISOString(), reason: 'FIXTURE', acknowledged: false }];
  await signIn('00000000-0000-4000-8000-0000000000ac');
  await page.waitForSelector('[data-testid="restriction-banner"]', { timeout: 5000 });
  assert(/suspended until/.test(await page.locator('[data-testid="restriction-banner"]').innerText()), 'banner text');
  // a warned person sees the warning once and acknowledges it
  restriction = [{ kind: 'warn', until: null, reason: 'FIXTURE reason', acknowledged: false }];
  await signIn('00000000-0000-4000-8000-0000000000ab');
  await page.waitForSelector('[data-testid="restriction-warning"]', { timeout: 5000 });
  assert(/FIXTURE reason/.test(await page.locator('[data-testid="restriction-warning"]').innerText()), 'warning reason');
  await page.locator('[data-testid="restriction-warning"] button:has-text("I understand")').click();
  await page.waitForSelector('[data-testid="restriction-warning"]', { state: 'detached', timeout: 5000 });
  for (let i = 0; i < 20 && !calls.some(c => c.table === 'rpc/ack_my_warning'); i++) await sleep(100);
  assert(calls.some(c => c.table === 'rpc/ack_my_warning'), 'warning not acknowledged on the server');
  assert(errors.filter(e => !/Failed to load resource|FIXTURE|p\.jpg|a\.jpg/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Legal sprint A8: when the server requires a Terms version, posting asks first; "Not now" posts nothing; "I agree"
// records the acceptance of exactly that version and the post goes through.
test('terms gate (A8): required version asked before posting; decline posts nothing; agree records it', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  await stubStorage(page);
  let accepted = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/get_terms_status') return { status: 200, body: { required: '2.1', accepted } };
    if (c.table === 'rpc/accept_terms') { accepted = true; return { status: 200, body: { ok: true, version: '2.1' } }; }
    if (c.table === 'posts' && c.method === 'POST') return { body: [{ id: '00000000-0000-4000-8000-0000000000f7', created_at: '2026-11-26T12:00:00Z' }] };
  });
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  await cp.locator('[data-testid="cp-file"]').setInputFiles([JPG]);
  await cp.locator('[data-testid="cp-tile"][data-status="done"]').waitFor({ timeout: 15000 });
  await cp.locator('[data-testid="cp-safety"]').click();
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="terms-gate"]', { timeout: 5000 });
  assert(/version 2\.1/.test(await page.locator('[data-testid="terms-gate"]').innerText()), 'gate does not name the version');
  await page.click('[data-testid="terms-decline"]');
  await page.waitForSelector('[data-testid="terms-gate"]', { state: 'detached', timeout: 3000 });
  await sleep(400);
  assert(!calls.some(c => c.table === 'posts' && c.method === 'POST'), 'posted although the terms were declined');
  await cp.locator('[data-testid="cp-post"]').click();
  await page.waitForSelector('[data-testid="terms-gate"]', { timeout: 5000 });
  await page.click('[data-testid="terms-agree"]');
  for (let i = 0; i < 40 && !calls.some(c => c.table === 'posts' && c.method === 'POST'); i++) await sleep(100);
  const acc = calls.find(c => c.table === 'rpc/accept_terms');
  assert(acc && JSON.parse(acc.body).p_version === '2.1', `acceptance not recorded: ${acc?.body}`);
  assert(calls.some(c => c.table === 'posts' && c.method === 'POST'), 'the post did not go through after agreeing');
  assert(errors.filter(e => !/Failed to load resource|FIXTURE/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Legal sprint A5: a blurred area is baked into the uploaded photo (measured on the stored bytes), the unblurred
// upload is deleted, and the editor's boxes can be removed.
test('blur (A5): the uploaded photo is really blurred where the box was; the unblurred upload is deleted', async ({ page, errors }) => {
  await bootApp(page);
  await asComposer(page, true);
  const uploads = [];
  const removed = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route('**/storage/v1/object/**', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: '' });
    const p = decodeURIComponent(new URL(req.url()).pathname.split('/object/')[1]);
    if (req.method() === 'DELETE') {
      removed.push(...(JSON.parse(req.postData() || '{}').prefixes || []));
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
    }
    uploads.push({ path: p, body: req.postDataBuffer() });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ Key: p, Id: 'fixture' }) });
  });
  await stubRest(page, () => undefined);
  // a sharp 4 px checkerboard: blurred areas lose almost all contrast, the rest keeps it
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const x = c.getContext('2d');
    for (let i = 0; i < 100; i++) for (let j = 0; j < 75; j++) { x.fillStyle = (i + j) % 2 ? '#000' : '#fff'; x.fillRect(i * 4, j * 4, 4, 4); }
    return c.toDataURL('image/png').split(',')[1];
  });
  await openComposer(page);
  const cp = page.locator('[data-testid="composer"]');
  await cp.locator('[data-testid="cp-file"]').setInputFiles([{ name: 'checker.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }]);
  await cp.locator('[data-testid="cp-tile"][data-status="done"]').waitFor({ timeout: 15000 });
  const firstPaths = uploads.map(u => u.path);
  assert(firstPaths.length >= 1, 'first upload not seen');
  assert((await cp.locator('[data-testid="cp-blur"]').textContent()) === 'Blur plates or faces', 'blur button text');
  await cp.locator('[data-testid="cp-blur"]').click();
  const canvas = page.locator('[data-testid="cp-blur-canvas"]');
  await canvas.waitFor({ timeout: 5000 });
  const drag = async (x0, y0, x1, y1) => {
    const b = await canvas.boundingBox();
    await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 6 });
    await page.mouse.up();
  };
  await drag(0.1, 0.1, 0.5, 0.6);
  await drag(0.7, 0.7, 0.72, 0.71); // a tap-sized box is ignored
  await drag(0.6, 0.1, 0.9, 0.3);
  { const n = await page.locator('[data-testid="cp-blur-rect"]').count(); const dbg = await canvas.evaluate(el => { const b = el.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width * 0.3, b.top + b.height * 0.3); return { w: Math.round(b.width), h: Math.round(b.height), top: e && (e.getAttribute('data-testid') || e.className || e.tagName) }; }); assert(n === 2, 'boxes drawn: ' + n + ' ' + JSON.stringify(dbg)); }
  await page.locator('button[aria-label="Remove box 2"]').click();
  assert((await page.locator('[data-testid="cp-blur-rect"]').count()) === 1 && (await page.locator('[data-testid="cp-blur-count"]').innerText()) === '1 area', 'box not removed');
  const before = uploads.length;
  await page.click('[data-testid="cp-blur-apply"]');
  await page.waitForSelector('[data-testid="cp-blur-editor"]', { state: 'detached', timeout: 3000 });
  for (let i = 0; i < 60 && (uploads.length === before || (await cp.locator('[data-testid="cp-tile"][data-status="done"]').count()) === 0); i++) await sleep(150);
  await cp.locator('[data-testid="cp-tile"][data-status="done"]').waitFor({ timeout: 15000 });
  assert((await cp.locator('[data-testid="cp-blur"]').textContent()) === 'Blurred: 1 area · Edit', `blur button after apply: ${await cp.locator('[data-testid="cp-blur"]').textContent()}`);
  const full = uploads.slice(before).find(u => !u.path.includes('_thumb'));
  assert(full, `no blurred upload: ${JSON.stringify(uploads.map(u => u.path))}`);
  // the image inside the multipart body (WebP: RIFF size; JPEG: SOI .. EOI)
  const body = full.body;
  let img;
  const riff = body.indexOf(Buffer.from('RIFF'));
  if (riff >= 0 && body.slice(riff + 8, riff + 12).toString() === 'WEBP') img = body.slice(riff, riff + 8 + body.readUInt32LE(riff + 4));
  else { const s = body.indexOf(Buffer.from([0xff, 0xd8, 0xff])); img = body.slice(s, body.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2); }
  const stats = await page.evaluate(async ([data, type]) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d');
    x.drawImage(bmp, 0, 0);
    const std = (fx0, fy0, fx1, fy1) => {
      const d = x.getImageData(Math.round(fx0 * c.width), Math.round(fy0 * c.height), Math.round((fx1 - fx0) * c.width), Math.round((fy1 - fy0) * c.height)).data;
      let n = 0, s = 0, s2 = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; s += l; s2 += l * l; }
      return Math.sqrt(s2 / n - (s / n) ** 2);
    };
    return { w: c.width, h: c.height, inside: std(0.15, 0.15, 0.45, 0.55), outside: std(0.6, 0.65, 0.95, 0.95), removedBox: std(0.65, 0.12, 0.85, 0.28) };
  }, [img.toString('base64'), riff >= 0 ? 'image/webp' : 'image/jpeg']);
  console.log(`  blur (A5) contrast (std of luminance): ${JSON.stringify(stats)}`);
  assert(stats.outside > 60, `fixture lost its contrast outside the box: ${JSON.stringify(stats)}`);
  assert(stats.inside < stats.outside * 0.25, `the box is not blurred in the uploaded photo: ${JSON.stringify(stats)}`);
  assert(stats.removedBox > stats.outside * 0.6, `a removed box was blurred anyway: ${JSON.stringify(stats)}`);
  for (let i = 0; i < 20 && removed.length === 0; i++) await sleep(100);
  const firstFull = firstPaths.find(p => !p.includes('_thumb')).replace(/^social-media\//, '');
  assert(removed.includes(firstFull), `the unblurred upload was not deleted: removed ${JSON.stringify(removed)} first ${firstFull}`);
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Legal sprint A5: the composer's real upload path sends a video WITHOUT its GPS / device metadata; a damaged MP4 is
// refused and nothing is uploaded. (The byte-level rules are in scripts/legal/test-strip-mp4.ts.)
test('video metadata (A5): uploaded videos carry no GPS or device model; a damaged MP4 is not uploaded', async ({ page, errors }) => {
  await bootApp(page);
  const uploads = [];
  await page.route('**/storage/v1/object/social-media/**', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' });
    uploads.push({ url: req.url(), body: req.postDataBuffer() });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Key: 'social-media/x', path: 'x' }) });
  });
  const GPS = '+51.5072-000.1276+011.000/';
  const MODEL = 'Pixel 8 Pro FIXTURE';
  const result = await page.evaluate(async ([me, gps, model]) => {
    const enc = s => Uint8Array.from(s, c => c.charCodeAt(0));
    const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
    const box = (t, ...p) => { const b = cat(...p); const h = new Uint8Array(8); new DataView(h.buffer).setUint32(0, 8 + b.length); h.set(enc(t), 4); return cat(h, b); };
    const mp4 = cat(box('ftyp', enc('isom'), new Uint8Array(4), enc('isommp42')),
      box('moov', box('mvhd', new Uint8Array(100)), box('udta', box('©xyz', new Uint8Array(4), enc(gps)), box('©mod', enc(model)))),
      box('mdat', enc('SAMPLES')));
    const { uploadItem } = await import('/src/features/composer/composerData.ts');
    const item = (bytes, name) => ({ key: name, kind: 'video', file: new File([bytes], name, { type: 'video/mp4' }), previewUrl: '', status: 'queued', alt: '' });
    const ok = await uploadItem(me, item(mp4, 'clip.mp4'), 0).then(() => 'uploaded', e => `error: ${e.message}`);
    const bad = await uploadItem(me, item(mp4.slice(0, mp4.length - 3), 'broken.mp4'), 1).then(() => 'uploaded', e => `error: ${e.name}: ${e.message}`);
    return { ok, bad, size: mp4.length };
  }, [ME, GPS, MODEL]);
  assert(result.ok === 'uploaded', `clean video not uploaded: ${result.ok}`);
  const video = uploads.find(u => u.url.includes('clip.mp4'));
  assert(video && video.body, 'no video upload captured');
  const text = video.body.toString('latin1');
  assert(!text.includes(GPS) && !text.includes(MODEL), 'uploaded video still contains GPS or the device model');
  // the storage client sends the file inside a multipart form: find the MP4 in it (from its ftyp box) and compare
  const at = text.indexOf('ftypisom') - 4;
  const file = at >= 0 ? text.slice(at, at + result.size) : '';
  assert(file.length === result.size && file.endsWith('SAMPLES'), `video content or size changed (found ${file.length} bytes of ${result.size})`);
  assert(/UnsupportedVideoError/.test(result.bad), `damaged MP4: ${result.bad}`);
  assert(!uploads.some(u => u.url.includes('broken.mp4')), 'a damaged MP4 was uploaded');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D39: deleting your own post deletes the server row, its media rows and its files (only inside your own folder).
test('delete post (D39): server row, media rows and own files removed; another folder never touched', async ({ page, errors }) => {
  await bootApp(page);
  const POST = '00000000-0000-4000-8000-0000000000d1';
  const base = 'https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/';
  const calls = await stubRest(page, c => {
    if (c.table === 'posts' && c.method === 'GET') return { body: [{ id: POST, user_id: ME, media_url: `${base}${ME}/1700_0.jpg`, thumbnail_url: `${base}${ME}/1700_0_thumb.jpg` }] };
    if (c.table === 'post_media' && c.method === 'GET') return { body: [{ media_url: `${base}${ME}/1700_1.jpg`, thumbnail_url: `${base}00000000-0000-4000-8000-0000000000bb/other.jpg` }] };
    // posts DELETE answers the deleted rows (deleteOwnPost asks for them); `refuse` = row security kept it (0 rows)
    if (c.table === 'posts' && c.method === 'DELETE') return { status: 200, body: refuse ? [] : [{ id: POST }] };
    if (c.method === 'DELETE') return { status: 204, body: null };
  });
  let refuse = true;
  const removed = [];
  await page.route('**/storage/v1/object/social-media', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' });
    removed.push(...(JSON.parse(req.postData() || '{}').prefixes || []));
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' });
  });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.evaluate(([me, id]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    const post = { id, user: { id: me, username: 'fixture_spotter', avatarUrl: '/__fixture__/a.jpg', level: 3 }, mediaType: 'image', mediaUrl: '/__fixture__/p.jpg', caption: 'MINE', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date().toISOString(), comments: [] };
    window.useApexStore.setState({ user: { ...s.user, id: me }, feedPosts: [post] });
    s.setActiveTab('social');
  }, [ME, POST]);
  // legal A3: the server keeps the post (e.g. evidence under a child-safety review): 0 rows deleted → no files
  // removed, the post stays, an honest message
  await page.locator('[data-testid="feed-delete"]').first().click();
  for (let i = 0; i < 50 && dialogs.length < 2; i++) await sleep(100);
  assert(dialogs.some(m => /Could not delete/.test(m)), `no failure message: ${JSON.stringify(dialogs)}`);
  assert(removed.length === 0, `files removed although the post was kept: ${JSON.stringify(removed)}`);
  assert((await page.evaluate(() => window.useApexStore.getState().feedPosts.length)) === 1, 'post removed from the phone although the server kept it');
  refuse = false;
  await page.locator('[data-testid="feed-delete"]').first().click();
  await page.waitForFunction(() => window.useApexStore.getState().feedPosts.length === 0, null, { timeout: 8000 });
  assert(calls.some(c => c.table === 'posts' && c.method === 'DELETE' && c.query.includes(`id=eq.${POST}`) && c.query.includes(`user_id=eq.${ME}`)), 'post row not deleted on the server');
  assert(calls.some(c => c.table === 'post_media' && c.method === 'DELETE' && c.query.includes(`post_id=eq.${POST}`)), 'media rows not deleted');
  for (let i = 0; i < 20 && removed.length === 0; i++) await sleep(100);
  assert([`${ME}/1700_0.jpg`, `${ME}/1700_0_thumb.jpg`, `${ME}/1700_1.jpg`].every(p => removed.includes(p)), `own files not removed: ${JSON.stringify(removed)}`);
  assert(!removed.some(p => p.includes('0000000000bb')), 'a file outside your own folder was removed');
  assert(!calls.some(c => c.table === 'feed_posts'), 'still writes to the non-existent feed_posts table only');
  assert(errors.filter(e => !/feed_posts|Failed to load resource|p\.jpg|a\.jpg/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D37: Android back (history back): back through tabs, closes the scanner, asks once on Home, a sheet closes first.
test('back button (D37): previous tab, Home from a deep tab, "press again" on Home, sheet first, scanner closes', async ({ page, errors }) => {
  await bootApp(page);
  const tab = () => page.evaluate(() => window.useApexStore.getState().activeTab);
  const back = async () => { await page.evaluate(() => history.back()); await sleep(250); };
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await sleep(100);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('garage'));
  await sleep(100);
  await back();
  assert((await tab()) === 'map', `back from garage: ${await tab()}`);
  await back();
  assert((await tab()) === 'home', `back from map: ${await tab()}`);
  // on Home: the first back asks, the app stays
  await back();
  await page.locator('[data-testid="back-exit-toast"]').waitFor({ timeout: 3000 });
  assert((await page.locator('[data-testid="back-exit-toast"]').innerText()) === 'Press back again to exit', 'toast text');
  assert((await tab()) === 'home', 'left Home');
  // after the window it re-arms: one more back asks again instead of leaving
  await sleep(2300);
  await back();
  await page.locator('[data-testid="back-exit-toast"]').waitFor({ timeout: 3000 });
  await sleep(2300);
  // the scanner is closed by back, the tab stays
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await sleep(100);
  await page.evaluate(() => window.useApexStore.setState({ scannerOpen: true }));
  await back();
  assert((await page.evaluate(() => window.useApexStore.getState().scannerOpen)) === false && (await tab()) === 'map', 'scanner not closed by back');
  // a sheet closes first, the tab stays
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
  await sleep(150);
  await page.click('[data-testid="today-spotlight"]');
  await page.locator('[role="dialog"]').first().waitFor({ timeout: 5000 });
  await back();
  await page.locator('[role="dialog"]').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => { });
  assert((await tab()) === 'home', `a sheet's back changed the tab: ${await tab()}`);
  // the headless browser has no camera: the scanner's own "not supported" line is expected here
  const errs = errors.filter(e => !/NativeCamera|NotSupportedError|getUserMedia/.test(e));
  assert(errs.length === 0, `console errors: ${errs.slice(0, 2).join(' | ')}`);
});

// D36: friends' recent scans on the Map — their public (approximate) point only; Hidden spots and non-friends never.
test('map (D36): a friend\'s public spot shows with their name; their Hidden spot and a non-friend\'s do not; tapping loads the full card', async ({ page, errors }) => {
  await bootApp(page);
  const FRIEND = '00000000-0000-4000-8000-0000000000f1';
  const STRANGER = '00000000-0000-4000-8000-0000000000f2';
  const CARD = '00000000-0000-4000-8000-00000000ca01';
  const calls = await stubRest(page, c => {
    if (c.table === 'friend_requests') return {
      body: [
        { id: 'fr1', sender_id: ME, receiver_id: FRIEND, status: 'accepted' },
        { id: 'fr2', sender_id: STRANGER, receiver_id: ME, status: 'pending' },
      ]
    };
    if (c.table === 'profiles' && c.query.includes('id=in.')) return {
      body: [
        { id: FRIEND, username: 'fast_friend', avatar_url: null, level: 4, city: 'London' },
        { id: STRANGER, username: 'stranger', avatar_url: null, level: 2, city: 'London' },
      ]
    };
    if (c.table === 'garage' && c.query.includes('user_id=in.')) return {
      body: [
        { id: CARD, user_id: FRIEND, card_number: '#F-1', make: 'Fixture', model: 'Friend GT', rarity: 'epic', city: 'London', country: 'United Kingdom', scanned_at: new Date().toISOString(), latitude: AT.latitude + 0.01, longitude: AT.longitude + 0.01, xp_earned: 100 },
      ]
    };
    if (c.table === 'garage' && c.query.includes(`id=eq.${CARD}`)) return {
      body: [
        { id: CARD, user_id: FRIEND, make: 'Fixture', model: 'Friend GT', rarity: 'epic', image_url: '/__fixture__/friend.jpg', city: 'London', country: 'United Kingdom', scanned_at: new Date().toISOString(), latitude: AT.latitude + 0.01, longitude: AT.longitude + 0.01 },
      ]
    };
  });
  await page.evaluate(([me, at]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me, latitude: at.latitude, longitude: at.longitude, city: 'London' }, garage: [], feedPosts: [], activeHunts: [] });
    s.setActiveTab('map');
  }, [ME, AT]);
  // the friends' query: only accepted friends' user ids, only cards with a public point, recent first
  await page.waitForFunction(() => document.querySelectorAll('.custom-pin').length >= 1, null, { timeout: 10000 });
  const gq = calls.find(c => c.table === 'garage' && c.query.includes('user_id=in.'));
  assert(gq && gq.query.includes(FRIEND) && !gq.query.includes(STRANGER), `garage query: ${gq?.query}`);
  assert(gq.query.includes('latitude=not.is.null') && gq.query.includes('scanned_at=gte.') && !gq.query.includes('image_url'), `public point only, recent, no photo column: ${gq.query}`);
  assert((await page.locator('.custom-pin').count()) === 1, `pins: ${await page.locator('.custom-pin').count()}`);
  await page.locator('.custom-pin').first().click();
  const popup = page.locator('[data-testid="map-pin-sheet"]');
  await popup.waitFor({ timeout: 5000 });
  const text = await popup.innerText();
  assert(/@fast_friend/.test(text) && /approx\. area/i.test(text) && /Friend GT/i.test(text), `pin sheet: ${text}`);
  assert((await page.locator('.leaflet-popup-content').count()) === 0, 'the old Leaflet popup is still drawn');
  assert((await popup.locator('[data-testid="map-report-spot"]').count()) === 1, "a friend's spot can be reported from the sheet");
  await popup.locator('[data-testid="map-pin-open"]').click();
  await page.waitForFunction(() => window.useApexStore.getState().selectedCardForDetail?.imageUrl === '/__fixture__/friend.jpg', null, { timeout: 5000 });
  assert(calls.some(c => c.table === 'garage' && c.query.includes(`id=eq.${CARD}`)), 'the full card was not loaded on tap');
  assert(errors.filter(e => !/friend\.jpg|Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

// ── "Wrong car?" (DECISIONS D48): flag on through the dev switch; /api/cards/correct and card_identity stubbed ──
const CC_CARD = '00000000-0000-4000-8000-00000000cc01';
const ccSetup = async (page, { api = 'on' } = {}) => {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  await page.addInitScript(([me, exp]) => {
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: {}, user_metadata: {} };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }));
    localStorage.setItem('apex.devCorrections', '1');
  }, [ME, exp]);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: ME, aud: 'authenticated', role: 'authenticated' }) }));
  const sent = [];
  const state = { mode: api, failFirst: 0, refuse: null };
  await page.route('**/api/cards/correct', async route => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push({ ...body, auth: route.request().headers()['authorization'] });
    const reply = (status, b) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (state.mode === 'off') return reply(404, { error: 'Not available right now.', code: 'CORRECTIONS_OFF' });
    if (state.failFirst > 0) { state.failFirst--; return reply(503, { error: 'Not available right now.', code: 'NOT_CONFIGURED' }); }
    if (state.refuse) return reply(422, { error: state.refuse, code: 'invalid_name' });
    if (body.action === 'revert') return reply(200, { ok: true, identity_source: 'ai', identity: null, correctionsLeftForCard: 2, correctionsLeftToday: 28 });
    return reply(200, { ok: true, identity_source: 'user', identity: { make: body.make, model: body.model || '', generation: body.generation ?? null, registryId: body.registryId ?? null, isOther: body.other === true }, correctionsLeftForCard: 2, correctionsLeftToday: 29 });
  });
  await stubRest(page, () => undefined);
  await bootApp(page);
  await page.evaluate(([me, id]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    const base = { cardNumber: '#APX-9001', rarity: 'mythic', rarityScore: 95, horsepower: 829, topSpeedKmH: 340, zeroToHundredSec: 2.9, xpEarned: 180, yearEstimate: '2022', releasedYear: '2022', color: 'Grey', bodyStyle: 'Spider', engine: 'V12', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-28T10:00:00Z', originCountry: 'Italy', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
    s.setState({ user: { ...s.getState().user, id: me }, garage: [{ ...base, id, make: 'Ferrari', model: 'Daytona SP3' }] });
  }, [ME, CC_CARD]);
  return { sent, state };
};
const ccOpenDetail = async page => {
  await page.evaluate(id => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage.find(c => c.id === id)); }, CC_CARD);
  await page.locator('[data-testid="wrong-car"]').first().waitFor({ timeout: 10000 });
};
const ccFront = page => page.locator('[data-testid="owner-identified"]').first();
const ccStored = page => page.evaluate(id => { const c = window.useApexStore.getState().garage.find(x => x.id === id); return { make: c.make, model: c.model, rarity: c.rarity, xpEarned: c.xpEarned, horsepower: c.horsepower }; }, CC_CARD);

test('wrong car (D48): garage detail → pick from the registry, tag + Est. specs; Other with the word list; revert; card data unchanged', async ({ page, errors }) => {
  const { sent } = await ccSetup(page);
  const stored0 = await ccStored(page);
  await ccOpenDetail(page);
  await page.locator('[data-testid="wrong-car"]').first().click();
  await page.locator('[data-testid="correction-sheet"]').waitFor({ timeout: 5000 });
  assert((await page.locator('[data-testid="correction-ai-answer"]').innerText()).includes('Ferrari Daytona SP3'), 'the AI answer is shown');
  // search a model across makes, then pick
  await page.fill('[data-testid="correction-search"]', 'SF90');
  await page.locator('[data-testid="correction-list"] button', { hasText: 'Ferrari' }).first().click();
  await page.fill('[data-testid="correction-search"]', 'SF90');
  const sf90 = page.locator('[data-testid="correction-list"] button', { hasText: 'SF90' }).first();
  const sf90Name = (await sf90.innerText()).trim();
  await sf90.click();
  // a model with several generations asks which one (optional): pick the first listed
  const gen = page.locator('[data-testid="correction-list"] button').first();
  if (await page.locator('text=Which one? (optional)').count()) await gen.click();
  await page.locator('[data-testid="correction-done"]').waitFor({ timeout: 5000 });
  assert(sent.length === 1 && sent[0].action === 'correct' && sent[0].cardId === CC_CARD && sent[0].make === 'Ferrari' && /SF90/.test(sent[0].model) && sent[0].registryId && sent[0].auth === 'Bearer fixture-access' && sent[0].sharePhoto === false, `request: ${JSON.stringify(sent[0])}`);
  await page.locator('[data-testid="correction-sheet"]').waitFor({ state: 'detached', timeout: 5000 });
  await ccFront(page).waitFor({ timeout: 5000 });
  const frontText = await page.locator('[data-testid="owner-identified"]').first().locator('xpath=ancestor::div[contains(@class,"flex-col")][1]').innerText();
  assert(/SF90/.test(frontText) && (await ccFront(page).innerText()) === 'Owner-identified', `card front after the pick (${sf90Name}): ${frontText}`);
  assert((await page.locator('[data-testid="specs-estimated"]').count()) >= 1, 'registry specs carry the Est. label');
  const s1 = await ccStored(page);
  assert(JSON.stringify(s1) === JSON.stringify(stored0), `stored card (rewards, badges input) changed: ${JSON.stringify({ stored0, s1 })}`);

  // Other: the word list refuses, a clean name saves, specs unavailable, no NaN anywhere on the card
  await page.locator('[data-testid="wrong-car"]').first().click();
  await page.locator('[data-testid="correction-other"]').click();
  await page.fill('[data-testid="correction-other-input"]', '仆街車');
  assert(await page.locator('[data-testid="correction-other-save"]').isDisabled(), 'a refused word cannot be saved');
  assert((await page.locator('[role="alert"]').first().innerText()).includes('not allowed'), 'the word list explains');
  await page.fill('[data-testid="correction-other-input"]', 'Aptera Paradigm');
  await page.locator('[data-testid="correction-other-save"]').click();
  await page.locator('[data-testid="correction-sheet"]').waitFor({ state: 'detached', timeout: 5000 });
  assert(sent[1].other === true && sent[1].make === 'Aptera Paradigm' && sent[1].model === '', `Other request: ${JSON.stringify(sent[1])}`);
  await page.locator('[data-testid="specs-unavailable"]').first().waitFor({ timeout: 5000 });
  const cardText = await page.locator('[data-testid="specs-unavailable"]').first().locator('xpath=ancestor::div[contains(@class,"font-apex-ui")][1]').innerText();
  assert(/APTERA PARADIGM|Aptera Paradigm/.test(cardText) && !/NaN|undefined/.test(cardText), `Other card: ${cardText}`);
  assert(!/829|340/.test(cardText), 'the AI car\'s specs are not shown on a corrected card without registry specs');

  // revert
  await page.locator('[data-testid="wrong-car"]').first().click();
  await page.locator('[data-testid="correction-revert"]').click();
  await page.locator('[data-testid="correction-sheet"]').waitFor({ state: 'detached', timeout: 5000 });
  assert(sent[2].action === 'revert' && sent[2].cardId === CC_CARD, `revert request: ${JSON.stringify(sent[2])}`);
  await page.waitForFunction(() => !document.querySelector('[data-testid="owner-identified"]'), null, { timeout: 5000 });
  assert(JSON.stringify(await ccStored(page)) === JSON.stringify(stored0), 'stored card changed after revert');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('wrong car (D48): server switched off → "Not available right now"; app flag off → no button', async ({ page, errors }) => {
  await ccSetup(page, { api: 'off' });
  await ccOpenDetail(page);
  await page.locator('[data-testid="wrong-car"]').first().click();
  await page.locator('[data-testid="correction-other"]').click();
  await page.fill('[data-testid="correction-other-input"]', 'Valkyrie');
  await page.locator('[data-testid="correction-other-save"]').click();
  await page.locator('[data-testid="correction-error"]').waitFor({ timeout: 5000 });
  assert((await page.locator('[data-testid="correction-error"]').innerText()) === 'Not available right now.', 'server off message');
  assert((await page.locator('[data-testid="owner-identified"]').count()) === 0, 'nothing applied when the server is off');
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.removeItem('apex.devCorrections'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.evaluate(() => localStorage.removeItem('apex.devCorrections'));
  await page.evaluate(([me, id]) => {
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me }, garage: [{ ...(s.getState().garage[0] || {}), id, make: 'Ferrari', model: 'Daytona SP3', rarity: 'mythic', cardNumber: '#APX-1', xpEarned: 180 }] });
    s.getState().setSelectedCardForDetail(s.getState().garage.find(c => c.id === id));
  }, [ME, CC_CARD]);
  await page.waitForTimeout(800);
  assert((await page.locator('[data-testid="wrong-car"]').count()) === 0, 'button hidden when the app flag is off');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('wrong car (D48): a pick before the card is saved is queued, survives a restart, is retried, and never dropped', async ({ page, errors }) => {
  const { sent, state } = await ccSetup(page);
  state.failFirst = 1;
  const LOCAL = 'local-reveal-card-1';
  // the reveal: the card is not in the garage yet
  await page.evaluate(async local => {
    const { useIdentityStore } = await import('/src/features/corrections/identityStore.ts');
    const card = { ...window.useApexStore.getState().garage[0], id: local, imageHash: 'reveal-hash-1' };
    useIdentityStore.getState().enqueue(card, { make: 'Aston Martin', model: 'Valkyrie', generation: null, registryId: null, sharePhoto: false });
  }, LOCAL);
  await page.waitForTimeout(1000);
  assert(sent.length === 0, 'nothing is sent before the card is in the garage');
  const saved = await page.evaluate(me => JSON.parse(localStorage.getItem(`apex_correction_queue_${me}`) || '[]'), ME);
  assert(saved.length === 1 && saved[0].pick.model === 'Valkyrie', `queue not persisted: ${JSON.stringify(saved)}`);
  // restart before the save: the queue comes back
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  // the app starts with the saved user, then the session; the queue follows the signed-in user
  const restored = await page.evaluate(async me => {
    const { useIdentityStore } = await import('/src/features/corrections/identityStore.ts');
    useIdentityStore.getState().request('00000000-0000-4000-8000-0000000000ff');
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me } });
    await new Promise(r => setTimeout(r, 100));
    return useIdentityStore.getState().queue.length;
  }, ME);
  assert(restored === 1, `queue after restart: ${restored}`);
  // "Add to Garage": the card arrives with the server's id and the same photo hash
  await page.evaluate(([me, id]) => {
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me }, garage: [{ ...(s.getState().garage[0] || {}), id, make: 'Aston Martin', model: 'DB', rarity: 'legendary', cardNumber: '#APX-2', xpEarned: 150, imageHash: 'reveal-hash-1' }] });
  }, [ME, CC_CARD]);
  // first send fails (503), the retry (about 4 s later) succeeds
  for (let i = 0; i < 80 && sent.length < 2; i++) await page.waitForTimeout(200);
  assert(sent.length === 2 && sent.every(r => r.cardId === CC_CARD && r.model === 'Valkyrie'), `sends: ${JSON.stringify(sent)}`);
  for (let i = 0; i < 20; i++) { if ((await page.evaluate(me => JSON.parse(localStorage.getItem(`apex_correction_queue_${me}`) || '[]').length, ME)) === 0) break; await page.waitForTimeout(200); }
  assert((await page.evaluate(me => JSON.parse(localStorage.getItem(`apex_correction_queue_${me}`) || '[]').length, ME)) === 0, 'queue not emptied after success');
  // a final refusal is kept with its message (never dropped silently)
  state.refuse = 'That name is not allowed. Try another.';
  await page.evaluate(async () => {
    const { useIdentityStore } = await import('/src/features/corrections/identityStore.ts');
    useIdentityStore.getState().enqueue(window.useApexStore.getState().garage[0], { make: 'Badname', model: 'X', sharePhoto: false });
  });
  let kept = [];
  for (let i = 0; i < 30; i++) { kept = await page.evaluate(me => JSON.parse(localStorage.getItem(`apex_correction_queue_${me}`) || '[]'), ME); if (kept[0]?.failed) break; await page.waitForTimeout(200); }
  assert(kept.length === 1 && kept[0].failed === 'That name is not allowed. Try another.', `refused correction: ${JSON.stringify(kept)}`);
  await ccOpenDetail(page);
  assert((await ccFront(page).innerText()) === 'Correction not saved', 'the card says the correction was not saved');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('wrong car (D48): the real reveal — pick before "Add to Garage" never blocks, is sent after the save', async ({ page, errors }) => {
  const { sent } = await ccSetup(page);
  const LOCAL = '00000000-0000-4000-8000-00000000cc02';
  await page.evaluate(async local => {
    const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
    const card = { ...window.useApexStore.getState().garage[0], id: local, make: 'Aston Martin', model: 'DB', imageHash: 'reveal-hash-2' };
    window.useApexStore.setState({ garage: [] });
    window.__closeReveal = mountReveal(card);
  }, LOCAL);
  await page.locator('[data-testid="dev-reveal-root"] [data-testid="wrong-car"]').waitFor({ timeout: 15000 });
  await page.locator('[data-testid="dev-reveal-root"] [data-testid="wrong-car"]').click();
  await page.locator('[data-testid="correction-other"]').click();
  await page.fill('[data-testid="correction-other-input"]', 'Valkyrie Spider');
  await page.locator('[data-testid="correction-other-save"]').click();
  await page.locator('[data-testid="correction-done"]').waitFor({ timeout: 5000 });
  assert((await page.locator('[data-testid="correction-done"]').innerText()).includes('once the card is in your garage'), 'the reveal says it will be sent after saving');
  await page.locator('[data-testid="correction-sheet"]').waitFor({ state: 'detached', timeout: 5000 });
  assert(sent.length === 0, 'nothing sent before Add to Garage');
  // the reveal is not blocked: its own buttons still work and the card shows the pending pick
  assert((await page.locator('[data-testid="dev-reveal-root"] [data-testid="owner-identified"]').innerText()) === 'Correction pending', 'pending tag on the reveal card');
  await page.locator('[data-testid="dev-reveal-root"] button', { hasText: 'Add to Garage' }).click();
  for (let i = 0; i < 50 && sent.length < 1; i++) await page.waitForTimeout(200);
  assert(sent.length === 1 && sent[0].other === true && sent[0].make === 'Valkyrie Spider', `sent after the save: ${JSON.stringify(sent)}`);
  const inGarage = await page.evaluate(() => window.useApexStore.getState().garage.map(c => ({ make: c.make, model: c.model })));
  assert(inGarage.length === 1 && inGarage[0].make === 'Aston Martin' && inGarage[0].model === 'DB', `the saved card keeps the AI identity: ${JSON.stringify(inGarage)}`);
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D54 reveal (owner 2026-12-11): Add to Garage first and largest; Post to feed, Share story, Wrong car?, Scan again under
// it. Leaving a new, unsaved card asks "Save this card to your Garage?"; Save uses the same addCardToGarage call, Discard
// saves nothing; Escape / back asks too; a repeat find never asks. The scanner itself is not opened (component fixture).
const p7Mount = (page, id, dup = false) => page.evaluate(async ([id, dup]) => {
  const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
  const base = window.useApexStore.getState().garage[0] || window.__p7Card;
  window.__p7Card = base;
  const card = { ...base, id, make: 'Aston Martin', model: 'DB', imageHash: 'reveal-hash-' + id.slice(-4), imageUrl: '' };
  window.__revealClosed = false;
  const close = mountReveal(card, { isDuplicate: dup });
  window.__closeReveal = () => { window.__revealClosed = true; close(); };
  // the fixture's onClose / onContinueHunt unmount; mark it so the test can see the reveal left
  const root = document.querySelector('[data-testid="dev-reveal-root"]');
  new MutationObserver((_, o) => { if (!document.body.contains(root)) { window.__revealClosed = true; o.disconnect(); } }).observe(document.body, { childList: true });
}, [id, dup]);
const p7Garage = page => page.evaluate(() => window.useApexStore.getState().garage.map(c => c.id));

test('reveal (D54): Add to Garage first; Post / Share story / Wrong car? / Scan again; unsaved close asks Save / Discard; back asks; repeat find never asks', async ({ page, errors }) => {
  await ccSetup(page);
  await page.evaluate(() => { window.__p7Card = window.useApexStore.getState().garage[0]; window.useApexStore.setState({ garage: [] }); });
  const R = '[data-testid="dev-reveal-root"]';
  const A = '00000000-0000-4000-8000-0000000d5401', B = '00000000-0000-4000-8000-0000000d5402', C = '00000000-0000-4000-8000-0000000d5403', D = '00000000-0000-4000-8000-0000000d5404';

  // 1. buttons, order and size
  await p7Mount(page, A);
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
  const boxes = {};
  for (const id of ['reveal-add', 'reveal-post', 'reveal-story', 'wrong-car', 'reveal-again']) {
    const b = await page.locator(`${R} [data-testid="${id}"]`).boundingBox();
    assert(b, `missing ${id}`);
    boxes[id] = b;
  }
  assert(boxes['reveal-add'].y < boxes['reveal-post'].y && boxes['reveal-post'].y < boxes['wrong-car'].y, 'Add to Garage is not first');
  assert(boxes['reveal-add'].width > boxes['reveal-post'].width && boxes['reveal-add'].height > boxes['reveal-post'].height, 'Add to Garage is not the largest');
  for (const id of Object.keys(boxes)) assert(boxes[id].height >= 44, `${id} under 44 px`);
  assert((await page.locator(`${R} [data-testid="reveal-post"]`).innerText()) === 'Post to feed', 'post label');
  assert((await page.locator(`${R} [data-testid="reveal-story"]`).innerText()) === 'Share story', 'story label');

  // 2. Close without saving → confirm → Discard: nothing saved, the reveal leaves
  await page.click(`${R} button[aria-label="Close"]`);
  await page.locator('[data-testid="reveal-confirm"]').waitFor({ timeout: 3000 });
  assert((await page.locator('#reveal-confirm-title').innerText()) === 'Save this card to your Garage?', 'confirm line');
  await page.click('[data-testid="reveal-confirm-discard"]');
  await page.waitForFunction(() => window.__revealClosed === true, null, { timeout: 3000 });
  assert((await p7Garage(page)).length === 0, 'Discard saved the card');

  // 3. Scan again without saving → confirm → Save: same record path, card in the garage, the reveal leaves
  await p7Mount(page, B);
  await page.locator(`${R} [data-testid="reveal-again"]`).click({ timeout: 15000 });
  await page.click('[data-testid="reveal-confirm-save"]');
  await page.waitForFunction(() => window.__revealClosed === true, null, { timeout: 3000 });
  for (let i = 0; i < 25 && !(await p7Garage(page)).includes(B); i++) await page.waitForTimeout(100);
  const saved = await page.evaluate(id => window.useApexStore.getState().garage.find(c => c.id === id), B);
  assert(saved && saved.make === 'Aston Martin' && saved.model === 'DB', `Save did not add the card: ${JSON.stringify(saved && { make: saved.make, model: saved.model })}`);

  // 4. Escape (Android back) asks; Escape again closes the question and keeps the reveal; Add to Garage leaves with no question
  await p7Mount(page, C);
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  await page.locator('[data-testid="reveal-confirm"]').waitFor({ timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.locator('[data-testid="reveal-confirm"]').waitFor({ state: 'detached', timeout: 3000 });
  assert(await page.evaluate(() => window.__revealClosed === false), 'Escape on the question closed the reveal');
  await page.click(`${R} [data-testid="reveal-add"]`);
  assert((await page.locator('[data-testid="reveal-confirm"]').count()) === 0, 'Add to Garage asked');
  for (let i = 0; i < 25 && !(await p7Garage(page)).includes(C); i++) await page.waitForTimeout(100);
  assert((await p7Garage(page)).includes(C), 'Add to Garage did not save');
  await page.evaluate(() => window.__closeReveal());

  // 5. a repeat find (already collected) closes with no question
  await p7Mount(page, D, true);
  await page.locator(`${R} button[aria-label="Close"]`).click({ timeout: 15000 });
  await page.waitForFunction(() => window.__revealClosed === true, null, { timeout: 3000 });
  assert((await page.locator('[data-testid="reveal-confirm"]').count()) === 0, 'a repeat find asked');
  assert(!(await p7Garage(page)).includes(D), 'a repeat find was saved on close');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Window 9 (D57): CarNET's attribution on results CarNET answered: a tappable "Powered by CarNET" link to carnet.ai
// under the buttons; nothing on pipeline results or when the source is unknown (older servers).
test('CarNET credit (D57): "Powered by CarNET" link only on CarNET results', async ({ page, errors }) => {
  await ccSetup(page);
  await page.evaluate(() => { window.__p7Card = window.useApexStore.getState().garage[0]; window.useApexStore.setState({ garage: [] }); });
  const R = '[data-testid="dev-reveal-root"]';
  const mount = (id, source) => page.evaluate(async ([id, source]) => {
    const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
    const card = { ...window.__p7Card, id, make: 'McLaren', model: '570S', imageHash: 'carnet-hash-' + id.slice(-4), imageUrl: '' };
    window.__closeReveal = mountReveal(card, { isDuplicate: true, recognitionSource: source });
  }, [id, source]);
  const credit = `${R} [data-testid="reveal-carnet-credit"]`;

  await mount('00000000-0000-4000-8000-0000000d5701', 'carnet');
  await page.locator(credit).waitFor({ timeout: 15000 });
  assert((await page.locator(credit).innerText()) === 'Powered by CarNET', 'credit text');
  assert((await page.locator(credit).getAttribute('href')) === 'https://carnet.ai', 'credit links to carnet.ai');
  assert((await page.locator(credit).getAttribute('target')) === '_blank', 'credit opens outside the app');
  const box = await page.locator(credit).boundingBox();
  const again = await page.locator(`${R} [data-testid="reveal-add"]`).boundingBox();
  assert(box && again && box.y > again.y, 'credit sits under the buttons');
  const style = await page.locator(credit).evaluate(el => ({ font: getComputedStyle(el).fontFamily, italic: getComputedStyle(el).fontStyle }));
  assert(/Apex Street Text/i.test(style.font) && style.italic === 'normal', `D68 type: ${JSON.stringify(style)}`);
  await page.evaluate(() => window.__closeReveal());

  for (const [i, source] of [[2, 'pipeline'], [3, null]]) {
    await mount(`00000000-0000-4000-8000-0000000d570${i}`, source);
    await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
    assert((await page.locator(credit).count()) === 0, `credit shown for source ${source}`);
    await page.evaluate(() => window.__closeReveal());
  }
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Window 10 (D59 / D64): a CarNET card for a car outside the catalogue shows generation · years and the credit on the
// reveal; a make-only result says "<Make> · model not in Apex yet"; the card back says "CarNET · Not a catalogue card".
test('outside the catalogue (D59): generation line, make-only line, CarNET card back', async ({ page, errors }) => {
  await ccSetup(page);
  await page.evaluate(() => { window.__p7Card = window.useApexStore.getState().garage[0]; window.useApexStore.setState({ garage: [] }); });
  const R = '[data-testid="dev-reveal-root"]';
  const mount = (id, extra, source) => page.evaluate(async ([id, extra, source]) => {
    const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
    const card = { ...window.__p7Card, id, imageHash: 'w10-hash-' + id.slice(-4), imageUrl: '', ...extra };
    window.__closeReveal = mountReveal(card, { isDuplicate: true, recognitionSource: source });
  }, [id, extra, source]);
  const line = `${R} [data-testid="reveal-outside-line"]`;
  const credit = `${R} [data-testid="reveal-carnet-credit"]`;
  const etype = { make: 'Jaguar', model: 'E-type', generation: 'Series 1 · 1961–1968', yearEstimate: '1961', productionYears: 'N/A',
    identificationStatus: 'not_in_catalogue', rarity: 'epic', horsepower: 0, topSpeedKmH: 0 };

  await mount('00000000-0000-4000-8000-0000000d5901', etype, 'carnet');
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
  assert((await page.locator(line).innerText()) === 'Series 1 · 1961–1968', `generation line: ${await page.locator(line).innerText()}`);
  assert((await page.locator(credit).count()) === 1, 'CarNET credit on an outside card');
  await page.evaluate(() => window.__closeReveal());

  await mount('00000000-0000-4000-8000-0000000d5902', { ...etype, generation: '', yearEstimate: '1961' }, 'carnet');
  await page.locator(line).waitFor({ timeout: 15000 });
  assert((await page.locator(line).innerText()) === '1961', 'no generation: the first year');
  await page.evaluate(() => window.__closeReveal());

  await mount('00000000-0000-4000-8000-0000000d5903', { make: 'Volvo', model: '', generation: null, identificationStatus: 'not_in_catalogue', rarity: 'common' }, 'pipeline');
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
  assert((await page.locator(line).innerText()) === 'Volvo · model not in Apex yet', 'make-only line');
  assert((await page.locator(credit).count()) === 0, 'no credit on a pipeline answer');
  await page.evaluate(() => window.__closeReveal());

  await mount('00000000-0000-4000-8000-0000000d5904', { make: 'McLaren', model: '570S', identificationStatus: 'identified' }, 'carnet');
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 15000 });
  assert((await page.locator(line).count()) === 0, 'catalogue cards get no outside line');
  await page.evaluate(() => window.__closeReveal());

  const back = (extra) => page.evaluate(async (extra) => {
    const { mountRelicCard } = await import('/src/dev/ui/mountRelicCard.tsx');
    window.__closeCard = mountRelicCard({ ...window.__p7Card, id: '00000000-0000-4000-8000-0000000d5905', imageUrl: '', ...extra }, 'back');
  }, extra);
  const ai = '[data-testid="dev-card-root"] [data-testid="card-ai-match"]';
  await back({ ...etype, recognitionSource: 'carnet' });
  await page.locator(ai).waitFor({ timeout: 15000 });
  assert((await page.locator(ai).innerText()) === 'CarNET · Not a catalogue card', `card back: ${await page.locator(ai).innerText()}`);
  const fits = await page.locator(ai).evaluate(el => { const c = el.parentElement; return c.scrollWidth <= c.clientWidth + 1; });
  assert(fits, 'the card-back line is not cut off');
  await page.evaluate(() => window.__closeCard());
  await back({ ...etype, recognitionSource: null });
  await page.locator(ai).waitFor({ timeout: 15000 });
  assert((await page.locator(ai).innerText()) === 'AI guess', 'an AI guess stays "AI guess"');
  await page.evaluate(() => window.__closeCard());
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Polish 2a (D55): the card is mounted hidden under the build-up and lands at 640 ms; a tap lands it at once; with
// reduced motion it is there from the start (no transform). Record path unchanged (the D54 test above covers it).
test('reveal motion (D55): hidden card under the build-up; tap lands it at once; reduced motion lands with no transform', async ({ page, errors }) => {
  await ccSetup(page);
  await page.evaluate(() => { window.__p7Card = window.useApexStore.getState().garage[0]; });
  const R = '[data-testid="dev-reveal-root"]';
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => import('/src/components/scanner/DiscoveryReveal.tsx'));
  await p7Mount(page, '00000000-0000-4000-8000-0000000d5501');
  await page.locator(`${R} [data-testid="reveal-card"]`).waitFor({ state: 'attached', timeout: 15000 });
  const early = await page.locator(`${R} [data-testid="reveal-card"]`).evaluate(e => ({ hidden: e.getAttribute('aria-hidden'), landed: e.hasAttribute('data-landed'), add: !!document.querySelector('[data-testid="reveal-add"]') }));
  assert(early.hidden === 'true' && !early.landed && !early.add, `card shown before the build-up ends: ${JSON.stringify(early)}`);
  await page.locator(R).click({ position: { x: 180, y: 400 } });
  await page.locator(`${R} [data-testid="reveal-card"][data-landed]`).waitFor({ timeout: 300 });
  await page.locator(`${R} [data-testid="reveal-add"]`).waitFor({ timeout: 1000 });
  assert((await page.locator(`${R} [data-testid="reveal-card"]`).getAttribute('aria-hidden')) === null, 'landed card still aria-hidden');
  await page.evaluate(() => window.__closeReveal());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Framer Motion hears the media change through an async listener; a phone's setting is fixed before the app starts
  await page.waitForTimeout(400);
  await p7Mount(page, '00000000-0000-4000-8000-0000000d5502');
  await page.locator(`${R} [data-testid="reveal-card"][data-landed]`).waitFor({ timeout: 2000 });
  await page.waitForTimeout(250);
  const still = await page.locator(`${R} [data-testid="reveal-card"]`).evaluate(e => getComputedStyle(e).transform);
  assert(still === 'none' || still === 'matrix(1, 0, 0, 1, 0, 0)', `reduced motion card has a transform: ${still}`);
  await page.evaluate(() => window.__closeReveal());
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('share story (D54): 9:16 image with photo, card, name, rarity, @handle, APEX, "Get Apex on Google Play"; never the location; web fallback saves the image', async ({ page, errors }) => {
  await ccSetup(page);
  const out = await page.evaluate(async () => {
    const m = await import('/src/features/share/storyImage.ts');
    const card = { id: 'x', make: 'Porsche', model: '911 GT3 RS', rarity: 'legendary', imageUrl: '', city: 'FIXTURE_CITY', country: 'FIXTURE_COUNTRY', location: { lat: 51.5, lng: -0.12, label: 'FIXTURE_STREET' }, zone: 'FIXTURE_ZONE' };
    const input = m.storyInput(card, '@fixture_spotter');
    const node = m.buildStoryNode(input);
    const blob = await m.renderStory(input);
    const bmp = await createImageBitmap(blob);
    return { keys: Object.keys(input).sort().join(','), text: node.textContent, share: m.storyCopy.shareText(input.name), w: bmp.width, h: bmp.height, type: blob.type, size: blob.size };
  });
  assert(out.keys === 'handle,name,photo,rarity', `story input carries more than it may show: ${out.keys}`);
  for (const want of ['APEX', 'Porsche 911 GT3 RS', 'Legendary', '@fixture_spotter', 'Get Apex on Google Play', 'apexcars.app/get'])
    assert(out.text.includes(want), `story misses "${want}": ${out.text}`);
  assert(out.share.endsWith('apexcars.app/get'), `share text: ${out.share}`);
  assert(!/FIXTURE_(CITY|COUNTRY|STREET|ZONE)|51\.5|-0\.12/.test(out.text), `story shows a location: ${out.text}`);
  assert(out.w === 1080 && out.h === 1920 && out.type === 'image/png' && out.size > 5000, `story image ${out.w}×${out.h} ${out.type} ${out.size} B`);
  // from the reveal: no native plugin and no file share in this browser → the image is saved
  await page.evaluate(() => { window.__p7Card = window.useApexStore.getState().garage[0]; });
  await p7Mount(page, '00000000-0000-4000-8000-0000000d5405');
  const dl = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('[data-testid="dev-reveal-root"] [data-testid="reveal-story"]').click({ timeout: 15000 });
  const file = await dl;
  assert(/^apex-story-.*\.png$/.test(file.suggestedFilename()), `download name: ${file.suggestedFilename()}`);
  await page.locator('[data-testid="reveal-story-note"]').waitFor({ timeout: 5000 });
  assert((await page.locator('[data-testid="reveal-story-note"]').innerText()) === 'Story image saved', 'story note');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D54 Garage: the sliders button opens "Sort and filter": sort (Newest, Oldest, Rarity, A–Z, kept on the phone), view
// (Grid / List), "Recently deleted (n)" = cards in their 3-day grace period, with Restore; they are not in the grid.
const p6Seed = page => page.evaluate(() => {
  const s = window.useApexStore.getState();
  const base = { rarityScore: 80, horsepower: 500, topSpeedKmH: 300, zeroToHundredSec: 3.5, xpEarned: 100, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '/__fixture__/p6-card.png' };
  const day = d => new Date(Date.UTC(2026, 10, d)).toISOString();
  const garage = [
    { ...base, id: 'g-audi', cardNumber: '#1', make: 'Audi', model: 'RS6', rarity: 'rare', createdAt: day(3) },
    { ...base, id: 'g-ferrari', cardNumber: '#2', make: 'Ferrari', model: 'F40', rarity: 'mythic', createdAt: day(1) },
    { ...base, id: 'g-bmw', cardNumber: '#3', make: 'BMW', model: 'M3', rarity: 'epic', createdAt: day(5) },
    { ...base, id: 'g-deleted', cardNumber: '#4', make: 'Zonda', model: 'R', rarity: 'legendary', createdAt: day(4), pendingDeletionUntil: new Date(Date.now() + 2 * 86400e3).toISOString() },
  ];
  window.useApexStore.setState({ garage, garageViewMode: 'list' });
  localStorage.removeItem('apex.garageSort.v1');
  s.setActiveTab('garage');
});
const p6Order = page => page.locator('[data-testid="garage-list-card"]').evaluateAll(els => els.map(e => e.dataset.id));

test('garage (D54): sort / view / "Recently deleted" sheet; bin cards out of the grid; Restore brings one back', async ({ page, errors }) => {
  await bootApp(page);
  await page.route('**/__fixture__/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64') }));
  await p6Seed(page);
  await page.waitForSelector('[data-testid="garage-list-card"]', { timeout: 10000 });
  assert(JSON.stringify(await p6Order(page)) === JSON.stringify(['g-bmw', 'g-audi', 'g-ferrari']), `newest first, bin card out: ${await p6Order(page)}`);
  // the sheet
  await page.locator('[data-testid="garage-sliders"]').click();
  await page.waitForSelector('[data-testid="garage-sheet"][data-page="main"]', { timeout: 5000 });
  const sorts = await page.locator('[data-testid="garage-sort"] [role="radio"]').allInnerTexts();
  assert(sorts.join(',') === 'Newest,Oldest,Rarity,A–Z', `sorts: ${sorts}`);
  await page.click('[data-testid="garage-sort"] [data-sort="rarity"]');
  assert(JSON.stringify(await p6Order(page)) === JSON.stringify(['g-ferrari', 'g-bmw', 'g-audi']), `rarity: ${await p6Order(page)}`);
  await page.click('[data-testid="garage-sort"] [data-sort="az"]');
  assert(JSON.stringify(await p6Order(page)) === JSON.stringify(['g-audi', 'g-bmw', 'g-ferrari']), `A–Z: ${await p6Order(page)}`);
  await page.click('[data-testid="garage-sort"] [data-sort="oldest"]');
  assert(JSON.stringify(await p6Order(page)) === JSON.stringify(['g-ferrari', 'g-audi', 'g-bmw']), `oldest: ${await p6Order(page)}`);
  assert((await page.evaluate(() => localStorage.getItem('apex.garageSort.v1'))) === 'oldest', 'sort not kept');
  // view
  await page.locator('[data-testid="garage-view"] [role="radio"]:has-text("Grid")').click();
  assert((await page.evaluate(() => window.useApexStore.getState().garageViewMode)) === 'grid', 'view not set to grid');
  await page.locator('[data-testid="garage-view"] [role="radio"]:has-text("List")').click();
  // the bin
  assert((await page.locator('[data-testid="garage-bin-open"]').innerText()).includes('Recently deleted (1)'), 'bin count');
  await page.click('[data-testid="garage-bin-open"]');
  await page.waitForSelector('[data-testid="garage-sheet"][data-page="bin"]');
  const row = page.locator('[data-testid="garage-bin-row"]');
  assert((await row.count()) === 1 && (await row.getAttribute('data-id')) === 'g-deleted' && /Zonda R/.test(await row.innerText()) && /left/.test(await row.innerText()), 'bin row');
  await row.locator('[data-testid="garage-restore"]').click();
  await page.waitForSelector('[data-testid="garage-bin-empty"]', { timeout: 3000 });
  assert(!(await page.evaluate(() => window.useApexStore.getState().garage.find(c => c.id === 'g-deleted').pendingDeletionUntil)), 'still pending after Restore');
  await page.click('[data-testid="garage-bin-back"]');
  await page.waitForSelector('[data-testid="garage-sheet"][data-page="main"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="garage-sheet"]', { state: 'detached', timeout: 3000 });
  assert((await p6Order(page)).includes('g-deleted'), 'restored card not back in the Garage');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D54 card detail: Post (composer with the car picked and its photo), Share (story image), Favourite (per account, on
// the phone), Delete (the 3-day confirm) / Restore. Owner only.
test('card detail (D54): Post · Share · Favourite · Delete; favourite kept per account; Post opens the composer with the car and photo', async ({ page, errors }) => {
  await bootApp(page);
  await page.route('**/__fixture__/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64') }));
  await p6Seed(page);
  const open = id => page.evaluate(id => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage.find(c => c.id === id)); }, id);
  await open('g-bmw');
  const acts = page.locator('[data-testid="card-actions"]');
  await acts.waitFor({ timeout: 8000 });
  const labels = await acts.locator('button').allInnerTexts();
  assert(labels.map(x => x.trim()).join(',') === 'Post,Share,Favourite,Delete', `actions: ${labels}`);
  for (const b of await acts.locator('button').all()) assert((await b.boundingBox()).height >= 44, 'action under 44 px');
  assert((await page.locator('[title="Schedule Card for Deletion (3-day grace period)"]').count()) === 0, 'old top-right trash still shown');
  // favourite
  await page.click('[data-testid="card-fav"]');
  assert((await page.locator('[data-testid="card-fav"]').getAttribute('aria-pressed')) === 'true', 'favourite not pressed');
  assert((await page.evaluate(() => localStorage.getItem('apex.favourites.v1.fixture-user'))) === '["g-bmw"]', 'favourite not kept for this account');
  // delete → the existing grace-period confirm
  await page.click('[data-testid="card-delete"]');
  await page.waitForSelector('text=3-DAY GRACE PERIOD DELETION', { timeout: 3000 });
  await page.locator('button:has-text("Schedule Deletion")').click();
  await page.waitForSelector('[data-testid="card-restore"]', { timeout: 3000 });
  await page.click('[data-testid="card-restore"]');
  await page.waitForSelector('[data-testid="card-delete"]', { timeout: 3000 });
  assert(!(await page.evaluate(() => window.useApexStore.getState().garage.find(c => c.id === 'g-bmw').pendingDeletionUntil)), 'restore from the detail failed');
  // share: the story image (web fallback saves it)
  const dl = page.waitForEvent('download', { timeout: 15000 });
  await page.click('[data-testid="card-share"]');
  assert(/^apex-story-.*\.png$/.test((await dl).suggestedFilename()), 'story download');
  await page.waitForSelector('[data-testid="card-share-note"]', { timeout: 5000 });
  // post: the detail closes, the composer opens with the car picked and the card's photo added
  await page.click('[data-testid="card-post"]');
  await page.waitForFunction(() => !window.useApexStore.getState().selectedCardForDetail, null, { timeout: 3000 });
  await page.waitForSelector('[data-testid="cp-car"]', { timeout: 10000 });
  await page.waitForFunction(() => /BMW M3/.test(document.querySelector('[data-testid="cp-car"]')?.textContent || ''), null, { timeout: 5000 });
  await page.waitForSelector('[data-testid="cp-tile"]', { timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().activeTab)) === 'garage', 'Post left the Garage');
  // a card that is not yours: no actions
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.useApexStore.getState().setSelectedCardForDetail({ ...window.useApexStore.getState().garage[0], id: 'someone-else', userId: 'other-user' }));
  await page.waitForSelector('[data-testid="card-close"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="card-actions"]').count()) === 0, "actions on someone else's card");
  assert(errors.filter(e => !/Failed to load resource|Failed to fetch|upload/i.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// L1 (DECISIONS D30): Settings asks the server first; a failure keeps the user signed in and says so; only a confirmed
// deletion clears the phone. Session injected, Supabase Auth and the endpoint answered by local stubs.
test('account deletion (L1): server failure keeps you signed in with a message; confirmed deletion clears the phone', async ({ page, errors }) => {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  await page.addInitScript(([me, exp]) => {
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: {}, user_metadata: {} };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }));
  }, [ME, exp]);
  await page.route('**/auth/v1/**', route => {
    const u = route.request().url();
    if (u.includes('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: ME, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test' }) });
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  let mode = 'fail';
  const deletes = [];
  await page.route('**/api/account/delete', route => {
    deletes.push(route.request().headers()['authorization']);
    const ok = mode === 'ok';
    return route.fulfill({ status: ok ? 200 : 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(ok ? { success: true } : { error: 'x', code: 'DATA_FAILED' }) });
  });
  await stubRest(page, () => undefined);
  await bootApp(page);
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me } });
  }, ME);
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  await page.locator('button:has-text("Delete account")').click();
  const body = await page.locator('#settings-delete-title').locator('xpath=..').innerText();
  assert(/cards, posts, photos/.test(body), `honest delete text: ${body}`);
  await page.locator('button:has-text("Delete my account"), button:has-text("Delete")').last().click();
  await page.locator('[data-testid="settings-delete-error"]').waitFor({ timeout: 8000 });
  assert((await page.locator('[data-testid="settings-delete-error"]').innerText()) === 'Could not delete your account. Try again or contact support.', 'failure text');
  assert(deletes.length === 1 && deletes[0] === 'Bearer fixture-access', `endpoint calls: ${JSON.stringify(deletes)}`);
  assert((await page.evaluate(() => window.useApexStore.getState().user.id)) === ME, 'signed out although the server failed');
  assert((await page.locator('[data-testid="new-settings"]').count()) === 1, 'Settings closed after a failure');
  mode = 'ok';
  await sleep(1300); // the button's error state settles back to idle
  await page.locator('button:has-text("Delete my account"), button:has-text("Delete")').last().click();
  await page.waitForFunction(me => window.useApexStore.getState().user.id !== me, ME, { timeout: 10000 });
  assert((await page.evaluate(() => window.useApexStore.getState().authStatus)) === 'GUEST', 'not reset to guest after a confirmed deletion');
  assert(errors.filter(e => !/Failed to load resource/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// Protected-change window 1 (DECISIONS D23): the store's scan-time call and save, driven directly (no scanner, no AI,
// REST stubbed). No position at scan time; Hidden saved without a position; Approx. with it and its choice; a scan the
// server recorded gives its XP and quest step once (2b, item 11).
test('scan record path (window 1): no position at scan time, Hidden saved without one, Approx. with one; XP and quests counted once', async ({ page, errors }) => {
  await bootApp(page);
  let rpcFails = false;
  let n = 0;
  let proRow = [];
  const calls = await stubRest(page, c => {
    if (c.table === 'apex_entitlements') return { body: proRow };
    if (c.table === 'rpc/record_car_scan') return rpcFails ? { status: 500, body: { message: 'FIXTURE failure' } } : { status: 200, body: { success: true, card_id: `00000000-0000-4000-8000-00000000c0${String(++n).padStart(2, '0')}`, xp_earned: 200, rarity: 'rare' } };
    if (c.table === 'garage' && c.method === 'POST') return { status: 201, body: null };
  });
  await page.evaluate(([me, at]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: me, latitude: at.latitude, longitude: at.longitude, city: 'London', country: 'United Kingdom' }, authStatus: 'AUTHENTICATED', garage: [] });
  }, [ME, AT]);
  const run = (privacyMode, tag) =>
    page.evaluate(async ([mode, t, at]) => {
      const st = () => window.useApexStore.getState();
      const quests = () => JSON.stringify(st().dailyQuests.map(q => q.currentCount));
      const base = { ...(st().garage[0] || {}) };
      const card = { ...base, id: crypto.randomUUID(), make: 'Fixture', model: `Window ${t}`, rarity: 'rare', imageUrl: '', imageHash: `fixture_hash_${t}_${Date.now()}`, latApprox: at.latitude + 0.002, lngApprox: at.longitude + 0.002, city: 'London', country: 'United Kingdom', createdAt: new Date().toISOString(), aiConfidence: 0.95 };
      const xp0 = st().user.xp;
      const q0 = quests();
      await st().onScanCompleted(card);
      const xp1 = st().user.xp;
      const q1 = quests();
      await st().addCardToGarage(card, undefined, { publishToFeed: false, privacyMode: mode });
      return { xp0, xp1, xp2: st().user.xp, q0, q1, q2: quests(), recorded: card.serverRecorded === true };
    }, [privacyMode, tag, AT]);
  const upserts = () => calls.filter(c => c.table === 'garage' && c.method === 'POST').map(c => [].concat(JSON.parse(c.body))[0]);
  const waitUpserts = async k => { for (let i = 0; i < 50 && upserts().length < k; i++) await sleep(100); };
  const rpcs = () => calls.filter(c => c.table === 'rpc/record_car_scan').map(c => JSON.parse(c.body));

  // 1. Approx., recorded by the server
  const a = await run('approx_delayed_5', 'a');
  await waitUpserts(1);
  assert(a.recorded, 'the scan was not recorded');
  assert(rpcs()[0].p_latitude === null && rpcs()[0].p_longitude === null, `scan-time call sent a position: ${JSON.stringify(rpcs()[0])}`);
  assert(rpcs().length === 1, `the save called the RPC again: ${rpcs().length}`);
  const u1 = upserts()[0];
  assert(Math.abs(u1.latitude - (AT.latitude + 0.002)) < 1e-9 && Math.abs(u1.longitude - (AT.longitude + 0.002)) < 1e-9, `Approx. save without its position: ${u1.latitude}, ${u1.longitude}`);
  assert(u1.specs?.locationSharing === 'approx', `specs.locationSharing: ${u1.specs?.locationSharing}`);
  assert(a.xp1 !== a.xp0 && a.xp2 === a.xp1, `XP ${a.xp0} → scan ${a.xp1} → save ${a.xp2}: counted twice`);
  assert(a.q2 === a.q1, `quests ${a.q0} → scan ${a.q1} → save ${a.q2}: counted twice`);

  // 2. Hidden, recorded by the server: nothing sent at scan time or with the save
  await run('private_hidden', 'h');
  await waitUpserts(2);
  assert(rpcs()[1].p_latitude === null && rpcs()[1].p_longitude === null, 'scan-time call sent a position (Hidden)');
  const u2 = upserts()[1];
  assert(u2.latitude === null && u2.longitude === null && u2.specs?.locationSharing === 'hidden', `Hidden save: ${u2.latitude}, ${u2.longitude}, ${u2.specs?.locationSharing}`);

  // 3. the server does not record the scan (today's live state, B-5): XP counted once, by the save
  rpcFails = true;
  const f = await run('approx_delayed_5', 'f');
  await waitUpserts(3);
  assert(!f.recorded && f.xp1 === f.xp0 && f.xp2 !== f.xp1, `unrecorded scan XP ${f.xp0} → ${f.xp1} → ${f.xp2}`);
  assert(f.q2 === f.q1, `unrecorded scan quests ${f.q0} → ${f.q1} → ${f.q2}: counted again by the save`);
  // the save's own RPC attempt knows the choice (Approx.): the position may go with it
  const lastRpc = rpcs()[rpcs().length - 1];
  assert(rpcs().length === 4 && lastRpc.p_latitude !== null, `save-time RPC: ${rpcs().length} calls, ${lastRpc.p_latitude}`);

  // 4. window 3 (D31): a Pro user (server says Pro → isPremium) earns exactly the same XP for the same scan (no +10 %)
  proRow = [{ is_pro: true, pro_expires_at: '2099-01-31T00:00:00Z' }];
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => window.useApexStore.getState().user.isPremium === true, null, { timeout: 5000 });
  const p = await run('approx_delayed_5', 'p');
  await waitUpserts(4);
  assert(!p.recorded && p.xp2 - p.xp1 === f.xp2 - f.xp1, `Pro XP ${p.xp2 - p.xp1} vs free XP ${f.xp2 - f.xp1} for the same scan`);
  assert(errors.filter(e => !/record_car_scan|FIXTURE/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// ── Discovery ("How did you hear about Apex?") final onboarding step ──
const DISCOVERY_EXPECTED_LABELS = [
  'Instagram',
  'TikTok',
  'YouTube',
  'A friend / Family',
  'Car community / Forum',
  'Creator / Influencer',
  'Google / Search',
  'App Store / Google Play',
  'Car meet / Automotive event',
  'Other',
];

const stubDiscoveryAuth = async (page, initialMeta = {}, { createdAt = new Date().toISOString() } = {}) => {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  let meta = { ...initialMeta };
  const authCalls = [];
  const makeUser = () => ({
    id: ME,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'fresh@example.test',
    created_at: createdAt,
    app_metadata: { provider: 'email' },
    user_metadata: { ...meta },
    identities: [{ id: 'fixture-id-1', provider: 'email' }],
  });
  await page.route('**/auth/v1/**', async route => {
    const req = route.request();
    const url = req.url();
    const headers = { 'access-control-allow-origin': '*' };
    if (url.includes('/auth/v1/signup') || url.includes('/auth/v1/token')) {
      authCalls.push(url);
      const user = makeUser();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        body: JSON.stringify({
          access_token: 'fixture-access',
          refresh_token: 'fixture-refresh',
          token_type: 'bearer',
          expires_in: 86400,
          expires_at: exp,
          user,
        }),
      });
    }
    if (url.includes('/auth/v1/user')) {
      if (req.method() === 'PUT') {
        const body = JSON.parse(req.postData() || '{}');
        if (body?.data && typeof body.data === 'object') meta = { ...meta, ...body.data };
      }
      return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(makeUser()) });
    }
    return route.fulfill({ status: 204, headers, body: '' });
  });
  return {
    getMeta: () => ({ ...meta }),
    setMeta: next => { meta = { ...next }; },
    authCalls,
  };
};

test('discovery (onboarding): placed strictly after permissions before Home; 10 options, single-select, Continue gated, persists + dedupes RPC, no repeat', async ({ page, errors }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex.newUi', '1');
      window.Notification = { permission: 'default', requestPermission: async () => 'granted' };
    } catch { /* ignore */ }
  });
  const authStub = await stubDiscoveryAuth(page);
  const discoveryRpcs = [];
  await stubRest(page, c => {
    if (c.table === 'rpc/record_discovery_source') {
      const payload = JSON.parse(c.body || '{}');
      discoveryRpcs.push(payload);
      return { status: 200, body: { status: discoveryRpcs.length === 1 ? 'recorded' : 'exists', source: payload.p_source } };
    }
    if (c.table === 'profiles' && c.method === 'POST') return { status: 201, body: [] };
  });

  await page.goto(page.url().replace(/\/dev\/ui.*/, '/'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('button:has-text("Create Account")', { timeout: 15000 });

  // 1. Auth -> Create Account (no age prompt on Screen 1) -> Profile Setup enforces 13+
  assert((await page.locator('[data-testid="auth-age-input"]').count()) === 0, 'age input should not appear on Screen 1 Sign In');
  await page.click('button:has-text("Create Account")');
  assert((await page.locator('[data-testid="auth-age-input"]').count()) === 0, 'age input should not appear on Screen 1 Create Account');
  await page.fill('input[type="email"]', 'fresh@example.test');
  await page.fill('input[type="password"]', 'Secret123!');
  await page.click('button[type="submit"]:has-text("Create account")');
  await page.waitForSelector('#profileForm', { timeout: 15000 });
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'discovery shown prematurely before profile');

  await page.fill('#profileForm input[placeholder="e.g. Alex Rivera"]', 'Fresh Driver');
  await page.fill('#profileForm input[placeholder="hunter_handle"]', 'fresh_driver');
  await page.fill('#profileForm input[placeholder*="Los Angeles"]', 'Tokyo');
  await page.fill('[data-testid="profile-age-input"]', '11');
  await page.click('button[form="profileForm"]:has-text("CONTINUE")');
  await page.waitForSelector('[data-testid="profile-age-error"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="profile-age-error"]').innerText()).includes('13'), 'profile underage error missing');

  await page.fill('[data-testid="profile-age-input"]', '21');
  await page.click('button[form="profileForm"]:has-text("CONTINUE")');

  // 2. Permissions sequence intact (Camera -> Location -> Notifications)
  await page.waitForSelector('h2:has-text("Camera Access")', { timeout: 10000 });
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'discovery shown before camera permission');
  await page.click('button:has-text("ENABLE CAMERA")');

  await page.waitForSelector('h2:has-text("Location Tracking")', { timeout: 10000 });
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'discovery shown before location permission');
  await page.click('button:has-text("ENABLE LOCATION")');

  await page.waitForSelector('h2:has-text("Hypercar Alerts")', { timeout: 10000 });
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'discovery shown before notification permission');
  await page.click('button:has-text("ENABLE NOTIFICATIONS")');

  // 3. Celebration -> Discovery (strictly before Home)
  await page.waitForSelector('h1:has-text("WELCOME")', { timeout: 10000 });
  assert((await page.evaluate(() => window.useApexStore.getState().onboardingCompleted)) === false, 'onboarding finished before discovery');
  await page.waitForSelector('button:has-text("START SPOTTING")', { timeout: 6000 });
  await page.click('button:has-text("START SPOTTING")');

  const ds = page.locator('[data-testid="discovery-screen"]');
  await ds.waitFor({ timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().onboardingCompleted)) === false, 'home entered before discovery completed');

  // Heading & supporting quote copy
  assert((await ds.locator('header').innerText()).includes('APEX'), 'missing APEX label');
  assert((await upper(ds.locator('#discovery-heading'))) === 'HOW DID YOU HEAR ABOUT APEX?', 'unexpected heading');
  assert((await ds.locator('header p').innerText()).includes("We’d love to know how you found your way into the automotive world."), 'unexpected quote copy');

  // All 10 options, exact order, none preselected
  const labels = await ds.locator('[role="radio"] .od-radio-ring').evaluateAll(() =>
    Array.from(document.querySelectorAll('[data-testid="discovery-options"] [role="radio"] .od-row-label')).map(el => el.textContent?.trim()),
  );
  assert(JSON.stringify(labels) === JSON.stringify(DISCOVERY_EXPECTED_LABELS), `options mismatch: ${JSON.stringify(labels)}`);
  assert((await ds.locator('[role="radio"][aria-checked="true"]').count()) === 0, 'an option was preselected');

  // Continue disabled until selection; Skip always available
  const cont = ds.locator('[data-testid="discovery-continue"]');
  const skip = ds.locator('[data-testid="discovery-skip"]');
  assert((await cont.getAttribute('aria-disabled')) === 'true', 'Continue should be aria-disabled before selecting');
  assert((await skip.isVisible()) && (await skip.isEnabled()), 'Skip must remain available');
  await cont.click({ force: true });
  await sleep(150);
  assert((await ds.count()) === 1 && discoveryRpcs.length === 0, 'clicking disabled Continue advanced or called RPC');

  // Single-select + keyboard navigation
  await ds.locator('[data-testid="discovery-option-youtube"]').click();
  assert((await ds.locator('[data-testid="discovery-option-youtube"]').getAttribute('aria-checked')) === 'true', 'YouTube not checked');
  await ds.locator('[data-testid="discovery-option-youtube"]').press('ArrowDown');
  assert((await ds.locator('[data-testid="discovery-option-friend_family"]').getAttribute('aria-checked')) === 'true', 'ArrowDown failed');
  assert((await ds.locator('[role="radio"][aria-checked="true"]').count()) === 1, 'multiple options checked');

  // Select Creator / Influencer and submit twice rapidly (double-tap protection)
  await ds.locator('[data-testid="discovery-option-creator_influencer"]').click();
  assert((await cont.getAttribute('aria-disabled')) === null, 'Continue still disabled after selection');
  await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="discovery-continue"]');
    btn?.click();
    btn?.click();
  });

  await ds.waitFor({ state: 'detached', timeout: 6000 });
  await page.waitForFunction(() => window.useApexStore.getState().onboardingCompleted === true, null, { timeout: 5000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 10000 });

  assert(discoveryRpcs.length === 1 && discoveryRpcs[0].p_source === 'creator_influencer', `RPCs: ${JSON.stringify(discoveryRpcs)}`);
  assert(authStub.getMeta().onboarding_completed === true, `auth metadata onboarding_completed=${authStub.getMeta().onboarding_completed}`);
  const saved = await page.evaluate(() => ({
    attr: JSON.parse(localStorage.getItem('apex.discovery.attribution') || 'null'),
    cp: localStorage.getItem('apex.onboarding.checkpoint'),
  }));
  assert(saved.cp === null && saved.attr?.syncedByUser?.[ME] === 'creator_influencer', `saved state: ${JSON.stringify(saved)}`);

  // Relaunch never shows Discovery again
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 15000 });
  await sleep(400);
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'Discovery shown again on relaunch');
  assert(discoveryRpcs.length === 1, `unexpected extra RPCs after relaunch: ${discoveryRpcs.length}`);
  assert(errors.filter(e => !/ERR_NAME_NOT_RESOLVED|nominatim/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

test('discovery (guest, skip, offline recovery, delayed auth sync, monetization off, returning bypass)', async ({ page, errors }) => {
  const discoveryRpcs = [];
  await page.addInitScript(() => {
    try { localStorage.setItem('apex.newUi', '1'); } catch { /* ignore */ }
  });
  await stubRest(page, c => {
    if (c.table === 'rpc/record_discovery_source') {
      const payload = JSON.parse(c.body || '{}');
      discoveryRpcs.push(payload);
      return { status: 200, body: { status: 'recorded', source: payload.p_source } };
    }
    if (c.table === 'profiles' && c.method === 'POST') return { status: 201, body: [] };
  });

  // Part A: Guest Spotter -> underage blocked on Profile Setup, age 13 allowed -> reload mid-permissions -> Skip completes without login
  await page.goto(page.url().replace(/\/dev\/ui.*/, '/'), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button:has-text("Guest Spotter")', { timeout: 15000 });
  assert((await page.locator('[data-testid="auth-age-input"]').count()) === 0, 'age input present on Screen 1');
  await page.click('button:has-text("Guest Spotter")');
  await page.waitForSelector('#profileForm', { timeout: 10000 });
  await page.fill('#profileForm input[placeholder="e.g. Alex Rivera"]', 'Guest Racer');
  await page.fill('#profileForm input[placeholder="hunter_handle"]', 'guest_racer');
  await page.fill('#profileForm input[placeholder*="Los Angeles"]', 'London');
  await page.click('button[form="profileForm"]:has-text("CONTINUE")');
  await page.waitForSelector('[data-testid="profile-age-error"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="profile-age-error"]').innerText()).includes('13'), 'missing guest age allowed');

  await page.fill('[data-testid="profile-age-input"]', '12');
  await page.click('button[form="profileForm"]:has-text("CONTINUE")');
  await page.waitForSelector('[data-testid="profile-age-error"]', { timeout: 5000 });
  assert((await page.locator('#profileForm').count()) === 1, 'underage 12 guest left profile setup');

  await page.fill('[data-testid="profile-age-input"]', '13');
  await page.click('button[form="profileForm"]:has-text("CONTINUE")');

  await page.waitForSelector('h2:has-text("Camera Access")', { timeout: 10000 });
  await page.click('button:has-text("Skip for now")');
  await page.waitForSelector('h2:has-text("Location Tracking")', { timeout: 10000 });

  // Simulate closing/reloading mid-permissions -> resumes at Location Tracking (no repeated auth/profile/camera)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h2:has-text("Location Tracking")', { timeout: 15000 });
  assert((await page.locator('h2:has-text("Camera Access")').count()) === 0, 'camera repeated after mid-onboarding reload');
  await page.click('button:has-text("Use default city")');
  await page.waitForSelector('h2:has-text("Hypercar Alerts")', { timeout: 10000 });
  await page.click('button:has-text("Maybe later")');
  await page.waitForSelector('h1:has-text("WELCOME")', { timeout: 10000 });

  // Reload while checkpointed at celebration/discovery -> lands directly on Discovery without repeating permissions
  await page.reload({ waitUntil: 'domcontentloaded' });
  const ds = page.locator('[data-testid="discovery-screen"]');
  await ds.waitFor({ timeout: 15000 });
  await ds.locator('[data-testid="discovery-skip"]').click();
  await ds.waitFor({ state: 'detached', timeout: 6000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 10000 });

  const guestSkipCheck = await page.evaluate(async () => {
    const { isMonetizationEnabled } = await import('/src/ui/flags.ts');
    const { FREE_DAILY_SCAN_LIMIT, getFreeScansRemaining } = await import('/src/utils/scanLimit.ts');
    const st = window.useApexStore.getState();
    return {
      authStatus: st.authStatus,
      onboardingCompleted: st.onboardingCompleted,
      monetization: isMonetizationEnabled(),
      maxScans: FREE_DAILY_SCAN_LIMIT,
      remainingScans: getFreeScansRemaining(st.user),
      attr: JSON.parse(localStorage.getItem('apex.discovery.attribution') || 'null'),
    };
  });
  assert(guestSkipCheck.authStatus === 'GUEST' && guestSkipCheck.onboardingCompleted === true, `guest state: ${JSON.stringify(guestSkipCheck)}`);
  assert(guestSkipCheck.attr?.guestHandled === true && guestSkipCheck.attr?.pendingSource === null, `guest skip attr: ${JSON.stringify(guestSkipCheck.attr)}`);
  assert(guestSkipCheck.monetization === false && guestSkipCheck.maxScans === 10 && guestSkipCheck.remainingScans === 10, `monetization/scans: ${JSON.stringify(guestSkipCheck)}`);
  assert(discoveryRpcs.length === 0, 'Skip sent an RPC');

  // Part B: Guest selects an option (every option selectable), enters Home, then delayed authentication syncs pending source
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('apex.newUi', '1');
    localStorage.setItem('apex.onboarding.checkpoint', JSON.stringify({ step: 'discovery', accountKey: 'guest' }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ds.waitFor({ timeout: 15000 });
  for (const id of ['instagram', 'tiktok', 'youtube', 'friend_family', 'community_forum', 'creator_influencer', 'google_search', 'app_store', 'car_meet_event', 'other']) {
    await ds.locator(`[data-testid="discovery-option-${id}"]`).click();
    assert((await ds.locator(`[data-testid="discovery-option-${id}"]`).getAttribute('aria-checked')) === 'true', `option ${id} failed check`);
  }
  await ds.locator('[data-testid="discovery-option-instagram"]').click();
  await ds.locator('[data-testid="discovery-continue"]').click();
  await ds.waitFor({ state: 'detached', timeout: 6000 });
  await page.waitForFunction(() => window.useApexStore.getState().onboardingCompleted === true, null, { timeout: 5000 });
  assert(discoveryRpcs.length === 0, 'guest selection attempted RPC while unauthenticated');

  // Later authentication triggers automatic syncPendingDiscoveryAttribution
  await page.evaluate(me => {
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ authStatus: 'AUTHENTICATED', user: { ...s.user, id: me } });
  }, ME);
  for (let i = 0; i < 40 && discoveryRpcs.length < 1; i++) await sleep(100);
  assert(discoveryRpcs.length === 1 && discoveryRpcs[0].p_source === 'instagram', `delayed guest sync: ${JSON.stringify(discoveryRpcs)}`);
  await sleep(150);
  const syncedAttr = await page.evaluate(() => JSON.parse(localStorage.getItem('apex.discovery.attribution') || 'null'));
  assert(syncedAttr?.pendingSource === null && syncedAttr?.syncedByUser?.[ME] === 'instagram', `synced attr: ${JSON.stringify(syncedAttr)}`);

  // Part C: Returning onboarded user never sees Discovery
  await bootApp(page);
  await sleep(300);
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'returning user saw Discovery');
  assert(errors.filter(e => !/ERR_NAME_NOT_RESOLVED|nominatim/.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { geolocation: AT, permissions: ['geolocation'] } });

test('discovery (themes, live system theme, responsive small/large viewports)', async ({ page, errors }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex.onboarding.checkpoint', JSON.stringify({ step: 'discovery', accountKey: 'guest' }));
    } catch { /* ignore */ }
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(page.url().replace(/\/dev\/ui.*/, '/'), { waitUntil: 'domcontentloaded' });
  const ds = page.locator('[data-testid="discovery-screen"]');
  await ds.waitFor({ timeout: 20000 });

  // Street colours (D71): honey ground in light, night in dark
  await ds.locator('[data-testid="discovery-option-tiktok"]').click();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid="discovery-option-tiktok"] .od-radio-ring')).borderTopColor === 'rgb(7, 8, 10)',
    null,
    { timeout: 3000 },
  );
  const readStyle = () => page.evaluate(() => {
    const root = document.querySelector('[data-testid="discovery-screen"]');
    const title = document.querySelector('#discovery-heading');
    const list = document.querySelector('[data-testid="discovery-options"]');
    const btn = document.querySelector('[data-testid="discovery-continue"]');
    const ring = document.querySelector('[data-testid="discovery-option-tiktok"] .od-radio-ring');
    const dot = document.querySelector('[data-testid="discovery-option-tiktok"] .od-radio-dot');
    const skip = document.querySelector('[data-testid="discovery-skip"]');
    return {
      theme: document.documentElement.dataset.theme,
      rootBg: getComputedStyle(root).backgroundColor,
      titleColor: getComputedStyle(title).color,
      listBg: getComputedStyle(list).backgroundColor,
      btnBg: getComputedStyle(btn).backgroundColor,
      btnColor: getComputedStyle(btn).color,
      ringBorder: getComputedStyle(ring).borderTopColor,
      dotBg: getComputedStyle(dot).backgroundColor,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      contBox: btn.getBoundingClientRect().toJSON(),
      skipBox: skip.getBoundingClientRect().toJSON(),
      vh: window.innerHeight,
    };
  });

  const light = await readStyle();
  assert(light.theme === 'light', `expected light theme: ${light.theme}`);
  assert(light.rootBg === 'rgb(242, 197, 92)' && light.titleColor === 'rgb(7, 8, 10)', `light bg/title: ${JSON.stringify(light)}`);
  assert(light.btnBg === 'rgb(7, 8, 10)' && light.btnColor === 'rgb(255, 255, 255)', `light Continue button not black/white: ${JSON.stringify(light)}`);
  assert(light.ringBorder === 'rgb(7, 8, 10)' && light.dotBg === 'rgb(255, 210, 63)', `light gold indicator: ${light.ringBorder} / ${light.dotBg}`);
  assert(!light.overflowX, 'horizontal overflow on 320x568');
  assert(light.contBox.y >= 0 && light.skipBox.bottom <= light.vh && light.contBox.bottom <= light.skipBox.y, `small viewport footer layout broken: ${JSON.stringify(light)}`);

  // Live OS switch -> dark theme updates without reload
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 3000 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('[data-testid="discovery-option-tiktok"] .od-radio-ring')).borderTopColor === 'rgb(7, 8, 10)' &&
      getComputedStyle(document.querySelector('[data-testid="discovery-continue"]')).backgroundColor === 'rgb(255, 210, 63)',
    null,
    { timeout: 3000 },
  );
  await ds.locator('[data-testid="discovery-option-other"]').scrollIntoViewIfNeeded();
  const dark = await readStyle();
  assert(dark.rootBg === 'rgb(19, 21, 31)' && dark.titleColor === 'rgb(242, 239, 233)', `dark bg/title: ${JSON.stringify(dark)}`);
  assert(dark.btnBg === 'rgb(255, 210, 63)' && dark.btnColor === 'rgb(7, 8, 10)', `dark Continue button not yellow/black: ${JSON.stringify(dark)}`);
  assert(dark.ringBorder === 'rgb(7, 8, 10)' && dark.dotBg === 'rgb(255, 210, 63)', `dark gold indicator: ${dark.ringBorder} / ${dark.dotBg}`);

  // Large viewport (430x932) + switch back to light via OS media
  await page.setViewportSize({ width: 430, height: 932 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 3000 });
  const large = await readStyle();
  assert(!large.overflowX && large.skipBox.bottom <= large.vh && large.contBox.bottom <= large.skipBox.y, `large viewport layout broken: ${JSON.stringify(large)}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('discovery + age gate (returning accounts): Sign In has no age prompt & skips Hunter Profile/Discovery for existing users', async ({ page, errors }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('apex.newUi', '1'); } catch { /* ignore */ }
  });
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const authStub = await stubDiscoveryAuth(page, {}, { createdAt: thirtyDaysAgo });
  const discoveryRpcs = [];
  let remoteRows = [];
  await stubRest(page, c => {
    if (c.table === 'user_discovery_sources' && c.method === 'GET') {
      return { status: 200, body: remoteRows };
    }
    if (c.table === 'rpc/record_discovery_source') {
      discoveryRpcs.push(JSON.parse(c.body || '{}'));
      return { status: 200, body: { status: 'exists', source: 'youtube' } };
    }
    if (c.table === 'profiles' && c.method === 'POST') return { status: 201, body: [] };
  });

  // Scenario A: Existing older account signing in on a fresh device (Sign In mode, no Screen 1 age prompt, no Profile Setup/Discovery)
  await page.goto(page.url().replace(/\/dev\/ui.*/, '/'), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[type="submit"]:has-text("Sign in to Apex")', { timeout: 15000 });
  assert((await page.locator('[data-testid="auth-age-input"]').count()) === 0, 'age prompt shown on Sign In screen');
  await page.fill('input[type="email"]', 'veteran@example.test');
  await page.fill('input[type="password"]', 'Secret123!');
  await page.click('button[type="submit"]:has-text("Sign in to Apex")');
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 15000 });
  await sleep(300);
  assert((await page.locator('#profileForm').count()) === 0, 'existing user sent to Hunter Profile / age prompt');
  assert((await page.locator('[data-testid="profile-age-input"]').count()) === 0, 'existing user asked for age');
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'existing user saw Discovery');
  assert(discoveryRpcs.length === 0, 'existing user called Discovery RPC');
  const metaA = authStub.getMeta();
  assert(metaA.onboarding_completed === true && metaA.discovery_handled === true, `metaA: ${JSON.stringify(metaA)}`);

  // Scenario B: Fresh device whose server user_discovery_sources row already exists -> auto-dismisses Discovery onto Home
  remoteRows = [{ source: 'youtube' }];
  authStub.setMeta({ onboarding_completed: false });
  await page.evaluate(me => {
    localStorage.clear();
    localStorage.setItem('apex.newUi', '1');
    const exp = Math.floor(Date.now() / 1000) + 86400;
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fresh@example.test', created_at: new Date().toISOString(), app_metadata: {}, user_metadata: { onboarding_completed: false } };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }));
    localStorage.setItem('apex.onboarding.checkpoint', JSON.stringify({ step: 'discovery', accountKey: me, discoveryEligible: true, verifiedAge: 20 }));
  }, ME);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 15000 });
  assert((await page.locator('[data-testid="discovery-screen"]').count()) === 0, 'Discovery stayed open when server row already existed');
  const localHandled = await page.evaluate(async me => {
    const { hasHandledDiscovery } = await import('/src/features/onboarding/discoveryAttribution.ts');
    return hasHandledDiscovery(me);
  }, ME);
  assert(localHandled === true, 'remote discovery source was not synced locally');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D64 (owner 2026-12-21): after a restart the store rebuilds cards from `garage` without their status; the server's
// saved recognition source puts "CarNET · Not a catalogue card" / "AI guess" back on the card back (cardSource.ts).
test('card source after a restart (D64): the server-saved source restores the CarNET and AI-guess card backs; catalogue cards unchanged', async ({ page, errors }) => {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  await page.addInitScript(([me, exp]) => {
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: {}, user_metadata: {} };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }));
  }, [ME, exp]);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: ME, aud: 'authenticated', role: 'authenticated' }) }));
  const OUT = '00000000-0000-4000-8000-0000000d6401', GUESS = '00000000-0000-4000-8000-0000000d6402', CAT = '00000000-0000-4000-8000-0000000d6403';
  const calls = await stubRest(page, c => {
    if (c.table === 'garage' && c.query.includes('in_catalogue=eq.false')) {
      return { body: [{ id: OUT, recognition_source: 'carnet', in_catalogue: false }, { id: GUESS, recognition_source: 'ai_guess', in_catalogue: false }] };
    }
  });
  await bootApp(page);
  // what the store holds after a reload: server cards, no status, no source
  await page.evaluate(([me, ids]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    const base = { cardNumber: '#APX-6401', rarity: 'legendary', rarityScore: 90, horsepower: 0, topSpeedKmH: 0, zeroToHundredSec: 0, xpEarned: 1000, yearEstimate: '1974', releasedYear: '1974', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: true, huntTriggered: false, privacyLevel: 'public_blurred', aiConfidence: 0.95, createdAt: '2026-12-21T10:00:00Z', originCountry: 'Italy', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '', serverRecorded: true };
    s.setState({ authStatus: 'AUTHENTICATED', user: { ...s.getState().user, id: me }, garage: [
      { ...base, id: ids[0], make: 'Lamborghini', model: 'Countach' },
      { ...base, id: ids[1], make: 'Volvo', model: 'P1800', rarity: 'common' },
      { ...base, id: ids[2], make: 'Ferrari', model: 'Roma', rarity: 'rare' },
    ] });
  }, [ME, [OUT, GUESS, CAT]]);
  await page.waitForFunction(id => window.useApexStore.getState().garage.find(c => c.id === id)?.identificationStatus === 'not_in_catalogue', OUT, { timeout: 8000 });
  const read = calls.filter(c => c.table === 'garage' && c.query.includes('in_catalogue=eq.false'));
  assert(read.length === 1 && read[0].method === 'GET' && read[0].query.includes(`user_id=eq.${ME}`) && /select=id%2Crecognition_source%2Cin_catalogue|select=id,recognition_source,in_catalogue/.test(read[0].query), `source read: ${JSON.stringify(read)}`);
  assert(!calls.some(c => c.table === 'garage' && c.method !== 'GET' && /recognition_source|in_catalogue/.test(c.body || '')), 'the app wrote the source columns');
  const back = async id => {
    await page.evaluate(async cid => {
      const { mountRelicCard } = await import('/src/dev/ui/mountRelicCard.tsx');
      const c = window.useApexStore.getState().garage.find(x => x.id === cid);
      window.__closeCard = mountRelicCard(c, 'back');
    }, id);
    const t = (await page.locator('[data-testid="dev-card-root"] [data-testid="card-ai-match"]').innerText()).trim();
    await page.evaluate(() => window.__closeCard?.());
    return t;
  };
  const tOut = await back(OUT), tGuess = await back(GUESS), tCat = await back(CAT);
  assert(tOut === 'CarNET · Not a catalogue card', `CarNET card back: ${tOut}`);
  assert(tGuess === 'AI guess', `AI guess card back: ${tGuess}`);
  assert(tCat === 'Certain', `catalogue card back: ${tCat}`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

// D72: launch card discounts. The server's answers are stubbed; the web build's mock offering has test launch offers.
test('launch discount (D72): paywall by card, server error, code field, Settings row, trial and plans screens', async ({ page, errors }) => {
  await page.addInitScript(() => {
    localStorage.setItem('apex.proBilling', '1');
    localStorage.setItem('apex.monetization', '1');
  });
  await bootApp(page);
  if (!(await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled())))) {
    assert((await page.evaluate(() => import('/src/features/pro/billing.ts').then(m => m.isProBillingEnabled()))) === false, 'billing on while monetisation is off');
    console.log('      (VITE_MONETIZATION_ENABLED=false in this build: no launch code field anywhere)');
    return;
  }
  let claim = [], claimFails = false, redeem = { status: 'code_not_found', discount_pct: null };
  const calls = await stubRest(page, c => {
    if (c.table === 'apex_entitlements') return { body: [] };
    if (c.table === 'rpc/my_launch_claim') return claimFails ? { status: 500, body: { message: 'boom' } } : { status: 200, body: claim };
    if (c.table === 'rpc/redeem_launch_code') return { status: 200, body: [redeem] };
  });
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me } });
  }, ME);
  const dir = 'docs/ui-migration/visual-diff/launch-discount';
  fs.mkdirSync(dir, { recursive: true });
  const theme = m => page.evaluate(x => import('/src/ui/themeMode.ts').then(t => t.setThemeMode(x)), m);
  const shots = async name => {
    for (const m of ['light', 'dark']) {
      await theme(m);
      await sleep(350);
      await page.screenshot({ path: `${dir}/${name}-${m}.png` });
    }
    await theme('light');
  };
  const pw = page.locator('[data-testid="pro-paywall"]');
  const at = id => pw.locator(`[data-testid="${id}"]`);
  const open = async () => {
    await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.openProPaywall('settings')));
    await at('pw-opt-annual').waitFor({ timeout: 10000 });
  };
  const close = async () => {
    await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.closeProPaywall()));
    await pw.waitFor({ state: 'detached', timeout: 5000 });
  };
  const flat = async l => (await l.innerText()).replace(/\s+/g, ' ');

  // no card: exactly today's prices, plus the code field
  await open();
  assert((await at('launch-note').count()) === 0 && !/17\.99|first year/i.test(await flat(pw)), 'a discount without a card');
  assert((await at('launch-code-toggle').count()) === 1, 'no code field');
  // a typo stays on the phone; an unknown code is asked once; a right one reloads the plans with the discount
  await at('launch-code-toggle').click();
  await at('launch-code-input').fill('hello');
  await at('launch-code-apply').click();
  await at('launch-code-msg').waitFor({ timeout: 5000 });
  assert(!calls.some(c => c.table === 'rpc/redeem_launch_code'), 'a typo reached the server');
  await at('launch-code-input').fill('apx 7k2m xmh9');
  await at('launch-code-apply').click();
  await page.waitForFunction(() => /find that code/.test(document.querySelector('[data-testid="launch-code-msg"]')?.textContent || ''), null, { timeout: 5000 });
  const sent = calls.filter(c => c.table === 'rpc/redeem_launch_code').map(c => JSON.parse(c.body).p_code);
  assert(sent.join() === 'APX-7K2M-XMH9', `sent: ${sent}`);
  await shots('paywall-code');
  redeem = { status: 'redeemed', discount_pct: 40 };
  claim = [{ discount_pct: 40, platform: 'android', claim_code: 'APX-7K2M-XMH9', redeemed: true }];
  await at('launch-code-apply').click();
  await at('launch-note').waitFor({ timeout: 10000 });
  assert(/Your 40% launch discount is on Annual/.test(await flat(at('launch-note'))), 'note');
  assert(/Test £29\.99 Test £17\.99 first year/i.test(await flat(at('pw-opt-annual'))), `annual: ${await flat(at('pw-opt-annual'))}`);
  assert(/^7-day free trial, then Test £17\.99 for the first year, then Test £29\.99 \/ year\./.test(await flat(at('pw-renews'))), `fine print: ${await flat(at('pw-renews'))}`);
  assert((await at('launch-code-toggle').count()) === 0 && (await at('launch-code-input').count()) === 0, 'code field still there with a card');
  assert(!/first year/i.test(await flat(at('pw-opt-monthly'))), 'monthly discounted');
  await shots('paywall-40');
  await close();

  // a card found by email is linked without a code
  claim = [{ discount_pct: 15, platform: 'android', claim_code: 'APX-7K2M-XMH8', redeemed: false }];
  redeem = { status: 'redeemed', discount_pct: 15 };
  await open();
  assert(/Test £25\.49/.test(await flat(at('pw-opt-annual'))), 'the 15% card');
  assert(JSON.parse(calls.filter(c => c.table === 'rpc/redeem_launch_code').at(-1).body).p_code === null, 'linked with a code');
  await close();

  // a card without a store offer: said; annual waits for the user's own choice, monthly does not
  claim = [{ discount_pct: 30, platform: 'android', claim_code: 'APX-7K2M-XMH7', redeemed: true }];
  await open();
  assert(/can’t be loaded/.test(await flat(at('launch-note'))) && (await at('pw-buy').isDisabled()), 'full price sold without asking');
  await shots('paywall-missing');
  await at('pw-opt-monthly').click();
  assert(await at('pw-buy').isEnabled(), 'monthly blocked');
  await at('pw-opt-annual').click();
  await at('launch-full-price').click();
  assert(await at('pw-buy').isEnabled(), 'full price not possible after choosing it');
  await close();

  // the check fails: said, with a retry that works
  claimFails = true;
  await open();
  assert(/couldn’t check/.test(await flat(at('launch-note'))), 'a failed check is silent');
  claimFails = false;
  claim = [{ discount_pct: 25, platform: 'android', claim_code: 'APX-7K2M-XMH6', redeemed: true }];
  await at('launch-retry').click();
  await page.waitForFunction(() => /Your 25%/.test(document.querySelector('[data-testid="launch-note"]')?.textContent || ''), null, { timeout: 10000 });
  await close();

  // Settings
  await openSettingsUi(page);
  await page.waitForSelector('[data-testid="new-settings"]', { timeout: 10000 });
  const row = page.locator('[data-testid="settings-launch-code"]');
  assert(/Redeem launch code/.test(await row.innerText()), 'settings row');
  await sleep(300);
  await shots('settings-row');
  await row.click();
  redeem = { status: 'account_has_claim', discount_pct: null };
  await page.locator('[data-testid="new-settings"] [data-testid="launch-code-input"]').fill('APX-7K2M-XMH9');
  await page.locator('[data-testid="new-settings"] [data-testid="launch-code-apply"]').click();
  await page.waitForFunction(() => /Each account can hold one/.test(document.querySelector('[data-testid="launch-code-msg"]')?.textContent || ''), null, { timeout: 5000 });
  await shots('settings-open');
  await page.keyboard.press('Escape');

  // trial and plans screens (onboarding, trial offer, out of scans)
  const demo = async (kind, want) => {
    await page.evaluate(async k => {
      const { mountOnboardingPro } = await import('/src/dev/ui/mountOnboardingPro.tsx');
      window.__closeOb = mountOnboardingPro(k);
    }, kind);
    const root = page.locator('[data-testid="dev-onboarding-pro-root"]');
    await root.locator('[data-testid="launch-note"]').waitFor({ timeout: 8000 });
    const text = await flat(root);
    assert(want.test(text), `${kind}: ${text}`);
    await sleep(700); // the screen slides in
    const wide = await root.evaluate(el => [...el.querySelectorAll('button, p, h1, h2, small, s, .lc-note, .ob-price')].filter(x => x.getBoundingClientRect().right > innerWidth + 1).map(x => `${x.tagName}.${x.className}`));
    assert(wide.length === 0, `${kind}: past the right edge: ${wide}`);
    await shots(kind);
    const buy = root.locator('[data-testid="ob-buy"]');
    const disabled = (await buy.count()) ? await buy.isDisabled() : null;
    await page.evaluate(() => window.__closeOb?.());
    return disabled;
  };
  await demo('trial-launch', /7 days free, then \$35\.99 for the first year, then \$59\.99\/year/);
  assert((await demo('plans-launch', /\$59\.99 \$35\.99 first year/i)) === false, 'plans: buy disabled');
  assert((await demo('plans-launch-missing', /can’t be loaded/)) === true, 'plans: full price sold without asking');
  const real = errors.filter(e => !/500|boom/.test(e));
  assert(real.length === 0, `console errors: ${real.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

// D65: the purchase funnel log and the app version per account, with Supabase's RPCs stubbed (mock offering: buying is
// refused, so the outcome logged is "failed"). Only fixed fields are sent; a failing log RPC changes nothing on screen.
test('funnel log (D65): offering_loaded, plans_seen, try/purchase tapped + result, trial_seen, out_of_scans_seen, app version; fixed fields only', async ({ page, errors }) => {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  await page.addInitScript(([me, exp]) => {
    localStorage.setItem('apex.proBilling', '1');
    localStorage.setItem('apex.monetization', '1');
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: {}, user_metadata: {} };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }));
  }, [ME, exp]);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: ME, aud: 'authenticated', role: 'authenticated' }) }));
  let failLog = false;
  const calls = await stubRest(page, c => {
    if (c.table === 'apex_entitlements') return { body: [] };
    if (c.table === 'rpc/log_funnel_event') return failLog ? { status: 500, body: { message: 'boom' } } : { status: 200, body: true };
    if (c.table === 'rpc/report_app_version') return { status: 200, body: true };
  });
  await bootApp(page);
  const monetizationOn = await page.evaluate(() => import('/src/ui/flags.ts').then(m => m.isMonetizationEnabled()));
  if (!monetizationOn) {
    console.log('      (VITE_MONETIZATION_ENABLED=false in this build: funnel screens are off; nothing to log)');
    return;
  }
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    s.setState({ user: { ...s.getState().user, id: me, freeScansUsedToday: 10, freeScansResetDate: today } });
  }, ME);
  const logs = () => calls.filter(c => c.table === 'rpc/log_funnel_event').map(c => JSON.parse(c.body));
  const has = (want) => logs().some(b => Object.entries(want).every(([k, v]) => b[k] === v));
  const waitLog = async (want, what) => {
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) {
      if (has(want)) return;
      await sleep(100);
    }
    assert(false, `${what} not logged: ${JSON.stringify(logs())}`);
  };

  // app version once after sign-in (web: no build, platform web)
  const t0 = Date.now();
  while (!calls.some(c => c.table === 'rpc/report_app_version') && Date.now() - t0 < 5000) await sleep(100);
  const versions = calls.filter(c => c.table === 'rpc/report_app_version').map(c => JSON.parse(c.body));
  assert(versions.length === 1, `report_app_version calls: ${JSON.stringify(versions)}`);
  assert(JSON.stringify(versions[0]) === JSON.stringify({ p_build: null, p_version_name: null, p_platform: 'web' }), `version fields: ${JSON.stringify(versions[0])}`);

  // the paywall sheet from Settings: offering_loaded (annual has a trial), plans_seen; Start free trial → tapped + result
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.openProPaywall('settings')));
  const pw = page.locator('[data-testid="pro-paywall"]');
  await pw.locator('[data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  await waitLog({ p_step: 'offering_loaded', p_source: 'settings', p_result: 'trial' }, 'offering_loaded');
  await waitLog({ p_step: 'plans_seen', p_source: 'settings' }, 'plans_seen (sheet)');
  await pw.locator('[data-testid="pw-buy"]').click();
  await pw.locator('[data-testid="pw-error"]').waitFor({ timeout: 5000 });
  await waitLog({ p_step: 'try_tapped', p_source: 'settings', p_plan: 'annual' }, 'try_tapped');
  await waitLog({ p_step: 'purchase_tapped', p_source: 'settings', p_plan: 'annual' }, 'purchase_tapped');
  await waitLog({ p_step: 'purchase_result', p_source: 'settings', p_plan: 'annual', p_result: 'failed' }, 'purchase_result');
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.closeProPaywall()));
  await pw.waitFor({ state: 'detached', timeout: 5000 });

  // the scan limit (scan_tiers_live off: the old screen with its Pro button) → out_of_scans_seen; its sheet → out_of_scans
  await page.evaluate(async () => {
    const { mountScanLimitPaywall } = await import('/src/dev/ui/mountScanLimitPaywall.tsx');
    window.__closeScanLimit = mountScanLimitPaywall();
  });
  await page.locator('[data-testid="dev-scan-limit-root"] [data-testid="scan-cap-pro"]').waitFor({ timeout: 5000 });
  await waitLog({ p_step: 'out_of_scans_seen', p_source: 'out_of_scans' }, 'out_of_scans_seen');
  await page.evaluate(() => window.__closeScanLimit?.());
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.openProPaywall('scan_cap')));
  await pw.locator('[data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  await waitLog({ p_step: 'plans_seen', p_source: 'out_of_scans' }, 'plans_seen (scan cap)');
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.closeProPaywall()));
  await pw.waitFor({ state: 'detached', timeout: 5000 });

  // the trial screen (onboarding's component): trial_seen once it shows, try_tapped on "Try for 0"
  await page.evaluate(async () => {
    const { mountOnboardingPro } = await import('/src/dev/ui/mountOnboardingPro.tsx');
    window.__closeOb = mountOnboardingPro('trial');
  });
  await page.locator('[data-testid="ob-try"]').waitFor({ timeout: 5000 });
  await waitLog({ p_step: 'trial_seen', p_source: 'onboarding' }, 'trial_seen');
  await page.locator('[data-testid="ob-try"]').click();
  await waitLog({ p_step: 'try_tapped', p_source: 'onboarding', p_plan: 'annual' }, 'try_tapped (trial screen)');
  await page.evaluate(() => window.__closeOb?.());

  // the same event again within the hour is not sent twice
  const n = logs().filter(b => b.p_step === 'offering_loaded' && b.p_source === 'settings').length;
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.openProPaywall('settings')));
  await pw.locator('[data-testid="pw-mock"]').waitFor({ timeout: 8000 });
  await sleep(400);
  assert(logs().filter(b => b.p_step === 'offering_loaded' && b.p_source === 'settings').length === n, 'offering_loaded sent twice within the hour');
  await page.evaluate(() => import('/src/features/pro/paywall.ts').then(m => m.closeProPaywall()));
  await pw.waitFor({ state: 'detached', timeout: 5000 });

  // offering_failed with a fixed code; a failing log RPC never reaches the screen
  failLog = true;
  const r = await page.evaluate(async () => {
    const f = await import('/src/features/funnel/funnelLog.ts');
    return f.logFunnel('offering_failed', 'plans', { reason: 'timeout' });
  });
  assert(r === true, 'offering_failed not queued');
  await waitLog({ p_step: 'offering_failed', p_source: 'plans', p_reason: 'timeout' }, 'offering_failed');
  failLog = false;

  // only fixed fields, never text
  const keys = 'p_app_build,p_plan,p_reason,p_result,p_source,p_step';
  for (const b of logs()) {
    assert(Object.keys(b).sort().join(',') === keys, `extra fields: ${JSON.stringify(b)}`);
    assert(b.p_app_build === null, `web build: ${JSON.stringify(b)}`);
  }
  const errs = errors.filter(e => !/Failed to load resource|status of 500/.test(e));
  assert(errs.length === 0, `console errors: ${errs.slice(0, 2).join(' | ')}`);
});

// Scans left (plan 2026-12-11): the server's count (get_my_scan_quota) and caps (get_app_config) on Home, the
// out-of-scans screen (plans for a free user, none for Pro), the 30/10 copy while scan_tiers_live is off.
test('scans left (2026-12-11, D54): Today Scans card from the server; 0 → out-of-scans with plans (free) / without (Pro day, month); tiers off unchanged', async ({ page, errors }) => {
  await page.addInitScript(() => {
    localStorage.setItem('apex.proBilling', '1');
    localStorage.setItem('apex.monetization', '1');
  });
  await bootApp(page);
  const iso = (d) => d.toISOString();
  const tomorrow = new Date(); tomorrow.setUTCHours(24, 0, 0, 0);
  const nextMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1));
  let cfg = { min_supported_version_code: 32, scan_tiers_live: true, scan_cap_free_daily: 5, scan_cap_pro_daily: 20, scan_cap_pro_monthly: 300 };
  const free = (used) => ({ is_pro: false, used, cap: 5, remaining: Math.max(0, 5 - used), used_month: 40, month_cap: null, remaining_month: null, resets_at: iso(tomorrow), month_resets_at: iso(nextMonth) });
  let quota = free(2);
  const calls = await stubRest(page, c => {
    if (c.table === 'rpc/get_app_config') return { status: 200, body: cfg };
    if (c.table === 'rpc/get_my_scan_quota') return { status: 200, body: quota };
    if (c.table === 'apex_entitlements') return { body: [] };
  });
  const reload = () => page.evaluate(async () => {
    const [{ loadAppConfig }, { loadScanQuota }] = await Promise.all([import('/src/features/update/appConfigClient.ts'), import('/src/features/scans/scanQuotaClient.ts')]);
    await loadAppConfig();
    await loadScanQuota();
  });
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me } });
    s.getState().setActiveTab('home');
  }, ME);
  await reload();
  // D54: the count is the Today strip's Scans card; its sheet has the line and the Pro copy (at 0 the card opens out-of-scans)
  const card = () => page.locator('[data-testid="today-scans"]').innerText();
  const sheetText = async () => {
    await page.locator('[data-testid="today-scans"]').click();
    await page.waitForSelector('[data-testid="sheet-scans"] [data-testid="scans-left-text"]', { timeout: 5000 });
    return { line: await page.locator('[data-testid="scans-left-text"]').innerText(), pro: await page.locator('[data-testid="sheet-scans-pro"]').innerText() };
  };
  const closeSheet = async () => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="sheet-scans"]', { state: 'detached', timeout: 5000 });
  };
  const proCopy = () => page.evaluate(async () => {
    const [{ scanCopy }, { useAppConfig }] = await Promise.all([import('/src/features/scans/scanQuota.ts'), import('/src/features/update/appConfigClient.ts')]);
    return scanCopy(useAppConfig.getState().config).homeProEntry;
  });
  // 1. free, 2 of 5 used: "3 scans left today"; the Pro line names the server's caps
  await page.waitForSelector('[data-testid="today-scans"]', { timeout: 8000 });
  assert(/Scans left\s+3\s+today/i.test(await card()), `card: ${await card()}`);
  assert(calls.some(c => c.table === 'rpc/get_my_scan_quota'), 'the count was not read from get_my_scan_quota');
  const t1 = await sheetText();
  assert(t1.line === '3 scans left today', `line: ${t1.line}`);
  assert(/20 scans a day instead of 5/.test(t1.pro) && !/30|10/.test(t1.pro), `sheet Pro line: ${t1.pro}`);
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/home-3-left.png' });
  await closeSheet();
  // 2. free, all 5 used: the line says when it resets and opens the out-of-scans screen with plans
  quota = free(5);
  await reload();
  await page.waitForFunction(() => /Scans left\s*0\s*Resets in/.test(document.querySelector('[data-testid="today-scans"]')?.innerText || ''), null, { timeout: 5000 });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/home-0-left.png' });
  // window 8: the scanner's gate (store → scanLimit.ts) follows the server, not the phone's count (0 used locally)
  const gate = () => page.evaluate(async () => {
    const { getFreeScansRemaining } = await import('/src/utils/scanLimit.ts');
    const s = window.useApexStore.getState();
    return { can: s.canStartFreeScan(), left: getFreeScansRemaining(s.user), localUsed: s.user.freeScansUsedToday || 0 };
  });
  const g0 = await gate();
  assert(g0.can === false && g0.left === 0, `scanner gate at server 0: ${JSON.stringify(g0)}`);
  // the shutter's path: ScanLimitPaywall (what ScannerModal opens) shows the out-of-scans screen while tiers are live
  await page.evaluate(async () => {
    const { mountScanLimitPaywall } = await import('/src/dev/ui/mountScanLimitPaywall.tsx');
    window.__closeScanLimit = mountScanLimitPaywall();
  });
  await page.waitForSelector('[data-testid="out-of-scans"]', { timeout: 8000 });
  assert((await page.locator('[data-testid="scan-cap-pro"]').count()) === 0, 'the old 30-a-day button showed with tiers live');
  // the dev helper's own wrapper (z-index 100) is empty: the layer renders through a portal; let clicks through to it
  await page.evaluate(() => { document.querySelector('[data-testid="dev-scan-limit-root"]').style.pointerEvents = 'none'; });
  await page.locator('[data-testid="oos-ok"]').click();
  await page.waitForSelector('[data-testid="out-of-scans-layer"]', { state: 'detached', timeout: 5000 });
  assert((await page.locator('[data-testid="dev-scan-limit-root"]').count()) === 0, 'OK did not close ScanLimitPaywall');
  await page.locator('[data-testid="today-scans"]').click();
  await page.waitForSelector('[data-testid="out-of-scans"]', { timeout: 8000 });
  assert((await upper(page.locator('[data-testid="oos-title"]'))) === "YOU'RE OUT OF SCANS FOR TODAY", 'free title');
  const freeLine = await page.locator('[data-testid="oos-line"]').innerText();
  assert(/^Free: 5 a day · resets in \d+(h \d+)?m$/.test(freeLine), `free line: ${freeLine}`);
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/out-of-scans-free.png' });
  await page.locator('[data-testid="oos-get-pro"]').click();
  await page.waitForSelector('[data-testid="ob-plans"]', { timeout: 8000 });
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/out-of-scans-plans.png' });
  await page.locator('[data-testid="ob-plans-back"]').click();
  await page.waitForSelector('[data-testid="out-of-scans"]', { timeout: 5000 });
  await page.locator('[data-testid="oos-ok"]').click();
  await page.waitForSelector('[data-testid="out-of-scans-layer"]', { state: 'detached', timeout: 5000 });
  // 3. Pro at the day cap: when it resets, no upsell
  quota = { is_pro: true, used: 20, cap: 20, remaining: 0, used_month: 120, month_cap: 300, remaining_month: 180, resets_at: iso(tomorrow), month_resets_at: iso(nextMonth) };
  await reload();
  await page.waitForFunction(() => /Scans left\s*0\s*Resets in/.test(document.querySelector('[data-testid="today-scans"]')?.innerText || ''), null, { timeout: 5000 });
  await page.locator('[data-testid="today-scans"]').click();
  await page.waitForSelector('[data-testid="out-of-scans"]', { timeout: 8000 });
  assert(/^Pro: 20 a day · resets in/.test(await page.locator('[data-testid="oos-line"]').innerText()), 'Pro day line');
  assert((await page.locator('[data-testid="oos-get-pro"]').count()) === 0, 'Pro was offered Pro');
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/out-of-scans-pro-day.png' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="out-of-scans-layer"]', { state: 'detached', timeout: 5000 });
  // 4. Pro with the month used up: the month is the limit
  quota = { ...quota, used: 3, remaining: 0, used_month: 300, remaining_month: 0 };
  await reload();
  await page.waitForFunction(() => /Scans left\s*0\s*Resets in/.test(document.querySelector('[data-testid="today-scans"]')?.innerText || ''), null, { timeout: 5000 });
  await page.locator('[data-testid="today-scans"]').click();
  await page.waitForSelector('[data-testid="out-of-scans"]', { timeout: 8000 });
  assert((await upper(page.locator('[data-testid="oos-title"]'))) === "YOU'RE OUT OF SCANS THIS MONTH", 'Pro month title');
  assert(/^300 scans a month · resets on /.test(await page.locator('[data-testid="oos-line"]').innerText()), 'Pro month line');
  await page.screenshot({ path: 'docs/ui-migration/visual-diff/scans/out-of-scans-pro-month.png' });
  await page.keyboard.press('Escape');
  // 5. Pro with plenty left, month tighter than the day: "12 scans left this month"
  quota = { ...quota, used: 2, remaining: 12, used_month: 288, remaining_month: 12 };
  await reload();
  await page.waitForFunction(() => /Scans left\s*12\s*this month/i.test(document.querySelector('[data-testid="today-scans"]')?.innerText || ''), null, { timeout: 5000 });
  const t5 = await sheetText();
  assert(t5.line === '12 scans left this month', `line: ${t5.line}`);
  await closeSheet();
  const gPro = await gate();
  assert(gPro.can === true && gPro.left === 12, `scanner gate, Pro 12 left this month: ${JSON.stringify(gPro)}`);
  // 6. a cap changed on the server: the copy follows it
  cfg = { ...cfg, scan_cap_free_daily: 3 };
  quota = { ...free(1), cap: 3, remaining: 2 };
  await reload();
  await page.waitForFunction(() => /Scans left\s*2\s*today/i.test(document.querySelector('[data-testid="today-scans"]')?.innerText || ''), null, { timeout: 5000 });
  const t6 = await sheetText();
  assert(t6.line === '2 scans left today' && /20 scans a day instead of 3/.test(t6.pro), `cap change: ${JSON.stringify(t6)}`);
  await closeSheet();
  // 7. tiers off: no line, today's copy (30 / 10)
  cfg = { ...cfg, scan_tiers_live: false };
  await reload();
  await page.waitForSelector('[data-testid="today-scans"]', { state: 'detached', timeout: 5000 });
  assert(/30 scans a day instead of 10/.test(await proCopy()), 'tiers off: old copy not used');
  const gOff = await gate();
  assert(gOff.left === 10 - gOff.localUsed, `tiers off: the scanner did not go back to the local 10: ${JSON.stringify(gOff)}`);
  // 8. a guest: no count requested, no line
  const before = calls.filter(c => c.table === 'rpc/get_my_scan_quota').length;
  cfg = { ...cfg, scan_tiers_live: true };
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, id: 'fixture-guest' } }));
  await reload();
  await sleep(300);
  assert(calls.filter(c => c.table === 'rpc/get_my_scan_quota').length === before, 'a guest asked for a server count');
  assert((await page.locator('[data-testid="today-scans"]').count()) === 0, 'a guest sees a server count');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

// ── D54 navigation map, P2: feed-first Home, post detail, inbox, search, tab scroll ──
// FIXTURE server answers (offline, local route stub): 4 posts by 3 spotters (U(1) is your friend), 2 chats, a search,
// 120 rank points this week, older pages on request. No photos (photo licence rule): media are local paths.
const homeFixture = async (page, { older = [] } = {}) => {
  const me = '00000000-0000-4000-8000-0000000000a1';
  const U = n => `00000000-0000-4000-8000-0000000000b${n}`;
  const prof = { 1: { id: U(1), username: 'night_racer', avatar_url: null, level: 14 }, 2: { id: U(2), username: 'v12_hunter', avatar_url: null, level: 8 }, 3: { id: U(3), username: 'nightowl_cars', avatar_url: null, level: 3 } };
  const row = (i, who, model, mins) => ({ id: `00000000-0000-4000-8000-00000000c${String(i).padStart(3, '0')}`, user_id: U(who), caption: `FIXTURE caption ${i}`, likes_count: i, comments_count: 0, created_at: new Date(Date.now() - mins * 60000).toISOString(), media_type: 'image', media_url: '/__fixture__/p.jpg', thumbnail_url: null, profiles: prof[who], garage: { id: `g${i}`, make: 'Fixture', model, rarity: 'rare', image_url: '', city: 'London', country: 'UK', horsepower: 600, top_speed_kmh: 320 } });
  const posts = [row(1, 1, 'One', 12), row(2, 2, 'Two', 95), row(3, 3, 'Three', 300), row(4, 1, 'Four', 900)];
  const olderRows = older.map((n, i) => row(100 + i, 2, `Older ${n}`, 2000 + i * 10));
  const calls = [];
  await page.route('**/rest/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split('/rest/v1/')[1];
    const q = decodeURIComponent(url.search);
    calls.push({ table, q, method: req.method() });
    const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, body: JSON.stringify(body) });
    if (table === 'conversation_members' && q.includes(`user_id=eq.${me}`)) return json([{ conversation_id: 'c1' }, { conversation_id: 'c2' }]);
    if (table === 'conversation_members') return json([{ conversation_id: 'c1', user_id: U(1) }, { conversation_id: 'c2', user_id: U(2) }]);
    if (table === 'messages' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '*/2' } });
    if (table === 'messages' && q.includes('conversation_id=in')) return json([
      { conversation_id: 'c1', sender_id: U(1), content: 'FIXTURE newest', created_at: new Date(Date.now() - 20 * 60000).toISOString(), read_at: null },
      { conversation_id: 'c1', sender_id: U(1), content: 'FIXTURE older', created_at: new Date(Date.now() - 25 * 60000).toISOString(), read_at: null },
      { conversation_id: 'c2', sender_id: me, content: 'FIXTURE mine', created_at: new Date(Date.now() - 2 * 86400000).toISOString(), read_at: null },
    ]);
    if (table === 'profiles' && q.includes('ilike')) return json([{ id: U(1), username: 'night_racer', avatar_url: null, level: 14, city: 'London' }]);
    if (table === 'profiles') return json([prof[1], prof[2]]);
    if (table === 'economy_ledger') return json([{ amount: 25 }, { amount: 60 }, { amount: 35 }]);
    if (table === 'friend_requests') return json([{ sender_id: me, receiver_id: U(1) }]);
    if (table === 'posts' && q.includes('created_at=lt')) return json(olderRows);
    if (table === 'posts' && q.includes('user_id=in')) return json(posts.filter(p => p.user_id === U(1)));
    if (table === 'posts' && q.includes('select=id,caption&')) return json([...posts, ...olderRows].map(p => ({ id: p.id, caption: p.caption })));
    if (table === 'posts') return json(posts);
    return json(req.method() === 'GET' ? [] : null);
  });
  await bootApp(page);
  await page.evaluate(m => {
    localStorage.setItem(`apex_last_streak_popup_${m}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ user: { ...s.user, id: m, username: 'fixture_spotter', streakDays: 4, streakLastAt: new Date().toISOString() }, feedPosts: [] });
    return s.fetchFeedPosts();
  }, me);
  await page.evaluate(() => { window.useApexStore.getState().setActiveTab('map'); });
  await page.evaluate(() => { window.useApexStore.getState().setActiveTab('home'); });
  await page.waitForSelector('[data-testid="today-strip"]', { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="feed-caption"]').length >= 4, null, { timeout: 10000 });
  return { me, U, calls };
};

test('home (D54): header search, bell, messages; Today strip cards in order, each opens its sheet; "+120 RP" from your ledger', async ({ page, errors }) => {
  await homeFixture(page);
  const cards = await page.locator('[data-testid="today-strip"] > button').evaluateAll(bs => bs.map(b => b.dataset.testid));
  assert(cards.join(',').startsWith('today-streak,') && cards.includes('today-spotlight') && cards.includes('today-quests') && cards.at(-1) !== 'today-streak', `strip: ${cards.join(',')}`);
  assert(cards.indexOf('today-week') > cards.indexOf('today-quests'), `"This week" is not after Quests: ${cards.join(',')}`);
  if (cards.includes('today-pro')) assert(cards.at(-1) === 'today-pro', `Apex Pro is not last: ${cards.join(',')}`);
  await page.waitForFunction(() => (document.querySelector('[data-testid="today-week"]')?.textContent || '').includes('+120 RP'), null, { timeout: 5000 });
  for (const [card, sheet] of [['today-spotlight', 'sheet-spotlight'], ['today-quests', 'sheet-quests'], ['today-week', 'sheet-week']]) {
    await page.locator(`[data-testid="${card}"]`).click();
    await page.waitForSelector(`[data-testid="${sheet}"]`, { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForSelector(`[data-testid="${sheet}"]`, { state: 'detached', timeout: 5000 });
  }
  // quests: the Daily spotlight plus at most 3 (not the whole pool)
  await page.locator('[data-testid="today-quests"]').click();
  await page.waitForSelector('[data-testid="sheet-quests"]', { timeout: 5000 });
  const questRows = await page.locator('[data-testid="sheet-quests"] [data-testid="quest-row"]').count();
  assert(questRows <= 3, `quests sheet lists ${questRows} quests`);
  await page.keyboard.press('Escape');
  // week sheet → Leaderboard layer
  await page.locator('[data-testid="today-week"]').click();
  await page.locator('[data-testid="sheet-week"] button:has-text("Leaderboard")').click();
  await page.waitForSelector('[data-testid="layer-rank-board"]', { timeout: 8000 });
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

test('home feed (D54): For you pages older posts at the end, then "You\'re all caught up"; Friends shows only friends; an old Feed jump lights Home', async ({ page, errors }) => {
  const { calls } = await homeFixture(page, { older: [1, 2, 3] });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="feed-caption"]').length >= 7, null, { timeout: 10000 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('text=You\'re all caught up').waitFor({ timeout: 8000 });
  assert(calls.some(c => c.table === 'posts' && c.q.includes('created_at=lt')), 'no older page was asked for');
  // a store refresh keeps the paged posts
  await page.evaluate(async () => { const s = window.useApexStore.getState(); await s.fetchFeedPosts(); const m = await import('/src/features/feed/feedPages.ts'); m.keepPagedPosts(); });
  assert((await page.evaluate(() => window.useApexStore.getState().feedPosts.length)) >= 7, 'a refresh dropped the paged posts');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[role="tab"]:has-text("Friends")').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="feed-caption"]').length === 2, null, { timeout: 8000 });
  const handles = await page.locator('[data-testid="home-feed"] button:has-text("@")').evaluateAll(bs => [...new Set(bs.map(b => b.textContent.trim()))]);
  assert(handles.length === 1 && handles[0] === '@night_racer', `Friends tab: ${handles.join(',')}`);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('social'));
  await page.waitForSelector('[data-testid="home-feed"]', { timeout: 5000 });
  assert((await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Home"]').getAttribute('aria-selected')) === 'true' || (await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Home"][aria-current]').count()) === 1, 'Home is not lit for an old Feed jump');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

test('post detail (D54): a caption opens the post (back top left); Comments opens the sheet; Escape closes the sheet first, then the post', async ({ page, errors }) => {
  await homeFixture(page);
  await page.locator('[data-testid="feed-caption"]').first().click();
  await page.waitForSelector('[data-testid="layer-post"][data-settled] [data-testid="post-detail"]', { timeout: 8000 });
  const back = await page.locator('[data-testid="layer-post-back"]').boundingBox();
  assert(back && back.x < 60 && back.y < 120, `back is not top left: ${JSON.stringify(back)}`);
  await page.locator('[data-testid="post-comments"]').click();
  await page.locator('text=/comments/i').first().waitFor({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await sleep(400);
  assert((await page.locator('[data-testid="layer-post"]').count()) === 1, 'Escape on the comments sheet closed the post too');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="layer-post"]', { state: 'detached', timeout: 5000 });
  // the comment count opens the post with the sheet
  await page.evaluate(async () => { const m = await import('/src/features/social/socialLayers.ts'); m.openPost(window.useApexStore.getState().feedPosts[0].id, true); });
  await page.waitForSelector('[data-testid="layer-post"] [data-testid="post-detail"]', { timeout: 8000 });
  await page.locator('[data-testid="layer-post-back"]').click({ force: true }).catch(() => {});
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

test('inbox and search (D54): the paper-plane lists your chats newest first with unread; a row opens the chat; search finds a spotter and opens the profile', async ({ page, errors }) => {
  await homeFixture(page);
  await page.waitForSelector('[data-testid="header-inbox-dot"]', { timeout: 8000 });
  await page.locator('[data-testid="header-inbox"]').click();
  await page.waitForSelector('[data-testid="inbox"][data-status="ready"]', { timeout: 8000 });
  const rows = await page.locator('[data-testid="inbox-row"]').allInnerTexts();
  assert(rows.length === 2 && /night_racer/.test(rows[0]) && /FIXTURE newest/.test(rows[0]) && /v12_hunter/.test(rows[1]), `inbox rows: ${JSON.stringify(rows)}`);
  assert((await page.locator('[data-testid="inbox-unread"]').first().innerText()) === '2', 'unread count');
  await page.locator('[data-testid="inbox-row"]').first().click();
  await page.waitForSelector('[data-testid="chat"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="chat"]', { state: 'detached', timeout: 5000 });
  await page.waitForSelector('[data-testid="inbox"]', { timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="layer-inbox"]', { state: 'detached', timeout: 5000 });
  await page.locator('[data-testid="header-search"]').click();
  await page.waitForSelector('[data-testid="layer-search"][data-settled]', { timeout: 8000 });
  await page.locator('[data-testid="search-input"]').fill('n');
  await sleep(500);
  assert((await page.locator('[data-testid="search-row"]').count()) === 0, 'one letter searched');
  await page.locator('[data-testid="search-input"]').fill('night');
  await page.waitForSelector('[data-testid="search-row"]', { timeout: 5000 });
  await page.locator('[data-testid="search-row"]').first().click();
  await page.waitForSelector('[data-testid="public-profile"]', { timeout: 8000 });
  assert(errors.filter(e => !/public profile|get_public_profile/i.test(e)).length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

test('tabs (D54): Home keeps its scroll while you visit Map; tapping the active tab again scrolls to the top', async ({ page, errors }) => {
  await homeFixture(page);
  await page.evaluate(() => window.scrollTo(0, 600));
  await sleep(300);
  const before = await page.evaluate(() => window.scrollY);
  await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Map"]').click();
  await sleep(800);
  await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Home"]').click();
  await page.waitForFunction(b => Math.abs(window.scrollY - b) < 4, before, { timeout: 5000 }).catch(() => {});
  const after = await page.evaluate(() => window.scrollY);
  assert(before > 100 && Math.abs(after - before) < 4, `Home scroll not kept: ${before} → ${after}`);
  await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Home"]').click();
  await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 5000 });
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

// ── D54 P3: Profile → Friends · Requests; rank plate → ladder → Leaderboard (Friends / City / Country / Global) ──
test('profile (D54): "n Friends" by the handle opens Friends · Requests; plate → ladder → Leaderboard with Friends / City / Country / Global; back returns', async ({ page, errors }) => {
  const me = '00000000-0000-4000-8000-0000000000a1';
  const U = n => `00000000-0000-4000-8000-0000000000b${n}`;
  await stubRest(page, c => {
    if (c.table === 'friend_requests' && c.query.includes('status=eq.accepted')) return { body: [{ sender_id: me, receiver_id: U(1) }, { sender_id: U(2), receiver_id: me }] };
    if (c.table === 'friend_requests') return { body: [] };
    if (c.table === 'profiles') return { body: [{ id: U(1), username: 'fixture_one', avatar_url: '', rank_points: 900, rank: 'Spotter', rank_tier: 1 }, { id: U(2), username: 'fixture_two', avatar_url: '', rank_points: 300, rank: 'Rookie', rank_tier: 1 }] };
    return undefined;
  });
  await bootApp(page);
  await page.evaluate(m => {
    localStorage.setItem(`apex_last_streak_popup_${m}`, new Date().toDateString());
    const s = window.useApexStore.getState();
    window.useApexStore.setState({ authStatus: 'AUTHENTICATED', user: { ...s.user, id: m } });
    s.setActiveTab('profile');
  }, me);
  const friends = page.locator('[data-testid="pf-friends"]');
  await friends.waitFor({ timeout: 8000 });
  assert((await friends.innerText()).trim() === '2 Friends', `friends count: ${await friends.innerText()}`);
  await friends.click();
  await page.waitForSelector('[data-testid="layer-friends"][data-settled] [data-testid="friends-board"]', { timeout: 8000 });
  const tabs = await page.locator('[data-testid="layer-friends"] [role="tab"]').allInnerTexts();
  assert(tabs.length === 2 && /friends/i.test(tabs[0]) && /requests/i.test(tabs[1]), `Friends layer tabs: ${tabs.join(',')}`);
  await page.locator('[data-testid="layer-friends-back"]').click();
  await page.waitForSelector('[data-testid="layer-friends"]', { state: 'detached', timeout: 3000 });
  await page.locator('[data-testid="pf-plate"]').click();
  await page.locator('[data-testid="rank-ladder-board"]').click({ timeout: 8000 });
  await page.waitForSelector('[data-testid="layer-rank-board"][data-settled] [data-testid="rank-board"]', { timeout: 8000 });
  const scopes = (await page.locator('[data-testid="layer-rank-board"] [role="tab"]').allInnerTexts()).map(t => t.trim().toLowerCase());
  assert(scopes.join(',') === 'friends,city,country,global', `board tabs: ${scopes.join(',')}`);
  await page.locator('[data-testid="layer-rank-board-back"]').click();
  await page.waitForSelector('[data-testid="layer-rank-board"]', { state: 'detached', timeout: 3000 });
  assert((await page.locator('[data-testid="rank-ladder"]').count()) === 1, 'back from the board did not return to the ladder');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="rank-ladder"]', { state: 'detached', timeout: 3000 });
  assert((await page.locator('[data-testid="new-profile"]').count()) === 1, 'not back on the Profile');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 375, height: 812 } } });

// ── Looks (DECISIONS D62): animated banners, avatar decorations, the chosen cover ──
// The Looks RPCs are answered by the page stub (stubRest); LOOKS_SHOTS=1 also saves screenshots to
// docs/ui-migration/visual-diff/looks/ (run with UI_E2E_ONLY=looks).
const LOOK_SHOTS = process.env.LOOKS_SHOTS === '1';
const lookShot = async (page, name) => {
  if (!LOOK_SHOTS) return;
  const dir = path.join(process.cwd(), 'docs/ui-migration/visual-diff/looks');
  fs.mkdirSync(dir, { recursive: true });
  await sleep(700);
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
};
const LK_CARD1 = '00000000-0000-4000-8000-0000000000c1';
const LK_CARD2 = '00000000-0000-4000-8000-0000000000c2';
// a local picture (no network): a grey car-photo stand-in
const lkPhoto = color => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="390" height="260"><rect width="390" height="260" fill="${color}"/><rect x="90" y="140" width="210" height="50" rx="20" fill="#222"/></svg>`)}`;
const bootLooks = async (page, { monetization = false } = {}) => {
  await page.addInitScript(m => {
    localStorage.setItem('apex.looks', '1');
    if (m) localStorage.setItem('apex.monetization', '1');
  }, monetization);
  await bootApp(page);
  await page.evaluate(([me, c1, c2, p1, p2]) => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    const card = (id, model, rarity, imageUrl) => ({ id, make: 'Fixture', model, rarity, rarityScore: 50, xpEarned: 100, imageUrl, cardNumber: `#F-${model}`, city: 'Leeds', country: 'GB', createdAt: '2026-11-01T00:00:00Z' });
    s.setState({ user: { ...s.getState().user, id: me, username: 'fixture_spotter', avatarUrl: '' }, garage: [card(c1, 'Supra', 'epic', p1), card(c2, 'Countach', 'legendary', p2), card('c-3', 'Golf', 'common', '')] });
  }, [ME, LK_CARD1, LK_CARD2, lkPhoto('#9aa3ad'), lkPhoto('#c9b28a')]);
};
const looksStub = (page, worn, { pro = false, extra = () => undefined } = {}) => stubRest(page, c => {
  const x = extra(c);
  if (x) return x;
  if (c.table === 'rpc/profile_looks') {
    const ids = JSON.parse(c.body).p_user_ids;
    return { status: 200, body: Object.entries(worn).filter(([id]) => ids.includes(id)).map(([id, w]) => ({ user_id: id, banner: w.banner ?? null, avatar_fx: w.fx ?? null, cover_card_id: w.cover ?? null })) };
  }
  if (c.table === 'rpc/claim_looks') {
    const w = worn[ME] ?? {};
    return { status: 200, body: { owned: ['lanes', 'lap', 'orbit', 'tread'], new: ['tread'], equipped: { banner: w.banner ?? null, fx: w.fx ?? null, cover: w.cover ?? null } } };
  }
  if (c.table === 'rpc/equip_look') {
    const { p_slot, p_item } = JSON.parse(c.body);
    if (p_item && ['nitro', 'drift', 'nightdrive', 'synthwave'].includes(p_item) && !pro) return { status: 403, body: { code: '42501', message: `apex looks: ${p_item} comes with Apex Pro` } };
    worn[ME] = { ...worn[ME], [p_slot === 'banner' ? 'banner' : 'fx']: p_item };
    return { status: 200, body: { slot: p_slot, item: p_item } };
  }
  if (c.table === 'rpc/set_profile_cover') {
    worn[ME] = { ...worn[ME], cover: JSON.parse(c.body).p_card };
    return { status: 200, body: { cover: JSON.parse(c.body).p_card } };
  }
  if (c.table === 'apex_entitlements') return { body: pro ? [{ is_pro: true, pro_expires_at: new Date(Date.now() + 864e5).toISOString() }] : [] };
});
const running = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].flatMap(e => e.getAnimations({ subtree: true })).filter(a => a.playState === 'running').length, sel);

test('looks (D62): flag off: no Looks call, no Looks icon, the plain profile', async ({ page, errors }) => {
  await bootApp(page);
  await page.evaluate(me => {
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
    const s = window.useApexStore;
    s.setState({ user: { ...s.getState().user, id: me } });
  }, ME);
  const calls = await looksStub(page, { [ME]: { banner: 'lanes', fx: 'orbit' } });
  await openProfile(page);
  await sleep(800);
  assert(!calls.some(c => /profile_looks|claim_looks/.test(c.table)), `Looks calls with the flag off: ${calls.map(c => c.table).join(',')}`);
  assert((await page.locator('[data-testid="pf-looks"], [data-testid="look-banner"], [data-testid="look-fx"], [data-testid="pf-cover-flip"]').count()) === 0, 'Looks UI shown with the flag off');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
});

test('looks (D62): own profile wears banner + decoration; the cover flips; the picker puts looks on, shows goals and Pro (monetisation ON)', async ({ page, errors }) => {
  await bootLooks(page, { monetization: true });
  const worn = { [ME]: { banner: 'lanes', fx: 'orbit' } };
  const calls = await looksStub(page, worn);
  await openProfile(page);
  const cover = page.locator('[data-testid="pf-cover"]');
  await page.waitForSelector('[data-testid="pf-cover"] [data-testid="look-banner"][data-look="lanes"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="new-profile"] [data-testid="look-fx"][data-look="orbit"] .pf-avatar', { timeout: 10000 });
  assert((await cover.getAttribute('data-side')) === 'banner', 'the cover does not start on the banner');
  assert((await page.locator('[data-testid="pf-cover-caption"]').count()) === 0, 'the caption shows over the banner');
  assert((await running(page, '[data-testid="pf-cover"] .lk')) > 0, 'the profile banner does not animate');
  const profileCalls = calls.filter(c => c.table === 'rpc/profile_looks');
  assert(profileCalls.length === 1 && JSON.parse(profileCalls[0].body).p_user_ids.includes(ME), `profile_looks calls: ${profileCalls.length}`);
  await lookShot(page, 'own-profile-banner');
  await page.click('[data-testid="pf-cover-flip"]');
  assert((await cover.getAttribute('data-side')) === 'photo', 'tap did not flip to the photo');
  assert(/Rarest find · Countach/.test(await page.locator('[data-testid="pf-cover-caption"]').innerText()), 'photo side caption');
  assert((await page.getAttribute('[data-testid="pf-cover-flip"]', 'aria-pressed')) === 'true', 'flip aria-pressed');
  await lookShot(page, 'own-profile-photo');
  await page.click('[data-testid="pf-cover-flip"]');
  assert((await cover.getAttribute('data-side')) === 'banner', 'second tap did not flip back');

  // the picker
  await page.click('[data-testid="pf-looks"]');
  await page.waitForSelector('[data-testid="layer-looks"][data-settled] [data-testid="looks-screen"]', { timeout: 10000 });
  assert(calls.some(c => c.table === 'rpc/claim_looks'), 'claim_looks not called on open');
  assert((await running(page, '.lkp-grid')) === 0, 'picker tiles animate (only the preview should)');
  await page.click('[data-testid="looks-tile-flag"]');
  assert(/Spot 25 cars · 3 \/ 25/.test(await page.locator('[data-testid="looks-goal"]').innerText()), `goal: ${await page.locator('[data-testid="looks-goal"]').innerText()}`);
  assert((await page.locator('[data-testid="looks-preview"] [data-testid="look-banner"][data-look="flag"]').count()) === 1, 'try-on preview did not change');
  await page.click('[data-testid="looks-tile-nightdrive"]');
  assert(/get apex pro/i.test(await page.locator('[data-testid="looks-action"]').innerText()), 'a Pro banner without Pro does not offer Apex Pro');
  await lookShot(page, 'picker-banner-pro');
  await page.click('[data-testid="looks-banner-none"]');
  await page.click('[data-testid="looks-action"]');
  for (let i = 0; i < 20 && !calls.some(c => c.table === 'rpc/equip_look'); i++) await sleep(100);
  const off = JSON.parse(calls.filter(c => c.table === 'rpc/equip_look').pop().body);
  assert(off.p_slot === 'banner' && off.p_item === null, `take off: ${JSON.stringify(off)}`);
  // avatar tab: put on an earned decoration
  await page.locator('[data-testid="looks-screen"] [role="tab"]', { hasText: /avatar/i }).click();
  await page.click('[data-testid="looks-tile-tread"]');
  assert(/new/i.test(await page.locator('[data-testid="looks-tile-tread"] .lkp-tag').innerText()), 'a newly earned look is not marked New');
  await page.click('[data-testid="looks-action"]');
  for (let i = 0; i < 20 && JSON.parse(calls.filter(c => c.table === 'rpc/equip_look').pop().body).p_item !== 'tread'; i++) await sleep(100);
  assert(JSON.parse(calls.filter(c => c.table === 'rpc/equip_look').pop().body).p_slot === 'fx', 'fx not equipped');
  await page.click('[data-testid="looks-tile-nitro"]');
  await lookShot(page, 'picker-avatar');
  // cover tab: choose a car
  await page.locator('[data-testid="looks-screen"] [role="tab"]', { hasText: /cover/i }).click();
  assert((await page.locator('[data-testid="looks-cover-card"]').count()) === 2, 'only cards with a photo can be the cover');
  await page.locator('[data-testid="looks-cover-card"]').first().click();
  await page.click('[data-testid="looks-action"]');
  for (let i = 0; i < 20 && !calls.some(c => c.table === 'rpc/set_profile_cover'); i++) await sleep(100);
  assert(JSON.parse(calls.find(c => c.table === 'rpc/set_profile_cover').body).p_card === LK_CARD1, 'set_profile_cover card');
  await lookShot(page, 'picker-cover');
  await page.click('[data-testid="layer-looks-back"]');
  await page.waitForSelector('[data-testid="layer-looks"]', { state: 'detached', timeout: 3000 });
  // back on the profile: what was saved shows at once
  await page.waitForSelector('[data-testid="new-profile"] [data-testid="look-fx"][data-look="tread"]', { timeout: 5000 });
  assert((await page.locator('[data-testid="pf-cover"] [data-testid="look-banner"]').count()) === 0, 'the banner is still on');
  assert((await page.locator('[data-testid="pf-cover-caption"]').innerText()).trim().endsWith('Supra') && !/Rarest/.test(await page.locator('[data-testid="pf-cover-caption"]').innerText()), 'the chosen cover is not shown');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 390, height: 844 } } });

test('looks (D62): monetisation OFF hides Pro looks in the picker; a Pro look you wear still shows', async ({ page, errors }) => {
  await bootLooks(page);
  await looksStub(page, { [ME]: { banner: 'nightdrive', fx: 'orbit' } }, { pro: true });
  await openProfile(page);
  await page.waitForSelector('[data-testid="pf-cover"] [data-testid="look-banner"][data-look="nightdrive"]', { timeout: 10000 });
  await lookShot(page, 'own-profile-pro-banner');
  await page.click('[data-testid="pf-looks"]');
  await page.waitForSelector('[data-testid="looks-screen"]', { timeout: 10000 });
  assert((await page.locator('[data-testid="looks-tile-synthwave"]').count()) === 0, 'Pro banners listed with monetisation off');
  assert((await page.locator('[data-testid="looks-tile-nightdrive"]').count()) === 1, 'the Pro banner you wear is not listed (cannot take it off)');
  assert((await page.locator('[data-testid="looks-screen"] .lkp-tag.pro').count()) <= 1, 'PRO tags shown with monetisation off');
  assert((await page.locator('text=Get Apex Pro').count()) === 0, 'Apex Pro offered with monetisation off');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 390, height: 844 } } });

test('looks (D62): another profile animates; the feed row is still; dark theme', async ({ page, errors }) => {
  await page.addInitScript(() => localStorage.setItem('apex.theme', 'dark'));
  await bootLooks(page);
  const calls = await looksStub(page, { [THEM]: { banner: 'synthwave', fx: 'nitro' } }, { extra: c => (c.table === 'rpc/get_public_profile' ? { status: 200, body: themPublic() } : c.table === 'profiles' && c.method === 'GET' ? { body: c.query.includes(THEM) ? [THEM_ROW] : [] } : undefined) });
  await openRival(page);
  await page.waitForSelector('[data-testid="public-profile"] [data-testid="look-banner"][data-look="synthwave"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="public-profile"] [data-testid="look-fx"][data-look="nitro"]', { timeout: 10000 });
  assert((await running(page, '[data-testid="public-profile"] .lk')) > 0, 'their profile does not animate');
  await lookShot(page, 'public-profile-dark');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="public-profile"]', { state: 'detached', timeout: 5000 });
  // the feed post header wears the same decoration, still
  const feedFx = page.locator('.lk-av.lk-still[data-look="nitro"]').first();
  await feedFx.waitFor({ timeout: 8000 });
  assert((await running(page, '.lk-still')) === 0, 'a still look animates in the feed');
  const batched = calls.filter(c => c.table === 'rpc/profile_looks');
  assert(batched.length >= 1 && batched.every(c => JSON.parse(c.body).p_user_ids.length <= 200), 'profile_looks not batched');
  await lookShot(page, 'feed-still-dark');
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { viewport: { width: 390, height: 844 } } });

test('looks (D62): reduced motion: nothing animates on a profile with a banner and decoration', async ({ page, errors }) => {
  await bootLooks(page);
  await looksStub(page, { [ME]: { banner: 'digidash', fx: 'drift' } }, { pro: true });
  await openProfile(page);
  await page.waitForSelector('[data-testid="pf-cover"] [data-testid="look-banner"][data-look="digidash"]', { timeout: 10000 });
  await sleep(500);
  await lookShot(page, 'own-profile-reduced-motion');
  // the cover is taller than the art: it fits the width (nothing at the sides is cut), sits at the bottom, sky above
  const fit = await page.evaluate(() => { const b = document.querySelector('[data-testid="pf-cover"] [data-testid="look-banner"]'); const i = b.querySelector('.lk-bi').getBoundingClientRect(), r = b.getBoundingClientRect(); return { fit: b.dataset.fit, bg: getComputedStyle(b).backgroundColor, left: Math.round(i.left - r.left), right: Math.round(r.right - i.right), bottom: Math.round(r.bottom - i.bottom) }; });
  assert(fit.fit === 'width' && fit.left === 0 && fit.right === 0 && fit.bottom === 0 && fit.bg === 'rgb(5, 7, 13)', `banner fit: ${JSON.stringify(fit)}`);
  assert((await running(page, '.lk')) === 0, `${await running(page, '.lk')} look animations running under reduced motion`);
  assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
}, { context: { reducedMotion: 'reduce', viewport: { width: 390, height: 844 } } });

// ── runner ──
// UI_E2E_PORT lets several parts run at the same time, each on its own port
const env = await startOffline({ port: Number(process.env.UI_E2E_PORT || 5197) });
const failDir = path.join(env.repo, 'docs/ui-migration/test-runs', `ui-e2e-${new Date().toISOString().replace(/[:.]/g, '-')}`);
let failed = 0;
// UI_E2E_PART=1 or 2 runs the first or second half (the whole suite outgrew one 10-minute run); unset runs all
const part = process.env.UI_E2E_PART;
const half = Math.ceil(tests.length / 2);
// UI_E2E_PART=2/4 runs the second of four parts
const [nth, of] = (part ?? '').split('/').map(Number);
const slice = of ? [Math.floor(((nth - 1) * tests.length) / of), Math.floor((nth * tests.length) / of)] : part === '1' ? [0, half] : part === '2' ? [half, tests.length] : [0, tests.length];
// UI_E2E_ONLY=<text> runs only the tests whose name contains it (for working on one test; the gate runs the halves)
const only = process.env.UI_E2E_ONLY;
const selected = only ? tests.filter(t => t.name.includes(only)) : tests.slice(...slice);
if (part) console.log(`part ${part}: tests ${slice[0] + 1}–${slice[1]} of ${tests.length}`);
try {
  for (const t of selected) {
    const ctx = await env.newContext(t.opts.context ?? {});
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|Error fetching feed posts: TypeError: Failed to fetch/.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    const startedAt = Date.now();
    try {
      await page.goto(`${env.origin}/dev/ui`, { waitUntil: 'load' });
      await page.waitForSelector('[data-demo="demo-progress"]', { timeout: 20000 });
      await sleep(300);
      await t.fn({ page, errors, blocked: env.blocked });
      console.log(`PASS  ${t.name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${t.name}\n      ${e.message.split('\n')[0]}`);
      // Keep the evidence of every failure, so an intermittent one is identified the first time it shows again
      // (2026-11-16: one unexplained 28/29 run whose output was not kept). Untracked folder, never committed.
      try {
        const n = String(tests.indexOf(t) + 1).padStart(2, '0');
        fs.mkdirSync(failDir, { recursive: true });
        fs.writeFileSync(path.join(failDir, `${n}-failure.txt`), [`test: ${t.name}`, `url: ${page.url()}`, `after: ${Date.now() - startedAt} ms`, '', String(e.stack || e.message), '', 'console errors:', ...errors].join('\n'));
        await page.screenshot({ path: path.join(failDir, `${n}-failure.png`) }).catch(() => { });
        console.log(`      evidence: ${path.relative(env.repo, failDir).replace(/\\/g, '/')}/${n}-failure.txt (+ .png)`);
      } catch { /* evidence is best effort; the FAIL line above stands */ }
    } finally {
      await ctx.close();
    }
  }
} finally {
  await env.close();
}
console.log(`\n${selected.length - failed}/${selected.length} ui e2e tests passed${part ? ` (part ${part})` : ''}`);
process.exit(failed ? 1 : 0);
