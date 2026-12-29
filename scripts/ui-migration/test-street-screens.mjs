// Offline checks for the street look on Profile, Leaderboard, Garage, the card, Settings and the scan (DECISIONS D68, D69).
//   node scripts/ui-migration/test-street-screens.mjs     all checks (own port, can run next to the other UI tests)
//   STREET_ONLY=<text>                                    only the checks whose name contains it
//   STREET_SHOTS=<folder>                                 only take the screenshots (375 / 390, light / dark)
// People, cards and photos are fixtures (public/spot_*.jpg). Nothing leaves this computer; the scan button is never pressed.
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const tests = [];
const test = (name, fn, opts = {}) => tests.push({ name, fn, opts });
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T = id => `[data-testid="${id}"]`;
const ME = '00000000-0000-4000-8000-0000000000aa';
const HANDLES = ['pitlane_mei', 'latebraker', 'flatsix.leo', 'kowloon.kerbs', 'rainlight', 'nightshift_spotter', 'doubleclutch', 'tunnelrun', 'apexhunter', 'a_really_really_long_spotter_handle'];
const POINTS = [4980, 4610, 3875, 2960, 2310, 2140, 1790, 1420, 900, 120];
let server = { points: 2140, rows: 10 };

async function boot(page, { theme = 'light', motion = { cars: 'on' }, points = 2140, rows = 10, seen = null } = {}) {
  server = { points, rows };
  const mine = { points, rows };
  await page.addInitScript(
    ({ ME, theme, motion, seen }) => {
      if (sessionStorage.getItem('fixture')) return;
      sessionStorage.setItem('fixture', '1');
      const all = {
        apex_onboarding_v2_completed: 'true',
        apex_user_session: JSON.stringify({ id: ME, username: 'nightshift_spotter', displayName: 'Kai' }),
        'apex.newUi': '1',
        'apex.motionTip': '1',
        'apex.theme': theme,
        'apex.motion': JSON.stringify(motion),
        [`apex_last_streak_popup_${ME}`]: new Date().toDateString(),
        ...(seen === null ? {} : { [`apex.rankroad.v1.${ME}`]: String(seen) }),
      };
      for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
    },
    { ME, theme, motion, seen },
  );
  await page.route('**/rest/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split('/rest/v1/')[1];
    const q = decodeURIComponent(url.search);
    const json = (body, headers = {}) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: body === null ? '' : JSON.stringify(body) });
    if (table === 'rpc/sync_my_rank_points') return json({ rank_points: mine.points, rank: 'Hunter', rank_tier: 2, rank_changed: false, awarded: [], season: { id: 's1', name: 'Season 1', starts_at: '2026-12-10T16:00:00Z', ends_at: '2027-03-10T16:00:00Z' } });
    if (table === 'profiles' && req.method() === 'HEAD') return json(null, { 'content-range': '*/5' });
    if (table === 'profiles' && q.includes('rank_points=gt'))
      return json(HANDLES.slice(0, mine.rows).map((username, i) => ({ id: username === 'nightshift_spotter' ? ME : `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`, username, avatar_url: '', rank_points: POINTS[i], rank: i < 3 ? 'Tracker' : 'Hunter', rank_tier: 1 + (i % 3) })));
    if (req.method() === 'GET') return json(/vnd\.pgrst\.object/.test(req.headers().accept || '') ? {} : []);
    return json(null);
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector(T('home-feed'), { timeout: 25000 });
  await page.evaluate(async ME => {
    await (await import('/src/features/feed/feedSync.ts')).settleFeedSync?.();
    const card = (id, make, model, rarity, img, extra = {}) => ({ id, make, model, rarity, rarityScore: 50, imageUrl: img, city: 'Central', country: 'HK', cardNumber: '#0042', yearEstimate: '2020', xpEarned: 180, createdAt: '2026-12-01T00:00:00Z', identificationStatus: 'identified', aiConfidence: 0.95, ...extra });
    const s = window.useApexStore.getState();
    window.useApexStore.setState({
      user: { ...s.user, id: ME, username: 'nightshift_spotter', displayName: 'Kai', level: 14, xp: 2140, totalSpots: 86, streakDays: 12, driverTitle: 'Night hunter', city: 'Hong Kong', country: 'Hong Kong', bio: '' },
      friends: [],
      garage: [
        card('g1', 'McLaren', '570S', 'mythic', '/spot_mclaren.jpg', { horsepower: 562, topSpeedKmH: 328, zeroToHundredSec: 3.2, torqueNm: 600, kerbWeightKg: 1440, bodyStyle: 'Coupe', productionYears: '2015–2021', engine: '3.8L V8 twin turbo' }),
        card('g2', 'Ferrari', '458 Italia', 'legendary', '/spot_ferrari458.jpg', { horsepower: 562 }),
        card('g3', 'Toyota', 'Supra', 'epic', '/spot_supra.jpg'),
        card('g4', 'Porsche', '911', 'rare', '/spot_porsche996.jpg', { horsepower: 300, topSpeedKmH: 280, zeroToHundredSec: 5.2 }),
        card('g5', 'Mercedes-Benz', 'SLR McLaren Stirling Moss Edition Roadster', 'uncommon', '/spot_porsche997.jpg'),
        card('g6', 'Honda', 'Civic', 'common', '/missing.jpg'),
      ],
    });
  }, ME);
}
const store = (page, fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.useApexStore.getState(), a), [fn, arg]);
const syncRank = page => page.evaluate(async () => (await import('/src/features/rank/rankClient.ts')).syncRank(false));
async function openProfile(page) {
  await store(page, "s.setActiveTab('profile')");
  await page.waitForSelector(T('new-profile'), { timeout: 10000 });
}
async function openGarage(page) {
  await store(page, "s.setActiveTab('garage')");
  await page.waitForSelector('.gr-grid .sk-card', { timeout: 10000 });
}
async function openBoard(page) {
  await syncRank(page);
  await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).openRankBoard());
  await page.waitForSelector(`${T('rank-board')}[data-status="ready"]`, { timeout: 10000 });
}
async function openCard(page, i = 0) {
  await store(page, 's.setSelectedCardForDetail(s.garage[a])', i);
  await page.waitForSelector(T('card-close'), { timeout: 10000 });
}
async function openSettings(page) {
  await store(page, 's.setSettingsModalOpen(true)');
  await page.waitForSelector(T('new-settings'), { timeout: 10000 });
}
const mountReveal = (page, i, extra = {}) =>
  page.evaluate(
    async ([i, extra]) => {
      const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
      const s = window.useApexStore.getState();
      window.__closeReveal = mountReveal({ ...s.garage[i], id: 'new-find', ...extra });
    },
    [i, extra],
  );
