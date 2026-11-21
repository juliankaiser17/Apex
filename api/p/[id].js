// Public post link: https://apex-spotter.vercel.app/api/p/<post id> (work queue item 8; fix brief F09; DECISIONS D17).
// Hand-written (no build step; not produced by the API build script). A small, safe preview page for people without the
// app or an account: photo, caption, @handle and the tagged car, with link-preview tags so chat apps show the photo.
// - Reads Supabase REST with the public anon key only, so row-level security decides what is visible (a "friends"
//   post or a deleted one is "not available"); a post with allow_sharing = false is "not available" too.
// - Never shows a location, a user id or an email. The link id is the post's random uuid.
// - Everything from the database is HTML-escaped; images are used only from this project's storage host.

const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || 'https://nxrtnexhyieiszgglhbn.supabase.co').replace(/\/+$/, '');
const ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek';
const SITE = 'https://apex-spotter.vercel.app';
// the Android app's Play Store listing (appId in capacitor.config.ts)
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=org.juliankaiser.apex';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Only images stored in this project's public storage are shown or used for link previews. */
export function safeImage(url) {
  if (typeof url !== 'string') return null;
  return url.startsWith(`${SUPABASE_URL}/storage/v1/object/public/`) ? url : null;
}

const tierName = r => (typeof r === 'string' && r ? r.charAt(0).toUpperCase() + r.slice(1).toLowerCase() : '');

export function page({ status, post }) {
  const handle = post?.profiles?.username ? `@${String(post.profiles.username).replace(/^@/, '')}` : null;
  const car = post?.garage && (post.garage.make || post.garage.model) ? [post.garage.make, post.garage.model].filter(Boolean).join(' ') : null;
  const tier = tierName(post?.garage?.rarity);
  const image = post ? safeImage(post.media_type === 'video' ? post.thumbnail_url || null : post.media_url || post.thumbnail_url) : null;
  const caption = post?.caption ? String(post.caption).slice(0, 500) : '';
  // Deleted, private (friends only), sharing switched off, a wrong link or a failed read: one calm page, never an
  // error message. No location and no time anywhere (none is read).
  const title = status === 200 ? `${handle ?? 'A spotter'}${car ? ` spotted a ${car}` : ''} on Apex` : "This post isn't available · Apex";
  const desc = status === 200 ? (caption ? caption.slice(0, 200) : 'A car spot on Apex.') : 'Spot cars. Collect the cards.';
  const actions = `<div class="acts"><a class="btn" href="${PLAY_URL}">Get Apex</a><a class="btn2" href="${SITE}/">Open Apex</a></div>`;
  const body =
    status === 200
      ? `${image ? `<img class="photo" src="${esc(image)}" alt="${esc(car ? `Photo of a ${car}` : 'Spotted car')}">` : ''}
    <div class="pad">
      ${handle ? `<div class="handle">${esc(handle)}</div>` : ''}
      ${car ? `<div class="car">${esc(car)}${tier ? ` <span class="tier">${esc(tier)}</span>` : ''}</div>` : ''}
      ${caption ? `<p class="cap">${esc(caption)}</p>` : ''}
      ${actions}
    </div>`
      : `<div class="pad gone"><h1>This post isn't available</h1><p class="cap">It may have been deleted or made private.</p>${actions}</div>`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex">
<meta property="og:site_name" content="Apex">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<style>
body{margin:0;background:#0a0b0d;color:#eeeeec;font:400 15px/1.45 system-ui,sans-serif}
main{max-width:480px;margin:0 auto}.photo{display:block;width:100%;max-height:70vh;object-fit:cover}
.pad{padding:20px}.handle{font-weight:600}.car{margin-top:6px;font:600 22px/1.1 'Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:.02em}
.tier{font:600 10px system-ui;letter-spacing:.14em;color:#c8a97a;border:1px solid #c8a97a;border-radius:4px;padding:2px 6px;vertical-align:middle}
.cap{color:#c9cacd;white-space:pre-wrap;overflow-wrap:anywhere}h1{font:600 26px/1.1 'Arial Narrow',sans-serif;text-transform:uppercase}
.acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.gone{padding-top:64px}
.btn,.btn2{display:inline-flex;align-items:center;justify-content:center;height:48px;padding:0 22px;border-radius:6px;font-weight:600;font-size:12px;letter-spacing:.16em;text-transform:uppercase;text-decoration:none}
.btn{background:#ffd23f;border:1px solid #ffd23f;color:#0a0b0d}.btn2{border:1px solid rgba(238,238,236,.25);color:#eeeeec}
</style></head>
<body><main>
    ${body}
</main></body></html>`;
}

/** Loads a shareable post as the anonymous public sees it; null when it is not visible or not shareable. */
export async function loadPost(id, fetchImpl = fetch) {
  const select = 'id,caption,media_type,media_url,thumbnail_url,allow_sharing,profiles(username),garage(make,model,rarity)';
  const r = await fetchImpl(`${SUPABASE_URL}/rest/v1/posts?id=eq.${id}&select=${encodeURIComponent(select)}&limit=1`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, Accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`posts read ${r.status}`);
  const rows = await r.json();
  const post = Array.isArray(rows) ? rows[0] : null;
  if (!post || post.allow_sharing === false) return null;
  return post;
}

// Per-IP limit (A3.3, DECISIONS D24): at most RATE.max page builds a minute per client IP in this server instance,
// before any database read. Best effort (each instance counts on its own); the CDN cache (5 minutes for a shown
// post) and the Vercel firewall rule in COSTS.md do the rest.
export const RATE = { max: 60, windowMs: 60_000 };
const hits = new Map();
export function clientIp(req) {
  const h = (req && req.headers) || {};
  const raw = h['x-vercel-forwarded-for'] || h['x-real-ip'] || h['x-forwarded-for'] || '';
  return String(Array.isArray(raw) ? raw[0] : raw).split(',')[0].trim() || 'unknown';
}
export function overLimit(ip, now = Date.now()) {
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.until) hits.delete(k);
  const e = hits.get(ip);
  if (!e || now > e.until) {
    hits.set(ip, { n: 1, until: now + RATE.windowMs });
    return false;
  }
  e.n += 1;
  return e.n > RATE.max;
}
export const resetRateLimit = () => hits.clear();

export default async function handler(req, res, fetchImpl = fetch) {
  const id = String((req.query && req.query.id) || '').trim();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    return res.end(page({ status: 404 }));
  }
  if (overLimit(clientIp(req))) {
    res.statusCode = 429;
    res.setHeader('Retry-After', String(Math.ceil(RATE.windowMs / 1000)));
    res.setHeader('Cache-Control', 'no-store');
    return res.end(page({ status: 429 }));
  }
  let post = null;
  let failed = false;
  if (UUID.test(id)) {
    try {
      post = await loadPost(id, fetchImpl);
    } catch {
      failed = true;
    }
  }
  const status = post ? 200 : failed ? 503 : 404;
  res.statusCode = status;
  res.setHeader('Cache-Control', status === 200 ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store');
  return res.end(page({ status, post }));
}
