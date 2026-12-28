// Offline test for api/account/delete.js (SECURITY_AUDIT L1; DECISIONS D30). Fake Supabase clients: a storage tree,
// the user's session, the delete_user_account RPC and the admin auth API. No network, nothing real is deleted.
// Run: node scripts/ui-migration/test-account-delete.mjs
import handler, { listUserFiles } from '../../api/account/delete.js';

let passed = 0;
let failed = 0;
const print = console.log; // results never go into the captured server logs
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const U = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';

// A PromiseLike with only then(), the shape of supabase-js's PostgrestBuilder.
const thenOnly = run => ({ then: (ok, bad) => run().then(ok, bad) });

function world(o = {}) {
  const files = new Set([
    `${U}/1700_0.jpg`, `${U}/1700_0_thumb.jpg`, `${U}/avatar_1.jpg`, `${U}/old/nested/a.mp4`, `${U}/old/b.jpg`,
    ...Array.from({ length: o.many ?? 0 }, (_, i) => `${U}/bulk/f${String(i).padStart(5, '0')}.jpg`),
    `${OTHER}/keep.jpg`, 'root.txt',
  ]);
  // "Wrong car?" opt-in photos live in their own private bucket (DECISIONS D48)
  const correctionFiles = new Set([`${U}/card-1.jpg`, `${U}/card-2.jpg`, `${OTHER}/keep-correction.jpg`]);
  const log = { lists: [], removes: [], rpc: 0, deleteUser: 0 };
  let profile = true;
  let authUser = true;
  const storage = {
    from(bucket) {
      const set = bucket === 'correction-photos' ? correctionFiles : files;
      return {
        async list(dir, opt) {
          log.lists.push({ bucket, dir });
          if (bucket === 'correction-photos' && o.noCorrectionBucket) return { data: null, error: { message: 'Bucket not found', statusCode: '404' } };
          if (o.listError) return { data: null, error: { message: 'boom' } };
          const names = new Map();
          for (const f of set) {
            if (!f.startsWith(`${dir}/`)) continue;
            const rest = f.slice(dir.length + 1);
            const [head, ...tail] = rest.split('/');
            names.set(head, tail.length ? { name: head, id: null, metadata: null } : { name: head, id: `id-${f}`, metadata: { size: 1 } });
          }
          const all = [...names.values()].sort((a, b) => a.name.localeCompare(b.name));
          return { data: all.slice(opt.offset, opt.offset + opt.limit), error: null };
        },
        async remove(paths) {
          log.removes.push(paths.length);
          if (o.removeError) return { data: null, error: { message: 'boom' } };
          for (const p of paths) if (!o.removeSilentlyFails) set.delete(p);
          return { data: paths.map(name => ({ name })), error: null };
        },
      };
    },
  };
  const userClient = {
    auth: { getUser: async () => (o.badToken ? { data: { user: null }, error: { message: 'jwt' } } : { data: { user: { id: o.uid ?? U } }, error: null }) },
    // Like supabase-js: rpc() returns a builder with only .then() (no .catch/.finally); the request runs on await.
    rpc: name => thenOnly(async () => {
      log.rpc++;
      if (name !== 'delete_user_account') return { error: { message: 'wrong rpc' } };
      if (o.rpcError) return { error: { message: 'boom' } };
      profile = false;
      if (!o.rpcLeavesAuth) authUser = false;
      return { data: null, error: null };
    }),
  };
  const adminClient = {
    storage,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile ? { id: U } : null, error: null }) }) }) }),
    auth: {
      admin: {
        getUserById: async () => (authUser ? { data: { user: { id: U } }, error: null } : { data: { user: null }, error: { status: 404, message: 'User not found' } }),
        deleteUser: async () => { log.deleteUser++; if (o.deleteUserError) return { error: { message: 'boom' } }; authUser = false; return { error: null }; },
      },
    },
  };
  return { files, correctionFiles, log, deps: () => ({ userClient, adminClient: o.noAdmin ? null : adminClient }), state: () => ({ profile, authUser }) };
}

function call(w, { method = 'POST', auth = 'Bearer tok', origin } = {}) {
  return new Promise(resolve => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b, headers }); return this; },
      end() { resolve({ status: this.statusCode, body: null, headers }); return this; },
    };
    const req = { method, headers: { ...(auth ? { authorization: auth } : {}), ...(origin ? { origin } : {}) } };
    handler(req, res, w.deps).catch(e => resolve({ status: 'threw', body: String(e) }));
  });
}
const logs = [];
const quietly = async fn => {
  const saved = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(' '));
  try { return await fn(); } finally { [console.log, console.warn, console.error] = saved; }
};

