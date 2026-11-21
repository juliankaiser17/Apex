-- Apex: data-leak fixes from the A4 audit (SECURITY_AUDIT.md L2, L5, L8). DECISIONS D25.
-- NOT APPLIED by the app or by Claude. Apply by hand: docs/ui-migration/db/APPLY_security_fixes.md.
-- Undo: 2026-11-21_security_fixes_rollback.sql.
--
--   L0  garage.image_url: camera metadata (EXIF, which can hold the exact GPS position) is removed from every card
--       photo written from now on. Existing cards: optional file 2026-11-21_security_fixes_legacy_exif.sql.
--       The parser is callable by nobody but the trigger, and a photo over 6 MB of text is refused (review fix 3).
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
-- Card photos are stored inside garage.image_url as a data URL (the whole JPEG, about 1 MB), readable by everyone.
-- Some carry their camera metadata (EXIF), which can include the exact GPS position of the photo. This removes the
-- metadata segments from every JPEG data URL written to garage: APP1 (EXIF / XMP), APP3-APP13 (incl. Photoshop /
-- IPTC) and comments. The picture data (and APP0 JFIF, APP2 colour profile, APP14 Adobe colour) is kept byte for
-- byte. Anything that is not a well-formed JPEG data URL is left unchanged.
create or replace function public.apex_strip_jpeg_metadata(p bytea)
returns bytea
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n      integer := length(p);
  i      integer := 2;          -- 0-based offset of the next marker
  m      integer;
  seglen integer;
  outp   bytea := '\xffd8'::bytea;
begin
  if p is null or n < 4 or get_byte(p, 0) <> 255 or get_byte(p, 1) <> 216 then
    return p;
  end if;
  while i + 1 < n loop
    if get_byte(p, i) <> 255 then
      return p;                 -- not where a marker should be: leave the file as it was
    end if;
    m := get_byte(p, i + 1);
    if m = 255 then             -- fill byte
      i := i + 1;
      continue;
    end if;
    if m = 218 or m = 217 then  -- SOS (picture data follows) or EOI: copy the rest unchanged
      return outp || substring(p from i + 1);
    end if;
    if m = 1 or m between 208 and 215 then
      outp := outp || substring(p from i + 1 for 2);
      i := i + 2;
      continue;
    end if;
    if i + 3 >= n then
      return p;
    end if;
    seglen := get_byte(p, i + 2) * 256 + get_byte(p, i + 3);
    if seglen < 2 or i + 2 + seglen > n then
      return p;
    end if;
    if not (m = 225 or m between 227 and 237 or m = 254) then
      outp := outp || substring(p from i + 1 for seglen + 2);
    end if;
    i := i + 2 + seglen;
  end loop;
  return p;
end;
$$;

-- Nobody but this file's triggers may run the parser (it is CPU work; review fix 3, DECISIONS D26).
revoke all on function public.apex_strip_jpeg_metadata(bytea) from public, anon, authenticated;

-- security definer: the trigger runs as the writing user, who may no longer call the parser directly.
create or replace function public.apex_garage_image_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix text := 'data:image/jpeg;base64,';
  v_raw    bytea;
  v_clean  bytea;
begin
  -- A card photo is about 1 MB of text; /api/analyze accepts at most 4.5 MB. Anything far above is refused
  -- (PostgREST answers HTTP 413), so one write can neither fill the database nor keep the parser busy.
  if NEW.image_url is not null and length(NEW.image_url) > 6 * 1024 * 1024 then
    raise exception using errcode = 'PT413', message = 'photo_too_large',
      detail = 'This photo is too large to save. Try a smaller photo.';
  end if;
  if NEW.image_url is null or left(NEW.image_url, length(v_prefix)) <> v_prefix then
    return NEW;
  end if;
  begin
    v_raw := decode(substr(NEW.image_url, length(v_prefix) + 1), 'base64');
  exception when others then
    return NEW;                 -- not valid base64: leave it
  end;
  v_clean := public.apex_strip_jpeg_metadata(v_raw);
  if v_clean is distinct from v_raw then
    NEW.image_url := v_prefix || translate(encode(v_clean, 'base64'), E'\n', '');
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