const mountScan = (page, preview = null) =>
  page.evaluate(async p => {
    const { mountScanOverlay } = await import('/src/dev/ui/mountScanOverlay.tsx');
    window.__closeScan = mountScanOverlay('analysing', '/spot_porsche996.jpg', p);
  }, preview);
const bg = (page, sel) => page.locator(sel).first().evaluate(e => getComputedStyle(e).backgroundColor);
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Text against the colour behind it, for every visible piece of text that stands on a plain colour. */
const lowContrast = (page, root) =>
  page.locator(root).first().evaluate(el => {
    const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgba = c => {
      cv.clearRect(0, 0, 1, 1);
      cv.fillStyle = c;
      cv.fillRect(0, 0, 1, 1);
      return [...cv.getImageData(0, 0, 1, 1).data];
    };
    const lum = c => c.slice(0, 3).map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const out = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      if (!n.textContent.trim() || !p.checkVisibility({ opacityProperty: true }) || p.closest('.sk-card, .rk-race, .pf-cover, svg, [aria-hidden="true"], :disabled, .ui-seg-item[aria-checked="true"], .ui-seg-item[aria-selected="true"]') || /^\s*AUTH:/.test(p.closest('button')?.textContent || '')) continue; // the AUTH badge exists in dev builds only
      let b = p;
      let back = null;
      for (; b; b = b.parentElement) {
        const s = getComputedStyle(b);
        if (s.backgroundImage !== 'none') break;
        const c = rgba(s.backgroundColor);
        if (c[3] > 250) { back = c; break; }
      }
      if (!back) continue;
      const s = getComputedStyle(p);
      const [a, z] = [lum(rgba(s.color)), lum(back)];
      const r = (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05);
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 700);
      if (r < (big ? 3 : 4.5)) out.push(`"${n.textContent.trim().slice(0, 24)}" ${r.toFixed(2)}`);
    }
    return out;
  });

