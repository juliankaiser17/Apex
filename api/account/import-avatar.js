// api/account/import-avatar.js: copies a new user's Google profile photo into our own storage, once (OQ-27, update
// 1.1.1 item 4). Hand-written JS (the deployed file; scripts/build_api.mjs is on the never-run list), no TS twin.
//
// Why: the profile guard (2026-11-21_cost_guards.sql, apex_avatar_allowed) only accepts a photo stored in the user's
// own social-media/<uid>/ folder, so the Google link copied at sign-up is blanked and new users have no photo.
// Safety:
// - the request body is ignored: the user comes from the verified token, the photo link from that user's own sign-in
//   record (service role), never from the phone;
// - only https://lh3.googleusercontent.com/… is fetched, with no redirects, a 1 MB cap and a 5 s timeout;
// - only JPEG / PNG / WebP by their first bytes; re-encoded to a 400 px JPEG without metadata;
// - only while the profile has no photo, and once per user (apex_avatar_imports, owner-only table). A network failure
//   is not recorded, so the next sign-in tries again.
// Privacy: Google sees Vercel's address, never a viewer's.
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

var supabaseUrl = process.env.VITE_SUPABASE_URL || "https://nxrtnexhyieiszgglhbn.supabase.co";
var supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek";

export var GOOGLE_HOST = "lh3.googleusercontent.com";
export var MAX_BYTES = 1000000;
export var TIMEOUT_MS = 5000;
export var SIZE = 400;
var BUCKET = "social-media";
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var ALLOWED_ORIGINS = new Set([
  "https://apex-spotter.vercel.app",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
  "http://localhost:5173",
  "http://localhost:4173",
]);

function setCors(req, res) {
  var origin = typeof req.headers?.origin === "string" ? req.headers.origin.trim() : "";
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "https://apex-spotter.vercel.app");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
}

/** The Google photo link from the user's sign-in record, or null. Only lh3.googleusercontent.com over https. */
export function googlePictureUrl(meta) {
  var raw = meta && (meta.picture || meta.avatar_url);
  if (typeof raw !== "string" || raw.length > 2000) return null;
  var u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== GOOGLE_HOST || u.port || u.username || u.password) return null;
  // Google sizes the photo by a "=s96-c" suffix: ask for 400 px instead of the 96 px thumbnail
  var path = u.pathname.replace(/=s\d+(-c)?$/, "=s" + SIZE + "-c");
  return "https://" + GOOGLE_HOST + path;
}

/** "jpeg" | "png" | "webp" from the first bytes, or null. The label the server sends is not trusted. */
export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/** GET with no redirects, a byte cap and a timeout. { ok: true, bytes } or { ok: false, reason, retry }. */
export async function fetchCapped(url, fetchImpl, opts) {
  var maxBytes = opts?.maxBytes ?? MAX_BYTES;
  var timeoutMs = opts?.timeoutMs ?? TIMEOUT_MS;
  var ctrl = new AbortController();
  var timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    var r = await fetchImpl(url, { redirect: "manual", signal: ctrl.signal, headers: { Accept: "image/*" } });
    if (r.status >= 300 && r.status < 400) return { ok: false, reason: "redirect", retry: false };
    if (r.status !== 200) return { ok: false, reason: "status_" + r.status, retry: r.status >= 500 };
    var len = Number(r.headers?.get?.("content-length") || 0);
    if (len > maxBytes) return { ok: false, reason: "too_large", retry: false };
    var chunks = [];
    var total = 0;
    if (r.body && typeof r.body.getReader === "function") {
      var reader = r.body.getReader();
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        total += step.value.length;
        if (total > maxBytes) {
          ctrl.abort();
          return { ok: false, reason: "too_large", retry: false };
        }
        chunks.push(Buffer.from(step.value));
      }
    } else {
      var ab = Buffer.from(await r.arrayBuffer());
      if (ab.length > maxBytes) return { ok: false, reason: "too_large", retry: false };
      chunks.push(ab);
    }
    return { ok: true, bytes: Buffer.concat(chunks) };
  } catch {
    return { ok: false, reason: "network", retry: true };
  } finally {
    clearTimeout(timer);
  }
}

