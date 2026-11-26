/**
 * Removes location and device metadata from MP4 / MOV videos before upload (legal sprint A5, PROGRAM_LOG.md).
 * Photos are already re-encoded on a canvas (prepareImage.ts), which drops EXIF; videos were uploaded exactly as
 * recorded, and phones write the recording place into them (Android and iPhone: `moov/udta/©xyz`, iPhone also
 * `moov/meta` with `com.apple.quicktime.location.ISO6709`, sometimes XMP in a top-level `uuid` box).
 *
 * How: every `udta` and `meta` box inside `moov` and inside each `trak`, and every top-level `udta` / `meta` / `uuid`
 * box, becomes a `free` box with its contents overwritten by zeros. Sizes and positions do not change, so the sample
 * offsets in `stco`/`co64` stay valid and the video plays as before; the metadata bytes are gone, not just hidden.
 * Not an ISO-BMFF file (e.g. WebM): returned unchanged (`stripped: false`).
 */
import { UnsupportedPhotoError } from './prepareImage';

const CONTAINERS_WITH_META = new Set(['moov', 'trak']);
const WIPE_IN_CONTAINER = new Set(['udta', 'meta']);
const WIPE_TOP_LEVEL = new Set(['udta', 'meta', 'uuid']);
const TOP_LEVEL_KNOWN = new Set(['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'pnot', 'uuid', 'udta', 'meta', 'moof', 'mfra', 'sidx', 'styp', 'pdin', 'prft', 'emsg']);

type Box = { type: string; start: number; header: number; end: number };

const typeAt = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

function readBoxes(b: Uint8Array, from: number, to: number): Box[] | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Box[] = [];
  let i = from;
  while (i + 8 <= to) {
    let size = view.getUint32(i);
    const type = typeAt(b, i + 4);
    let header = 8;
    if (size === 1) {
      if (i + 16 > to) return null;
      const hi = view.getUint32(i + 8);
      const lo = view.getUint32(i + 12);
      size = hi * 2 ** 32 + lo;
      header = 16;
    } else if (size === 0) {
      size = to - i;
    }
    if (size < header || i + size > to) return null; // damaged: leave the file alone
    out.push({ type, start: i, header, end: i + size });
    i += size;
  }
  return i === to ? out : null;
}

function wipe(b: Uint8Array, box: Box) {
  // type → 'free' (a size of 1 keeps its 64-bit size field; the bytes after the header are zeroed)
  b.set([0x66, 0x72, 0x65, 0x65], box.start + 4);
  b.fill(0, box.start + box.header, box.end);
}

export interface StripResult {
  bytes: Uint8Array;
  stripped: boolean;
  /** box paths that were wiped, e.g. ['moov/udta', 'moov/trak/meta'] */
  wiped: string[];
}

/** Wipes metadata in place on a copy of `input`. */
export function stripMp4MetadataBytes(input: Uint8Array): StripResult {
  const b = new Uint8Array(input); // copy
  const top = readBoxes(b, 0, b.length);
  if (!top || top.length === 0 || !top.every(x => TOP_LEVEL_KNOWN.has(x.type))) return { bytes: input, stripped: false, wiped: [] };
  const wiped: string[] = [];
  const walk = (boxes: Box[], path: string) => {
    for (const box of boxes) {
      if (WIPE_IN_CONTAINER.has(box.type)) {
        wipe(b, box);
        wiped.push(`${path}/${box.type}`);
      } else if (CONTAINERS_WITH_META.has(box.type)) {
        const kids = readBoxes(b, box.start + box.header, box.end);
        if (kids) walk(kids, `${path}/${box.type}`);
      }
    }
  };
  for (const box of top) {
    if (WIPE_TOP_LEVEL.has(box.type)) {
      wipe(b, box);
      wiped.push(box.type);
    } else if (box.type === 'moov') {
      const kids = readBoxes(b, box.start + box.header, box.end);
      if (kids) walk(kids, 'moov');
    }
  }
  return { bytes: b, stripped: true, wiped };
}

/** For a video File: a copy without location / device metadata (same type and name). Others are returned as is. */
export async function stripVideoMetadata(file: File): Promise<{ file: File; stripped: boolean }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const r = stripMp4MetadataBytes(buf);
  if (!r.stripped) return { file, stripped: false };
  return { file: new File([new Uint8Array(r.bytes)], file.name, { type: file.type, lastModified: Date.now() }), stripped: true };
}

export const UNSUPPORTED_VIDEO = "This video can't be prepared for posting. Try recording it again with the camera app.";

/** A video we could not clean is never uploaded (it could carry where it was recorded). Subclass of the photo error,
 *  so every place that already removes an unsupported photo with its message handles it the same way. */
export class UnsupportedVideoError extends UnsupportedPhotoError {
  constructor() {
    super();
    this.message = UNSUPPORTED_VIDEO;
    this.name = 'UnsupportedVideoError';
  }
}

/** The video to upload: MP4/MOV with metadata wiped; WebM as is (no location box in browser recordings);
 *  anything else, or a damaged MP4, is refused. */
export async function prepareVideoForUpload(file: File): Promise<File> {
  const { file: clean, stripped } = await stripVideoMetadata(file);
  if (stripped) return clean;
  if (/webm/i.test(file.type) || /\.webm$/i.test(file.name)) return file;
  throw new UnsupportedVideoError();
}
