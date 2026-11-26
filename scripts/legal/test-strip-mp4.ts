/**
 * Legal sprint A5: offline test for src/features/media/stripMp4Metadata.ts.
 * Builds MP4 files by hand (ftyp, moov with mvhd + udta/©xyz + meta, a trak with udta, mdat with "sample" bytes,
 * a 64-bit-size box, a top-level uuid XMP box) and checks: the GPS text is gone from the bytes, sizes and every other
 * box are byte-identical (so offsets stay valid), damaged / non-MP4 input is returned untouched.
 * Run: node node_modules/tsx/dist/cli.mjs scripts/legal/test-strip-mp4.ts
 */
import { stripMp4MetadataBytes } from '../../src/features/media/stripMp4Metadata';

let failed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) console.log(`  PASS ${name}`);
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};
const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const box = (type: string, ...payload: Uint8Array[]) => {
  const body = cat(...payload);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, 8 + body.length);
  head.set(Uint8Array.from(type, c => c.charCodeAt(0)), 4);
  return cat(head, body);
};
const box64 = (type: string, ...payload: Uint8Array[]) => {
  const body = cat(...payload);
  const head = new Uint8Array(16);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, 1);
  head.set(Uint8Array.from(type, c => c.charCodeAt(0)), 4);
  dv.setUint32(8, 0);
  dv.setUint32(12, 16 + body.length);
  return cat(head, body);
};
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s));

const GPS = '+51.5072-000.1276+011.000/';
const APPLE = 'com.apple.quicktime.location.ISO6709';
const MODEL = 'Pixel 8 Pro';
const SAMPLE = 'SAMPLE-DATA-0123456789';
const mp4 = cat(
  box('ftyp', enc('isom'), new Uint8Array(4), enc('isommp42')),
  box('moov',
    box('mvhd', new Uint8Array(100)),
    box('trak', box('tkhd', new Uint8Array(84)), box('udta', box('name', enc('Track 1 by ' + MODEL)))),
    box('udta', box('©xyz', new Uint8Array(4), enc(GPS)), box('©mod', enc(MODEL))),
    box('meta', new Uint8Array(4), box('keys', enc(APPLE)), box('ilst', enc(GPS))),
  ),
  box('uuid', enc('XMP-GUID-16BYTES'), enc('<x:xmpmeta><exif:GPSLatitude>51,30.43N</exif:GPSLatitude></x:xmpmeta>')),
  box64('mdat', enc(SAMPLE)),
);

console.log('1. a phone video with GPS, model, Apple location keys and XMP');
check(has(mp4, GPS) && has(mp4, APPLE) && has(mp4, MODEL) && has(mp4, 'GPSLatitude'), 'fixture really contains the metadata');
const r = stripMp4MetadataBytes(mp4);
check(r.stripped, 'recognised as MP4');
check(!has(r.bytes, GPS), 'GPS coordinates gone from the bytes');
check(!has(r.bytes, APPLE), 'Apple location key gone');
check(!has(r.bytes, MODEL), 'device model gone (moov/udta and trak/udta)');
check(!has(r.bytes, 'GPSLatitude'), 'XMP (top-level uuid) gone');
check(r.bytes.length === mp4.length, 'file size unchanged', `${r.bytes.length} vs ${mp4.length}`);
check(has(r.bytes, SAMPLE), 'media samples untouched');
const mdatAt = Buffer.from(mp4).indexOf(Buffer.from(SAMPLE));
check(Buffer.from(r.bytes).indexOf(Buffer.from(SAMPLE)) === mdatAt, 'media sample at the same offset (stco/co64 stay valid)');
const mvhdAt = Buffer.from(mp4).indexOf(Buffer.from('mvhd'));
check(Buffer.compare(Buffer.from(mp4.subarray(mvhdAt - 4, mvhdAt + 104)), Buffer.from(r.bytes.subarray(mvhdAt - 4, mvhdAt + 104))) === 0, 'mvhd byte-identical');
check(JSON.stringify(r.wiped) === JSON.stringify(['moov/trak/udta', 'moov/udta', 'moov/meta', 'uuid']), 'wiped exactly the metadata boxes', JSON.stringify(r.wiped));
check(has(mp4, GPS), 'the input buffer itself is not modified');
const again = stripMp4MetadataBytes(r.bytes);
check(again.stripped && again.wiped.length === 0, 'running it twice is harmless');

console.log('2. inputs that must be left alone');
const webm = cat(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), enc('webm....' + GPS));
const w = stripMp4MetadataBytes(webm);
check(!w.stripped && w.bytes === webm, 'WebM (not ISO-BMFF) returned unchanged');
const broken = mp4.slice(0, mp4.length - 5);
const br = stripMp4MetadataBytes(broken);
check(!br.stripped && br.bytes === broken, 'truncated MP4 returned unchanged (no half-edited file)');
const bogusSize = cat(box('ftyp', enc('isom')), (() => { const x = box('moov', new Uint8Array(8)); new DataView(x.buffer).setUint32(0, 9999); return x; })());
check(!stripMp4MetadataBytes(bogusSize).stripped, 'box size past the end: unchanged');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exitCode = failed ? 1 : 0;
