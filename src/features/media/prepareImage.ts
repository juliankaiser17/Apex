/**
 * Shrinks a photo before it is uploaded to the `social-media` bucket (posts only; the scanner's image path does not
 * use this). Longest side at most 1600 px, WebP at 80 % (JPEG at 80 % where the browser cannot encode WebP), quality
 * lowered step by step until the file is at most 300 KB. Also makes a 400 px thumbnail for grids.
 */
export const IMAGE_MAX_SIDE = 1600;
export const THUMB_MAX_SIDE = 400;
export const IMAGE_TARGET_BYTES = 300 * 1024;
export const THUMB_TARGET_BYTES = 40 * 1024;
export const VIDEO_MAX_SECONDS = 60;
/** One year: file names are unique per upload, so a file never changes under its URL. */
export const UPLOAD_CACHE_CONTROL = '31536000';

export interface PreparedImage {
  blob: Blob;
  type: 'image/webp' | 'image/jpeg';
  ext: 'webp' | 'jpg';
  width: number;
  height: number;
}

let webpOk: boolean | null = null;
function canEncodeWebp(): boolean {
  if (webpOk !== null) return webpOk;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    webpOk = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpOk = false;
  }
  return webpOk;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob | null>(res => c.toBlob(res, type, q));

async function encode(src: { source: CanvasImageSource; width: number; height: number }, maxSide: number, target: number): Promise<PreparedImage> {
  let scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const webp = canEncodeWebp();
  const type = webp ? 'image/webp' : 'image/jpeg';
  for (let pass = 0; pass < 3; pass++) {
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src.source, 0, 0, w, h);
    let last: Blob | null = null;
    for (const q of [0.8, 0.72, 0.64, 0.56, 0.5]) {
      const b = await toBlob(c, type, q);
      if (!b) break;
      last = b;
      if (b.size <= target) return { blob: b, type, ext: webp ? 'webp' : 'jpg', width: w, height: h };
    }
    // Still too big at the lowest quality: make it smaller and try again.
    if (pass === 2 && last) return { blob: last, type, ext: webp ? 'webp' : 'jpg', width: w, height: h };
    scale *= 0.8;
  }
  throw new Error('could not encode image');
}

/**
 * Shown when a photo cannot be decoded. Such a photo is never uploaded: the original would go up full size and with
 * its metadata (EXIF, which can hold the GPS position), which the re-encode below strips.
 */
export const UNSUPPORTED_PHOTO = "This photo format isn't supported — try a JPEG or a screenshot";

export class UnsupportedPhotoError extends Error {
  constructor() {
    super(UNSUPPORTED_PHOTO);
    this.name = 'UnsupportedPhotoError';
  }
}

/** A blurred area as fractions (0–1) of the photo's width and height, as the user drew it on the preview. */
export interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

/**
 * Legal sprint A5: bakes the blurred areas into the pixels BEFORE anything is encoded, so neither the full image nor
 * the thumbnail ever contains them. Each area becomes coarse blocks (at least 16 px, or a fifth of the area's
 * shorter side), then blurred again: plates and faces cannot be read back.
 */
export function redactCanvas(ctx: CanvasRenderingContext2D, width: number, height: number, rects: BlurRect[]): void {
  for (const r of rects) {
    const x = Math.floor(clamp01(r.x) * width);
    const y = Math.floor(clamp01(r.y) * height);
    const w = Math.ceil(Math.min(clamp01(r.w), 1 - clamp01(r.x)) * width);
    const h = Math.ceil(Math.min(clamp01(r.h), 1 - clamp01(r.y)) * height);
    if (w < 2 || h < 2) continue;
    const block = Math.max(16, Math.round(Math.min(w, h) / 5));
    // 1. true block averages from the pixels (a canvas downscale samples a few pixels and keeps fine patterns)
    const img = ctx.getImageData(x, y, w, h);
    const d = img.data;
    for (let by = 0; by < h; by += block) {
      for (let bx = 0; bx < w; bx += block) {
        const bw = Math.min(block, w - bx);
        const bh = Math.min(block, h - by);
        let r = 0, g = 0, b = 0, a = 0;
        for (let yy = by; yy < by + bh; yy++) {
          for (let xx = bx; xx < bx + bw; xx++) {
            const i = (yy * w + xx) * 4;
            r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3];
          }
        }
        const n = bw * bh;
        r /= n; g /= n; b /= n; a /= n;
        for (let yy = by; yy < by + bh; yy++) {
          for (let xx = bx; xx < bx + bw; xx++) {
            const i = (yy * w + xx) * 4;
            d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
          }
        }
      }
    }
    ctx.putImageData(img, x, y);
    // 2. soften the block edges, drawn from a copy (a canvas is not drawn onto itself)
    const copy = document.createElement('canvas');
    copy.width = w;
    copy.height = h;
    const cctx = copy.getContext('2d');
    if (!cctx) continue;
    cctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.filter = `blur(${Math.max(4, Math.round(block / 3))}px)`;
    ctx.drawImage(copy, x, y);
    ctx.restore();
  }
}

/** The upload-ready photo and its grid thumbnail. Throws if the browser cannot decode the file. With `blur`, the
 *  areas are redacted first (redactCanvas) and both sizes are made from the redacted pixels only. */
export async function prepareImage(file: Blob, opts: { blur?: BlurRect[] } = {}): Promise<{ full: PreparedImage; thumb: PreparedImage }> {
  const decoded = await decode(file);
  let src: { source: CanvasImageSource; width: number; height: number; close: () => void } = decoded;
  try {
    if (opts.blur && opts.blur.length > 0) {
      const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(decoded.width, decoded.height));
      const w = Math.max(1, Math.round(decoded.width * scale));
      const h = Math.max(1, Math.round(decoded.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(decoded.source, 0, 0, w, h);
      redactCanvas(ctx, w, h, opts.blur);
      decoded.close();
      src = { source: c, width: w, height: h, close: () => undefined };
    }
    const full = await encode(src, IMAGE_MAX_SIDE, IMAGE_TARGET_BYTES);
    const thumb = await encode(src, THUMB_MAX_SIDE, THUMB_TARGET_BYTES);
    return { full, thumb };
  } finally {
    src.close();
  }
}

/** A video's length in seconds, or null if the browser cannot read it. */
export function videoDuration(file: Blob): Promise<number | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let done = false;
    const finish = (d: number | null) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => finish(null);
    window.setTimeout(() => finish(null), 5000);
    v.src = url;
  });
}
