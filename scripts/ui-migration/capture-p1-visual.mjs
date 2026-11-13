#!/usr/bin/env node
// P1 visual diff: screenshots of the dev gallery (/dev/ui, 390 px wide @2x) next to the matching crop of the reference
// PNG (design-source/png). Offline (offline-browser.mjs). Writes docs/ui-migration/visual-diff/p1/*.png.
// The design pack is local and untracked; this script reads it and writes only the composed comparison images.
// Usage: node scripts/ui-migration/capture-p1-visual.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startOffline } from './offline-browser.mjs';

const env = await startOffline({ port: 5196 });
const REF = path.join(env.repo, 'docs/ui-migration/design-source/png');
const OUT = path.join(env.repo, 'docs/ui-migration/visual-diff/p1');
fs.mkdirSync(OUT, { recursive: true });

// Motion.png is the 1120×1300 board at 1x: each demo sits at left 40, width 330 (Motion.dc.html), so scale it 2×.
// The screen PNGs are 390 px wide at 2x. Boxes are in the reference file's own pixels.
const board = (top, bottom) => ({ file: 'Motion.png', boxes: [{ left: 40, top, width: 330, height: bottom - top }], scale: 2 });
const PAIRS = [
  { name: 'motion-button', demo: 'demo-button', ref: board(100, 270) },
  { name: 'motion-press', demo: 'demo-press', ref: board(270, 400) },
  { name: 'motion-like', demo: 'demo-like', ref: board(400, 550) },
  { name: 'motion-scan', demo: 'demo-scan', ref: board(550, 700) },
  { name: 'motion-controls', demo: 'demo-controls', ref: board(700, 900) },
  { name: 'motion-sheet', demo: 'demo-sheet', ref: board(900, 1210) },
  { name: 'motion-skeleton', demo: 'demo-skeleton', ref: board(1210, 1300) },
  { name: 'main-quests', demo: 'screen-main-quests', inner: true, ref: { file: 'Main_full_length.png', boxes: [{ left: 0, top: 2380, width: 780, height: 260 }], scale: 1 } },
  { name: 'settings-preferences-privacy', demo: 'screen-settings', inner: true, ref: { file: 'Settings_full_length.png', boxes: [{ left: 0, top: 650, width: 780, height: 1050 }], scale: 1 } },
  {
    name: 'feed-post-header-like',
    demo: 'screen-feed-post',
    inner: true,
    ref: { file: 'Feed.png', boxes: [{ left: 0, top: 210, width: 780, height: 110 }, { left: 0, top: 1060, width: 780, height: 80 }], scale: 1 },
  },
];

const label = (text, width) =>
  Buffer.from(`<svg width="${width}" height="44" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1b1d21"/><text x="16" y="29" font-family="Arial" font-size="20" fill="#eeeeec">${text}</text></svg>`);

async function refImage({ file, boxes, scale }) {
  const parts = [];
  for (const b of boxes) parts.push(await sharp(path.join(REF, file)).extract(b).resize({ width: Math.round(b.width * scale) }).png().toBuffer());
  if (parts.length === 1) return parts[0];
  const metas = await Promise.all(parts.map(p => sharp(p).metadata()));
  const width = Math.max(...metas.map(m => m.width));
  const height = metas.reduce((s, m) => s + m.height + 8, -8);
  let top = 0;
  const comp = parts.map((input, i) => {
    const o = { input, left: 0, top };
    top += metas[i].height + 8;
    return o;
  });
  return sharp({ create: { width, height, channels: 4, background: '#3a3a3a' } }).composite(comp).png().toBuffer();
}

async function sideBySide(name, refBuf, ourBuf, refName) {
  const [r, o] = await Promise.all([sharp(refBuf).metadata(), sharp(ourBuf).metadata()]);
  const colW = Math.max(r.width, o.width);
  const gap = 24;
  const width = colW * 2 + gap;
  const height = 44 + Math.max(r.height, o.height);
  await sharp({ create: { width, height, channels: 4, background: '#2a2a2e' } })
    .composite([
      { input: label(`Reference: design-source/png/${refName}`, colW), left: 0, top: 0 },
      { input: label('Gallery: /dev/ui (390 px @2x)', colW), left: colW + gap, top: 0 },
      { input: refBuf, left: 0, top: 44 },
      { input: ourBuf, left: colW + gap, top: 44 },
    ])
    .png()
    .toFile(path.join(OUT, `${name}.png`));
}

const written = [];
try {
  const ctx = await env.newContext();
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/dev/ui`, { waitUntil: 'load' });
  await page.waitForSelector('[data-demo="demo-progress"]', { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  for (const p of PAIRS) {
    const section = page.locator(`#${p.demo}`);
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    // full-bleed demos mark their own frame with data-shot; others use the content box below the label
    const shot = section.locator('[data-shot]');
    const target = (await shot.count()) ? shot.first() : p.inner ? section.locator(':scope > div:last-of-type') : section;
    const ours = await target.screenshot({ animations: 'disabled' });
    await sideBySide(p.name, await refImage(p.ref), ours, p.ref.file);
    written.push(`docs/ui-migration/visual-diff/p1/${p.name}.png`);
  }
  await ctx.close();
} finally {
  await env.close();
}
console.log(written.join('\n'));
console.log(`\n${written.length} comparison images written; blocked hosts: ${[...env.blocked].join(', ') || 'none'}`);