test('garage: street ground and header, tiers in the same order, shaped cards, no sideways scroll', async ({ page }) => {
  await boot(page);
  await openGarage(page);
  assert((await bg(page, '.sk-base')) === 'rgb(242, 197, 92)', `ground ${await bg(page, '.sk-base')}`);
  assert((await page.locator('.gr-count').innerText()) === '6 cards, 1,080 XP', await page.locator('.gr-count').innerText());
  assert((await page.locator('.gr-tier').allInnerTexts()).join() === 'All,Mythic,Legendary,Epic,Rare,Uncommon,Common', 'tier order');
  assert((await page.locator('.gr-grid .sk-card').count()) === 6 && (await page.locator('.gr-locked').count()) === 1, 'cards');
  const shapes = await page.locator('.gr-grid .sk-frame').evaluateAll(els => new Set(els.map(e => getComputedStyle(e).clipPath)).size);
  assert(shapes === 6, `${shapes} different shapes for 6 tiers`);
  assert((await wide(page)) <= 0, 'the page scrolls sideways');
  await page.click('.gr-tier:has-text("Epic")');
  await sleep(100);
  assert((await page.locator('.gr-grid .sk-card').count()) === 1, 'tier filter');
  await page.click('.gr-tier:has-text("All")');
  await page.locator('.gr-grid .sk-card').first().click();
  await page.waitForSelector(T('card-close'), { timeout: 8000 });
  await page.click(T('card-close'));
});

// D71: bars of a phone with a 48 px system bar at the bottom and a 32 px one at the top
const phoneBars = async page => (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 48 } });

test('profile (D71): scrolled to the end, "Posts" is above the tab bar and the scan button, also over a phone bar', async ({ page }) => {
  await boot(page);
  await phoneBars(page);
  await store(page, "s.setActiveTab('profile')");
  await page.waitForSelector(T('new-profile'));
  await sleep(500);
  await page.evaluate(() => scrollTo(0, 1e6));
  await sleep(300);
  const [last, scan] = await page.evaluate(() => [[...document.querySelectorAll('.pf-pad > *')].at(-1).getBoundingClientRect().bottom, document.querySelector('[aria-label="Scan a car"]').getBoundingClientRect().top]);
  assert(last <= scan, `the last line ends at ${last}, the scan button starts at ${scan}`);
});

test('map (D71): street controls and sheet, at least 44 px, and the map page does not scroll', async ({ page }) => {
  await boot(page);
  await phoneBars(page);
  await store(page, "s.setActiveTab('map')");
  await page.waitForSelector(T('map-header'));
  await sleep(500);
  assert((await page.locator('.ms-top.street, .nb-root.street').count()) === 2, 'the map controls are plain');
  const h = await page.evaluate(() => [document.querySelector('[data-testid="map-search"]').offsetHeight, document.documentElement.scrollHeight - innerHeight]);
  assert(h[0] >= 44 && h[1] <= 0, `search ${h[0]} px, page scrolls ${h[1]} px`);
});

