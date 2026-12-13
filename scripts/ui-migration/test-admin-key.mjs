// Test for Part 0a: the admin route (api/admin/ai-control.js) only opens with ADMIN_API_KEY, sent as x-admin-key.
// Offline: the handler is imported and called with fake req/res; nothing is sent anywhere.
// Run: node scripts/ui-migration/test-admin-key.mjs
const KEY = 'k'.repeat(40);
const SERVICE = 'service-role-key-' + 'x'.repeat(40);

let passed = 0, failed = 0;
const lines = [];
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; lines.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `   (${detail})`}`); };

const { default: handler } = await import('../../api/admin/ai-control.js');
const call = async (env, headers) => {
  const saved = { a: process.env.ADMIN_API_KEY, s: process.env.SUPABASE_SERVICE_ROLE_KEY };
  for (const [k, v] of Object.entries(env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  let status = 0, body = null;
  const res = { status(c) { status = c; return this; }, json(b) { body = b; return this; } };
  try { await handler({ method: 'GET', headers, query: { action: 'capacity_simulation', users: 10 } }, res); }
  finally {
    saved.a === undefined ? delete process.env.ADMIN_API_KEY : (process.env.ADMIN_API_KEY = saved.a);
    saved.s === undefined ? delete process.env.SUPABASE_SERVICE_ROLE_KEY : (process.env.SUPABASE_SERVICE_ROLE_KEY = saved.s);
  }
  return { status, body };
};
const both = { ADMIN_API_KEY: KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
const noAdmin = { ADMIN_API_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: SERVICE };

let r = await call(both, { 'x-admin-key': KEY });
check('right key in x-admin-key opens the route', r.status === 200, `got ${r.status}`);
r = await call(both, { 'x-admin-key': KEY + 'x' });
check('wrong key: 401', r.status === 401, `got ${r.status}`);
r = await call(both, {});
check('no key: 401', r.status === 401, `got ${r.status}`);
r = await call(both, { authorization: `Bearer ${KEY}` });
check('key in Authorization is not accepted (that header carries user tokens)', r.status === 401, `got ${r.status}`);
r = await call(both, { 'x-admin-key': SERVICE });
check('service-role key does not open the route', r.status === 401, `got ${r.status}`);
r = await call(noAdmin, { 'x-admin-key': SERVICE });
check('ADMIN_API_KEY unset: service-role key is not a fallback', r.status !== 200, `got ${r.status}`);
check('ADMIN_API_KEY unset: route disabled (503)', r.status === 503, `got ${r.status}`);
r = await call({ ADMIN_API_KEY: 'short', SUPABASE_SERVICE_ROLE_KEY: SERVICE }, { 'x-admin-key': 'short' });
check('a key under 32 characters keeps the route disabled (503)', r.status === 503, `got ${r.status}`);
r = await call(both, { 'x-admin-key': KEY.slice(0, 10) });
check('a prefix of the key: 401', r.status === 401, `got ${r.status}`);
check('no response names the key', !JSON.stringify(r.body).includes(KEY.slice(0, 10)));

console.log(lines.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
