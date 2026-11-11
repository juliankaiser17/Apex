// Preload (tsx --import) that makes every non-local network call fail loudly.
// Used by run-scanner-tests.mjs so the scanner regression suite is provably offline.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const LOCAL = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/i;
const note = what => {
  process.stderr.write(`[no-network] BLOCKED ${what}\n`);
  return new Error(`[no-network] network access is disabled in the offline scanner suite: ${what}`);
};
const hostOf = u => { try { return new URL(String(u)).hostname; } catch { return ''; } };

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (!LOCAL.test(hostOf(url))) throw note(`fetch ${url}`);
  return realFetch(input, init);
};

for (const mod of [http, https]) {
  for (const fn of ['request', 'get']) {
    const orig = mod[fn];
    mod[fn] = function (...args) {
      const a = args[0];
      const host = typeof a === 'string' || a instanceof URL ? hostOf(a) : (a?.hostname || a?.host || '');
      if (!LOCAL.test(String(host).replace(/:\d+$/, ''))) throw note(`${mod === https ? 'https' : 'http'}.${fn} ${host}`);
      return orig.apply(this, args);
    };
  }
}

const origConnect = net.connect;
net.connect = net.createConnection = function (...args) {
  const a = args[0];
  const host = typeof a === 'object' ? (a.host || 'localhost') : (typeof args[1] === 'string' ? args[1] : 'localhost');
  if (typeof a === 'object' && a.path) return origConnect.apply(this, args); // IPC pipes
  if (!LOCAL.test(host)) throw note(`net.connect ${host}`);
  return origConnect.apply(this, args);
};