test('scanner (D71): "Live Viewfinder" is centred, clear of the scans pill and the buttons; at 360 px too', async ({ page }) => {
  await page.addInitScript(() => {
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 1280;
    c.getContext('2d');
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => c.captureStream(5);
  });
  await boot(page);
  await page.evaluate(() => window.useApexStore.setState({ user: { ...window.useApexStore.getState().user, isPremium: false }, scannerOpen: true, canStartFreeScan: () => true }));
  await page.waitForSelector(T('viewfinder-label'), { timeout: 15000 });
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await sleep(300);
    const r = await page.evaluate(() => {
      const box = e => e.getBoundingClientRect().toJSON();
      const pill = [...document.querySelectorAll('div,span')].filter(e => /free scans? left today$/.test(e.textContent.trim())).at(-1);
      return { label: box(document.querySelector('[data-testid="viewfinder-label"]')), pill: pill && box(pill), buttons: ['Exit scanner', 'Switch Camera', 'Toggle Flashlight'].map(l => document.querySelector(`[aria-label="${l}"]`)).filter(Boolean).map(box) };
    });
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    assert(Math.abs(r.label.left + r.label.width / 2 - width / 2) <= 1, `${width}: label not centred ${JSON.stringify(r.label)}`);
    assert(r.pill && !hit(r.label, r.pill), `${width}: label on the scans pill ${JSON.stringify(r.pill)}`);
    assert(r.buttons.length >= 1 && r.buttons.every(b => b.width >= 44 && b.height >= 44 && !hit(b, r.label) && !hit(b, r.pill)), `${width}: buttons ${JSON.stringify(r.buttons)}`);
  }
});

test('card detail: tier colour, only known numbers, flip keeps the shape, buttons at least 44 px', async ({ page }) => {
  await boot(page);
  await openGarage(page);
  await openCard(page, 2); // no numbers on this one
  const root = '.street-tier';
  assert((await bg(page, root)) === 'rgb(183, 148, 255)', `epic ground ${await bg(page, root)}`);
  assert(!/525 hp|296 km|3\.2 s|1450 kg/.test(await page.locator(root).innerText()), 'a made-up number is shown');
  await page.locator('.cd-tabs button', { hasText: 'specs' }).click();
  assert(/Not known/.test(await page.locator('.cd-rows').innerText()), 'missing specs do not say so');
  const small = await page.locator(`${root} button:visible`).evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 43.5 && !e.closest('.sk-card')).map(e => e.innerText || e.title));
  assert(small.length === 0, `small buttons: ${small}`);
  await page.click(T('card-close'));
  await openCard(page, 0);
  assert(/562/.test(await page.locator(T('card-numbers')).innerText()), 'hp under the card');
});

test('contrast: Garage, card, Settings, Profile, Leaderboard and New find are readable in light and dark', async ({ page }) => {
  const bad = [];
  await boot(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate(async t => (await import('/src/ui/themeMode.ts')).setThemeMode(t), theme);
    const look = async (name, sel) => {
      await sleep(400);
      bad.push(...(await lowContrast(page, sel)).map(b => `${theme} ${name}: ${b}`));
    };
    await openGarage(page);
    await look('garage', '#root');
    for (const i of [0, 1, 2, 3, 4, 5]) {
      await openCard(page, i);
      await look(`card ${i}`, '.street-tier');
      await page.click(T('card-close'));
    }
    await openProfile(page);
    await look('profile', T('new-profile'));
    await openBoard(page);
    await look('board', T('layer-rank-board'));
    await page.keyboard.press('Escape');
    await sleep(400);
    await openSettings(page);
    await look('settings', T('new-settings'));
    await page.keyboard.press('Escape');
    for (const i of [0, 1, 2, 3, 4]) {
      await mountReveal(page, i);
      await page.waitForSelector(T('reveal-add'), { timeout: 5000 });
      await sleep(800);
      await look(`reveal ${i}`, T('dev-reveal-root'));
      await page.evaluate(() => window.__closeReveal());
    }
  }
  assert(bad.length === 0, bad.slice(0, 12).join(' | '));
});

