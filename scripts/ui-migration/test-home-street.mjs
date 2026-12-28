// Offline checks for the street Home and the animation switches (DECISIONS D67).
//   node scripts/ui-migration/test-home-street.mjs            all checks (own port, can run next to test:ui:e2e)
//   HOME_ONLY=<text>                                          only the checks whose name contains it
//   HOME_SHOTS=<folder>                                       only take the screenshots (375 / 390, light / dark)
//   HOME_PERF=1                                               only measure scrolling with a slowed-down processor
// Posts, friends and photos are fixtures (public/spot_*.jpg). Nothing leaves this computer; the scan button is never pressed.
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

/** Start the app signed in as a fixture user. `store` goes to localStorage before the app loads. */
async function boot(page, { store = {}, session = {}, ready = T('home-feed'), readyState = 'visible' } = {}) {
  await page.addInitScript(
    ({ store, session }) => {
      if (sessionStorage.getItem('fixture')) return; // a reload keeps what the app saved
      sessionStorage.setItem('fixture', '1');
      const all = {
        apex_onboarding_v2_completed: 'true',
        apex_user_session: JSON.stringify({ id: 'fixture-user', username: 'fixture_spotter', displayName: 'Fixture', ...session }),
        'apex.newUi': '1',
        'apex_last_streak_popup_fixture-user': new Date().toDateString(),
        'apex.motionTip': '1',
        'apex.motion': JSON.stringify({ cars: 'on' }), // "auto" depends on the computer running the test
        ...store,
      };
      for (const [k, v] of Object.entries(all)) if (v !== null) localStorage.setItem(k, v);
    },
    { store, session },
  );
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  if (ready) await page.waitForSelector(ready, { timeout: 25000, state: readyState });
}

/** Replace the feed. Waits for the store's own (failing) first load, so it cannot overwrite the fixtures. */
async function seed(page, { posts = 'default', state = 'end', upload = null } = {}) {
  await page.evaluate(
    async ({ posts, state, upload }) => {
      await (await import('/src/features/feed/feedSync.ts')).settleFeedSync?.();
      const card = (id, make, model, rarity, img, extra = {}) => ({ id, make, model, rarity, imageUrl: img, city: 'Central', country: 'HK', cardNumber: '#1', yearEstimate: '2020', horsepower: 0, topSpeedKmH: 0, xpEarned: 1, createdAt: '2026-12-01T00:00:00Z', ...extra });
      const post = (id, uid, username, level, extra) => ({ id, user: { id: uid, username, avatarUrl: '', level }, mediaType: 'image', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: new Date(Date.now() - 3600e3 * Number(id.slice(1))).toISOString(), ...extra });
      const all = [
        post('p1', 'u1', 'latebraker', 31, { card: card('c1', 'Lamborghini', 'Aventador SVJ', 'mythic', '/spot_mclaren.jpg', { horsepower: 770, topSpeedKmH: 350, zeroToHundredSec: 2.8 }), mediaUrl: '/spot_mclaren.jpg', likesCount: 1204, commentsCount: 3 }),
        post('p2', 'u2', 'flatsix.leo', 22, { card: card('c2', 'Porsche', '1972 911', 'rare', '/spot_porsche996.jpg'), mediaUrl: '/spot_porsche997.jpg', caption: 'Parked up on a Sunday.', likesCount: 612 }),
        post('p3', 'u2', 'flatsix.leo', 22, { card: card('c3', 'Porsche', '1972 911', 'rare', '/spot_porsche996.jpg', { horsepower: 190 }), mediaUrl: '/spot_porsche996.jpg', caption: 'Third one this week, and it is only Tuesday, honestly', likesCount: 341 }),
        post('p4', 'u3', 'pitlane_mei', 40, { card: card('c4', 'Mercedes-Benz', 'SLR McLaren Stirling Moss Edition Roadster', 'legendary', '/spot_ferrari458.jpg', { city: 'Unknown' }), mediaUrl: '/spot_ferrari458.jpg' }),
        post('p5', 'u4', 'a_really_really_long_spotter_handle_here', 18, { mediaUrl: '/spot_supra.jpg', likesCount: 9 }),
        post('p6', 'fixture-user', 'fixture_spotter', 3, { card: card('c6', 'Toyota', 'Supra', 'uncommon', '/missing.jpg', { horsepower: 320 }), mediaUrl: '/missing.jpg' }),
        post('p7', 'u5', 'commonguy', 2, { card: card('c7', 'Unknown', 'Unknown', 'common', '/spot_supra.jpg'), mediaUrl: '/spot_supra.jpg' }),
        post('p8', 'u5', 'epicguy', 2, { card: card('c8', 'McLaren', '570S', 'epic', '/spot_mclaren.jpg', { horsepower: 562, topSpeedKmH: 328, zeroToHundredSec: 3.2 }), mediaUrl: '/spot_mclaren.jpg' }),
      ];
      if (upload) all[0].mediaUrl = upload; // the first post as the author's own upload
      const list = posts === 'default' ? all : all.filter(p => posts.includes(p.id));
      window.useApexStore.setState({ feedPosts: list });
      const { useFeedPages } = await import('/src/features/feed/feedPages.ts');
      useFeedPages.setState({ tab: 'forYou', forYou: state, friends: state, friendIds: ['u2'] });
    },
    { posts, state, upload },
  );
  await sleep(150);
}