await quietly(async () => {
  // success
  let w = world({ many: 1203 });
  let r = await call(w);
  check('success -> 200 only after files, data and sign-in account are gone', r.status === 200 && r.body.success === true, JSON.stringify(r.body));
  check('  every file under the user folder deleted, nested folders and >1000 files (paging) included', ![...w.files].some(f => f.startsWith(`${U}/`)));
  check('  other users\' files and the bucket root untouched', w.files.has(`${OTHER}/keep.jpg`) && w.files.has('root.txt'));
  check('  removed in batches of at most 100', w.log.removes.every(n => n <= 100) && w.log.removes.reduce((a, b) => a + b, 0) === 1208 + 2);
  check('  only the two app buckets, only inside the user folder', w.log.lists.every(l => ['social-media', 'correction-photos'].includes(l.bucket) && (l.dir === U || l.dir.startsWith(`${U}/`))));
  check('  shared correction photos deleted (D48); another user\'s kept', ![...w.correctionFiles].some(f => f.startsWith(`${U}/`)) && w.correctionFiles.has(`${OTHER}/keep-correction.jpg`));
  check('  delete_user_account called once with the user session', w.log.rpc === 1);
  check('  response has no user id', !JSON.stringify(r.body).includes(U));

  // CORS / method / auth
  r = await call(world(), { method: 'OPTIONS', origin: 'capacitor://localhost' });
  check('OPTIONS preflight -> 204 with CORS for the app', r.status === 204 && r.headers['access-control-allow-origin'] === 'capacitor://localhost' && /Authorization/.test(r.headers['access-control-allow-headers']));
  r = await call(world(), { origin: 'https://evil.example' });
  check('a foreign origin gets no CORS allow header', r.headers['access-control-allow-origin'] === undefined);
  r = await call(world(), { method: 'GET' });
  check('GET -> 405', r.status === 405);
  w = world();
  r = await call(w, { auth: null });
  check('no token -> 401, nothing deleted', r.status === 401 && w.files.size === 7 && w.log.rpc === 0);
  w = world({ badToken: true });
  r = await call(w);
  check('invalid token -> 401, nothing deleted', r.status === 401 && w.files.size === 7 && w.log.rpc === 0);
  w = world({ uid: '' });
  r = await call(w);
  check('a session without a uuid -> 401 (never lists the bucket root)', r.status === 401 && w.log.lists.length === 0);
  w = world({ noAdmin: true });
  r = await call(w);
  check('no service key -> 503, nothing deleted, no false success', r.status === 503 && w.files.size === 7 && w.log.rpc === 0);

  // failures: never "deleted" unless it is
  w = world({ listError: true });
  r = await call(w);
  check('file listing fails -> 500, data untouched (the user can try again)', r.status === 500 && r.body.code === 'FILES_FAILED' && w.log.rpc === 0 && w.state().profile);
  w = world({ removeError: true });
  r = await call(w);
  check('file removal fails -> 500, data untouched', r.status === 500 && w.log.rpc === 0);
  w = world({ removeSilentlyFails: true });
  r = await call(w);
  check('files still there after removal -> 500 (checked by listing again)', r.status === 500 && r.body.code === 'FILES_FAILED' && w.log.rpc === 0);
  w = world({ rpcError: true });
  r = await call(w);
  check('delete_user_account fails -> 500 DATA_FAILED', r.status === 500 && r.body.code === 'DATA_FAILED' && r.body.error === 'Could not delete your account. Try again or contact support.');
  w = world({ rpcLeavesAuth: true });
  r = await call(w);
  check('the function left the sign-in account -> deleted here, then 200', r.status === 200 && w.log.deleteUser === 1 && !w.state().authUser);
  w = world({ rpcLeavesAuth: true, deleteUserError: true });
  r = await call(w);
  check('sign-in account cannot be deleted -> 500 VERIFY_FAILED', r.status === 500 && r.body.code === 'VERIFY_FAILED');
  // corrections migration not applied yet: the missing photo bucket does not block deletion (D48)
  w = world({ noCorrectionBucket: true });
  r = await call(w);
  check('no correction-photos bucket yet -> deletion still completes (200)', r.status === 200 && ![...w.files].some(f => f.startsWith(`${U}/`)), JSON.stringify(r.body));
  // any other failure of the photo bucket still stops before the data step
  w = world();
  const failingCorrections = { ...w, deps: () => { const d = w.deps(); const real = d.adminClient.storage; d.adminClient = { ...d.adminClient, storage: { from: b => (b === 'correction-photos' ? { list: async () => ({ data: null, error: { message: 'boom' } }), remove: async () => ({ error: null }) } : real.from(b)) } }; return d; } };
  r = await call(failingCorrections);
  check('correction photo listing fails -> 500 FILES_FAILED, data untouched', r.status === 500 && r.body.code === 'FILES_FAILED' && w.log.rpc === 0);
  // retry after a data failure: files already gone, the second attempt completes
  w = world({ rpcError: true });
  await call(w);
  const w2 = { ...w, deps: () => { const d = w.deps(); d.userClient.rpc = async () => ({ error: null }); return d; } };
  r = await call(w2);
  check('a retry after a failed data step lists an empty folder and goes on', r.status !== 'threw');

  // the lister refuses anything that is not a user folder
  let threw = false;
  try { await listUserFiles(world().deps().adminClient.storage, ''); } catch { threw = true; }
  let threw2 = false;
  try { await listUserFiles(world().deps().adminClient.storage, '../x'); } catch { threw2 = true; }
  check('listUserFiles refuses the root and non-uuid prefixes', threw && threw2);
});
check('logs never contain the user id or the token', !logs.join('\n').includes(U) && !logs.join('\n').includes('tok'), logs.join(' | ').slice(0, 300));

console.log(`\naccount delete: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
