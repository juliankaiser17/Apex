#!/usr/bin/env node
// Update 1 polish (DECISIONS D55): recordings and frame strips of the four motion moments, offline (every non-localhost
// request aborted), 375×812. Fixture data only, no photos (photo licence rule). Never opens the scanner.
//
// Usage: node scripts/ui-migration/record-polish.mjs <moment> [label] [--reduced] [--no-fps] [--fps-only] [--no-entry]
//   moment: story | reveal | rank-rp | rank-up | trial | home
//   label:  file prefix, default "after" (e.g. "before" for the reveal before 2a)
// Writes docs/ui-migration/visual-diff/polish/<moment>/<label>.mp4, <label>-strip.png (one frame every 40 ms from the
// trigger, time stamped) and, unless --no-fps, a frame-rate pass with Chromium's CPU throttled 4× (about a mid-range
// Android): frames over 20 ms and the longest frame while the moment plays. Real phones still need the device test.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const args = process.argv.slice(2);
const MOMENT = args[0];
const LABEL = args[1] && !args[1].startsWith('--') ? args[1] : 'after';
const REDUCED = args.includes('--reduced');
const FPS = !args.includes('--no-fps');
// --no-entry (home only): the same tab switch with the first-entry stagger off, to compare the frame times
const NO_ENTRY = args.includes('--no-entry');
const OUT = `docs/ui-migration/visual-diff/polish/${MOMENT}`;
const TMP = path.join(process.env.TEMP || '/tmp', `apex-polish-${process.pid}`);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STEP = 40;

// ---- fixture session (same as shots-nav-map.mjs) ----
async function boot(env, extra = () => {}) {
  const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem('apex_onboarding_v2_completed', 'true');
      localStorage.setItem('apex_user_session', JSON.stringify({ id: 'fixture-user', username: 'nightshift_spotter' }));
      localStorage.setItem('apex.newUi', '1');
      localStorage.setItem('apex.devCorrections', '1');
      localStorage.setItem('apex_last_streak_popup_fixture-user', new Date().toDateString());
      const base = { rarityScore: 80, horsepower: 500, topSpeedKmH: 300, zeroToHundredSec: 3.5, xpEarned: 100, yearEstimate: '2022', releasedYear: '2022', color: 'Red', bodyStyle: 'Coupe', city: 'T', country: 'T', latApprox: 0, lngApprox: 0, scanValidated: true, isPublic: false, huntTriggered: false, privacyLevel: 'no_hunt_private', aiConfidence: 0.9, createdAt: '2026-11-01T00:00:00Z', originCountry: 'Germany', interestingFact: 'x', briefHistory: 'x', modsDetected: [], marketValueLowUsd: 1, marketValueHighUsd: 2, imageUrl: '' };
      const models = [['Ferrari', 'F40', 'mythic'], ['Porsche', '911 GT3', 'legendary'], ['BMW', 'M3', 'epic'], ['Audi', 'RS6', 'rare'], ['Honda', 'Civic Type R', 'uncommon'], ['Toyota', 'Corolla', 'common']];
      const cards = Array.from({ length: 18 }, (_, i) => {
        const [make, model, rarity] = models[i % models.length];
        return { ...base, id: `n-${i}`, cardNumber: `#APX-${i}`, make, model, rarity };
      });
      localStorage.setItem('apex_garage_cards_fixture-user', JSON.stringify(cards));
      localStorage.setItem('apex_garage_cards', JSON.stringify(cards));
    } catch { /* ignore */ }
  });
  await page.addInitScript(SLOW_SHIM);
  if (NO_ENTRY) await page.addInitScript(() => { window.__noEntry = true; });
  // fixture photos: a plain grey placeholder (photo licence rule)
  const grey = await sharp({ create: { width: 600, height: 450, channels: 3, background: '#e6e6e6' } }).png().toBuffer();
  await page.route('**/__fixture__/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: grey }));
  await extra(page);
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await page.evaluate(() => { for (const el of document.querySelectorAll('button, div')) if ((el.textContent || '').startsWith('AUTH: ') && String(el.className).includes('fixed')) el.style.display = 'none'; });
  // headless Chrome has no audio device: its first AudioContext takes ~2 s and freezes the page; the reveal's rarity
  // sound would create it mid-animation. Open one now (phones open theirs in milliseconds).
  await page.evaluate(() => { try { new AudioContext(); } catch { /* none */ } });
  await sleep(1500);
  return { ctx, page };
}

