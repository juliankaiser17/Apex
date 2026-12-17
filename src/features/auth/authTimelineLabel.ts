/**
 * Request label for the sign-in timeline (authTimeline.ts, 1.1.1 item 2). Pure, so it runs in Node tests.
 * Only our own servers; path only: no query string (tokens, e-mails, filters), ids replaced, at most 4 segments.
 */
export function requestLabel(method: string, url: string): string | null {
  let u: URL;
  try {
    u = new URL(url, 'https://localhost');
  } catch {
    return null;
  }
  const host = u.hostname;
  const ours = host.endsWith('.supabase.co') || host === 'apex-spotter.vercel.app';
  if (!ours) return null;
  const path = u.pathname
    .replace(/^\/+/, '')
    .split('/')
    .slice(0, 4)
    .map(seg => (/^[0-9a-f-]{20,}$/i.test(seg) ? ':id' : seg))
    .join('/');
  return `${String(method || 'GET').toUpperCase()} ${host === 'apex-spotter.vercel.app' ? 'vercel/' : ''}${path}`;
}