const kinds = page => page.locator(T('feed-post')).evaluateAll(els => els.map(e => e.dataset.kind));
const running = (page, sel) => page.locator(sel).evaluateAll(els => els.reduce((n, e) => n + e.getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).length, 0));
const setMotion = (page, p) => page.evaluate(async p => (await import('/src/ui/motionPref.ts')).setMotionPrefs(p), p);

/** A real finger: touch events through the browser, not synthetic ones. */
async function swipe(page, from, to, { steps = 8, hold } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const at = i => ({ x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(i)] });
    await sleep(16);
  }
  const held = hold ? await hold() : undefined;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(120);
  return held;
}

test('tabs: All, Friends, Cards and Photos show the right posts; arrow keys work', async ({ page }) => {
  await boot(page);
  await seed(page);
  assert((await kinds(page)).join() === 'card,photo,card,card,photo,card,card,card', `All: ${await kinds(page)}`);
  await page.click('#hm-feed-tab-cards');
  assert((await kinds(page)).every(k => k === 'card') && (await kinds(page)).length === 6, `Cards: ${await kinds(page)}`);
  await page.click('#hm-feed-tab-photos');
  assert((await kinds(page)).join() === 'photo,photo', `Photos: ${await kinds(page)}`);
  await page.click('#hm-feed-tab-friends');
  assert((await page.locator(T('feed-friends-guest')).count()) === 1, 'a guest must be told to sign in');
  await page.keyboard.press('ArrowRight');
  assert((await page.locator(T('home-feed')).getAttribute('data-tab')) === 'cards', 'ArrowRight did not move to Cards');
  assert((await page.evaluate(() => document.activeElement.id)) === 'hm-feed-tab-cards', 'focus did not follow');
});

test('picture or card: a picture with a tagged car stays a picture; a card shows only when the card was posted', async ({ page }) => {
  await boot(page);
  await seed(page, { posts: ['p1'], upload: '/storage/v1/object/public/social-media/u1/1766900000000_0_IMG_2041.webp' });
  assert((await kinds(page)).join() === 'photo', 'a picture became a card');
  assert((await page.locator(`${T('home-feed')} .st-word, ${T('feed-card')}`).count()) === 0, 'a tier word or card on a picture');
  await seed(page, { posts: ['p1'], upload: '/storage/v1/object/public/social-media/u1/1766900000000_0_card.webp' });
  assert((await kinds(page)).join() === 'card', '"Post" on a card in the Garage must show the card');
  await seed(page, { posts: ['p1'] }); // "Post to feed" after a scan: no upload, the card's own photo
  assert((await kinds(page)).join() === 'card', 'a scan posted to the feed must show the card');
});

