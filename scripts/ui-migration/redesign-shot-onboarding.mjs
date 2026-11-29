#!/usr/bin/env node
// D49: screenshot of the first onboarding screen (fresh user), offline. Usage: node scripts/ui-migration/redesign-shot-onboarding.mjs <label>
import fs from 'node:fs';
import { startOffline } from './offline-browser.mjs';
const out = `docs/ui-migration/visual-diff/redesign/${process.argv[2] || 'onboarding'}`;
fs.mkdirSync(out, { recursive: true });
const env = await startOffline({ port: 5199 });
try {
  const ctx = await env.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/onboarding-1.png` });
  console.log(`saved ${out}/onboarding-1.png`);
} finally {
  await env.close();
}
