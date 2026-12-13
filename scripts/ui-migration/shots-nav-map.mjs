#!/usr/bin/env node
// Navigation map (D54): 375×812 screenshots, offline (every non-localhost request aborted), one folder per phase.
// Fixture garage, no photos (photo licence rule). Never opens the scanner.
// Usage: node scripts/ui-migration/shots-nav-map.mjs [phase]   (phase: p1, default p1)
import fs from 'node:fs';
import path from 'node:path';
import { startOffline } from './offline-browser.mjs';

const PHASE = process.argv[2] || 'p1';
const OUT = `docs/ui-migration/visual-diff/nav-map/${PHASE}`;
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`saved ${OUT}/${name}.png`);
};
const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

const env = await startOffline({ port: 5203 });
try {
  const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'nightshift_spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      const base = { rarityScore: 80, horsepower: 500, topSpeedKmH: 300, zeroToHundredSec: 3.5, xpEarned: 100, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'X', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
      const models = [['Ferrari', 'F40', 'mythic'], ['Porsche', '911 GT3', 'legendary'], ['BMW', 'M3', 'epic'], ['Audi', 'RS6', 'rare'], ['Honda', 'Civic Type R', 'uncommon'], ['Toyota', 'Corolla', 'common']];
      const cards = Array.from({ length: 18 }, (_, i) => {
        const [make, model, rarity] = models[i % models.length];
        return { ...base, id: `n-${i}`, cardNumber: `#APX-${i}`, make, model, rarity };
      });
      localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
      localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
    } catch { /* ignore */ }
  });
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await page.evaluate(() => { for (const el of document.querySelectorAll('button, div')) if ((el.textContent || '').startsWith('AUTH: ') && String(el.className).includes('fixed')) el.style.display = 'none'; });
  await sleep(1200);

  const tab = id => page.evaluate(t => window.useApexStore.getState().setActiveTab(t), id);
  const barLabels = () => page.locator('nav[aria-label="Main Navigation"] button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
  const lit = () => page.locator('nav[aria-label="Main Navigation"] button[aria-selected="true"]').getAttribute('aria-label');

  if (PHASE === 'p1') {
    const labels = await barLabels();
    check('tab bar is Home · Map · Scan · Garage · Profile', JSON.stringify(labels) === JSON.stringify(['Home', 'Map', 'Scan a car', 'Garage', 'Profile']), labels.join(', '));
    check('no avatar / shortcut buttons from the variants', (await page.locator('[data-testid="nav-avatar"], [data-testid="nav-shortcut"]').count()) === 0);
    await shot(page, 'home');

    for (const t of ['map', 'garage', 'profile']) {
      await tab(t);
      await sleep(1500);
      await shot(page, t);
    }

    // the old Feed tab: still reachable by old jumps, Home lit
    await tab('social');
    await sleep(1500);
    check('old Feed jump lights Home', (await lit()) === 'Home', await lit());
    await shot(page, 'old-feed-jump');

    // tabs keep their scroll; the active tab tapped again goes to the top
    await tab('garage');
    await sleep(1200);
    await page.evaluate(() => window.scrollTo(0, 600));
    await sleep(300);
    const before = await page.evaluate(() => window.scrollY);
    await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Map"]').click();
    await sleep(1000);
    await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Garage"]').click();
    await sleep(1500);
    const after = await page.evaluate(() => window.scrollY);
    check('Garage keeps its scroll after visiting Map', before > 100 && Math.abs(after - before) < 4, `${before} → ${after}`);
    await page.locator('nav[aria-label="Main Navigation"] button[aria-label="Garage"]').click();
    await sleep(1200);
    const top = await page.evaluate(() => window.scrollY);
    check('re-tapping Garage scrolls to the top', top === 0, String(top));

    // old jumps into the Feed's sub-tabs → layers
    await page.evaluate(() => import('/src/features/social/socialLayers.ts').then(m => m.openRankBoard()));
    await page.waitForSelector('[data-testid="layer-rank-board"]', { timeout: 8000 });
    await sleep(800);
    check('openRankBoard() opens the Leaderboard layer', (await page.locator('[data-testid="layer-rank-board"] [data-testid="rank-board"]').count()) === 1);
    await shot(page, 'layer-leaderboard');
    await page.keyboard.press('Escape');
    await sleep(500);
    check('Escape closes the layer', (await page.locator('[data-testid="layer-rank-board"]').count()) === 0);

    await page.evaluate(() => import('/src/features/social/socialLayers.ts').then(m => m.openFriends()));
    await page.waitForSelector('[data-testid="layer-friends"]', { timeout: 8000 });
    await sleep(800);
    await shot(page, 'layer-friends');
    await page.locator('[data-testid="layer-friends-back"]').click();
    await sleep(500);
    check('back (top left) closes the layer', (await page.locator('[data-testid="layer-friends"]').count()) === 0);

    await page.evaluate(() => import('/src/features/social/socialLayers.ts').then(m => m.openProfile({ username: 'apex_driver' })));
    await sleep(1500);
    check('another user\'s profile opens as a layer', (await page.locator('.pf-layer, [data-testid="public-profile"]').count()) >= 1);
    await shot(page, 'layer-public-profile');
  }

  if (PHASE === 'p2') {
    const ME = '00000000-0000-4000-8000-0000000000a1';
    const U = n => `00000000-0000-4000-8000-0000000000b${n}`;
    // a plain grey placeholder (no photo: photo licence rule)
    const PH = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#e9e9e7"/><path d="M150 360h300l-30-60h-70l-40-40h-90l-40 50z" fill="none" stroke="#bdbdba" stroke-width="6"/><circle cx="210" cy="365" r="28" fill="none" stroke="#bdbdba" stroke-width="6"/><circle cx="400" cy="365" r="28" fill="none" stroke="#bdbdba" stroke-width="6"/></svg>');
    const prof = { 1: { id: U(1), username: 'night_racer', avatar_url: null, level: 14 }, 2: { id: U(2), username: 'v12_hunter', avatar_url: null, level: 8 }, 3: { id: U(3), username: 'nightowl_cars', avatar_url: null, level: 3 } };
    const row = (i, who, make, model, rarity, caption, mins) => ({ id: `00000000-0000-4000-8000-00000000c00${i}`, user_id: U(who), caption, likes_count: 3 * i, comments_count: i - 1, created_at: new Date(Date.now() - mins * 60000).toISOString(), media_type: 'image', media_url: PH, thumbnail_url: null, profiles: prof[who], garage: { id: `g${i}`, make, model, rarity, image_url: '', city: 'London', country: 'UK', horsepower: 600, top_speed_kmh: 320 } });
    const POSTS = [
      row(1, 1, 'Ferrari', 'F40', 'mythic', 'Parked outside the museum this morning', 12),
      row(2, 2, 'Porsche', '911 GT3 RS', 'legendary', 'Weissach package, finally caught one', 95),
      row(3, 3, 'BMW', 'M3 CS', 'epic', null, 300),
      row(4, 1, 'Audi', 'RS6 Avant', 'rare', 'Family wagon', 900),
    ];
    // canned server answers (offline: nothing leaves the machine)
    await page.route('**/rest/v1/**', async route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.split('/rest/v1/')[1];
      const q = decodeURIComponent(url.search);
      const json = (body, headers = {}) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: JSON.stringify(body) });
      if (table === 'conversation_members' && q.includes(`user_id=eq.${ME}`)) return json([{ conversation_id: 'c1' }, { conversation_id: 'c2' }]);
      if (table === 'conversation_members') return json([{ conversation_id: 'c1', user_id: U(1) }, { conversation_id: 'c2', user_id: U(2) }]);
      if (table === 'messages' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '*/2' } });
      if (table === 'messages') return json([
        { conversation_id: 'c1', sender_id: U(1), content: 'Saw your F40 on the map, where was that?', created_at: new Date(Date.now() - 20 * 60000).toISOString(), read_at: null },
        { conversation_id: 'c1', sender_id: U(1), content: 'Nice spot!', created_at: new Date(Date.now() - 25 * 60000).toISOString(), read_at: null },
        { conversation_id: 'c2', sender_id: ME, content: 'See you at the meet on Sunday', created_at: new Date(Date.now() - 2 * 86400000).toISOString(), read_at: null },
      ]);
      if (table === 'profiles' && q.includes('ilike')) return json([{ id: U(1), username: 'night_racer', avatar_url: null, level: 14, city: 'London' }, { id: U(3), username: 'nightowl_cars', avatar_url: null, level: 3, city: null }]);
      if (table === 'profiles') return json([{ id: U(1), username: 'night_racer', avatar_url: null, level: 14 }, { id: U(2), username: 'v12_hunter', avatar_url: null, level: 8 }]);
      if (table === 'economy_ledger') return json([{ amount: 25 }, { amount: 60 }, { amount: 35 }]);
      if (table === 'friend_requests') return json([{ sender_id: ME, receiver_id: U(1) }]);
      if (table === 'posts' && q.includes('created_at=lt')) return json([]);
      if (table === 'posts' && q.includes('user_id=in')) return json(POSTS.filter(p => p.user_id === U(1)));
      if (table === 'posts' && q.includes('select=id,caption&')) return json(POSTS.map(p => ({ id: p.id, caption: p.caption })));
      if (table === 'posts') return json(POSTS);
      return json(req.method() === 'GET' ? [] : null);
    });
    await page.evaluate(([me]) => {
      localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
      const s = window.useApexStore.getState();
      window.useApexStore.setState({
        user: { ...s.user, id: me, username: 'nightshift_spotter', streakDays: 4, streakLastAt: new Date().toISOString() },
        feedPosts: [],
      });
      return s.fetchFeedPosts();
    }, [ME]);
    await page.evaluate(() => Promise.all([
      import('/src/features/update/appConfigClient.ts').then(m => m.useAppConfig.setState(st => ({ config: { ...st.config, scanTiersLive: true } }))),
      import('/src/features/scans/scanQuotaClient.ts').then(m => m.useScanQuota.setState({ quota: { cap: 10, used: 7, remaining: 3, resetsAt: new Date(Date.now() + 5 * 3600000).toISOString(), isPro: false, monthCap: null, remainingMonth: null, monthResetsAt: new Date().toISOString() } })),
    ]));
    await tab('map');
    await sleep(500);
    await tab('home');
    await page.waitForSelector('[data-testid="today-strip"]', { timeout: 15000 });
    await sleep(1500);

    const labels = await barLabels();
    check('tab bar unchanged', labels.join(',') === 'Home,Map,Scan a car,Garage,Profile', labels.join(','));
    const head = await page.locator('[data-testid="app-header"] button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
    check('header: search, bell, messages (no gear, no streak)', head.length === 3 && /Search/.test(head[0]) && /Notifications/.test(head[1]) && /Messages/.test(head[2]), head.join(' | '));
    const cards = await page.locator('[data-testid="today-strip"] > button').evaluateAll(bs => bs.map(b => b.dataset.testid));
    check('Today strip: streak, scans, spotlight, quests, this week', cards.slice(0, 5).join(',') === 'today-streak,today-scans,today-spotlight,today-quests,today-week', cards.join(','));
    const firstPostTop = await page.locator('[data-testid="home-feed"] img').first().evaluate(e => e.getBoundingClientRect().top);
    check('first post visible within one screen', firstPostTop < 812, String(Math.round(firstPostTop)));
    await shot(page, 'home-top');

    await page.evaluate(() => window.scrollTo(0, 700));
    await sleep(600);
    await shot(page, 'home-feed');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);

    for (const [card, sheet] of [['today-scans', 'sheet-scans'], ['today-spotlight', 'sheet-spotlight'], ['today-quests', 'sheet-quests'], ['today-week', 'sheet-week']]) {
      await page.locator(`[data-testid="${card}"]`).click();
      await page.waitForSelector(`[data-testid="${sheet}"]`, { timeout: 5000 });
      await sleep(700);
      check(`${card} opens its sheet`, true);
      await shot(page, sheet);
      await page.keyboard.press('Escape');
      await sleep(500);
    }
    check('"+120 RP this week" from the ledger', (await page.locator('[data-testid="today-week"]').innerText()).includes('+120 RP'));

    // Friends tab: only friends' posts
    await page.locator('[role="tab"]:has-text("Friends")').click();
    await sleep(800);
    const handles = await page.locator('[data-testid="home-feed"] button:has-text("@")').evaluateAll(bs => [...new Set(bs.map(b => b.textContent.trim()))]);
    check('Friends tab shows only friends', handles.length > 0 && handles.every(h => h === '@night_racer'), handles.join(','));
    await page.evaluate(() => window.scrollTo(0, 260));
    await sleep(400);
    await shot(page, 'home-friends');
    await page.locator('[role="tab"]:has-text("For you")').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(500);

    // post detail
    await page.locator('[data-testid="feed-caption"]').first().click();
    await page.waitForSelector('[data-testid="layer-post"][data-settled] [data-testid="post-detail"]', { timeout: 8000 });
    await sleep(500);
    await shot(page, 'post-detail');
    await page.locator('[data-testid="post-comments"]').click();
    await sleep(1200);
    await shot(page, 'post-comments');
    await page.keyboard.press('Escape');
    await sleep(500);
    await page.locator('[data-testid="layer-post-back"]').click();
    await sleep(500);

    // messages
    await page.locator('[data-testid="header-inbox"]').click();
    await page.waitForSelector('[data-testid="inbox"][data-status="ready"]', { timeout: 8000 });
    await sleep(500);
    check('inbox lists 2 chats, newest first, with unread', (await page.locator('[data-testid="inbox-row"]').count()) === 2 && (await page.locator('[data-testid="inbox-unread"]').first().innerText()) === '2');
    await shot(page, 'inbox');
    await page.locator('[data-testid="layer-inbox-back"]').click();
    await sleep(500);

    // search
    await page.locator('[data-testid="header-search"]').click();
    await page.waitForSelector('[data-testid="layer-search"][data-settled]', { timeout: 8000 });
    await page.locator('[data-testid="search-input"]').fill('night');
    await page.waitForSelector('[data-testid="search-row"]', { timeout: 5000 });
    await sleep(400);
    await shot(page, 'search');
    await page.locator('[data-testid="search-row"]').first().click();
    await sleep(1500);
    check('a search result opens the profile', (await page.locator('[data-testid="public-profile"]').count()) === 1);
  }

  if (PHASE === 'p3') {
    const ME = '00000000-0000-4000-8000-0000000000a1';
    const U = n => `00000000-0000-4000-8000-0000000000b${n}`;
    // canned server answers (offline): 3 accepted friends, 1 incoming request, a rank board
    await page.route('**/rest/v1/**', async route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.split('/rest/v1/')[1];
      const q = decodeURIComponent(url.search);
      const json = (body, headers = {}) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: JSON.stringify(body) });
      if (table === 'friend_requests' && q.includes('status=eq.accepted')) return json([{ sender_id: ME, receiver_id: U(1) }, { sender_id: U(2), receiver_id: ME }, { sender_id: ME, receiver_id: U(3) }]);
      if (table === 'friend_requests') return json([]);
      if (table === 'follows' && req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '*/12' } });
      if (table === 'profiles') return json([{ id: U(1), username: 'night_racer', avatar_url: null, level: 14, rank_points: 3200, rank: 'Hunter', rank_tier: 2 }, { id: U(2), username: 'v12_hunter', avatar_url: null, level: 8, rank_points: 1800, rank: 'Spotter', rank_tier: 1 }, { id: U(3), username: 'nightowl_cars', avatar_url: null, level: 3, rank_points: 400, rank: 'Rookie', rank_tier: 3 }]);
      return json(req.method() === 'GET' ? [] : null);
    });
    await page.evaluate(([me]) => {
      localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
      const s = window.useApexStore.getState();
      // half of the cards were recorded by the server (Verified); the rest are kept only on this phone
      const garage = s.garage.map((c, i) => ({ ...c, serverRecorded: i % 2 === 0, city: ['London', 'Paris', 'Milan'][i % 3], country: ['UK', 'France', 'Italy'][i % 3] }));
      window.useApexStore.setState({ authStatus: 'AUTHENTICATED', user: { ...s.user, id: me, username: 'nightshift_spotter', bio: 'Weekend spotter, mostly London.', streakDays: 4, streakLastAt: new Date().toISOString() }, garage, badges: s.badges.map((b, i) => ({ ...b, isUnlocked: i < 3 })) });
    }, [ME]);
    await tab('profile');
    await page.waitForSelector('[data-testid="new-profile"]', { timeout: 10000 });
    await page.waitForSelector('[data-testid="pf-friends"]', { timeout: 8000 }).catch(() => {});
    await sleep(1200);
    check('"3 Friends" by the handle', ((await page.locator('[data-testid="pf-friends"]').textContent().catch(() => '')) || '').trim() === '3 Friends');
    check('badges left the Profile', (await page.locator('[data-testid="pf-badge"], [data-testid="pf-badges-all"]').count()) === 0);
    const icons = await page.locator('.pf-cover-icons button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
    check('share + settings top right', icons.at(-1) === 'Settings', icons.join(' | '));
    await shot(page, 'profile-top');
    await page.evaluate(() => window.scrollTo(0, 520));
    await sleep(500);
    await shot(page, 'profile-scrolled');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(300);

    await page.locator('[data-testid="pf-friends"]').click();
    await page.waitForSelector('[data-testid="layer-friends"][data-settled]', { timeout: 8000 });
    await sleep(800);
    check('Friends opens Friends · Requests', (await page.locator('[data-testid="layer-friends"] [role="tab"]').count()) === 2);
    await shot(page, 'friends');
    await page.locator('[data-testid="layer-friends-back"]').click();
    await sleep(500);

    await page.locator('[data-testid="pf-plate"]').click();
    await page.waitForSelector('[data-testid="rank-ladder-board"]', { timeout: 8000 });
    await sleep(700);
    await shot(page, 'ladder');
    await page.locator('[data-testid="rank-ladder-board"]').click();
    await page.waitForSelector('[data-testid="layer-rank-board"][data-settled]', { timeout: 8000 });
    await sleep(1000);
    const scopes = await page.locator('[data-testid="layer-rank-board"] [role="tab"]').allInnerTexts();
    check('ladder → Leaderboard with Friends / City / Country / Global', scopes.map(s => s.trim().toLowerCase()).join(',') === 'friends,city,country,global', scopes.join(','));
    await shot(page, 'leaderboard');
    await page.keyboard.press('Escape');
    await sleep(400);
    await page.keyboard.press('Escape');
    await sleep(500);
    check('Escape twice goes back to the Profile', (await page.locator('[data-testid="layer-rank-board"], [data-testid="rank-ladder-board"]').count()) === 0);

    await page.locator('[data-testid="pf-stats-open"]').click();
    await page.waitForSelector('[data-testid="layer-stats"][data-settled] [data-testid="all-stats"]', { timeout: 8000 });
    await sleep(500);
    const verified = await page.locator('[data-testid="st-spots"] dd').innerText();
    await shot(page, 'all-stats-verified');
    await page.locator('[data-testid="all-stats"] [role="tab"]:has-text("All")').click();
    await sleep(400);
    const all = await page.locator('[data-testid="st-spots"] dd').innerText();
    check('All stats: Verified counts server-recorded cards only', Number(all) > Number(verified) && Number(verified) > 0, `${verified} / ${all}`);
    await shot(page, 'all-stats-all');
    await page.locator('[data-testid="layer-stats-back"]').click();
    await sleep(500);

    await page.locator('[data-testid="pf-edit"]').click();
    await page.waitForSelector('[data-testid="layer-edit-profile"][data-settled] [data-testid="edit-profile"]', { timeout: 8000 });
    await sleep(500);
    check('Edit profile has the handle field and the photo / name / bio row', (await page.locator('#settings-username').count()) === 1 && (await page.locator('[data-testid="edit-appearance"]').count()) === 1);
    await shot(page, 'edit-profile');
    await page.locator('[data-testid="layer-edit-profile-back"]').click();
    await sleep(500);
  }

  if (PHASE === 'p4') {
    // Settings from the Profile gear, then the whole screen in viewport-high slices
    await tab('profile');
    await page.waitForSelector('[data-testid="pf-gear"]', { timeout: 10000 });
    await sleep(600);
    await page.locator('[data-testid="pf-gear"]').click();
    await page.waitForSelector('[data-testid="new-settings"]', { timeout: 8000 });
    await sleep(600);
    const order = await page.locator('[data-settings-section]').evaluateAll(els => els.filter(e => e.children.length && e.textContent.trim()).map(e => e.dataset.settingsSection));
    check('sections: Apex Pro · Privacy · Notifications · App · Help & legal · Account', order.join(',') === 'pro,privacy,notifications,app,help,account', order.join(','));
    const labels = await page.locator('[data-testid="new-settings"]').innerText();
    check('no Profile / Stats / Appearance sections left in Settings', !/PROFILE APPEARANCE|DRIVER TITLE/i.test(labels) && (await page.locator('#settings-username, [data-testid="settings-stats"], [data-testid="settings-appearance"], [data-testid="settings-avatar"]').count()) === 0);
    check('Help centre link in Help & legal', (await page.locator('[data-testid="settings-help"]').getAttribute('href')) === 'https://apexcars.app/help');
    const total = await page.locator('[data-testid="settings-body"]').evaluate(e => e.scrollHeight);
    for (let i = 0, y = 0; y < total && i < 6; i++, y += 700) {
      await page.locator('[data-testid="settings-body"]').evaluate((e, top) => { e.scrollTop = top; }, y);
      await sleep(300);
      await shot(page, `settings-${i + 1}`);
    }
    await page.keyboard.press('Escape');
    await sleep(500);
    // openSettings('privacy') opens at Privacy
    await page.evaluate(() => import('/src/features/settings/settingsNav.ts').then(m => m.openSettings('privacy')));
    await page.waitForSelector('[data-testid="new-settings"]', { timeout: 8000 });
    await sleep(600);
    const top = await page.locator('[data-settings-section="privacy"]').evaluate(e => e.getBoundingClientRect().top);
    check('openSettings("privacy") scrolls to Privacy', top > 60 && top < 200, String(Math.round(top)));
    await shot(page, 'settings-at-privacy');
  }

  if (PHASE === 'p5') {
    // Map: "My map", search top right; a nearby car → pin sheet; Hunts nearby only with the Hunts flag (dev switch)
    const AT = { latitude: 51.5074, longitude: -0.1278 };
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation(AT);
    const seed = () => page.evaluate(at => {
      const s = window.useApexStore.getState();
      const garage = s.garage.slice(0, 8).map((c, i) => ({ ...c, id: `near-${i}`, latApprox: at.latitude + 0.0006 * (i + 1), lngApprox: at.longitude + 0.0005 * (i % 3), createdAt: new Date(Date.now() - (i + 1) * 3600e3).toISOString() }));
      window.useApexStore.setState({ user: { ...s.user, latitude: at.latitude, longitude: at.longitude, city: 'London' }, garage, feedPosts: [] });
    }, AT);
    await seed();
    await tab('map');
    await page.waitForSelector('[data-testid="map-title"]', { timeout: 15000 });
    await sleep(2500);
    check('Map title "My map", search top right, no World toggle', (await page.locator('[data-testid="map-title"]').innerText()) === 'My map' && (await page.locator('[data-testid="map-search"]').count()) === 1 && (await page.locator('text=/World|coming soon/i').count()) === 0);
    check('no Hunts button with Hunts off', (await page.locator('[data-testid="map-hunts"]').count()) === 0);
    await shot(page, 'map');
    await page.locator('[data-testid="nb-toggle"]').click();
    await page.waitForSelector('[data-testid="nearby-sheet"][data-snap="half"]', { timeout: 5000 });
    await sleep(500);
    await page.locator('[data-testid="nb-row"]').first().click();
    await page.waitForSelector('[data-testid="map-pin-sheet"]', { timeout: 5000 });
    await sleep(800);
    const ob = await page.locator('[data-testid="map-pin-open"]').boundingBox();
    const nb = await page.locator('nav[aria-label="Main Navigation"]').boundingBox();
    check('pin sheet: Open card above the tab bar', !!ob && !!nb && (ob.y + ob.height <= nb.y || (await page.locator('[data-testid="map-pin-open"]').evaluate(e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }))));
    await shot(page, 'pin-sheet');
    await page.keyboard.press('Escape');
    await sleep(500);
    // Hunts on (dev switch): the floating button
    await page.evaluate(() => localStorage.setItem('apex.devHunts', '1'));
    await tab('home');
    await sleep(500);
    await tab('map');
    await page.waitForSelector('[data-testid="map-hunts"]', { timeout: 10000 });
    await sleep(1500);
    check('Hunts nearby shows with Hunts on', (await page.locator('[data-testid="map-hunts"]').innerText()).includes('Hunts nearby'));
    await shot(page, 'map-hunts-on');
    await page.evaluate(() => localStorage.removeItem('apex.devHunts'));
  }

  if (PHASE === 'p6') {
    // Garage: grid; the sliders sheet (sort, view, Recently deleted); the bin; card detail with its action row
    await page.evaluate(() => {
      const s = window.useApexStore.getState();
      const garage = s.garage.map((c, i) => ({ ...c, createdAt: new Date(Date.UTC(2026, 10, 30 - i)).toISOString(), ...(i === 2 ? { pendingDeletionUntil: new Date(Date.now() + 50 * 3600e3).toISOString() } : {}) }));
      window.useApexStore.setState({ garage, garageViewMode: 'grid' });
    });
    await tab('garage');
    await sleep(1500);
    check('bin card is not in the grid', (await page.evaluate(() => document.body.innerText.includes('17 cards'))));
    await shot(page, 'garage');
    await page.locator('[data-testid="garage-sliders"]').click();
    await page.waitForSelector('[data-testid="garage-sheet"]', { timeout: 5000 });
    await sleep(600);
    check('sheet: sort, view, Recently deleted (1)', (await page.locator('[data-testid="garage-sort"] [role="radio"]').count()) === 4 && (await page.locator('[data-testid="garage-bin-open"]').innerText()).includes('Recently deleted (1)'));
    await shot(page, 'garage-sheet');
    await page.locator('[data-testid="garage-bin-open"]').click();
    await sleep(500);
    check('bin lists the card with Restore', (await page.locator('[data-testid="garage-bin-row"] [data-testid="garage-restore"]').count()) === 1);
    await shot(page, 'garage-bin');
    await page.keyboard.press('Escape');
    await sleep(500);
    await page.evaluate(() => { const s = window.useApexStore.getState(); s.setSelectedCardForDetail(s.garage[0]); });
    await page.waitForSelector('[data-testid="card-actions"]', { timeout: 8000 });
    await page.locator('[data-testid="card-actions"]').scrollIntoViewIfNeeded();
    await sleep(600);
    check('card detail: Post · Share · Favourite · Delete', (await page.locator('[data-testid="card-actions"] button').allInnerTexts()).map(x => x.trim()).join(',') === 'Post,Share,Favourite,Delete');
    await shot(page, 'card-detail-actions');
  }

  if (PHASE === 'p7') {
    // the real reveal (component fixture, the scanner is not opened), its actions, the save question, and the story image
    await page.evaluate(async () => {
      localStorage.setItem('apex.devCorrections', '1'); // Wrong car? (D48) shows where corrections are on, as in the e2e
      const { mountReveal } = await import('/src/dev/ui/mountReveal.tsx');
      const card = { ...window.useApexStore.getState().garage[1], id: 'shot-reveal', imageUrl: '' };
      window.__closeReveal = mountReveal(card);
    });
    await page.waitForSelector('[data-testid="dev-reveal-root"] [data-testid="reveal-add"]', { timeout: 15000 });
    await sleep(800);
    await shot(page, 'reveal');
    const scroller = page.locator('[data-testid="dev-reveal-root"] > div');
    await scroller.evaluate(e => { e.scrollTop = e.scrollHeight; });
    await sleep(400);
    const ids = await page.locator('[data-testid="dev-reveal-root"] [data-testid^="reveal-"], [data-testid="dev-reveal-root"] [data-testid="wrong-car"]').evaluateAll(els => els.map(e => e.dataset.testid));
    check('reveal actions: Add to Garage, Post to feed, Share story, Wrong car?, Scan again', ['reveal-add', 'reveal-post', 'reveal-story', 'wrong-car', 'reveal-again'].every((x, i, a) => ids.indexOf(x) > -1 && (i === 0 || ids.indexOf(a[i - 1]) < ids.indexOf(x))), ids.join(', '));
    await shot(page, 'reveal-actions');
    await page.locator('[data-testid="dev-reveal-root"] button[aria-label="Close"]').click();
    await page.waitForSelector('[data-testid="reveal-confirm"]', { timeout: 3000 });
    await sleep(300);
    check('closing unsaved asks "Save this card to your Garage?"', (await page.locator('#reveal-confirm-title').innerText()) === 'Save this card to your Garage?');
    await shot(page, 'reveal-confirm');
    await page.locator('[data-testid="reveal-confirm-discard"]').click();
    await sleep(300);
    // the story image itself, full size (1080 × 1920); no photo in the fixture (photo licence rule): grey box
    const b64 = await page.evaluate(async () => {
      const m = await import('/src/features/share/storyImage.ts');
      const blob = await m.renderStory(m.storyInput({ make: 'Porsche', model: '911 GT3', rarity: 'legendary', imageUrl: '' }, 'nightshift_spotter'));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    });
    fs.writeFileSync(path.join(OUT, 'story.png'), Buffer.from(b64, 'base64'));
    console.log(`saved ${OUT}/story.png`);
    check('story image written', fs.statSync(path.join(OUT, 'story.png')).size > 5000);
  }

  await ctx.close();
} finally {
  await env.close();
}
const failed = checks.filter(c => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