/** Public link of a file in social-media; the shape the profile guard accepts for this user. */
export function publicAvatarUrl(path) {
  return supabaseUrl + "/storage/v1/object/public/" + BUCKET + "/" + path;
}

async function record(admin, uid, status) {
  await admin.from("apex_avatar_imports").upsert([{ user_id: uid, status: status, at: new Date().toISOString() }], { onConflict: "user_id" });
}

/**
 * The import for one verified user. Returns { status, avatarUrl? }:
 * imported | already | has_photo | no_picture | refused (recorded, never tried again) | retry_later (not recorded).
 */
export async function importAvatar(deps, uid) {
  var admin = deps.adminClient;
  var prof = await admin.from("profiles").select("avatar_url").eq("id", uid).maybeSingle();
  if (prof.error) throw new Error("profile read failed");
  if (prof.data && prof.data.avatar_url) return { status: "has_photo" };

  var done = await admin.from("apex_avatar_imports").select("status").eq("user_id", uid).maybeSingle();
  if (done.error) throw new Error("imports read failed");
  if (done.data) return { status: "already" };

  var au = await admin.auth.admin.getUserById(uid);
  var user = au?.data?.user;
  if (!user) throw new Error("user read failed");
  var url = googlePictureUrl(user.user_metadata);
  if (!url) {
    await record(admin, uid, "no_picture");
    return { status: "no_picture" };
  }

  var got = await fetchCapped(url, deps.fetchImpl, deps.fetchOpts);
  if (!got.ok) {
    if (got.retry) return { status: "retry_later" };
    await record(admin, uid, "refused");
    return { status: "refused" };
  }
  if (!sniffImage(got.bytes)) {
    await record(admin, uid, "refused");
    return { status: "refused" };
  }
  var jpeg;
  try {
    // sharp drops all metadata (EXIF, ICC, XMP) unless asked to keep it
    jpeg = await sharp(got.bytes, { limitInputPixels: 25000000 }).rotate().resize(SIZE, SIZE, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
  } catch {
    await record(admin, uid, "refused");
    return { status: "refused" };
  }

  var path = uid + "/avatar_google_" + (deps.now ? deps.now() : Date.now()) + ".jpg";
  var up = await admin.storage.from(BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (up.error) return { status: "retry_later" };
  var link = publicAvatarUrl(path);

  // Only while the profile still has no photo: a photo the user picked meanwhile wins
  var upd = await admin.from("profiles").update({ avatar_url: link }).eq("id", uid).or("avatar_url.is.null,avatar_url.eq.").select("id");
  if (upd.error || !upd.data || upd.data.length === 0) {
    await admin.storage.from(BUCKET).remove([path]);
    if (upd.error) return { status: "retry_later" };
    await record(admin, uid, "imported");
    return { status: "has_photo" };
  }
  await record(admin, uid, "imported");
  return { status: "imported", avatarUrl: link };
}

function defaultDeps(token) {
  var serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    userClient: createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: "Bearer " + token } },
    }),
    adminClient: serviceKey ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }) : null,
    fetchImpl: fetch,
  };
}

export default async function handler(req, res, makeDeps) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed: Must be POST." });
  var authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
  var deps = (makeDeps || defaultDeps)(authHeader.slice(7).trim());
  if (!deps.adminClient) {
    console.error("[account/import-avatar] not configured: service role key missing");
    return res.status(503).json({ status: "retry_later" });
  }
  var u = await deps.userClient.auth.getUser().catch(() => ({ data: null, error: true }));
  var uid = u?.data?.user?.id;
  if (u.error || !uid || !UUID_RE.test(uid)) return res.status(401).json({ error: "Unauthorized" });
  try {
    var out = await importAvatar(deps, uid);
    return res.status(200).json(out);
  } catch (e) {
    console.error("[account/import-avatar] failed:", e?.message);
    return res.status(500).json({ status: "retry_later" });
  }
}
