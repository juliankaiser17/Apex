// Hand-kept copy of src/api/cards/correct.ts that Vercel runs (the API bundler is on the never-run list).
// Made with: npx esbuild src/api/cards/correct.ts --format=esm --target=node20 (types removed only). Change both together.
import { createClient } from "@supabase/supabase-js";
const supabaseUrl = process.env.VITE_SUPABASE_URL || "https://nxrtnexhyieiszgglhbn.supabase.co";
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek";
const PHOTO_BUCKET = "correction-photos";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ORIGINS = /* @__PURE__ */ new Set(["https://apex-spotter.vercel.app", "capacitor://localhost", "https://localhost", "http://localhost", "http://localhost:5173", "http://localhost:4173"]);
const ERRORS = {
  not_owner: [403, "This is not your card."],
  card_limit: [429, "This card has already been corrected 3 times."],
  daily_limit: [429, "You have reached today's limit of 30 corrections. Try again tomorrow."],
  profanity: [422, "That name is not allowed. Try another."],
  invalid_name: [422, "Pick a make and model, or type a name of up to 40 characters."],
  nothing_to_revert: [409, "This card already shows the AI's answer."],
  invalid_action: [400, "Unknown action."]
};
async function safe(p, fallback) {
  try {
    return await p;
  } catch {
    return fallback;
  }
}
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max + 1) : "";
function setCors(req, res) {
  const origin = typeof req.headers?.origin === "string" ? req.headers.origin.trim() : "";
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "https://apex-spotter.vercel.app");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
}
function dataUrlBytes(url) {
  if (typeof url !== "string") return null;
  const m = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  return { bytes: Uint8Array.from(Buffer.from(m[2], "base64")), type: m[1] };
}
async function removeExpiredPhotos(admin, limit = 20) {
  try {
    const { data, error } = await admin.rpc("apex_expired_correction_photos", { p_limit: limit });
    if (error || !Array.isArray(data)) return 0;
    const paths = data.map((r) => typeof r === "string" ? r : r?.apex_expired_correction_photos).filter((p) => typeof p === "string");
    let n = 0;
    for (const p of paths) {
      const rm = await admin.storage.from(PHOTO_BUCKET).remove([p]);
      if (rm?.error) continue;
      const cl = await admin.rpc("apex_clear_correction_photo", { p_path: p });
      if (!cl?.error) n++;
    }
    return n;
  } catch {
    return 0;
  }
}
async function handler(req, res, fetchImpl = fetch) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed: Must be POST." });
  if (process.env.CARD_CORRECTIONS !== "on") {
    return res.status(404).json({ error: "Not available right now.", code: "CORRECTIONS_OFF" });
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return res.status(503).json({ error: "Not available right now.", code: "NOT_CONFIGURED" });
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to correct a card." });
  const token = authHeader.slice(7).trim();
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = body.action === "revert" ? "revert" : body.action === "correct" ? "correct" : null;
  const cardId = typeof body.cardId === "string" ? body.cardId : "";
  if (!action) return res.status(400).json({ error: ERRORS.invalid_action[1], code: "invalid_action" });
  if (!UUID_RE.test(cardId)) return res.status(400).json({ error: "Unknown card.", code: "invalid_card" });
  const isOther = body.other === true;
  const make = str(body.make, isOther ? 40 : 60);
  const model = isOther ? "" : str(body.model, 60);
  const generation = isOther ? "" : str(body.generation, 60);
  const registryId = isOther ? "" : str(body.registryId, 80);
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: fetchImpl }
  });
  const u = await safe(userClient.auth.getUser(token), { data: null, error: true });
  const uid = u?.data?.user?.id;
  if (u?.error || !uid || !UUID_RE.test(uid)) return res.status(401).json({ error: "Your session expired. Sign in again." });
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false }, global: { fetch: fetchImpl } });
  let photoPath = null;
  if (action === "correct" && body.sharePhoto === true) {
    const adult = await safe(admin.rpc("apex_is_adult", { p_user_id: uid }), { data: false });
    if (adult?.data === true) {
      const card = await admin.from("garage").select("image_url, user_id").eq("id", cardId).maybeSingle();
      const img = card?.data?.user_id === uid ? dataUrlBytes(card.data.image_url) : null;
      if (img) {
        const p = `${uid}/${cardId}-${Date.now()}.${img.type === "image/png" ? "png" : img.type === "image/webp" ? "webp" : "jpg"}`;
        const up = await admin.storage.from(PHOTO_BUCKET).upload(p, img.bytes, { contentType: img.type, upsert: false });
        if (!up?.error) photoPath = p;
      }
    }
  }
  const rpc = await safe(admin.rpc("apex_card_correction", {
    p_user_id: uid,
    p_card_id: cardId,
    p_action: action,
    p_make: action === "correct" ? make : null,
    p_model: action === "correct" ? model : null,
    p_generation: action === "correct" && generation ? generation : null,
    p_registry_id: action === "correct" && registryId ? registryId : null,
    p_is_other: action === "correct" ? isOther : false,
    p_photo_path: photoPath
  }), { data: null, error: { message: "request failed" } });
  const stored = rpc?.data && rpc.data.photo_stored === true;
  if (photoPath && !stored) await safe(admin.storage.from(PHOTO_BUCKET).remove([photoPath]), null);
  if (rpc?.error) {
    const code = String(rpc.error.message || "").match(/apex:([a-z_]+)/)?.[1] || "";
    const known = ERRORS[code];
    if (known) return res.status(known[0]).json({ error: known[1], code });
    console.error("[api/cards/correct] correction failed:", rpc.error.code || "unknown");
    return res.status(500).json({ error: "Could not save the correction. Try again.", code: "server_error" });
  }
  await removeExpiredPhotos(admin);
  const d = rpc?.data || {};
  return res.status(200).json({
    ok: true,
    identity_source: d.identity_source === "user" ? "user" : "ai",
    identity: d.identity ? {
      make: d.identity.make,
      model: d.identity.model || "",
      generation: d.identity.generation ?? null,
      registryId: d.identity.registry_id ?? null,
      isOther: d.identity.is_other === true
    } : null,
    photoShared: stored === true,
    correctionsLeftForCard: Number(d.corrections_left_for_card ?? 0),
    correctionsLeftToday: Number(d.corrections_left_today ?? 0)
  });
}
export {
  ERRORS,
  PHOTO_BUCKET,
  handler as default,
  removeExpiredPhotos
};