test('rank road: the car drives from the last seen points to the new ones once; not without a gain, not with cars off', async ({ page }) => {
  const driving = () => page.locator(`${T('rk-road')} .rk-car`).evaluate(e => e.getAnimations().length);
  await boot(page, { seen: 2000 });
  await openProfile(page);
  await syncRank(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="rk-road"] .rk-car')?.getAnimations().length > 0, null, { timeout: 4000 });
  assert((await page.locator(T('pf-plate-gain')).innerText()) === '+140', `gain: ${await page.locator(T('pf-plate-gain')).innerText()}`);
  await sleep(2900);
  assert((await driving()) === 0, 'the car never parks');
  await store(page, "s.setActiveTab('home')");
  await openProfile(page);
  await sleep(200);
  assert((await driving()) === 0, 'it drives again without new points');
  await page.evaluate(ME => localStorage.setItem(`apex.rankroad.v1.${ME}`, '1900'), ME);
  await page.evaluate(async () => (await import('/src/ui/motionPref.ts')).setMotionPrefs({ cars: 'off' }));
  await store(page, "s.setActiveTab('home')");
  await openProfile(page);
  await sleep(200);
  assert((await driving()) === 0, 'Moving cars is off, but the car drives');
});

test('leaderboard: night in both themes, three cars, places 1 to 3 above the list; fewer than three spotters work; cars off = still', async ({ page }) => {
  await boot(page);
  await openBoard(page);
  assert((await page.locator(T('rk-leader')).count()) === 3 && (await page.locator(T('rk-row')).count()) === 7, 'top 3 and the rest');
  assert((await page.locator(`${T('rk-row')} .rk-n`).first().innerText()) === '4', 'the list does not start at 4');
  const tags = await page.locator(T('rk-leader')).evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height]; }));
  assert(tags.every(([l, r, h]) => l >= 0 && r <= 390 && h >= 43.5), `name tags: ${JSON.stringify(tags)}`);
  const moving = () => page.locator(T('rk-race')).evaluate(e => e.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length);
  assert((await moving()) > 0, 'the race stands still');
  await page.evaluate(async () => (await import('/src/ui/motionPref.ts')).setMotionPrefs({ cars: 'off' }));
  await sleep(100);
  assert((await moving()) === 0, 'Moving cars is off, but the race moves');
});

test('leaderboard: one spotter only', async ({ page }) => {
  await boot(page, { rows: 1 });
  await openBoard(page);
  assert((await page.locator(T('rk-leader')).count()) === 1 && (await page.locator(T('rk-row')).count()) === 0, 'one leader');
});

test('scan: the photo folds into the card, a tap skips it, the switch turns it off; a missing photo still lands', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => Promise.all([import('/src/components/scanner/DiscoveryReveal.tsx'), import('/src/dev/ui/mountReveal.tsx')]));
  await mountReveal(page, 3);
  await page.waitForSelector(T('reveal-fold'), { timeout: 3000 });
  await page.waitForFunction(() => document.querySelector('.rv-fold-photo')?.getAnimations().length > 0, null, { timeout: 3000 });
  await page.waitForSelector(T('reveal-fold'), { state: 'detached', timeout: 3000 });
  await sleep(800);
  assert((await page.locator('.rv-tilt').evaluate(e => getComputedStyle(e).opacity)) === '1', 'the card is not shown after the fold');
  await page.evaluate(() => window.__closeReveal());
  await mountReveal(page, 3);
  await page.locator(T('dev-reveal-root')).click({ position: { x: 180, y: 300 } });
  await page.waitForSelector(`${T('reveal-card')}[data-landed]`, { timeout: 300 });
  assert((await page.locator(T('reveal-fold')).count()) === 0, 'a tap did not skip the fold');
  await page.evaluate(() => window.__closeReveal());
  await mountReveal(page, 5); // its photo cannot load
  await page.waitForSelector(T('reveal-add'), { timeout: 3000 });
  await page.evaluate(() => window.__closeReveal());
  await page.evaluate(async () => (await import('/src/ui/motionPref.ts')).setMotionPrefs({ scan: false }));
  await mountReveal(page, 3);
  await page.waitForSelector(T('reveal-add'), { timeout: 1000 });
  assert((await page.locator(T('reveal-fold')).count()) === 0, 'the switch is off, but the photo folds');
  await page.evaluate(() => window.__closeReveal());
});

