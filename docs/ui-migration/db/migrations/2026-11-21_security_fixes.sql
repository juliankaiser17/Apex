-- Apex: data-leak fixes from the A4 audit (SECURITY_AUDIT.md L2, L5, L8). DECISIONS D25.
-- NOT APPLIED by the app or by Claude. Apply by hand: docs/ui-migration/db/APPLY_security_fixes.md.
-- Undo: 2026-11-21_security_fixes_rollback.sql.
--
--   L0  garage.image_url: camera metadata (EXIF / XMP / IPTC, which can hold the exact GPS position) is removed from
--       every card photo written from now on: JPEG (every segment and everything after the image), PNG and WebP; a
--       photo the server cannot clean is not stored ('') (review fix 5). Existing cards: optional file
--       2026-11-21_security_fixes_legacy_exif.sql; honest check: select * from public.apex_photo_metadata_report().
--       The cleaner is callable by nobody but the trigger, and a photo over 6 MB of text is refused (review fix 3).
--   L2  friend_requests: only the RECEIVER can accept a request; nobody can change who sent it or who got it.
--       (Today the sender can set status = 'accepted' on their own request and becomes a "friend": friends-only
--       posts and "friends can comment" open to them.) A BEFORE UPDATE trigger for app calls only.
--   L8  is_conversation_member(conv, user): answers only for the caller themself (user = auth.uid()). Every policy
--       calls it with auth.uid(), so chats keep working; it can no longer be used to test whether another user is in
--       a chat. Same signature, same owner, same grants (create or replace; the rollback restores the old body).
--   L5  storage: lets a signed-in user list (select) the files in their own folder. This is what the app's "remove
--       my upload" needs once the public listing policy is gone. Dropping the public listing policy is a separate,
--       optional file (2026-11-21_security_fixes_storage_list.sql) because it removes a policy (owner decision).
--
-- Additive otherwise: no table, column or data change. One transaction.

begin;

-- L2 -------------------------------------------------------------------------------------------------------------
create or replace function public.apex_friend_request_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  new.id := old.id;
  new.sender_id := old.sender_id;
  new.receiver_id := old.receiver_id;
  if new.status is distinct from old.status and new.status = 'accepted'
     and auth.uid() is distinct from old.receiver_id then
    raise exception using errcode = '42501', message = 'Only the person who received a friend request can accept it.';
  end if;
  return new;
end;
$$;

drop trigger if exists aa_apex_friend_request_guard on public.friend_requests;
create trigger aa_apex_friend_request_guard
  before update on public.friend_requests
  for each row execute function public.apex_friend_request_guard();