// ---- the moments: prepare (not recorded), trigger (time 0), length in ms ----
const rankMoment = m => ({
  ms: 900,
  async prepare(page) {
    await page.evaluate(async () => { window.__rank = await import('/src/features/rank/rankClient.ts'); await import('/src/features/rank/RankMoment.tsx'); });
  },
  async trigger(page) {
    await page.evaluate(mm => window.__rank.useRank.setState({ moment: { id: Date.now(), ...mm } }), m);
  },
});
const welcomePkg = { id: '$rc_annual', kind: 'annual', priceString: 'Test £29.99', price: 29.99, currency: 'GBP', trial: null, trialPeriod: { value: 7, unit: 'day' } };
const moments = {
  // Home's first entry: leave Home, let the next mount count as the first, seed 4 posts (grey placeholders), go back
  home: {
    ms: 700,
    async prepare(page) {
      await page.evaluate(async () => {
        await import('/src/features/home/HomeFeedScreen.tsx');
        const e = await import('/src/features/home/homeEntry.ts');
        const s = window.useApexStore.getState();
        s.setActiveTab('garage');
        await new Promise(r => setTimeout(r, 300));
        if (!window.__noEntry) e.resetHomeEntryForTests();
        const u = { id: 'someone-else', username: 'someone_else', avatarUrl: '', level: 3 };
        const post = id => ({ id, user: u, mediaType: 'image', mediaUrl: '/__fixture__/p.png', caption: 'FIXTURE', likesCount: 0, commentsCount: 0, isLiked: false, createdAt: '2026-11-01T00:00:00Z' });
        window.useApexStore.setState({ feedPosts: ['p1', 'p2', 'p3', 'p4'].map(post) });
      });
    },
    async trigger(page) {
      await page.evaluate(() => window.useApexStore.getState().setActiveTab('home'));
    },
  },
  welcome: {
    ms: 900,
    async prepare(page) {
      await page.evaluate(async () => { window.__pw = await import('/src/features/pro/ProWelcome.tsx'); });
    },
    async trigger(page) {
      await page.evaluate(pkg => window.__pw.showProWelcome({ trialStarted: true, pending: false, pkg }), welcomePkg);
    },
  },
  'rank-rp': rankMoment({ points: 25, from: 2140, to: 2165, rankUp: null, level: null }),
  'rank-up': rankMoment({ points: 480, from: 2165, to: 2645, rankUp: { rank: 'Hunter', tier: 1, label: 'Hunter I' }, level: 12 }),
  reveal: {
    ms: 1500,
    async prepare(page) {
      await page.evaluate(async () => {
        window.__mountReveal = (await import('/src/dev/ui/mountReveal.tsx')).mountReveal;
        await import('/src/components/scanner/DiscoveryReveal.tsx');
      });
    },
    async trigger(page) {
      await page.evaluate(() => {
        window.__closeReveal?.();
        const card = { ...window.useApexStore.getState().garage[1], id: `rec-${Date.now()}`, imageUrl: '' };
        window.__closeReveal = window.__mountReveal(card);
      });
    },
  },
};

// ---- recording: slow motion, then a screenshot every 40 ms of page time ----
// Headless screencast drops most frames, so the page runs at SLOW speed instead: its clocks (performance.now, Date.now,
// rAF timestamps, setTimeout / setInterval delays) through the shim below, and CSS / WAAPI animations through
// CDP Animation.setPlaybackRate, both at the same rate. Framer Motion reads those clocks, so everything slows together.
const SLOW = 0.2;
const SLOW_SHIM = () => {
  const realNow = performance.now.bind(performance);
  const realDate = Date.now;
  const rTO = window.setTimeout, rTI = window.setInterval, rRAF = window.requestAnimationFrame;
  let ar = realNow(), av = ar, s = 1, dr = realDate(), dv = dr;
  const vnow = () => av + (realNow() - ar) * s;
  performance.now = vnow;
  Date.now = () => Math.round(dv + (realDate() - dr) * s);
  window.setTimeout = (fn, ms = 0, ...a) => rTO(fn, (ms || 0) / s, ...a);
  window.setInterval = (fn, ms = 0, ...a) => rTI(fn, (ms || 0) / s, ...a);
  window.requestAnimationFrame = cb => rRAF(() => cb(vnow()));
  window.__setSpeed = next => { av = vnow(); ar = realNow(); dv = Date.now(); dr = realDate(); s = next; };
};

async function record(page, m) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await m.prepare?.(page);
  await sleep(300);
  const shots = [];
  const n = Math.floor(m.ms / STEP) + 1;
  await page.evaluate(s => window.__setSpeed(s), SLOW);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: SLOW });
  shots.push({ v: -STEP, data: await page.screenshot({ type: 'jpeg', quality: 85 }) });
  const t0 = Date.now();
  await m.trigger(page);
  for (let k = 0; k < n; k++) {
    const wait = t0 + (k * STEP) / SLOW - Date.now();
    if (wait > 0) await sleep(wait);
    const at = Date.now();
    const data = await page.screenshot({ type: 'jpeg', quality: 85 });
    shots.push({ v: Math.round((at - t0) * SLOW), data });
  }
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await page.evaluate(() => window.__setSpeed(1));
  await cdp.detach();
  return shots;
}