test('settings: same rows, bigger; the scan switch is on the Animations page', async ({ page }) => {
  await boot(page);
  await openSettings(page);
  assert((await bg(page, T('new-settings'))) === 'rgb(242, 197, 92)', 'ground');
  await sleep(300);
  assert((await page.locator(T('settings-body')).evaluate(e => e.scrollWidth - e.clientWidth)) <= 0, 'Settings scrolls sideways');
  await page.click(T('settings-animations'));
  const sw = page.locator('[role="switch"][aria-label="Scan and new find"]');
  await sw.click({ timeout: 5000 });
  assert(await page.evaluate(() => document.documentElement.dataset.motionOff.split(' ').includes('scan')), 'the switch did nothing');
});

// ---- the pages inside Profile (D69) ----
const openLayer = (page, l) => page.evaluate(async l => void (await import('/src/features/social/socialLayers.ts')).openLayer(l), l);
const noSideways = (page, what) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth).then(n => assert(n <= 0, `${what} is ${n}px wider than the phone`));
const LONG = 'a_really_really_long_spotter_handle';
const aPost = (id, x) => ({
  id, user: { id: '00000000-0000-4000-8000-000000001009', username: LONG, avatarUrl: '', level: 31 }, mediaType: 'image', mediaUrl: '/spot_ferrari458.jpg',
  likesCount: 3, commentsCount: 1, isLiked: false, createdAt: new Date().toISOString(),
  comments: [{ id: 'c1', user: { id: 'x1', username: LONG, avatarUrl: '', level: 9 }, text: 'Nice one', likesCount: 0, isLiked: false, createdAt: '21:58' }], ...x,
});

for (const theme of ['light', 'dark'])
  test(`profile pages (D69): every page wears the street look and fits a 375 px phone, ${theme}`, async ({ page }) => {
    await boot(page, { theme });
    for (const [layer, sel] of [
      [{ kind: 'ladder' }, T('rank-ladder')], [{ kind: 'stats' }, T('all-stats')], [{ kind: 'editProfile' }, T('edit-profile')],
      [{ kind: 'friends' }, T('friends-board')], [{ kind: 'inbox' }, T('layer-inbox')], [{ kind: 'search' }, T('layer-search')],
    ]) {
      await openLayer(page, layer);
      await page.waitForSelector(sel, { timeout: 15000 });
      const bg = await page.locator(sel).first().evaluate(e => getComputedStyle(e.closest('.street') || e.querySelector('.street') || e).getPropertyValue('--bg').trim());
      assert(bg === (theme === 'light' ? '#f2c55c' : '#13151f'), `${layer.kind} is not in the street look: ${bg}`);
      await noSideways(page, layer.kind);
      await page.evaluate(async () => {
        const m = await import('/src/features/social/socialLayers.ts');
        for (const l of [...m.useSocialLayers.getState().stack]) m.closeLayer(l.id);
      });
    }
  }, { viewport: { width: 375, height: 812 } });

test('ranks (D69): the car stands on your own step only', async ({ page }) => {
  await boot(page);
  await openLayer(page, { kind: 'ladder' });
  await page.waitForSelector('.rk-steps li.mine .rk-car-flat img', { timeout: 15000 });
  assert((await page.locator('.rk-steps .rk-car-body').count()) === 1, 'more than one car');
});

test('badges (D69): the medal filter works, and back closes the window before the page', async ({ page }) => {
  await boot(page);
  await openLayer(page, { kind: 'stats' });
  await page.click(T('st-badges-open'));
  await page.waitForSelector(T('badges-window'), { timeout: 15000 });
  const all = await page.locator(T('badge-row')).count();
  await page.click(`${T('badges-window')} button:has-text("Gold (")`);
  const medals = await page.locator(T('badge-row')).evaluateAll(els => els.map(e => e.dataset.medal));
  assert(medals.length > 0 && medals.length < all && medals.every(m => m === 'gold'), `gold filter: ${medals.length} of ${all}`);
  await noSideways(page, 'badges');
  await page.goBack();
  await page.waitForSelector(T('badges-window'), { state: 'detached', timeout: 5000 });
  assert((await page.locator(T('all-stats')).count()) === 1, 'back closed All stats too');
});