test('swipe: sideways changes the tab, up and down does not, past the last tab it stretches and springs back', async ({ page }) => {
  await boot(page);
  await seed(page);
  const tab = () => page.locator(T('home-feed')).getAttribute('data-tab');
  await swipe(page, [300, 600], [120, 610]);
  assert((await tab()) === 'friends', `after a left swipe: ${await tab()}`);
  await swipe(page, [100, 600], [290, 605]);
  assert((await tab()) === 'forYou', `after a right swipe: ${await tab()}`);
  await swipe(page, [300, 700], [240, 400]);
  assert((await tab()) === 'forYou', 'a scroll changed the tab');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#hm-feed-tab-photos');
  await sleep(100);
  const shift = () => page.locator('[id^="hm-feed-panel-"]').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).e);
  const held = await swipe(page, [320, 600], [80, 600], { hold: shift });
  assert(held < -10 && held > -120, `the last tab should stretch a little: ${held}`);
  await sleep(500);
  assert(Math.abs(await shift()) < 0.5 && (await tab()) === 'photos', 'it did not spring back');
  await setMotion(page, { stretch: false });
  assert((await swipe(page, [320, 600], [80, 600], { hold: shift })) === 0, 'Stretchy edges is off, but it stretched');
}, { hasTouch: true });

test('boxes: pulling past the first box stretches and springs back; scrolling them never changes the tab', async ({ page }) => {
  await boot(page);
  await seed(page);
  const shift = () => page.locator(T('today-strip')).evaluate(e => new DOMMatrix(getComputedStyle(e).transform).e);
  const held = await swipe(page, [100, 180], [300, 182], { hold: shift });
  assert(held > 8, `no stretch: ${held}`);
  await sleep(500);
  assert(Math.abs(await shift()) < 0.5, 'no spring back');
  await swipe(page, [320, 180], [60, 182]);
  assert((await page.locator(T('home-feed')).getAttribute('data-tab')) === 'forYou', 'the strip changed the feed tab');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(wide <= 0, `the page scrolls sideways by ${wide}px`);
}, { hasTouch: true });

test('streak box: one tap claims, the number jumps, and the next tap opens the streak sheet', async ({ page }) => {
  await boot(page, { session: { streakDays: 11, streakLastAt: new Date(Date.now() - 86400e3).toISOString() } });
  const box = page.locator(T('today-streak'));
  assert((await box.innerText()).replace(/\s+/g, ' ').trim() === 'Day streak 11 Tap to claim', await box.innerText());
  const color = () => box.evaluate(e => getComputedStyle(e).backgroundColor);
  assert((await color()) === 'rgb(255, 210, 63)', `unclaimed box is ${await color()}`);
  await box.click();
  const jumping = await running(page, `${T('today-streak')} .hm-card-value`);
  assert((await box.innerText()).replace(/\s+/g, ' ').trim() === 'Day streak 12 Claimed', await box.innerText());
  assert(jumping === 1, 'the number did not jump');
  assert((await color()) === 'rgb(255, 233, 179)', `claimed box is ${await color()}`);
  assert((await page.locator('#stk-title').count()) === 0, 'claiming opened the sheet');
  await box.click();
  await page.waitForSelector('#stk-title', { timeout: 5000 });
  assert((await page.evaluate(() => window.useApexStore.getState().user.streakDays)) === 12, 'claimed twice');
});

test('like: the button and a double tap both like once; a double tap never unlikes', async ({ page }) => {
  await boot(page);
  await seed(page);
  const post = page.locator(T('feed-post')).first();
  const liked = () => post.locator('.ui-like-btn').getAttribute('aria-pressed');
  await post.locator('.ui-like-btn').click();
  assert((await liked()) === 'true' && (await post.locator('.ui-like-count').innerText()) === '1,205', 'the button did not like');
  assert((await post.locator('.ui-like-particle').count()) === 6, 'no burst');
  const card = post.locator(T('feed-card'));
  await card.scrollIntoViewIfNeeded();
  await card.dblclick();
  assert((await post.locator('.st-heart').count()) === 1, 'no heart under the finger');
  assert((await liked()) === 'true', 'a double tap took the like away');
});

