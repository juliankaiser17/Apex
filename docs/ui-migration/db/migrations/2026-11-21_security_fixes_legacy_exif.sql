-- Apex: OPTIONAL (owner decision, SECURITY_AUDIT L0). Removes camera metadata (EXIF / XMP / IPTC / comments) from the
-- card photos ALREADY stored in garage.image_url. Needs 2026-11-21_security_fixes.sql first (its trigger does the
-- work). Changes stored photos: the picture stays byte for byte, only the metadata goes. Not reversible from the
-- database (there is no copy of the metadata), so there is no rollback file. On 2026-11-21: 13 cards, 2 with a
-- metadata block, 1 of them with a GPS tag (counts only; no photo was opened).
begin;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'aa_apex_garage_image_guard') then
    raise exception 'Apply 2026-11-21_security_fixes.sql first (image guard trigger missing). Nothing changed.';
  end if;
end;
$$;

-- Writing the same value through the trigger strips it. The location trigger leaves coordinates as they are
-- (an existing spot's point is never changed by an update).
update public.garage set image_url = image_url where image_url like 'data:image/jpeg;base64,%';

commit;

-- Check afterwards (read-only, counts only): with_exif must be 0.
-- select count(*) filter (where position('RXhpZg' in substr(image_url, 24, 64)) > 0
--                           or position('V4aWYA' in substr(image_url, 24, 64)) > 0
--                           or position('FeGlmA' in substr(image_url, 24, 64)) > 0) as with_exif
--   from public.garage;
