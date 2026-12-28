// api/account/delete.js — hand-written copy of src/api/account/delete.ts (SECURITY_AUDIT L1; DECISIONS D30).
// Keep both files the same; scripts/build_api.mjs is on the never-run list.
import { createClient } from "@supabase/supabase-js";

var supabaseUrl = process.env.VITE_SUPABASE_URL || "https://nxrtnexhyieiszgglhbn.supabase.co";
var supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek";

var BUCKET = "social-media";
// "Wrong car?" opt-in photos (DECISIONS D48). Optional: before the corrections migration the bucket does not exist.
var CORRECTION_BUCKET = "correction-photos";
var isMissingBucket = function (e) {
  return /bucket not found|not_found|does not exist/i.test(String((e && (e.message || e.error)) || "")) || (e && (e.statusCode === "404" || e.statusCode === 404));
};
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PAGE = 1000;
var MAX_FILES = 20000;
var ALLOWED_ORIGINS = new Set([
  "https://apex-spotter.vercel.app",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
  "http://localhost:5173",
  "http://localhost:4173"
]);
var FAILED = "Could not delete your account. Try again or contact support.";

function setCors(req, res) {
  var origin = typeof req.headers?.origin === "string" ? req.headers.origin.trim() : "";
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "https://apex-spotter.vercel.app");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
}

/** Every file path under `<uid>/` in the bucket (folders walked; Supabase lists one level at a time). */
export async function listUserFiles(storage, uid, bucket, optional) {
  if (bucket === undefined) bucket = BUCKET;
  if (!UUID_RE.test(uid)) throw new Error("refusing to list outside a user folder");
  var files = [];
  var stack = [uid];
  while (stack.length) {
    var dir = stack.pop();
    for (var offset = 0; ; offset += PAGE) {
      var r = await storage.from(bucket).list(dir, { limit: PAGE, offset: offset, sortBy: { column: "name", order: "asc" } });
      if (r.error && optional && isMissingBucket(r.error)) return [];
      if (r.error) throw new Error("list failed");
      var items = r.data || [];
      for (var it of items) {
        if (!it || typeof it.name !== "string" || !it.name || it.name.includes("/")) continue;
        var p = dir + "/" + it.name;
        if (it.id == null && !it.metadata) stack.push(p);
        else files.push(p);
      }
      if (files.length > MAX_FILES) throw new Error("too many files");
      if (items.length < PAGE) break;
    }
  }
  return files;
}

export async function deleteUserFiles(storage, uid, bucket, optional) {
  if (bucket === undefined) bucket = BUCKET;
  var files = await listUserFiles(storage, uid, bucket, optional);
  for (var i = 0; i < files.length; i += 100) {
    var batch = files.slice(i, i + 100);
    if (!batch.every(function (p) { return p.startsWith(uid + "/"); })) throw new Error("path outside the user folder");
    var r = await storage.from(bucket).remove(batch);
    if (r.error) throw new Error("remove failed");
  }
  var left = await listUserFiles(storage, uid, bucket, optional);
  if (left.length) throw new Error("files left");
  return files.length;
}

function defaultDeps(token) {
  var serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    userClient: createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: "Bearer " + token } }
    }),
    adminClient: serviceKey ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }) : null
  };
}

async function handler(req, res, makeDeps) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed: Must be POST." });

  var authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized: Missing or invalid Authorization header." });
  }
  var token = authHeader.slice(7).trim();
  var deps = (makeDeps || defaultDeps)(token);
  if (!deps.adminClient) {
    console.error("[account/delete] not configured: service role key missing");
    return res.status(503).json({ error: FAILED, code: "NOT_CONFIGURED" });
  }

  var u = await deps.userClient.auth.getUser().catch(function () { return { data: null, error: true }; });
  var uid = u && u.data && u.data.user && u.data.user.id;
  if (u.error || !uid || !UUID_RE.test(uid)) {
    return res.status(401).json({ error: "Unauthorized: Invalid or expired session token." });
  }

  // 1. the user's files (public URLs stop working); first, so a failure leaves an account the user can delete again
  try {
    await deleteUserFiles(deps.adminClient.storage, uid);
    await deleteUserFiles(deps.adminClient.storage, uid, CORRECTION_BUCKET, true);
  } catch (e) {
    console.error("[account/delete] files step failed:", e && e.message);
    return res.status(500).json({ error: FAILED, code: "FILES_FAILED" });
  }

  // 2. the data and the sign-in account, through the database function, with the user's own session
  // supabase-js's rpc() returns a query builder that has .then() but no .catch(), so a .catch() here threw a
  // TypeError before the request was ever sent, and every deletion failed with a 500. Await it inside try instead.
  var rpc;
  try {
    rpc = await deps.userClient.rpc("delete_user_account");
  } catch {
    rpc = { error: true };
  }
  if (rpc && rpc.error) {
    console.error("[account/delete] data step failed");
    return res.status(500).json({ error: FAILED, code: "DATA_FAILED" });
  }

  // 3. verify: no profile, no sign-in account (delete the sign-in account here if the function left it)
  try {
    var prof = await deps.adminClient.from("profiles").select("id").eq("id", uid).maybeSingle();
    if (prof.error || prof.data) throw new Error("profile still there");
    var au = await deps.adminClient.auth.admin.getUserById(uid);
    if (au && au.data && au.data.user) {
      var del = await deps.adminClient.auth.admin.deleteUser(uid);
      if (del && del.error) throw new Error("sign-in account still there");
    } else if (au && au.error && au.error.status && au.error.status !== 404) {
      throw new Error("sign-in account check failed");
    }
  } catch (e) {
    console.error("[account/delete] verify step failed:", e && e.message);
    return res.status(500).json({ error: FAILED, code: "VERIFY_FAILED" });
  }

  return res.status(200).json({ success: true, message: "Your account and its data have been deleted." });
}

export {
  handler as default
};