test('posts: real specs only, long names fit, no "Unknown", own post has delete, a dead photo gets the line car', async ({ page }) => {
  await boot(page);
  await seed(page);
  const p = n => page.locator(T('feed-post')).nth(n);
  assert((await p(0).locator(T('feed-specs')).innerText()).replace(/\s+/g, ' ').trim() === '770 hp 350 km/h 2.8 s to 100', await p(0).locator(T('feed-specs')).innerText());
  assert((await p(2).locator(T('feed-specs')).innerText()).replace(/\s+/g, ' ').trim() === '190 hp', 'one known spec should show alone');
  assert((await p(3).locator(T('feed-specs')).count()) === 0, 'specs were made up');
  assert(!/unknown/i.test(await page.locator(T('home-feed')).innerText()), 'the feed says "Unknown"');
  for (let i = 0; i < 8; i++) {
    await p(i).scrollIntoViewIfNeeded();
    const bad = await p(i).evaluate(el => {
      const r = el.getBoundingClientRect();
      return [...el.querySelectorAll('.st-word, .st-name, .st-card-model, .st-photo-name, .st-add, .st-act, .st-caption')].filter(e => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const b = e.matches('.st-word') ? range.getBoundingClientRect() : e.getBoundingClientRect();
        return b.left < r.left - 1 || b.right > r.right + 1;
      }).map(e => e.className);
    });
    assert(bad.length === 0, `post ${i + 1}: ${bad} runs out of the post`);
  }
  assert((await p(5).locator(T('feed-delete')).count()) === 1 && (await p(5).locator(T('feed-report')).count()) === 0, 'own post: delete, not report');
  assert((await p(5).locator('.st-add').count()) === 0, 'own post offers Add');
  await p(5).scrollIntoViewIfNeeded();
  await p(5).locator('.st-photo-none').waitFor({ timeout: 5000 });
  const small = await page.locator(`${T('home-screen')} button`).evaluateAll(els => els.map(e => [e.className, e.getBoundingClientRect()]).filter(([c, r]) => r.width > 0 && (r.width < 43.5 || r.height < 43.5) && !/st-name|st-caption|st-photo-text/.test(c)).map(([c, r]) => `${c} ${Math.round(r.width)}×${Math.round(r.height)}`));
  assert(small.length === 0, `buttons under 44 px: ${small}`);
});

test('actions: comments, share, card, report, profile and add friend still open the same things', async ({ page }) => {
  await boot(page);
  await seed(page);
  const p = page.locator(T('feed-post')).first();
  await p.locator('.st-add').click();
  assert((await p.locator('.st-add').innerText()) === 'Sent', 'Add did not turn into Sent');
  await p.locator(T('feed-comments')).click();
  await page.waitForSelector(T('layer-post'), { timeout: 8000 });
  await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).closeAllLayers());
  await p.locator(T('feed-report')).click();
  await page.getByText(/report/i).first().waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForSelector(T('home-feed'));
  await seed(page);
  await page.locator(T('feed-open-card')).first().click();
  await page.waitForFunction(() => window.useApexStore.getState().selectedCardForDetail?.id === 'c1', null, { timeout: 5000 });
});

test('empty feeds say so and offer the next step; an error offers a retry', async ({ page }) => {
  await boot(page);
  await seed(page, { posts: [] });
  assert((await page.locator(T('feed-empty')).count()) === 1, 'All: no empty state');
  await page.click('#hm-feed-tab-cards');
  assert((await page.locator(T('feed-cards-empty')).count()) === 1, 'Cards: no empty state');
  await page.click('#hm-feed-tab-photos');
  assert((await page.locator(T('feed-photos-empty')).count()) === 1, 'Photos: no empty state');
  await seed(page, { posts: ['p1'], state: 'error' });
  assert((await page.locator(T('feed-retry')).count()) === 1, 'no retry');
});

