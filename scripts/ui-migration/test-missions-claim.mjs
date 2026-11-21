// Offline test for /api/missions/claim (review fix 9, DECISIONS D26). No network: the handler gets a fetch stand-in
// that answers Supabase Auth and the claim_mission_reward RPC like the live project would, with an atomic "database"
// (a set of claimed keys). Any other request (a direct table read or write) fails the test.
// Run: node scripts/ui-migration/test-missions-claim.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../../api/missions/claim.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let passed = 0;
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const UID = '00000000-0000-4000-8000-0000000000aa';
const GOOD = 'fixture-good-token';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fake Supabase: auth answers for GOOD only; the RPC claims atomically (first caller wins) unless told otherwise. */
function fakeSupabase({ rpc = 'ok' } = {}) {
  const calls = [];
  const claimed = new Set();
  const impl = async (url, init = {}) => {
    const u = new URL(typeof url === 'string' ? url : url.url);
    const headers = new Headers(init.headers || {});
    calls.push({ path: u.pathname, method: init.method || 'GET', auth: headers.get('authorization'), body: init.body ? JSON.parse(init.body) : null });
    if (u.pathname === '/auth/v1/user') {
      return headers.get('authorization') === `Bearer ${GOOD}`
        ? json(200, { id: UID, aud: 'authenticated', role: 'authenticated' })
        : json(401, { code: 401, msg: 'invalid JWT' });
    }
    if (u.pathname === '/rest/v1/rpc/claim_mission_reward') {
      await new Promise(r => setTimeout(r, 5)); // let parallel requests overlap
      const mission = JSON.parse(init.body).p_mission_id;
      if (rpc === 'unmet') return json(400, { code: 'P0001', message: 'Mission requirement not met: No vehicle with 400+ horsepower found in your Garage.' });
      if (rpc === 'boom') return json(500, { code: 'XX000', message: 'internal detail that must not leak' });
      const key = `mission_2026-11-21_${mission}`;
      if (claimed.has(key)) return json(400, { code: 'P0001', message: 'Reward already claimed: This daily mission reward has already been redeemed today.' });
      claimed.add(key);
      return json(200, { success: true, mission_id: mission, coins_awarded: 25, xp_awarded: 120, new_coins: 175, new_xp: 1120, claim_key: key });
    }
    return json(404, { message: `unexpected request ${u.pathname}` });
  };
  return { impl, calls };
}

function call(body, { token = GOOD, method = 'POST', fake } = {}) {
  return new Promise(resolve => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    const req = { method, body, headers: token ? { authorization: `Bearer ${token}` } : {} };
    handler(req, res, fake.impl).catch(e => resolve({ status: 'threw', body: String(e) }));
  });
}

let f = fakeSupabase();
check('GET is refused (405)', (await call({ missionId: 'm6' }, { method: 'GET', fake: f })).status === 405);
check('an unknown mission is refused (400)', (await call({ missionId: 'm99' }, { fake: f })).status === 400);
check('no sign-in token: 401', (await call({ missionId: 'm6' }, { token: null, fake: f })).status === 401);
check('an invalid token: 401, and the claim is never tried', (await call({ missionId: 'm6' }, { token: 'bad', fake: f })).status === 401 && !f.calls.some(c => c.path.includes('/rpc/')));

f = fakeSupabase();
const ok = await call({ missionId: 'm6' }, { fake: f });
check('a valid claim: 200 with the amounts the database awarded',
  ok.status === 200 && ok.body.success === true && ok.body.xpAwarded === 120 && ok.body.coinsAwarded === 25 && ok.body.newCoins === 175, JSON.stringify(ok));
const rpcCall = f.calls.find(c => c.path === '/rest/v1/rpc/claim_mission_reward');
check('the claim is one RPC call with the mission id, as the signed-in user (their own token)',
  !!rpcCall && rpcCall.method === 'POST' && rpcCall.body?.p_mission_id === 'm6' && rpcCall.auth === `Bearer ${GOOD}`, JSON.stringify(rpcCall));
check('no direct table access (no profile, reward_claims or ledger request)', f.calls.every(c => c.path === '/auth/v1/user' || c.path === '/rest/v1/rpc/claim_mission_reward'), JSON.stringify(f.calls.map(c => c.path)));
const again = await call({ missionId: 'm6' }, { fake: f });
check('a second claim the same day: 409', again.status === 409 && /already claimed/i.test(again.body.error), JSON.stringify(again));

f = fakeSupabase();
const burst = await Promise.all(Array.from({ length: 8 }, () => call({ missionId: 'm5' }, { fake: f })));
check('8 parallel claims: exactly one is paid, the other 7 get 409',
  burst.filter(r => r.status === 200).length === 1 && burst.filter(r => r.status === 409).length === 7, JSON.stringify(burst.map(r => r.status)));

f = fakeSupabase({ rpc: 'unmet' });
const unmet = await call({ missionId: 'm6' }, { fake: f });
check('requirement not met: 400 with the reason', unmet.status === 400 && unmet.body.satisfied === false && /400\+ horsepower/.test(unmet.body.error), JSON.stringify(unmet));
f = fakeSupabase({ rpc: 'boom' });
const boom = await call({ missionId: 'm6' }, { fake: f });
check('a database error: 500 without its details', boom.status === 500 && !JSON.stringify(boom.body).includes('internal detail'), JSON.stringify(boom));

for (const rel of ['api/missions/claim.js', 'src/api/missions/claim.ts']) {
  const text = fs.readFileSync(path.join(repo, rel), 'utf8');
  check(`${rel}: claims through the RPC only (no .from(...) table access, no service key)`,
    /rpc\(["']claim_mission_reward["']/.test(text) && !/\.from\(/.test(text) && !/SERVICE_ROLE/.test(text));
}

console.log(results.join('\n'));
console.log(`\nmissions claim: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
