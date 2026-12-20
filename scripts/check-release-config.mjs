#!/usr/bin/env node
/**
 * Release config check (D58, owner 2026-12-14). Reads a BUILT web bundle, not the environment, and fails (exit 1)
 * unless it is the Android release setup:
 *   - the compiled env object has VITE_NEW_UI, VITE_MONETIZATION_ENABLED, VITE_PRO_BILLING and VITE_LOOKS (D62,
 *     from 1.1.2) "true", and VITE_ENABLE_ADMIN not "true";
 *   - the RevenueCat Android key is present and starts with goog_ (never test_);
 *   - the tab bar's compiled tab list is Home · Map · Garage · Profile;
 *   - no runtime switch back to the old UI is left (no "apex.newUi" read in the bundle).
 *
 * Usage: node scripts/check-release-config.mjs [webDir]   (default: dist; the Android copy is
 *        android/app/src/main/assets/public). Prints the key prefix only, never the key.
 */
import fs from 'node:fs';
import path from 'node:path';

export function checkReleaseBundle(webDir) {
  const assets = path.join(webDir, 'assets');
  const problems = [];
  if (!fs.existsSync(assets)) return { ok: false, problems: [`no assets folder in ${webDir}`], info: {} };
  const files = fs.readdirSync(assets).filter(f => f.endsWith('.js'));
  const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(assets, f), 'utf8')]));

  // 1. The compiled env object (Vite inlines it as {BASE_URL:`/`,...}).
  let env = null, envFile = null;
  for (const [f, s] of Object.entries(src)) {
    const m = s.match(/\{BASE_URL:[`"']\/[`"'][^}]*\}/);
    if (m) { env = {}; envFile = f; for (const kv of m[0].matchAll(/([A-Z_]+):(?:[`"']([^`"']*)[`"']|(!0|!1|true|false))/g)) env[kv[1]] = kv[2] ?? kv[3]; break; }
  }
  if (!env) problems.push('compiled env object not found');
  else {
    for (const k of ['VITE_NEW_UI', 'VITE_MONETIZATION_ENABLED', 'VITE_PRO_BILLING', 'VITE_LOOKS']) {
      if (env[k] !== 'true') problems.push(`${k} is ${JSON.stringify(env[k] ?? null)}, expected "true"`);
    }
    if (env.VITE_ENABLE_ADMIN === 'true') problems.push('VITE_ENABLE_ADMIN is "true"');
    const key = env.VITE_REVENUECAT_ANDROID_KEY;
    if (!key) problems.push('VITE_REVENUECAT_ANDROID_KEY is missing');
    else if (!key.startsWith('goog_')) problems.push(`RevenueCat key starts with ${JSON.stringify(key.slice(0, 5))}, expected "goog_"`);
  }

  // 2. Tab bar: the new navigation is in the bundle.
  const newTabs = /\[[`"']home[`"'],[`"']map[`"'],[`"']garage[`"'],[`"']profile[`"']\]/;
  if (!Object.values(src).some(s => newTabs.test(s))) problems.push('tab list Home · Map · Garage · Profile not found');

  // 3. No runtime switch back to the old UI (the dev-only localStorage override must be compiled out).
  const backdoor = Object.entries(src).filter(([, s]) => s.includes('apex.newUi')).map(([f]) => f);
  if (backdoor.length) problems.push(`old-UI localStorage switch still in ${backdoor.join(', ')}`);

  const key = env?.VITE_REVENUECAT_ANDROID_KEY;
  return {
    ok: problems.length === 0,
    problems,
    info: { envFile, files: files.length, keyPrefix: key ? key.slice(0, 5) : null },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const dir = path.resolve(process.argv[2] || 'dist');
  const r = checkReleaseBundle(dir);
  if (!r.ok) {
    console.error(`[check-release-config] FAIL ${dir}`);
    for (const p of r.problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`[check-release-config] OK ${dir}: new UI, monetization, billing, looks on; admin off; RevenueCat ${r.info.keyPrefix}…; ${r.info.files} JS files`);
}
