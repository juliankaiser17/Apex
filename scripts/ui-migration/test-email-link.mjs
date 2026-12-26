#!/usr/bin/env node
// Email / sign-in links that this browser cannot finish must not leave the site on the loading screen.
// Offline: Supabase is stubbed, every other non-localhost request is aborted. Pictures: EMAIL_LINK_SHOTS=<folder>
import { startOffline } from './offline-browser.mjs';

const shots = process.env.EMAIL_LINK_SHOTS;
const KEY = 'sb-nxrtnexhyieiszgglhbn-auth-token';
const ME = '00000000-0000-4000-8000-00000000000a';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const LOADING = /EVERY STREET IS A TRACK/i;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: { provider: 'email' }, user_metadata: {} };
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, exp, role: 'authenticated' })}.c2ln`,
  token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'fixture', user,
};

const h = await startOffline({ port: 5199 });

async function open(path, { verifier = false, exchange = 'ok' } = {}) {
  const ctx = await h.newContext();
  let exchanged = 0;
  await ctx.route(/supabase\.co/, async route => {
    const req = route.request(), url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    if (url.pathname === '/auth/v1/token') {
      exchanged++;
      return exchange === 'ok' ? json(200, session) : json(400, { code: 'bad_code_verifier', message: 'fixture' });
    }
    if (url.pathname.startsWith('/auth/v1/')) return json(200, user);
    return json(200, url.pathname.includes('/rpc/') ? null : []);
  });
  const page = await ctx.newPage();
  if (verifier) await page.addInitScript(k => localStorage.setItem(`${k}-code-verifier`, JSON.stringify('fixture-verifier')), KEY);
  await page.goto(h.origin + path);
  const text = () => page.locator('body').innerText();
  // Wait for the app to leave the loading screen; a page that never does fails its check below.
  for (let i = 0; i < 40; i++) {
    const t = await text();
    if (t.trim().length > 20 && !LOADING.test(t)) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1000);
  return { ctx, page, text, notice: page.getByTestId('email-link-notice'), exchanged: () => exchanged, stuck: async () => LOADING.test(await text()) };
}

// The cases do not depend on each other: the first warms Vite up, the rest run side by side.
const cases = [
  async () => {
    const t = await open('/?code=00000000-0000-0000-0000-000000000000');
    const shown = await t.notice.isVisible();
    check('confirmation link in another browser: notice, not the loading screen', shown && !(await t.stuck()));
    check('the address is cleaned', new URL(t.page.url()).search === '', t.page.url());
    if (shots) await t.page.screenshot({ path: `${shots}/email-link-open-app.png` });
    if (shown) await t.page.getByTestId('email-link-continue').click();
    await t.page.waitForTimeout(800);
    check('Continue opens the site', shown && !(await t.notice.isVisible()) && !(await t.stuck()));
    await t.ctx.close();
  },
  async () => {
    const t = await open('/?error=access_denied&error_code=otp_expired&error_description=expired');
    check('expired link: says it did not work', /didn.t work/.test(await t.text()) && !(await t.stuck()));
    if (shots) await t.page.screenshot({ path: `${shots}/email-link-expired.png` });
    await t.ctx.close();
  },
  async () => {
    const t = await open('/?code=11111111-0000-0000-0000-000000000000', { verifier: true, exchange: 'fail' });
    check('refused sign-in: notice', t.exchanged() > 0 && await t.notice.isVisible() && !(await t.stuck()), `exchanged ${t.exchanged()}`);
    await t.ctx.close();
  },
  async () => {
    const t = await open('/?code=22222222-0000-0000-0000-000000000000', { verifier: true });
    const status = await t.page.evaluate(() => window.useApexStore.getState().authStatus);
    check('same browser: signs in, no notice', t.exchanged() > 0 && status === 'AUTHENTICATED' && !(await t.notice.isVisible()) && !(await t.stuck()), `status ${status}, exchanged ${t.exchanged()}`);
    await t.ctx.close();
  },
  async () => {
    const t = await open('/');
    check('normal start: no notice', !(await t.notice.isVisible()) && !(await t.stuck()));
    await t.ctx.close();
  },
];
try {
  await cases[0]();
  await Promise.all(cases.slice(1).map(run => run()));
} finally {
  // Vite can wait for good on open connections: the results are in by now, so give it 5 seconds.
  await Promise.race([h.close(), new Promise(done => setTimeout(done, 5000))]);
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
