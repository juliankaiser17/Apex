// Shared harness for the UI migration's browser scripts: starts Vite on 127.0.0.1 (vite.config.ts is protected and
// only read) and opens Playwright contexts that abort EVERY non-localhost request (no Supabase, fonts CDN, Google
// sign-in, map tiles or AI calls). Never press the scanner shutter in anything built on this.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

export async function startOffline({ port = 5197 } = {}) {
  const server = await createServer({
    root: REPO,
    server: { host: '127.0.0.1', port, strictPort: true },
    logLevel: 'error',
  });
  await server.listen();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  const blocked = new Set();

  async function newContext(options = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...options });
    await ctx.route('**/*', route => {
      const host = new URL(route.request().url()).hostname;
      if (host === '127.0.0.1' || host === 'localhost') return route.continue();
      blocked.add(host);
      return route.abort();
    });
    // route() does not see WebSockets (e.g. Supabase realtime channels): close every non-localhost one unconnected.
    // Vite's own HMR socket on 127.0.0.1 is left alone.
    await ctx.routeWebSocket(
      url => !['127.0.0.1', 'localhost'].includes(new URL(url).hostname),
      ws => {
        blocked.add(`ws:${new URL(ws.url()).hostname}`);
        ws.close();
      },
    );
    return ctx;
  }

  async function close() {
    await browser.close();
    await server.close();
  }

  return { origin, newContext, blocked, close, repo: REPO };
}
