#!/usr/bin/env node
// Visual diff for one new screen: a 390×844 @2x screenshot of /dev/ui?screen=<name> (offline) next to the reference PNG.
// Optionally a second pair scrolled to the bottom against the full-length PNG's bottom 844 px.
// Usage: node scripts/ui-migration/capture-screen.mjs <name> <ref.png> [<ref_full_length.png>]
//   writes docs/ui-migration/visual-diff/<name>/<name>.png (and <name>-scrolled.png)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const [name, refFile, refFull] = process.argv.slice(2);
if (!name || !refFile) {
  console.error('usage: capture-screen.mjs <name> <ref.png> [<ref_full_length.png>]');
  process.exit(2);
}
const env = await startOffline({ port: 5195 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff', name);
fs.mkdirSync(OUT, { recursive: true });

const label = (text, width) =>
  Buffer.from(`<svg width="${width}" height="44" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1b1d21"/><text x="16" y="29" font-family="Arial" font-size="20" fill="#eeeeec">${text}</text></svg>`);

async function pair(file, refBuf, ourBuf, refName) {
  const [r, o] = await Promise.all([sharp(refBuf).metadata(), sharp(ourBuf).metadata()]);
  const colW = Math.max(r.width, o.width);
  await sharp({ create: { width: colW * 2 + 24, height: 44 + Math.max(r.height, o.height), channels: 4, background: '#2a2a2e' } })
    .composite([
      { input: label(`Reference: design-source/png/${refName}`, colW), left: 0, top: 0 },
      { input: label(`New UI: /dev/ui?screen=${name} (390×844 @2x)`, colW), left: colW + 24, top: 0 },
      { input: refBuf, left: 0, top: 44 },
      { input: ourBuf, left: colW + 24, top: 44 },
    ])
    .png()
    .toFile(path.join(OUT, file));
  return `docs/ui-migration/visual-diff/${name}/${file}`;
}

const written = [];
try {
  const ctx = await env.newContext();
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/dev/ui?screen=${name}`, { waitUntil: 'load' });
  await page.waitForSelector(`[data-testid="new-${name}"]`, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const top = await page.screenshot({ animations: 'disabled' });
  written.push(await pair(`${name}.png`, await sharp(path.join(REF, refFile)).png().toBuffer(), top, refFile));
  if (refFull) {
    await page.evaluate(() => document.querySelectorAll('[data-testid] div').forEach(el => el.scrollHeight > el.clientHeight + 4 && (el.scrollTop = el.scrollHeight)));
    await page.waitForTimeout(300);
    const bottom = await page.screenshot({ animations: 'disabled' });
    const meta = await sharp(path.join(REF, refFull)).metadata();
    const refBottom = await sharp(path.join(REF, refFull)).extract({ left: 0, top: meta.height - 1688, width: Math.min(780, meta.width), height: 1688 }).png().toBuffer();
    written.push(await pair(`${name}-scrolled.png`, refBottom, bottom, `${refFull} (bottom 844 px)`));
  }
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log(`blocked hosts: ${[...env.blocked].join(', ') || 'none'}`);