async function strip(shots, name) {
  const W = 188, H = 406, COLS = 8, LABEL_H = 22;
  const tiles = [];
  for (const s of shots) {
    const img = await sharp(s.data).resize(W, H).png().toBuffer();
    const label = s.v < 0 ? 'before' : `${s.v} ms`;
    const tag = Buffer.from(`<svg width="${W}" height="${LABEL_H}"><rect width="100%" height="100%" fill="#111"/><text x="6" y="16" font-family="Arial" font-size="13" fill="#fff">${label}</text></svg>`);
    tiles.push({ img, tag });
  }
  const rows = Math.ceil(tiles.length / COLS);
  const comp = [];
  tiles.forEach(({ img, tag }, i) => {
    const x = (i % COLS) * (W + 4), y = Math.floor(i / COLS) * (H + LABEL_H + 4);
    comp.push({ input: tag, left: x, top: y }, { input: img, left: x, top: y + LABEL_H });
  });
  const file = path.join(OUT, `${name}-strip.png`);
  await sharp({ create: { width: COLS * (W + 4), height: rows * (H + LABEL_H + 4), channels: 3, background: '#fff' } }).composite(comp).png().toFile(file);
  console.log(`saved ${file} (${tiles.length} frames)`);
}

// two videos from the same frames: real speed, and 4× slower for the feel check; the last frame held for 1 s
function mp4(shots, name) {
  for (const [suffix, k] of [['', 1], ['-slow4x', 4]]) {
    const list = [];
    shots.forEach((s, i) => {
      const file = path.join(TMP, `${name}-${String(i).padStart(4, '0')}.jpg`);
      if (!fs.existsSync(file)) fs.writeFileSync(file, s.data);
      const next = shots[i + 1];
      const dur = next ? (next.v - s.v) / 1000 : 1;
      list.push(`file '${file.replace(/\\/g, '/')}'`, `duration ${(Math.max(0.01, dur) * (next ? k : 1)).toFixed(4)}`);
    });
    list.push(list[list.length - 2]);
    const listFile = path.join(TMP, `${name}${suffix}.txt`);
    fs.writeFileSync(listFile, list.join('\n'));
    const out = path.join(OUT, `${name}${suffix}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2,fps=50', '-pix_fmt', 'yuv420p', out]);
    console.log(`saved ${out}`);
  }
}

// frame-rate pass: rAF deltas while the moment plays, CPU throttled 4×, no screencast
async function fps(page, m) {
  const cdp = await page.context().newCDPSession(page);
  await m.prepare?.(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = now => { window.__frames.push(now - last); last = now; if (window.__frames.length < 2000) window.__rafId = requestAnimationFrame(tick); };
    window.__rafId = requestAnimationFrame(tick);
  });
  await sleep(200);
  await page.evaluate(() => { window.__frames = []; });
  await m.trigger(page);
  await sleep(m.ms);
  const d = await page.evaluate(() => { cancelAnimationFrame(window.__rafId); return window.__frames; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.detach();
  const slow = d.filter(x => x > 20).length;
  const line = `${MOMENT}${REDUCED ? ' (reduced motion)' : ''}, CPU 4×: ${d.length} frames in ${m.ms} ms, ${slow} over 20 ms (${((slow / Math.max(1, d.length)) * 100).toFixed(1)}%), longest ${Math.max(...d).toFixed(1)} ms`;
  console.log(line);
  fs.appendFileSync(path.join(OUT, `${LABEL}-fps.txt`), `${new Date().toISOString()}  ${line}\n`);
}

const env = await startOffline({ port: 5204 });
try {
  if (MOMENT === 'story') {
    const { ctx, page } = await boot(env);
    const b64 = await page.evaluate(async () => {
      const m = await import('/src/features/share/storyImage.ts');
      const blob = await m.renderStory(m.storyInput({ make: 'Porsche', model: '911 GT3', rarity: 'legendary', imageUrl: '' }, 'nightshift_spotter'));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    });
    fs.writeFileSync(path.join(OUT, `${LABEL}.png`), Buffer.from(b64, 'base64'));
    console.log(`saved ${OUT}/${LABEL}.png`);
    await ctx.close();
  } else {
    const m = moments[MOMENT];
    if (!m) throw new Error(`unknown moment "${MOMENT}"`);
    const name = `${LABEL}${REDUCED ? '-reduced' : ''}`;
    if (!args.includes('--fps-only')) {
      const { ctx, page } = await boot(env, m.init);
      const rec = await record(page, m);
      await strip(rec, name);
      mp4(rec, name);
      await ctx.close();
    }
    if (FPS) {
      const { ctx, page } = await boot(env, m.init);
      await fps(page, m);
      await ctx.close();
    }
  }
} finally {
  await env.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
