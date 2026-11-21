// Offline SQL test for the A4 security fixes (SECURITY_AUDIT L0, L2, L5, L8; DECISIONS D25). No network: PGlite
// with a Supabase-like stub (roles, auth.uid() from request.jwt.claims, RLS, the live policies of the tables touched).
// Run: node scripts/ui-migration/test-security-fixes-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const M = 'migrations/2026-11-21_security_fixes.sql';

let passed = 0;
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const CONV = '00000000-0000-4000-8000-0000000000c1';
const CARD = '00000000-0000-4000-8000-0000000000d1';

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
create function auth.role() returns text language sql stable as $$
  select coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), 'anon') $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.friend_requests (id uuid primary key default gen_random_uuid(), sender_id uuid, receiver_id uuid,
  status text, created_at timestamptz default now(), updated_at timestamptz);
alter table public.friend_requests enable row level security;
create policy "Participants can update friend request status." on public.friend_requests for update using ((auth.uid() = receiver_id) or (auth.uid() = sender_id));
create policy "Users can send friend requests." on public.friend_requests for insert with check ((auth.uid() = sender_id) and (status = 'pending'));
create policy "Users can view their own friend requests." on public.friend_requests for select using ((auth.uid() = sender_id) or (auth.uid() = receiver_id));

create table public.conversations (id uuid primary key);
create table public.conversation_members (conversation_id uuid, user_id uuid, joined_at timestamptz default now());
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid, sender_id uuid, content text);
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
-- the live function, as it was on 2026-11-21
create function public.is_conversation_member(p_conv_id uuid, p_user_id uuid) returns boolean language plpgsql stable
  security definer set search_path to 'public', 'pg_temp' set row_security to 'off' as $f$
BEGIN RETURN EXISTS (SELECT 1 FROM conversation_members WHERE conversation_id = p_conv_id AND user_id = p_user_id); END; $f$;
create policy "Members can view conversation peers." on public.conversation_members for select using ((auth.uid() = user_id) or is_conversation_member(conversation_id, auth.uid()));
create policy "Members can view conversations." on public.conversations for select using (is_conversation_member(id, auth.uid()));
create policy "Members can insert messages as themselves." on public.messages for insert with check ((auth.uid() = sender_id) and is_conversation_member(conversation_id, auth.uid()));
create policy "Members can read messages." on public.messages for select using (is_conversation_member(conversation_id, auth.uid()));

create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid, make text, image_url text not null,
  latitude double precision, longitude double precision);
alter table public.garage enable row level security;
create policy g_sel on public.garage for select using (true);
create policy g_ins on public.garage for insert with check (auth.uid() = user_id);
create policy g_upd on public.garage for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
grant all on storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create policy "Public media is readable by everyone." on storage.objects for select using (bucket_id = 'social-media');
create policy "Users can delete own uploaded media." on storage.objects for delete using ((bucket_id = 'social-media') and ((auth.uid())::text = (storage.foldername(name))[1]));

insert into public.conversations values ('${CONV}');
insert into public.conversation_members (conversation_id, user_id) values ('${CONV}', '${A}'), ('${CONV}', '${B}');
insert into public.messages (conversation_id, sender_id, content) values ('${CONV}', '${A}', 'hi');
insert into storage.objects (bucket_id, name, owner_id) values
  ('social-media', '${A}/a1.webp', '${A}'), ('social-media', '${A}/a1_thumb.webp', '${A}'), ('social-media', '${B}/b1.webp', '${B}');