test('a filter that finds nothing keeps loading older pages, then says so', async ({ page }) => {
  await boot(page);
  await seed(page, { posts: ['p1'] }); // one card post, no photo yet
  // the server: two full pages of cards, then one short page with a photo
  let calls = 0;
  await page.context().route('**/rest/v1/posts*', route => {
    calls++;
    const n = calls < 3 ? 20 : 1;
    const rows = Array.from({ length: n }, (_, i) => {
      const k = calls * 100 + i;
      const g = { id: `g${k}`, make: 'Make', model: `M${k}`, rarity: 'rare', image_url: '/spot_supra.jpg' };
      return { id: `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`, caption: null, likes_count: 0, comments_count: 0, created_at: new Date(Date.now() - k * 86400e3).toISOString(), media_type: 'image', media_url: calls < 3 ? null : '/spot_supra.jpg', thumbnail_url: null, profiles: { id: 'u9', username: 'older', avatar_url: '', level: 1 }, garage: calls < 3 ? g : null };
    });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rows) });
  });
  await page.evaluate(async () => (await import('/src/features/feed/feedPages.ts')).useFeedPages.setState({ tab: 'photos', forYou: 'idle' }));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="feed-post"]').length === 1, null, { timeout: 8000 });
  assert(calls === 3, `${calls} pages were read`);
  assert((await page.locator(T('feed-end')).getAttribute('data-state')) === 'end', 'not at the end');
});

test('skeletons: the first load and the next page use a post-sized shape, no spinner, nothing jumps', async ({ page }) => {
  await boot(page, { ready: T('post-skeleton') });
  const sk = await page.locator(T('post-skeleton')).first().boundingBox();
  assert((await running(page, `${T('post-skeleton')} .ui-skeleton`)) >= 1, 'the shimmer does not run');
  await setMotion(page, { shimmer: false });
  assert((await running(page, `${T('post-skeleton')} .ui-skeleton`)) === 0, 'Loading shimmer is off, but it runs');
  await seed(page);
  const post = await page.locator(T('feed-post')).first().boundingBox();
  assert(Math.abs(sk.height - post.height) < 1 && Math.abs(sk.y - post.y) < 1 && Math.abs(sk.width - post.width) < 1, `skeleton ${JSON.stringify(sk)} vs post ${JSON.stringify(post)}`);
  await seed(page, { state: 'loading' });
  assert((await page.locator(`${T('feed-end')} ${T('post-skeleton')}`).count()) === 1, 'the next page has no skeleton');
  assert((await page.locator('.ui-spinner, .hm-spinner').count()) === 0, 'a spinner is left on Home');
});

test('a working button keeps its words and size, with a shimmer in place of the ring', async ({ page }) => {
  await page.goto(`${env.origin}/dev/ui`, { waitUntil: 'load' });
  const r = await page.evaluate(async () => {
    const [React, dom, ui] = await Promise.all([import('/node_modules/.vite/deps/react.js'), import('/node_modules/.vite/deps/react-dom_client.js'), import('/src/ui/index.ts')]);
    const h = (React.default ?? React).createElement;
    const at = document.body.appendChild(document.createElement('div'));
    const root = (dom.createRoot ?? dom.default.createRoot)(at);
    const paint = status => new Promise(res => { root.render(h(ui.UiRoot, null, h(ui.Button, { status, id: 'fx' }, 'Save changes'))); setTimeout(res, 120); });
    await paint('idle');
    const a = document.getElementById('fx').getBoundingClientRect().width;
    await paint('loading');
    const b = document.getElementById('fx');
    return { a, b: b.getBoundingClientRect().width, text: b.innerText, sweep: b.querySelectorAll('.ui-sweep').length };
  });
  assert(Math.abs(r.a - r.b) < 0.5 && /save changes/i.test(r.text) && r.sweep === 1, JSON.stringify(r));
});

