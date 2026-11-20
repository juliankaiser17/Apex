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

/** The upload-ready photo and its grid thumbnail. Throws if the browser cannot decode the file. */
export async function prepareImage(file: Blob): Promise<{ full: PreparedImage; thumb: PreparedImage }> {
  const src = await decode(file);
  try {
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