`;

const pg = new PGlite();
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const errorOf = async sql => {
  try {
    await pg.exec(sql);
    return null;
  } catch (e) {
    await pg.exec('rollback').catch(() => undefined);
    return String(e.message || e);
  }
};
const as = async (role, sub, fn, commit = false) => {
  await pg.exec('begin');
  let ok = false;
  try {
    await pg.exec(`set local role ${role}`);
    await pg.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })]);
    const r = await fn();
    ok = true;
    return r;
  } finally {
    await pg.exec(commit && ok ? 'commit' : 'rollback');
  }
};
const tryAs = async (role, sub, sql) => {
  try {
    await as(role, sub, () => pg.exec(sql), true);
    return null;
  } catch (e) {
    return String(e.message || e);
  }
};
const rowsAs = (role, sub, sql) => as(role, sub, () => q(sql));

// A tiny JPEG-shaped file: SOI, APP0 (JFIF), APP1 (EXIF with a GPS IFD tag and a fake position), APP2 (ICC),
// COM, DQT, SOS + "picture data" (with a stuffed FF00), EOI. Only the structure matters here.
const seg = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255]), body]);
const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*', 'latin1'), Buffer.from([0x88, 0x25]), Buffer.from('GPS 51.5072N 0.1276W', 'latin1')]);
const picture = Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0x78, 0x9a]);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
  seg(0xe1, exif),
  seg(0xe2, Buffer.from('ICC_PROFILE\0abc', 'latin1')),
  seg(0xfe, Buffer.from('shot at home', 'latin1')),
  seg(0xdb, Buffer.from([0, 1, 2, 3])),
  Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 2, 3, 4, 5, 6]),
  picture,
  Buffer.from([0xff, 0xd9]),
]);
const expected = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
  seg(0xe2, Buffer.from('ICC_PROFILE\0abc', 'latin1')),
  seg(0xdb, Buffer.from([0, 1, 2, 3])),
  Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 2, 3, 4, 5, 6]),
  picture,
  Buffer.from([0xff, 0xd9]),
]);
const dataUrl = b => `data:image/jpeg;base64,${b.toString('base64')}`;

await pg.exec(STUB);
let err = await errorOf(read(M));
check('migration applies', err === null, err);
err = await errorOf(read(M));
check('migration applies a second time without error', err === null, err);

// Review fix 3: the parser is not callable by the app or the public; huge photos are refused.
for (const role of ['anon', 'authenticated']) {
  const e = await tryAs(role, role === 'anon' ? null : A, `select public.apex_strip_jpeg_metadata('\\xffd8ffd9'::bytea)`);
  check(`fix 3: ${role} cannot run the photo parser`, /permission denied/.test(e || ''), e);
}
err = await tryAs('authenticated', A, `insert into public.garage (user_id, make, image_url) values ('${A}', 'huge', 'data:image/jpeg;base64,${'A'.repeat(6 * 1024 * 1024)}')`);
check('fix 3: a photo over 6 MB of text is refused (photo_too_large)', /photo_too_large/.test(err || ''), err);
check('fix 3: …and nothing is saved', (await one(`select count(*)::int as n from public.garage where make = 'huge'`)).n === 0);

// L0: metadata stripped from card photos.
err = await tryAs('authenticated', A, `insert into public.garage (id, user_id, make, image_url) values ('${CARD}', '${A}', 'Ferrari', '${dataUrl(jpeg)}')`);
let stored = (await one(`select image_url from public.garage where id = '${CARD}'`)).image_url;
let bytes = Buffer.from(stored.split(',')[1], 'base64');
check('L0: the card is saved (no error)', err === null, err);
check('L0: EXIF block (with the GPS tag and position) removed', !bytes.includes(Buffer.from('Exif')) && !bytes.includes(Buffer.from([0x88, 0x25])) && !bytes.includes(Buffer.from('51.5072')));
check('L0: comment removed', !bytes.includes(Buffer.from('shot at home')));
check('L0: JFIF, colour profile, tables and picture data kept byte for byte', bytes.equals(expected), `${bytes.toString('hex')}\n      ${expected.toString('hex')}`);
check('L0: still a single-line data URL', stored.startsWith('data:image/jpeg;base64,') && !stored.includes('\n'));
await tryAs('authenticated', A, `update public.garage set image_url = '${dataUrl(jpeg)}' where id = '${CARD}'`);
bytes = Buffer.from((await one(`select image_url from public.garage where id = '${CARD}'`)).image_url.split(',')[1], 'base64');
check('L0: an update is stripped too', bytes.equals(expected));
const before = (await one(`select image_url from public.garage where id = '${CARD}'`)).image_url;
await pg.exec(`update public.garage set image_url = image_url where id = '${CARD}'`);
check('L0: stripping is idempotent (a clean photo is not changed)', (await one(`select image_url from public.garage where id = '${CARD}'`)).image_url === before);
for (const [name, value] of [
  ['an https URL', 'https://example.com/x.jpg'],
  ['empty', ''],
]) {
  await pg.exec(`update public.garage set image_url = $$${value}$$ where id = '${CARD}'`);
  check(`L0: ${name} is left unchanged`, (await one(`select image_url from public.garage where id = '${CARD}'`)).image_url === value);
}
// Review fix 5: a data URL the server cannot clean is not stored ('' — the column is NOT NULL live).
for (const [name, value] of [
  ['a PNG signature without chunks', 'data:image/png;base64,iVBORw0KGgo='],
  ['broken base64', 'data:image/jpeg;base64,@@@not base64@@@'],
  ['a JPEG cut inside its header', dataUrl(jpeg.subarray(0, 9))],
]) {
  await pg.exec(`update public.garage set image_url = $$${value}$$ where id = '${CARD}'`);
  check(`fix 5: ${name} is not stored`, (await one(`select image_url from public.garage where id = '${CARD}'`)).image_url === '');
}
await pg.exec(`update public.garage set image_url = '${dataUrl(expected)}' where id = '${CARD}'`);
await pg.exec('alter table public.garage disable trigger aa_apex_garage_image_guard');
await pg.exec(`update public.garage set image_url = '${dataUrl(jpeg)}' where id = '${CARD}'`);
await pg.exec('alter table public.garage enable trigger aa_apex_garage_image_guard');
await pg.exec(`update public.garage set make = 'Ferrari F40' where id = '${CARD}'`);
check('L0: an update of other columns does not touch the photo (trigger runs on image_url writes only)',
  Buffer.from((await one(`select image_url from public.garage where id = '${CARD}'`)).image_url.split(',')[1], 'base64').equals(jpeg));

// L0 legacy file: strips a row that was stored before the trigger existed.
await pg.exec('alter table public.garage disable trigger aa_apex_garage_image_guard');
await pg.exec(`update public.garage set image_url = '${dataUrl(jpeg)}' where id = '${CARD}'`);
await pg.exec('alter table public.garage enable trigger aa_apex_garage_image_guard');
check('L0 legacy: a pre-existing photo still has its EXIF', Buffer.from((await one(`select image_url from public.garage where id = '${CARD}'`)).image_url.split(',')[1], 'base64').includes(Buffer.from('Exif')));
err = await errorOf(read('migrations/2026-11-21_security_fixes_legacy_exif.sql'));
bytes = Buffer.from((await one(`select image_url from public.garage where id = '${CARD}'`)).image_url.split(',')[1], 'base64');
check('L0 legacy: the optional file strips existing photos', err === null && bytes.equals(expected), err);

// Review fix 5: real photos (made with sharp) in every format and label spelling; pixels unchanged; bounded cost.
const noise = (w, h, seed) => {
  const b = Buffer.alloc(w * h * 3);
  let x = seed;
  for (let i = 0; i < b.length; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    b[i] = (x >> 16) & 255;
  }
  return b;
};
const GPS = { IFD0: { ImageDescription: 'apex-gps-test' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 26/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 39/1' } };
const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="51,30.4N">apex-xmp-test</rdf:Description></rdf:RDF></x:xmpmeta>';
const base = (w = 96, h = 64, seed = 7) => sharp(noise(w, h, seed), { raw: { width: w, height: h, channels: 3 } });
const clean = async url => (await one('select public.apex_clean_image_data_url($1) as v', [url])).v;
const bytesOf = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
const pixels = async b => sharp(b).raw().toBuffer();
const has = (b, s) => Buffer.from(b).includes(Buffer.from(s, 'latin1'));
const noMeta = b => ['Exif\0\0', 'apex-gps-test', 'apex-xmp-test', 'http://ns.adobe.com/xap'].every(s => !has(b, s));
const urlOf = (b, type = 'jpeg') => `data:image/${type};base64,${b.toString('base64')}`;

const jpgBase = await base().withExif(GPS).withIccProfile('srgb').jpeg({ quality: 85 }).toBuffer();
const jpgProg = await base().withExif(GPS).withXmp(XMP).jpeg({ quality: 85, progressive: true }).toBuffer();
check('fix 5 fixtures: the JPEGs carry EXIF with GPS (and XMP)', has(jpgBase, 'Exif\0\0') && has(jpgBase, 'apex-gps-test') && has(jpgProg, 'apex-xmp-test'));
for (const [name, file] of [['baseline JPEG (EXIF + GPS + ICC)', jpgBase], ['progressive JPEG (EXIF + GPS + XMP)', jpgProg]]) {
  const out = bytesOf(await clean(urlOf(file)));
  const meta = await sharp(out).metadata();
  check(`fix 5: ${name}: metadata gone`, noMeta(out) && !meta.exif && !meta.xmp);
  check(`fix 5: ${name}: same pixels`, (await pixels(out)).equals(await pixels(file)));
}
const cleanBase = bytesOf(await clean(urlOf(jpgBase)));
check('fix 5: the ICC colour profile is kept', !!(await sharp(cleanBase).metadata()).icc);
check('fix 5: a progressive JPEG stays progressive', (await sharp(bytesOf(await clean(urlOf(jpgProg)))).metadata()).isProgressive === true);
const trailer = await base(16, 16, 3).withExif(GPS).jpeg().toBuffer();
check('fix 5: an image appended after the photo (with its own GPS) is dropped',
  bytesOf(await clean(urlOf(Buffer.concat([jpgBase, trailer])))).equals(cleanBase));
const injected = Buffer.concat([jpgBase.subarray(0, 2),
  seg(0xe2, Buffer.from('MPF\0MM\0*apex-gps-test', 'latin1')), seg(0xed, Buffer.from('Photoshop 3.0\0apex-gps-test', 'latin1')),
  seg(0xeb, Buffer.from('JPapex-gps-test', 'latin1')), seg(0xfe, Buffer.from('apex-gps-test', 'latin1')), jpgBase.subarray(2)]);
check('fix 5: MPF, Photoshop / IPTC, JUMBF and comment segments are dropped', bytesOf(await clean(urlOf(injected))).equals(cleanBase));

const pngChunk = (type, data) => {
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(td));
  return Buffer.concat([len, td, crc]);
};
let png = await base().withExif(GPS).png().toBuffer();
const iendAt = png.lastIndexOf(Buffer.from('IEND', 'latin1')) - 4;
png = Buffer.concat([png.subarray(0, iendAt), pngChunk('tEXt', Buffer.from('Comment\0apex-gps-test', 'latin1')),
  pngChunk('tIME', Buffer.from([7, 234, 11, 21, 12, 0, 0])), png.subarray(iendAt), Buffer.from('trailing apex-gps-test', 'latin1')]);
const pngOut = bytesOf(await clean(urlOf(png, 'png')));
check('fix 5: PNG: eXIf / text / time chunks and trailing bytes gone',
  !has(pngOut, 'apex-gps-test') && !has(pngOut, 'eXIf') && !has(pngOut, 'tEXt') && !has(pngOut, 'tIME'));
check('fix 5: PNG: same pixels', (await pixels(pngOut)).equals(await pixels(png)));
const webp = await base().withExif(GPS).withXmp(XMP).webp({ quality: 80 }).toBuffer();
check('fix 5 fixture: the WebP carries EXIF and XMP chunks', has(webp, 'EXIF') && has(webp, 'apex-xmp-test'));
const webpOut = bytesOf(await clean(urlOf(webp, 'webp')));
check('fix 5: WebP: EXIF / XMP chunks gone, flags cleared, RIFF size right',
  noMeta(webpOut) && !has(webpOut, 'EXIF') && !has(webpOut, 'XMP ') && webpOut.readUInt32LE(4) === webpOut.length - 8 && (webpOut[20] & 12) === 0);
check('fix 5: WebP: same pixels', (await pixels(webpOut)).equals(await pixels(webp)));

for (const head of ['data:image/JPG;base64,', 'data:image/jpeg;name=IMG_0001.jpg;base64,', 'DATA:IMAGE/JPEG;BASE64,', 'data:image/pjpeg;base64,']) {
  const v = await clean(head + jpgBase.toString('base64'));
  check(`fix 5: the label "${head}" is cleaned too`, v.startsWith('data:image/jpeg;base64,') && noMeta(bytesOf(v)));
}
const mislabelled = await clean(urlOf(png, 'jpeg'));
check('fix 5: a PNG labelled JPEG is read as PNG and cleaned', mislabelled.startsWith('data:image/png;base64,') && !has(bytesOf(mislabelled), 'apex-gps-test'));
for (const [name, value] of [
  ['HEIC', urlOf(Buffer.from('\0\0\0\x18ftypheic apex-gps-test', 'latin1'), 'heic')],
  ['GIF', urlOf(Buffer.from('GIF89a apex-gps-test', 'latin1'), 'gif')],
  ['an SVG data URL', 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'],
  ['a text data URL', 'data:text/plain;base64,aGk='],
]) check(`fix 5: ${name} cannot be cleaned, so it is not stored ('')`, (await clean(value)) === '');
const link = 'https://x.supabase.co/storage/v1/object/public/social-media/a.webp';
check('fix 5: a link is left as it is', (await clean(link)) === link);
const cut = bytesOf(await clean(urlOf(jpgBase.subarray(0, Math.floor(jpgBase.length * 0.8)))));
check('fix 5: a JPEG cut inside its picture data keeps what it has, ends with EOI, no metadata',
  cut.subarray(-2).equals(Buffer.from([0xff, 0xd9])) && noMeta(cut));
const once = await clean(urlOf(jpgProg));
check('fix 5: cleaning a clean photo returns it unchanged', (await clean(once)) === once);

err = await tryAs('authenticated', A, `insert into public.garage (user_id, make, image_url) values ('${A}', 'prog', '${urlOf(jpgProg)}')`);
const storedProg = bytesOf((await one(`select image_url from public.garage where make = 'prog'`)).image_url);
check('fix 5: through the trigger (signed-in insert): stored clean, same pixels', err === null && noMeta(storedProg) && (await pixels(storedProg)).equals(await pixels(jpgProg)), err);
await tryAs('authenticated', A, `insert into public.garage (user_id, make, image_url) values ('${A}', 'heic', 'data:image/heic;base64,AAAAGGZ0eXBoZWlj')`);
check('fix 5: through the trigger: a HEIC photo is not stored', (await one(`select image_url from public.garage where make = 'heic'`)).image_url === '');
for (const role of ['anon', 'authenticated']) {
  const sub = role === 'anon' ? null : A;
  const e1 = await tryAs(role, sub, `select public.apex_clean_image_data_url('data:image/jpeg;base64,/9j/2Q==')`);
  const e2 = await tryAs(role, sub, 'select * from public.apex_photo_metadata_report()');
  check(`fix 5: ${role} cannot run the cleaner or the report`, /permission denied/.test(e1 || '') && /permission denied/.test(e2 || ''), `${e1} | ${e2}`);
}

// The honest check, before and after the optional legacy file.
await pg.exec('alter table public.garage disable trigger aa_apex_garage_image_guard');
await pg.exec('delete from public.garage');
await pg.exec(`insert into public.garage (user_id, make, image_url) values
  ('${A}', 'm1', '${urlOf(jpgBase)}'), ('${A}', 'm2', '${urlOf(webp, 'webp')}'), ('${A}', 'c1', '${urlOf(cleanBase)}'),
  ('${A}', 'u1', 'data:image/heic;base64,AAAAGGZ0eXBoZWlj'), ('${A}', 'l1', 'https://example.com/x.jpg'), ('${A}', 'e1', '')`);
await pg.exec('alter table public.garage enable trigger aa_apex_garage_image_guard');
const report = async () => Object.fromEntries((await q('select verdict, items::int as n from public.apex_photo_metadata_report()')).map(r => [r.verdict, r.n]));
const rep = await report();
check('fix 5: the report counts every photo by verdict', rep.metadata === 2 && rep.clean === 1 && rep.cannot_clean === 1 && rep.link === 1 && rep.empty === 1, JSON.stringify(rep));
err = await errorOf(read('migrations/2026-11-21_security_fixes_legacy_exif.sql'));
const rep2 = await report();
check('fix 5: after the legacy file no metadata and nothing uncleanable is left (the HEIC is removed)',
  err === null && !rep2.metadata && !rep2.cannot_clean && rep2.clean === 3 && rep2.empty === 2 && rep2.link === 1, err || JSON.stringify(rep2));
check('fix 5: …and the cleaned photos keep their pixels',
  (await pixels(bytesOf((await one(`select image_url from public.garage where make = 'm1'`)).image_url))).equals(await pixels(jpgBase)));

// Cost: crafted files stop at the step cap; real photos clean in linear time.
const timed = async file => {
  const t = Date.now();
  const r = (await one('select public.apex_strip_jpeg_metadata($1) as v', [file])).v;
  return { ms: Date.now() - t, out: r == null ? null : Buffer.from(r) };
};
const dense = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xdb, Buffer.from([0, 1])), Buffer.from([0xff, 0xda, 0, 8, 1, 2, 3, 4, 5, 6]),
  Buffer.alloc(1 << 20).map((_, i) => (i % 2 ? 0 : 0xff)), Buffer.from([0xff, 0xd9])]);
const dt = await timed(dense);
check(`fix 5: a crafted 1 MB file of stuffed bytes is refused at the step cap (${dt.ms} ms)`, dt.out === null && dt.ms < 5000);
const empties = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(1 << 20).map((_, i) => [0xff, 0xdb, 0x00, 0x02][i % 4]), Buffer.from([0xff, 0xd9])]);
const et = await timed(empties);
check(`fix 5: a crafted 1 MB file of empty segments is refused at the cap (${et.ms} ms)`, et.out === null && et.ms < 5000);
const big1 = await base(1200, 900, 11).withExif(GPS).jpeg({ quality: 90 }).toBuffer();
const big2 = await base(1700, 1270, 13).withExif(GPS).jpeg({ quality: 90 }).toBuffer();
const t1 = await timed(big1);
const t2 = await timed(big2);
check(`fix 5: real photos clean in linear time (${(big1.length / 1048576).toFixed(1)} MB: ${t1.ms} ms, ${(big2.length / 1048576).toFixed(1)} MB: ${t2.ms} ms)`,
  !!t1.out && !!t2.out && noMeta(t2.out) && t2.ms < 8000 && t2.ms <= 3.5 * Math.max(t1.ms, 50) * (big2.length / big1.length));

// L2: only the receiver accepts.
await pg.exec(`insert into public.friend_requests (id, sender_id, receiver_id, status) values
  ('00000000-0000-4000-8000-0000000000e1', '${A}', '${B}', 'pending'), ('00000000-0000-4000-8000-0000000000e2', '${A}', '${C}', 'pending')`);
err = await tryAs('authenticated', A, `update public.friend_requests set status = 'accepted' where id = '00000000-0000-4000-8000-0000000000e1'`);
check('L2: the sender cannot accept their own request', /Only the person who received/.test(err || ''), err);
check('L2: …and it stays pending', (await one(`select status from public.friend_requests where id = '00000000-0000-4000-8000-0000000000e1'`)).status === 'pending');
err = await tryAs('authenticated', B, `update public.friend_requests set status = 'accepted' where id = '00000000-0000-4000-8000-0000000000e1'`);
check('L2: the receiver can accept', err === null && (await one(`select status from public.friend_requests where id = '00000000-0000-4000-8000-0000000000e1'`)).status === 'accepted', err);
await tryAs('authenticated', A, `update public.friend_requests set receiver_id = '${A}', sender_id = '${C}' where id = '00000000-0000-4000-8000-0000000000e2'`);
const moved = await one(`select sender_id, receiver_id from public.friend_requests where id = '00000000-0000-4000-8000-0000000000e2'`);
check('L2: sender / receiver cannot be swapped to self-accept', moved.sender_id === A && moved.receiver_id === C, JSON.stringify(moved));
check('L2: the service role is not limited', (await tryAs('service_role', null, `update public.friend_requests set status = 'accepted' where id = '00000000-0000-4000-8000-0000000000e2'`)) === null);

// L8: membership answers only about the caller; chats still work.
const asks = await rowsAs('authenticated', C, `select public.is_conversation_member('${CONV}', '${A}') as other, public.is_conversation_member('${CONV}', '${C}') as me`);
check('L8: an outsider cannot test whether someone else is in a chat', asks[0].other === false && asks[0].me === false, JSON.stringify(asks));
const asA = await rowsAs('authenticated', A, `select (select count(*)::int from public.messages) as msgs, (select count(*)::int from public.conversation_members) as peers, public.is_conversation_member('${CONV}', '${A}') as me, public.is_conversation_member('${CONV}', '${B}') as other`);
check('L8: a member still reads the chat, its members and the messages', asA[0].msgs === 1 && asA[0].peers === 2 && asA[0].me === true, JSON.stringify(asA));
check('L8: even a member gets false when asking about another user', asA[0].other === false);
check('L8: a member can still send', (await tryAs('authenticated', B, `insert into public.messages (conversation_id, sender_id, content) values ('${CONV}', '${B}', 'yo')`)) === null);
check('L8: an outsider still cannot read or send', (await rowsAs('authenticated', C, 'select * from public.messages')).length === 0 && !!(await tryAs('authenticated', C, `insert into public.messages (conversation_id, sender_id, content) values ('${CONV}', '${C}', 'x')`)));
check('L8: anon reads nothing', (await rowsAs('anon', null, 'select * from public.messages')).length === 0);

// L5: own folder listable; optional file removes the public listing.
check('L5 before: anyone can list every folder', (await rowsAs('anon', null, 'select name from storage.objects')).length === 3);
err = await errorOf(read('migrations/2026-11-21_security_fixes_storage_list.sql'));
check('L5: the optional storage file applies after the main one', err === null, err);
check('L5 after: anon lists nothing', (await rowsAs('anon', null, 'select name from storage.objects')).length === 0);
const own = await rowsAs('authenticated', A, 'select name from storage.objects order by name');
check('L5 after: a user lists only their own folder', own.length === 2 && own.every(r => r.name.startsWith(`${A}/`)), JSON.stringify(own));
check('L5 after: a user can still remove their own upload', (await tryAs('authenticated', A, `delete from storage.objects where name = '${A}/a1_thumb.webp'`)) === null && (await one(`select count(*)::int as n from storage.objects where name = '${A}/a1_thumb.webp'`)).n === 0);
check("L5 after: …and not someone else's", (await tryAs('authenticated', A, `delete from storage.objects where name = '${B}/b1.webp'`)) === null && (await one(`select count(*)::int as n from storage.objects where name = '${B}/b1.webp'`)).n === 1);

// Rollbacks.
err = await errorOf(read('migrations/2026-11-21_security_fixes_storage_list_rollback.sql'));
check('L5 rollback: public listing back', err === null && (await rowsAs('anon', null, 'select name from storage.objects')).length === 2, err);
err = await errorOf(read('migrations/2026-11-21_security_fixes_rollback.sql'));
check('rollback runs', err === null, err);
const back = await rowsAs('authenticated', C, `select public.is_conversation_member('${CONV}', '${A}') as other`);
check('rollback: the old function body is back', back[0].other === true);
check('rollback: triggers and functions gone', (await one(`select (select count(*)::int from pg_trigger where tgname in ('aa_apex_garage_image_guard','aa_apex_friend_request_guard')) as t,
  (select count(*)::int from pg_proc where proname in ('apex_strip_jpeg_metadata','apex_garage_image_guard','apex_friend_request_guard')) as f`)).t === 0);
err = await errorOf(read('migrations/2026-11-21_security_fixes_storage_list.sql'));
check('the optional storage file refuses to run without the main one', /Apply 2026-11-21_security_fixes.sql first/.test(err || ''), err);
err = await errorOf(read(M));
check('migration applies again after the rollback', err === null, err);

console.log(results.join('\n'));
console.log(`\nsecurity-fixes SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
