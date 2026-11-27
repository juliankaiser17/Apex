// Content hashes for reproducibility and near-duplicate detection. Images are only decoded by sharp.
import crypto from 'node:crypto';
import sharp from 'sharp';

export const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

/**
 * 64-bit difference hash: grey 9x8 resize, one bit per horizontal neighbour comparison.
 * Returns a 16-character hex string. Robust to resizing and re-encoding; not to heavy crops.
 */
export async function dhash(input) {
  const { data } = await sharp(input).rotate().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (data[y * 9 + x] > data[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

export function hamming(hexA, hexB) {
  let x = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

/**
 * Pairs of items whose dHash distance is <= threshold (default 10 of 64 bits), for review by eye.
 * items: [{ id, dhash, set? }]. Also flags pairs that cross sets (leakage).
 */
export function nearDuplicates(items, threshold = 10) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const d = hamming(items[i].dhash, items[j].dhash);
      if (d <= threshold) out.push({ a: items[i].id, b: items[j].id, distance: d, crossSet: (items[i].set ?? null) !== (items[j].set ?? null) });
    }
  }
  return out.sort((x, y) => x.distance - y.distance);
}

/** The exact bytes a run sends: 1024 px max JPEG q85 (same as benchmark-open.mjs). */
export async function prepareImage(file, maxDim = 1024) {
  const src = await sharp(file).rotate().resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { bytes: src, sha256Sent: sha256(src), dataUrl: `data:image/jpeg;base64,${src.toString('base64')}` };
}
