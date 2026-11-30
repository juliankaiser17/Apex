#!/usr/bin/env node
// Store listing: copies of the sample car photos with the number plates blurred (owner, 2026-11-30).
// Originals in public/ are untouched. Offline: the images are read from the local dev server only.
// Usage: node scripts/ui-migration/blur-plates.mjs  ->  docs/store/assets/*.jpg
import fs from 'node:fs';
import { startOffline } from './offline-browser.mjs';

// [file, [[x, y, w, h], ...]] in the original image's pixels, padded generously around each plate
const JOBS = [
  ['spot_ferrari458.jpg', [[248, 484, 66, 40]]],
  ['spot_porsche997.jpg', [[192, 664, 204, 60]]],
  ['spot_supra.jpg', [[170, 504, 72, 46]]],
];

fs.mkdirSync('docs/store/assets', { recursive: true });
const env = await startOffline({ port: 5202 });
try {
  const ctx = await env.newContext();
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/`, { waitUntil: 'domcontentloaded' });
  for (const [file, boxes] of JOBS) {
    const dataUrl = await page.evaluate(async ([src, boxes]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      for (const [x, y, w, h] of boxes) {
        // heavy blur of just that region, drawn twice so no characters survive
        for (let i = 0; i < 2; i++) {
          g.save();
          g.beginPath();
          g.roundRect(x, y, w, h, 6);
          g.clip();
          g.filter = 'blur(10px)';
          g.drawImage(c, x - 20, y - 20, w + 40, h + 40, x - 20, y - 20, w + 40, h + 40);
          g.restore();
        }
      }
      return c.toDataURL('image/jpeg', 0.9);
    }, [`/${file}`, boxes]);
    fs.writeFileSync(`docs/store/assets/${file.replace(/\.\w+$/, '')}_blurred.jpg`, Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`saved docs/store/assets/${file.replace(/\.\w+$/, '')}_blurred.jpg`);
  }
  await ctx.close();
} finally {
  await env.close();
}
