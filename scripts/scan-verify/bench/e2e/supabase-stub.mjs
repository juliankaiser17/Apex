// Stand-in for @supabase/supabase-js inside the e2e harness only (the handler itself is not changed).
// Writes nothing. Implements the three calls /api/analyze makes:
//   auth.getUser(token)                -> a fixed bench user, or an error for a bad token
//   rpc('check_and_consume_rate_limit') -> a real in-memory counter with the handler's own limits (not bypassed)
//   rpc('consume_scan_quota')           -> allowed, recorded (the server quota is not what is being measured)
// Every call is appended to globalThis.__benchSupabaseCalls for the run record.
const windows = new Map();

function record(name, args, result) {
  (globalThis.__benchSupabaseCalls ||= []).push({ name, args: sanitize(args), result, at: Date.now() });
}

function sanitize(args) {
  if (!args || typeof args !== 'object') return args;
  const out = {};
  for (const [k, v] of Object.entries(args)) out[k] = /token|key|secret/i.test(k) ? '<redacted>' : v;
  return out;
}

export function createClient() {
  return {
    auth: {
      async getUser(token) {
        const ok = token === 'bench-user-token';
        const result = ok ? { data: { user: { id: '00000000-0000-4000-8000-00000000bench' } }, error: null } : { data: { user: null }, error: { message: 'invalid bench token' } };
        record('auth.getUser', { token: '<redacted>' }, { ok });
        return result;
      },
    },
    async rpc(name, args) {
      if (name === 'check_and_consume_rate_limit') {
        // Offline replay only (fake Cloudflare, zero neurons): BENCH_STUB_RATELIMIT=off lets one process replay more
        // than 30 scans a minute. Refused in live mode, where the handler's own limits always apply.
        if (process.env.BENCH_STUB_RATELIMIT === 'off' && process.env.BENCH_E2E_MODE !== 'live') {
          const data = { allowed: true, remaining: 999, reset_seconds: 60 };
          record(name, args, data);
          return { data, error: null };
        }
        const now = Date.now();
        const id = args.p_identifier;
        let w = windows.get(id);
        if (!w || now > w.expiresAt) { w = { count: 0, expiresAt: now + args.p_window_seconds * 1000 }; windows.set(id, w); }
        const allowed = w.count < args.p_max_requests;
        if (allowed) w.count++;
        const data = { allowed, remaining: Math.max(0, args.p_max_requests - w.count), reset_seconds: Math.ceil((w.expiresAt - now) / 1000) };
        record(name, args, data);
        return { data, error: null };
      }
      if (name === 'consume_scan_quota') {
        const data = { allowed: true, code: null, cap: args.p_free_cap, is_pro: false, remaining: 999, resets_at: new Date(Date.now() + 86400000).toISOString() };
        record(name, args, data);
        return { data, error: null };
      }
      record(name, args, 'not stubbed');
      return { data: null, error: { message: `rpc ${name} is not stubbed in the bench` } };
    },
    from() { throw new Error('the bench Supabase stub has no tables: /api/analyze should not read tables'); },
  };
}

export default { createClient };