test('switches: each one stops only its own animation', async ({ page }) => {
  await boot(page);
  await seed(page);
  const css = (sel, prop) => page.locator(sel).first().evaluate((e, prop) => getComputedStyle(e)[prop], prop);
  const off = () => page.evaluate(() => document.documentElement.dataset.motionOff);
  assert((await off()) === '', `nothing should be off: "${await off()}"`);
  for (const k of ['scan', 'photos', 'likes', 'streak', 'press', 'arrive', 'stretch', 'pages', 'shimmer']) {
    await setMotion(page, { [k]: false });
    assert((await off()) === k, `${k}: "${await off()}" is off`);
    await setMotion(page, { [k]: true });
  }
  await setMotion(page, { cars: 'off' });
  assert((await off()) === 'cars' && (await css('.st-car', 'animationName')) === 'none', 'the car still moves');
  await setMotion(page, { cars: 'on' });
  // likes off: no burst, no pop
  await setMotion(page, { likes: false });
  await page.locator('.ui-like-btn').first().click();
  assert((await running(page, '.ui-like')) === 0, 'Likes is off, but the heart moves');
  await setMotion(page, { likes: true });
  // press off: the box stays its size while held
  await page.locator(T('today-quests')).scrollIntoViewIfNeeded(); // the third box starts off screen
  await sleep(400);
  const box = await page.locator(T('today-quests')).boundingBox();
  const held = async () => {
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.down();
    await sleep(150);
    const t = await css(T('today-quests'), 'transform');
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await sleep(300);
    return t;
  };
  assert((await held()) !== 'none', 'the squish is missing');
  await setMotion(page, { press: false });
  assert((await held()) === 'none', 'Button press is off, but it squishes');
  await setMotion(page, { press: true });
  // pages off: a sheet is simply there
  const sheetMoves = async () => {
    await page.click(T('today-quests'));
    await page.waitForSelector(T('sheet-quests'));
    const y1 = (await page.locator(T('sheet-quests')).boundingBox()).y;
    await sleep(500);
    const y2 = (await page.locator(T('sheet-quests')).boundingBox()).y;
    await page.keyboard.press('Escape');
    await page.waitForSelector(T('sheet-quests'), { state: 'detached' });
    return Math.abs(y1 - y2);
  };
  await setMotion(page, { pages: false });
  assert((await sheetMoves()) < 1, 'Pages and pop-ups is off, but the sheet slides');
});

test('main switch: stops everything, brings the own choices back, survives a restart', async ({ page }) => {
  await boot(page);
  await seed(page);
  await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).openAnimations());
  await page.waitForSelector(T('animations-page'));
  await page.click(T('motion-likes'));
  await page.click(T('motion-all'));
  const off = () => page.evaluate(() => document.documentElement.dataset.motionOff.split(' ').sort().join(' '));
  assert((await off()) === 'all arrive cars likes pages photos press scan shimmer streak stretch', await off());
  await page.locator(T('motion-press')).click({ force: true }); // no effect while the main switch is off
  assert((await page.locator(T('motion-press')).getAttribute('aria-checked')) === 'true', 'a dimmed switch changed');
  await page.reload();
  await page.waitForSelector(T('home-feed'));
  assert((await off()).startsWith('all'), 'forgotten after a restart');
  assert((await running(page, T('home-screen'))) === 0, 'something still moves on Home');
  await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).openAnimations());
  await page.click(T('motion-all'));
  assert((await off()) === 'likes', `own choices not restored: ${await off()}`);
});

test('the phone asking for less motion always wins', async ({ page }) => {
  await boot(page);
  await seed(page);
  assert(/cars/.test(await page.evaluate(() => document.documentElement.dataset.motionOff)), 'cars are not off');
  assert((await page.locator(`${T('feed-card')}[data-slide="none"]`).count()) >= 1, 'photos would slide');
  await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).openAnimations());
  assert(/reduce motion/.test(await page.locator(T('animations-intro')).innerText()), 'the page does not say why');
}, { reducedMotion: 'reduce' });

test('Settings: the App group has the Animations row and it opens the page above Settings', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => window.useApexStore.getState().setSettingsModalOpen(true));
  await page.click(T('settings-animations'));
  await page.waitForSelector(T('animations-page'));
  await sleep(350);
  const top = await page.evaluate(() => document.elementFromPoint(195, 200).closest('[data-testid="animations-page"]') !== null);
  assert(top, 'the page is under Settings');
  await page.click(T('motion-photos'));
  await page.click(T('animations-page-back'));
  await page.waitForSelector(T('animations-page'), { state: 'detached' });
  assert(/Some off/.test(await page.locator(T('settings-animations')).innerText()), 'the row does not show the state');
});

