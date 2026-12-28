#!/usr/bin/env node
// The real scanner screen with Haiku's answers: pretend camera, shutter, reveal, saved card. Offline: /api/analyze is
// answered here with what the real handler returned in test-claude.ts (run that first), Supabase is stubbed, and every
// other non-localhost request is aborted. No scan leaves this computer.
// Run: npm run test:claude (runs this last). Pictures: HAIKU_SHOTS=<folder>
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

const answers = JSON.parse(fs.readFileSync(path.join(REPO, 'node_modules/.cache/apex-haiku-test/answers.json'), 'utf8'));
const shots = process.env.HAIKU_SHOTS;
const ME = '00000000-0000-4000-8000-00000000000a';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

const server = await createServer({ root: REPO, server: { host: '127.0.0.1', port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

async function scan(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  const sent = [], rpcs = [];
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    if (url.pathname === '/api/analyze') {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      sent.push(req.postDataJSON());
      return json(answers[name].status, answers[name].body);
    }
    if (['127.0.0.1', 'localhost'].includes(url.hostname)) return route.continue();
    if (url.pathname.startsWith('/auth/v1/')) return json(200, { id: ME, aud: 'authenticated', role: 'authenticated' });
    if (url.pathname.startsWith('/rest/v1/')) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      if (url.pathname.includes('/rpc/')) rpcs.push({ fn: url.pathname.split('/').pop(), body: req.postDataJSON() });
      if (url.pathname.endsWith('/rpc/record_car_scan')) return json(200, { success: true, card_id: '00000000-0000-4000-8000-0000000000c1', xp_earned: 100, global_rarity: answers[name].body.rarity });
      return json(200, url.pathname.includes('/rpc/') ? null : []);
    }
    return route.abort();
  });
  await ctx.routeWebSocket(u => !['127.0.0.1', 'localhost'].includes(new URL(u).hostname), ws => ws.close());
  const page = await ctx.newPage();
  await page.addInitScript(me => {
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: {}, user_metadata: {} };
    localStorage.setItem('sb-nxrtnexhyieiszgglhbn-auth-token', JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user }));
    localStorage.setItem('apex_onboarding_v2_completed', 'true');
    localStorage.setItem('apex_user_session', JSON.stringify({ id: me, username: 'fixture_spotter', displayName: 'Fixture Spotter' }));
    localStorage.setItem('apex.newUi', '1');
    localStorage.setItem(`apex_last_streak_popup_${me}`, new Date().toDateString());
  }, ME);
  await page.goto('http://127.0.0.1:5198/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.useApexStore, null, { timeout: 40000 });
  await page.waitForSelector('[data-testid="app-header"]', { timeout: 20000 });
  await page.evaluate(() => window.useApexStore.setState({ scannerOpen: true, canStartFreeScan: () => true }));
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.videoWidth > 0; }, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.locator('[aria-label="Capture Vehicle"]').click();
  return { page, sent, rpcs, ctx, shot: n => shots && page.screenshot({ path: path.join(shots, `${n}.png`) }) };
}
const cardIn = async page => {
  await page.locator('[data-testid="reveal-add"]').click();
  await page.waitForFunction(() => window.useApexStore.getState().garage.length > 0, null, { timeout: 8000 });
  return page.evaluate(() => {
    const c = window.useApexStore.getState().garage[0];
    return { make: c.make, model: c.model, rarity: c.rarity, engine: c.engine, hp: c.horsepower, nm: c.torqueNm, est: c.specsEstimated, version: c.specsVersion, source: c.recognitionSource, status: c.identificationStatus };
  });
};

try {
  // One at a time: with several pages open, the pretend camera does not always start
  for (const screen of [
    async () => {
      const s = await scan('outside');
      await s.page.locator('[data-testid="reveal-card"]').waitFor({ timeout: 20000 });
      await s.page.waitForTimeout(2500);
      await s.shot('screen-countach');
      const text = await s.page.locator('[data-testid="reveal-card"]').innerText();
      check('Countach: the reveal names it and marks the specs "Est."', /Countach/i.test(text) && /375/.test(text) && /\best\.?/i.test(text), text);
      check('Countach: the photo went out once', s.sent.length === 1 && s.sent[0].imageBase64.startsWith('data:image'), s.sent.length);
      const card = await cardIn(s.page);
      check('Countach: the card keeps the estimates, their version and the server\'s rarity', card?.model === 'Countach' && card.rarity === 'legendary' && card.engine === '4.0L V12' && card.hp === 375 && card.nm === 365 && card.est === true && card.version === '4.0 V12, manual' && card.source === 'haiku', card);
      await s.ctx.close();
    },
    async () => {
      const s = await scan('catalogue');
      await s.page.locator('[data-testid="reveal-card"]').waitFor({ timeout: 20000 });
      await s.page.waitForTimeout(2500);
      await s.shot('screen-laferrari');
      const text = await s.page.locator('[data-testid="reveal-card"]').innerText();
      const card = await cardIn(s.page);
      check('LaFerrari: catalogue specs, no "Est."', /LaFerrari/i.test(text) && card?.model === 'LaFerrari' && card.hp > 900 && card.est === false && !/\best\./i.test(text), { text, card });
      await s.ctx.close();
    },
    async () => {
      const s = await scan('unclear');
      await s.page.getByText('Identification Failed').waitFor({ timeout: 20000 });
      await s.shot('screen-unclear');
      const text = await s.page.locator('h3:has-text("Identification Failed") + p').innerText();
      check('unsure: says so in plain words and asks for another angle', /another angle/i.test(text), text);
      check('unsure: makes no card', (await s.page.evaluate(() => window.useApexStore.getState().garage.length)) === 0 && (await s.page.locator('[data-testid="reveal-card"]').count()) === 0);
      await s.ctx.close();
    },
    async () => {
      const s = await scan('toy');
      await s.page.getByText('Identification Failed').waitFor({ timeout: 20000 });
      await s.shot('screen-toy');
      const text = await s.page.locator('h3:has-text("Identification Failed") + p').innerText();
      check('toy: says why and makes no card', /toy or model car/i.test(text) && (await s.page.evaluate(() => window.useApexStore.getState().garage.length)) === 0, text);
      await s.ctx.close();
    },
  ]) await screen();
} catch (e) {
  check('the scanner screen runs to the end', false, String(e.message || e));
} finally {
  await browser.close();
  await server.close();
}
console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