-- L8 -------------------------------------------------------------------------------------------------------------
create or replace function public.is_conversation_member(p_conv_id uuid, p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
begin
  -- answers only about the caller (every policy passes auth.uid())
  if p_user_id is null or p_user_id is distinct from auth.uid() then
    return false;
  end if;
  return exists (select 1 from conversation_members
                  where conversation_id = p_conv_id and user_id = p_user_id);
end;
$$;

-- L0 -------------------------------------------------------------------------------------------------------------
-- Card photos are stored inside garage.image_url as a data URL (the whole photo, about 1 MB), readable by everyone.
-- Photos can carry camera metadata (EXIF / XMP / IPTC), which can include the exact GPS position. Every photo written
-- to garage is cleaned here (review fix 5, DECISIONS D26):
--   JPEG  every segment is walked, also between the scans of a progressive JPEG. Kept: APP0 JFIF, APP2 only when it
--         is an ICC colour profile, APP14 Adobe, and every coding segment (tables, frame, scans) with the picture
--         data byte for byte. Dropped: APP1 (EXIF / XMP), other APP2 (e.g. MPF previews), APP3-APP13 (incl.
--         Photoshop / IPTC), APP15, comments, and everything after the end-of-image marker (appended images,
--         motion-photo data, vendor trailers).
--   PNG   only the chunks needed to draw the picture are kept; eXIf, text, time, unknown chunks and anything after
--         IEND go.
--   WebP  EXIF, XMP and unknown chunks go; the header's EXIF / XMP flags and the RIFF size are corrected.
-- The format is read from the bytes, not from the label, and any spelling of the label is accepted (any letter case,
-- image/jpg, parameters before ;base64). A data URL the server cannot clean (HEIC or another format, a broken file,
-- bad base64, a non-base64 data URL) is NOT stored: image_url becomes '' (the column is NOT NULL); the phone keeps
-- its own copy. Links (https: …) are left as they are. The work is linear in the photo size and capped, so a crafted
-- file costs at most one bounded pass.

-- JPEG: the cleaned file, or null when it cannot be cleaned safely.
create or replace function public.apex_strip_jpeg_metadata(p bytea)
returns bytea
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n         integer := length(p);
  i         integer := 2;          -- 0-based offset of the next marker
  j         integer;
  k         integer;
  pos       integer;
  m         integer;
  b         integer;
  seglen    integer;
  starts    integer[] := array[0]; -- kept pieces (0-based start, length), joined once at the end
  lens      integer[] := array[2];
  seen_sos  boolean := false;
  ended     boolean := false;
  steps     integer := 0;
  max_steps integer;
  chunk     constant integer := 512;
  result    bytea;
begin
  if p is null or n < 4 or get_byte(p, 0) <> 255 or get_byte(p, 1) <> 216 then
    return null;
  end if;
  max_steps := n / 16 + 20000;     -- a real photo needs about n / 256; dense crafted input stops here
  <<segments>>
  loop
    steps := steps + 1;
    if steps > max_steps or array_length(starts, 1) > 4096 then
      return null;
    end if;
    if i >= n then
      exit segments when seen_sos; -- the file ends without EOI after its picture data: closed below
      return null;
    end if;
    if get_byte(p, i) <> 255 or i + 1 >= n then
      return null;
    end if;
    m := get_byte(p, i + 1);
    if m = 255 then                -- fill byte before a marker
      i := i + 1;
      continue;
    end if;
    if m = 217 then                -- EOI: keep it; everything after it is dropped
      starts := starts || i;
      lens := lens || 2;
      ended := true;
      exit segments;
    end if;
    if m = 216 or m = 0 then       -- a second SOI, or stuffing outside picture data
      return null;
    end if;
    if m = 1 or m between 208 and 215 then -- TEM / RSTn standing alone: keep
      starts := starts || i;
      lens := lens || 2;
      i := i + 2;
      continue;
    end if;
    if i + 3 >= n then
      return null;
    end if;
    seglen := get_byte(p, i + 2) * 256 + get_byte(p, i + 3);
    if seglen < 2 or i + 2 + seglen > n then
      return null;
    end if;
    if m between 224 and 239 then  -- APPn: keep only JFIF, ICC colour profile, Adobe
      if (m = 224 and seglen >= 7 and substring(p from i + 5 for 5) = '\x4a46494600'::bytea)
         or (m = 226 and seglen >= 14 and substring(p from i + 5 for 12) = '\x4943435f50524f46494c4500'::bytea)
         or m = 238 then
        starts := starts || i;
        lens := lens || (seglen + 2);
      end if;
    elsif m <> 254 then            -- every coding segment; COM (254) is dropped
      starts := starts || i;
      lens := lens || (seglen + 2);
    end if;
    i := i + 2 + seglen;
    if m = 218 then                -- SOS: picture data runs until the next real marker
      seen_sos := true;
      j := i;
      <<picture>>
      loop
        steps := steps + 1;
        if steps > max_steps then
          return null;
        end if;
        if j >= n then             -- the file ends inside picture data (no EOI): keep it all
          starts := starts || i;
          lens := lens || (n - i);
          i := n;
          exit picture;
        end if;
        pos := position('\xff'::bytea in substring(p from j + 1 for chunk));
        if pos = 0 then
          j := j + chunk;
          continue;
        end if;
        k := j + pos - 1;
        if k + 1 >= n then         -- a lone FF as the very last byte
          starts := starts || i;
          lens := lens || (n - i);
          i := n;
          exit picture;
        end if;
        b := get_byte(p, k + 1);
        if b = 0 or b between 208 and 215 then -- stuffed FF or restart marker: still picture data
          j := k + 2;
          continue;
        end if;
        if b = 255 then            -- fill bytes before a marker
          j := k + 1;
          continue;
        end if;
        starts := starts || i;     -- the picture data, byte for byte
        lens := lens || (k - i);
        i := k;
        exit picture;
      end loop;
    end if;
  end loop;
  if not ended then
    starts := starts || -1;        -- add the missing EOI
    lens := lens || 2;
  end if;
  select string_agg(case when s < 0 then '\xffd9'::bytea else substring(p from s + 1 for l) end, ''::bytea order by o)
    into result
    from unnest(starts, lens) with ordinality as t(s, l, o);
  return result;
end;
$$;

-- PNG: the cleaned file (drawing chunks only, nothing after IEND), or null when it cannot be cleaned.
create or replace function public.apex_strip_png_metadata(p bytea)
returns bytea
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n       integer := length(p);
  i       integer := 8;
  len     bigint;
  typ     text;
  chunks  integer := 0;
  keep    constant text[] := array['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT',
                                   'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT'];
  starts  integer[] := array[0];
  lens    integer[] := array[8];
  result  bytea;
begin
  if p is null or n < 20 or substring(p from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then
    return null;
  end if;
  loop
    chunks := chunks + 1;
    if chunks > 20000 or i + 12 > n then
      return null;                 -- no IEND
    end if;
    len := (get_byte(p, i)::bigint << 24) | (get_byte(p, i + 1) << 16) | (get_byte(p, i + 2) << 8) | get_byte(p, i + 3);
    if len > n - i - 12 then
      return null;
    end if;
    typ := convert_from(substring(p from i + 5 for 4), 'LATIN1');
    if chunks = 1 and typ <> 'IHDR' then
      return null;
    end if;
    if typ = any (keep) then
      starts := starts || i;
      lens := lens || (len::integer + 12);
    end if;
    i := i + len::integer + 12;
    exit when typ = 'IEND';
  end loop;
  select string_agg(substring(p from s + 1 for l), ''::bytea order by o)
    into result
    from unnest(starts, lens) with ordinality as t(s, l, o);
  return result;
end;
$$;

-- WebP: the cleaned file (no EXIF / XMP / unknown chunks, flags and size corrected), or null.
create or replace function public.apex_strip_webp_metadata(p bytea)
returns bytea
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n       integer := length(p);
  riff    bigint;
  i       integer := 12;
  sz      bigint;
  padded  integer;
  typ     text;
  chunks  integer := 0;
  keep    constant text[] := array['VP8X', 'ICCP', 'ANIM', 'ANMF', 'ALPH', 'VP8 ', 'VP8L'];
  starts  integer[] := array[]::integer[];
  lens    integer[] := array[]::integer[];
  body    bytea;
  total   integer;
  le      bytea := '\x00000000'::bytea;
begin
  if p is null or n < 20 or substring(p from 1 for 4) <> '\x52494646'::bytea or substring(p from 9 for 4) <> '\x57454250'::bytea then
    return null;
  end if;
  riff := get_byte(p, 4) | (get_byte(p, 5) << 8) | (get_byte(p, 6) << 16) | (get_byte(p, 7)::bigint << 24);
  if riff < 12 or riff + 8 > n then
    return null;                   -- truncated
  end if;
  n := (riff + 8)::integer;        -- anything after the RIFF data is dropped
  while i < n loop
    chunks := chunks + 1;
    if chunks > 20000 or i + 8 > n then
      return null;
    end if;
    typ := convert_from(substring(p from i + 1 for 4), 'LATIN1');
    sz := get_byte(p, i + 4) | (get_byte(p, i + 5) << 8) | (get_byte(p, i + 6) << 16) | (get_byte(p, i + 7)::bigint << 24);
    if sz > n - i - 8 then
      return null;
    end if;
    padded := least(sz + (sz % 2), (n - i - 8)::bigint)::integer;
    if typ = any (keep) then
      starts := starts || i;
      lens := lens || (padded + 8);
    end if;
    i := i + 8 + padded;
  end loop;
  if coalesce(array_length(starts, 1), 0) = 0 then
    return null;
  end if;
  select string_agg(substring(p from s + 1 for l), ''::bytea order by o)
    into body
    from unnest(starts, lens) with ordinality as t(s, l, o);
  if substring(body from 1 for 4) = '\x56503858'::bytea and length(body) > 8 then
    body := set_byte(body, 8, get_byte(body, 8) & ~12);  -- VP8X flags: clear EXIF (8) and XMP (4)
  end if;
  total := length(body) + 4;
  le := set_byte(le, 0, total & 255);
  le := set_byte(le, 1, (total >> 8) & 255);
  le := set_byte(le, 2, (total >> 16) & 255);
  le := set_byte(le, 3, (total >> 24) & 255);
  return '\x52494646'::bytea || le || '\x57454250'::bytea || body;
end;
$$;

-- The cleaned data URL; '' when it is a data URL that cannot be cleaned; anything else (null, '', a link) unchanged.
create or replace function public.apex_clean_image_data_url(p_url text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_at    integer;
  v_raw   bytea;
  v_clean bytea;
  v_head  text;
begin
  if p_url is null or p_url = '' or lower(left(p_url, 5)) <> 'data:' then
    return p_url;
  end if;
  v_at := strpos(lower(left(p_url, 300)), ';base64,');
  if v_at = 0 or lower(left(p_url, 11)) <> 'data:image/' then
    return '';                     -- not a base64 image: nothing we can check
  end if;
  begin
    v_raw := decode(substr(p_url, v_at + 8), 'base64');
  exception when others then
    return '';
  end;
  if length(v_raw) >= 4 and get_byte(v_raw, 0) = 255 and get_byte(v_raw, 1) = 216 then
    v_clean := public.apex_strip_jpeg_metadata(v_raw);
    v_head := 'data:image/jpeg;base64,';
  elsif length(v_raw) >= 8 and substring(v_raw from 1 for 8) = '\x89504e470d0a1a0a'::bytea then
    v_clean := public.apex_strip_png_metadata(v_raw);
    v_head := 'data:image/png;base64,';
  elsif length(v_raw) >= 12 and substring(v_raw from 1 for 4) = '\x52494646'::bytea
        and substring(v_raw from 9 for 4) = '\x57454250'::bytea then
    v_clean := public.apex_strip_webp_metadata(v_raw);
    v_head := 'data:image/webp;base64,';
  end if;
  if v_clean is null then
    return '';                     -- HEIC, GIF, AVIF, a broken file …: not stored
  end if;
  if v_clean = v_raw and left(p_url, length(v_head)) = v_head then
    return p_url;                  -- already clean: the stored text is not rewritten
  end if;
  return v_head || translate(encode(v_clean, 'base64'), E'\n', '');
end;
$$;

-- For the honest check: 'empty' | 'link' | 'clean' | 'metadata' (cleaning would change it) | 'cannot_clean'.
create or replace function public.apex_photo_verdict(p_url text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text;
begin
  if p_url is null or p_url = '' then
    return 'empty';
  end if;
  if lower(left(p_url, 5)) <> 'data:' then
    return 'link';
  end if;
  v := public.apex_clean_image_data_url(p_url);
  if v = '' then
    return 'cannot_clean';
  end if;
  if v = p_url then
    return 'clean';
  end if;
  if decode(substr(v, strpos(v, ',') + 1), 'base64')
     = decode(substr(p_url, strpos(lower(left(p_url, 300)), ';base64,') + 8), 'base64') then
    return 'clean';                -- same bytes, another spelling of the label
  end if;
  return 'metadata';
end;
$$;

-- Read-only report for the SQL editor: every stored photo by verdict. Expected after the legacy file: no 'metadata'
-- and no 'cannot_clean'.
create or replace function public.apex_photo_metadata_report()
returns table (source text, verdict text, items bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select 'garage.image_url'::text, public.apex_photo_verdict(g.image_url), count(*)
    from public.garage g
   group by 2
   order by 2
$$;

-- Nobody but this file's triggers and the SQL editor may run these (CPU work; review fix 3, DECISIONS D26).
revoke all on function public.apex_strip_jpeg_metadata(bytea) from public, anon, authenticated;
revoke all on function public.apex_strip_png_metadata(bytea) from public, anon, authenticated;
revoke all on function public.apex_strip_webp_metadata(bytea) from public, anon, authenticated;
revoke all on function public.apex_clean_image_data_url(text) from public, anon, authenticated;
revoke all on function public.apex_photo_verdict(text) from public, anon, authenticated;
revoke all on function public.apex_photo_metadata_report() from public, anon, authenticated;

-- security definer: the trigger runs as the writing user, who may not call the cleaner directly.
create or replace function public.apex_garage_image_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- A card photo is about 1 MB of text; /api/analyze accepts at most 4.5 MB. Anything far above is refused
  -- (PostgREST answers HTTP 413), so one write can neither fill the database nor keep the cleaner busy.
  if NEW.image_url is not null and length(NEW.image_url) > 6 * 1024 * 1024 then
    raise exception using errcode = 'PT413', message = 'photo_too_large',
      detail = 'This photo is too large to save. Try a smaller photo.';
  end if;
  if NEW.image_url is not null then
    NEW.image_url := public.apex_clean_image_data_url(NEW.image_url);
  end if;
  return NEW;
end;
$$;

revoke all on function public.apex_garage_image_guard() from public, anon, authenticated;

drop trigger if exists aa_apex_garage_image_guard on public.garage;
create trigger aa_apex_garage_image_guard
  before insert or update of image_url on public.garage
  for each row execute function public.apex_garage_image_guard();

-- L5 (part 1, additive) ----------------------------------------------------------------------------------------------
drop policy if exists "apex_own_media_select" on storage.objects;
create policy "apex_own_media_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'social-media' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