test('tip, existing users: the first time Settings opens, once; each button does what it says', async ({ page }) => {
  await boot(page, { store: { 'apex.motionTip': null, 'apex.motion': null } });
  await sleep(3500);
  assert((await page.locator(T('motion-tip')).count()) === 0, 'an existing user got the tip on Home');
  const settings = open => page.evaluate(o => window.useApexStore.getState().setSettingsModalOpen(o), open);
  const again = () => page.evaluate(() => (localStorage.removeItem('apex.motionTip'), localStorage.removeItem('apex.motion')));
  const pref = () => page.evaluate(() => JSON.parse(localStorage.getItem('apex.motion') || 'null'));
  const show = async () => {
    await sleep(600); // Settings has finished closing
    await settings(true);
    await page.waitForSelector(T('motion-tip'), { timeout: 6000 });
    await sleep(400);
  };
  await show();
  await page.click(T('motion-tip-keep'));
  await page.waitForSelector(T('motion-tip'), { state: 'detached' });
  assert((await pref()) === null, 'Keep them on changed something');
  await settings(false);
  await sleep(300);
  await settings(true);
  await sleep(1800);
  assert((await page.locator(T('motion-tip')).count()) === 0, 'shown twice');
  await settings(false);
  await again();
  await show();
  await page.click(T('motion-tip-cars'));
  assert((await pref()).cars === 'off' && (await pref()).all === true, 'Only stop the cars');
  await settings(false);
  await again();
  await setMotion(page, { cars: 'auto' });
  await again();
  await show();
  await page.click(T('motion-tip-off'));
  assert((await pref()).all === false, 'Turn off animations');
  await settings(false);
  await again();
  await show();
  await page.click(T('motion-tip-choose'));
  await page.waitForSelector(T('animations-page'), { timeout: 5000 });
});

test('tip, new users: right after onboarding, and it waits for the streak sheet', async ({ page }) => {
  await boot(page, { store: { apex_onboarding_v2_completed: null, 'apex.motionTip': null, 'apex.motion': null, 'apex_last_streak_popup_fixture-user': null }, ready: null });
  await sleep(1500);
  await page.evaluate(() => window.useApexStore.setState({ onboardingCompleted: true }));
  await page.waitForSelector('#stk-title', { timeout: 15000 });
  await sleep(3500);
  assert((await page.locator(T('motion-tip')).count()) === 0, 'the tip opened over the streak sheet');
  await page.keyboard.press('Escape');
  await page.waitForSelector(T('motion-tip'), { timeout: 8000 });
});

test('car and photos: the car drives in once per app start, each photo slides in once', async ({ page }) => {
  await boot(page, { ready: '.st-car.is-arriving', readyState: 'attached' }); // the car's anchor has no size of its own
  await seed(page);
  const first = page.locator(T('feed-card')).first();
  await first.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('[data-testid="feed-card"]').dataset.slide === 'in', null, { timeout: 5000 });
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('garage'));
  await sleep(300);
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
  await page.waitForSelector(T('feed-card'));
  assert((await page.locator('.st-car.is-arriving').count()) === 0, 'the car drives in again');
  assert((await first.getAttribute('data-slide')) === 'none', 'the photo slides in again');
  // photos on screen may still be loading (shimmer) or sliding in; after that nothing may move
  await sleep(3500);
  const left = await page.locator(T('home-screen')).evaluate(e => e.getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => `${a.animationName ?? a.transitionProperty} on ${a.effect.target.className}`));
  assert(left.length === 0, `still moving on Home: ${left}`);
});

test('Home, Garage and Profile wear the street bar (D68); the map stays plain and the browser colour goes back', async ({ page }) => {
  await boot(page);
  const meta = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content);
  assert((await page.locator('nav[data-look="street"]').count()) === 1 && (await meta()) === '#f2c55c', `Home: ${await meta()}`);
  for (const tab of ['garage', 'profile']) {
    await page.evaluate(t => window.useApexStore.getState().setActiveTab(t), tab);
    await sleep(500);
    assert((await page.locator('nav[data-look="street"]').count()) === 1 && (await meta()) === '#f2c55c', `${tab}: ${await meta()}`);
  }
  await page.evaluate(() => window.useApexStore.getState().setActiveTab('map'));
  await sleep(500);
  assert((await page.locator('nav[data-look="street"]').count()) === 0 && (await meta()) === '#ffffff', `Map: ${await meta()}`);
});

