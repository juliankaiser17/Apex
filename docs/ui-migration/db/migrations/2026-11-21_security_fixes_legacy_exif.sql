-- Apex: OPTIONAL (owner decision, SECURITY_AUDIT L0; review fix 5, DECISIONS D26). Cleans the card photos ALREADY
-- stored in garage.image_url: camera metadata (EXIF / XMP / IPTC / comments, data after the image) is removed from
-- JPEG, PNG and WebP photos; the picture itself stays byte for byte. A stored photo the server cannot clean (another
-- format, a broken file) is REMOVED from the server (image_url becomes ''); the phone that took it keeps its copy.
-- Needs 2026-11-21_security_fixes.sql first (its trigger does the work). Not reversible from the database (no copy
-- of the metadata or of a removed photo is kept), so there is no rollback file.
--
-- Before (read-only, recommended): see what it would change.
--   select * from public.apex_photo_metadata_report();
--   'metadata' = will be cleaned, 'cannot_clean' = will be removed, 'clean' / 'link' / 'empty' = untouched.
-- On 2026-11-21 (A4 audit, counts only): 13 cards, 2 with a metadata block at the start, 1 of them with a GPS tag.
begin;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'aa_apex_garage_image_guard') then
    raise exception 'Apply 2026-11-21_security_fixes.sql first (image guard trigger missing). Nothing changed.';
  end if;
end;
$$;

-- Writing the same value through the trigger cleans it. The location trigger leaves coordinates as they are
-- (an existing spot's point is never changed by an update).
update public.garage set image_url = image_url where image_url ilike 'data:%';

commit;

-- Check afterwards (read-only): no 'metadata' and no 'cannot_clean' row may be left.
-- select * from public.apex_photo_metadata_report();