test('post (D69): a picture stays a picture, a card shows its whole caption, long names fit', async ({ page }) => {
  await boot(page);
  const caption = 'Two hours at the Peak for this one and every minute was worth it, thanks for the tip everyone';
  const card = { id: 'k1', make: 'Ferrari', model: '458 Italia', rarity: 'legendary', imageUrl: '/spot_ferrari458.jpg', city: 'Central' };
  await page.evaluate(posts => window.useApexStore.setState({ feedPosts: posts }), [aPost('pic', { caption }), aPost('crd', { caption, card, mediaUrl: card.imageUrl })]);
  await openLayer(page, { kind: 'post', postId: 'pic' });
  const post = `${T('post-detail')} ${T('feed-post')}`;
  await page.waitForSelector(post, { timeout: 15000 });
  assert((await page.locator(post).getAttribute('data-kind')) === 'photo', 'a picture post turned into a card');
  await noSideways(page, 'post');
  await openLayer(page, { kind: 'post', postId: 'crd' });
  await page.waitForSelector(`${T('post-detail')}[data-post=crd]`, { timeout: 15000 });
  assert((await page.locator(`${T('post-detail')}[data-post=crd] ${T('feed-post')}`).getAttribute('data-kind')) === 'card', 'a posted card is not a card');
  assert((await page.locator(T('post-caption')).innerText()) === caption, 'the caption is cut');
  await page.locator(T('post-comments')).last().click();
  await page.waitForSelector(T('comment-row'), { timeout: 15000 });
  await sleep(500);
  const row = await page.locator(T('comment-row')).first().evaluate(e => ({ over: e.scrollWidth - e.clientWidth, flag: e.querySelector('[title="Report comment"]').getBoundingClientRect().right }));
  assert(row.over <= 0 && row.flag <= 375, `a long name pushes the buttons out: ${JSON.stringify(row)}`);
  await page.click('[title="Report comment"]');
  await page.waitForSelector('.mod.street', { timeout: 5000 });
}, { viewport: { width: 375, height: 812 } });

// ── screenshots ──
test('share sheet and new post (D70): street look day and night, nothing too wide, caption layers line up', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    if (theme === 'light') await boot(page, { theme });
    else await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const ground = theme === 'light' ? 'rgb(242, 197, 92)' : 'rgb(19, 21, 31)';
    const bg = sel => page.locator(sel).evaluate(e => getComputedStyle(e).backgroundColor);
    await page.evaluate(async () => (await import('/src/features/share/shareBridge.ts')).requestPostShare({ id: '00000000-0000-4000-8000-0000000000dd', user: { id: 'u2', username: 'latebraker' }, caption: '', cards: [], likes: 0, comments: [], createdAt: '2026-12-01T00:00:00Z' }));
    await page.waitForSelector(T('share-sheet'), { timeout: 15000 });
    assert((await bg('.sh-root .ui-sheet')) === ground, `${theme}: share sheet colour`);
    await page.keyboard.press('Escape');
    await page.waitForSelector(T('share-sheet'), { state: 'detached' });
    await page.locator(T('feed-share-spot')).click();
    await page.waitForSelector(T('composer'), { timeout: 15000 });
    await sleep(400);
    assert((await bg('.cp-sheet')) === ground, `${theme}: new post colour`);
    const r = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const type = s => { const c = getComputedStyle(document.querySelector(s)); return [c.fontFamily, c.fontSize, c.lineHeight, c.paddingLeft, c.letterSpacing].join('|'); };
      return {
        wide: [...document.querySelectorAll('.cp-sheet *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.cp-media')).length,
        add: box('.cp-add').left - box('.cp-body').left,
        caret: type('.cp-hl') === type('.cp-text textarea'),
      };
    });
    assert(r.wide === 0, `${theme}: ${r.wide} parts are wider than the screen`);
    assert(Math.round(r.add) === 20, `${theme}: the empty Add tile starts at ${r.add}`);
    assert(r.caret, `${theme}: the caption's two layers use different type`);
    await page.locator(T('cp-close')).click();
    await page.waitForSelector(T('composer'), { state: 'detached' });
  }
});