// ── screenshots ──
async function shots(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const theme of ['light', 'dark'])
    for (const width of [390, 375]) {
      const ctx = await env.newContext({ viewport: { width, height: 844 } });
      const page = await ctx.newPage();
      await boot(page, { store: { 'apex.theme': theme }, session: { streakDays: 11, streakLastAt: new Date(Date.now() - 86400e3).toISOString() } });
      await seed(page);
      await sleep(1900);
      const shot = n => page.screenshot({ path: path.join(dir, `${n}-${width}-${theme}.png`) });
      await shot('1-top');
      await seed(page, { upload: '/spot_mclaren.jpg?upload' });
      await sleep(600);
      await shot('1-top-picture');
      await seed(page);
      const posts = page.locator(T('feed-post'));
      for (const i of width === 390 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 3]) {
        await posts.nth(i).evaluate(e => window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - 100));
        await sleep(1000);
        await shot(`post${i + 1}`);
      }
      if (width === 390) {
        await seed(page, { posts: [] });
        await page.evaluate(() => window.scrollTo(0, 0));
        await sleep(200);
        await shot('empty');
        await page.evaluate(async () => (await import('/src/features/feed/feedPages.ts')).useFeedPages.setState({ forYou: 'loading' }));
        await sleep(200);
        await shot('loading');
        await page.click(T('today-quests'));
        await sleep(600);
        await shot('sheet-quests');
        await page.keyboard.press('Escape');
        await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).openAnimations());
        await sleep(600);
        await shot('animations');
        await page.evaluate(async () => (await import('/src/features/social/socialLayers.ts')).closeAllLayers());
        await page.evaluate(() => (localStorage.removeItem('apex.motionTip'), localStorage.removeItem('apex.motion'), window.useApexStore.getState().setSettingsModalOpen(true)));
        await page.waitForSelector(T('motion-tip'), { timeout: 6000 });
        await sleep(600);
        await shot('tip');
      }
      await ctx.close();
    }
  console.log(`screenshots in ${dir}`);
}

// ── scrolling with the processor slowed down 6×, animations on and off ──
async function perf() {
  for (const all of [true, false, true, false]) {
    const ctx = await env.newContext({ hasTouch: true });
    const page = await ctx.newPage();
    await boot(page, { store: { 'apex.motion': JSON.stringify({ all, cars: 'on' }) } });
    await seed(page);
    await sleep(1500);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const r = page.evaluate(
      () =>
        new Promise(res => {
          const t = [];
          let last = performance.now();
          const end = last + 6000;
          const f = now => {
            t.push(now - last);
            last = now;
            if (now < end) requestAnimationFrame(f);
            else {
              t.sort((a, b) => a - b);
              res({ frames: t.length, p95: +t[Math.floor(t.length * 0.95)].toFixed(1), worst: +t.at(-1).toFixed(1), slow: t.filter(x => x > 34).length });
            }
          };
          requestAnimationFrame(f);
        }),
    );
    for (let i = 0; i < 6; i++) await cdp.send('Input.synthesizeScrollGesture', { x: 190, y: 600, yDistance: -650, speed: 1400 });
    console.log(`animations ${all ? 'on ' : 'off'}:`, JSON.stringify(await r));
    await ctx.close();
  }
}

const env = await startOffline({ port: Number(process.env.HOME_PORT || 5211) });
let failed = 0;
try {
  if (process.env.HOME_SHOTS) await shots(process.env.HOME_SHOTS);
  else if (process.env.HOME_PERF) await perf();
  else {
    const list = tests.filter(t => !process.env.HOME_ONLY || t.name.includes(process.env.HOME_ONLY));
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
          console.log(`FAIL  ${t.name}\n      ${e.message.split('\n').slice(0, 3).join(' ')}`);
        } finally {
          await ctx.close();
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    console.log(`\n${list.length - failed}/${list.length} street Home checks passed`);
  }
} finally {
  await env.close();
}
process.exit(failed ? 1 : 0);