async function shots(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const one = async (width, theme) => {
    const ctx = await env.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const shot = async name => {
      await sleep(700);
      await page.screenshot({ path: path.join(dir, `${name}-${width}-${theme}.png`) });
    };
    await boot(page, { theme });
    await openProfile(page);
    await syncRank(page);
    await shot('profile');
    await page.evaluate(() => window.scrollTo(0, 620));
    await shot('profile-2');
    await openBoard(page);
    await shot('board');
    await page.keyboard.press('Escape');
    await sleep(400);
    await openGarage(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot('garage');
    await page.evaluate(() => window.scrollTo(0, 500));
    await shot('garage-2');
    for (const i of [0, 1]) {
      await openCard(page, i);
      await shot(`card-${i}`);
      if (i === 0) {
        await page.locator('.street-tier').evaluate(e => e.scrollTo(0, 9999));
        await shot('card-0-end');
        await page.locator('.street-tier').evaluate(e => e.scrollTo(0, 0));
        await page.locator('.street-tier .sk-card').first().click({ force: true });
        await shot('card-0-back');
      }
      await page.click(T('card-close'));
    }
    await openSettings(page);
    await shot('settings');
    await page.locator(T('settings-body')).evaluate(e => e.scrollTo(0, 900));
    await shot('settings-2');
    await page.keyboard.press('Escape');
    await sleep(300);
    await mountScan(page);
    await shot('scan');
    await page.evaluate(() => window.__closeScan());
    await mountReveal(page, 3);
    await page.waitForFunction(() => document.querySelector('.rv-fold-photo')?.getAnimations().length > 0, null, { timeout: 5000 });
    for (const t of [0, 0.12, 0.35, 0.99]) {
      await page.locator('.rv-fold-photo').evaluate((e, t) => e.getAnimations({ subtree: true }).forEach(a => { a.pause(); a.currentTime = t * 620; }), t);
      await page.screenshot({ path: path.join(dir, `fold-${t}-${width}-${theme}.png`) });
    }
    await page.locator('.rv-fold-photo').evaluate(e => e.getAnimations()[0].finish());
    await sleep(700);
    await shot('reveal');
    await page.locator(`${T('dev-reveal-root')} > div`).first().evaluate(e => e.scrollTo(0, 9999));
    await shot('reveal-2');
    await ctx.close();
  };
  await Promise.all([one(390, 'light'), one(390, 'dark')]);
  await Promise.all([one(375, 'light'), one(375, 'dark')]);
  console.log(`screenshots in ${dir}`);
}

const env = await startOffline({ port: Number(process.env.STREET_PORT || 5213) });
let failed = 0;
try {
  if (process.env.STREET_SHOTS) await shots(process.env.STREET_SHOTS);
  else {
    const list = tests.filter(t => !process.env.STREET_ONLY || t.name.includes(process.env.STREET_ONLY));
    const queue = [...list];
    const worker = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const ctx = await env.newContext(t.opts);
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|Failed to fetch/.test(m.text()) && errors.push(m.text()));
        page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
        try {
          await t.fn({ page });
          assert(errors.length === 0, `console errors: ${errors.slice(0, 2).join(' | ')}`);
          console.log(`PASS  ${t.name}`);
        } catch (e) {
          failed++;
          console.log(`FAIL  ${t.name}\n      ${e.message.split('\n').slice(0, 3).join(' ').slice(0, 1200)}`);
        } finally {
          await ctx.close();
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    console.log(`\n${list.length - failed}/${list.length} street screen checks passed`);
  }
} finally {
  await env.close();
}
process.exit(failed ? 1 : 0);
