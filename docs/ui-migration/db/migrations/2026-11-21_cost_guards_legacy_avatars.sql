-- Apex: OPTIONAL (owner decision; review fix 8, DECISIONS D26). Profile photos ALREADY stored:
--   * a photo stored inside the profile (a data: URL, often the original file with its camera metadata, readable by
--     everyone) is cleaned with the photo cleaner of 2026-11-21_security_fixes.sql: the picture stays, the metadata
--     goes (removed if it cannot be cleaned);
--   * a link to any other server (the Unsplash default given at sign-up, the old DiceBear presets, Google pictures,
--     typed links) is removed: the app shows initials until the user uploads a photo;
--   * a file in our social-media bucket under the user's own folder is left as it is.
-- Needs 2026-11-21_cost_guards.sql and 2026-11-21_security_fixes.sql first. Not reversible from the database (no copy
-- of a removed link or of the metadata is kept), so there is no rollback file.
--
-- Before (read-only, counts only): what it would change.
--   select case when avatar_url is null or avatar_url = '' then 'empty'
--               when public.apex_avatar_allowed(avatar_url, id) then 'our_storage'
--               when avatar_url ilike 'data:%' then 'inside_profile'
--               else 'outside_link' end as kind, count(*)
--     from public.profiles group by 1 order by 1;
begin;

do $$
begin
  if to_regproc('public.apex_avatar_allowed') is null or to_regproc('public.apex_clean_image_data_url') is null then
    raise exception 'Apply 2026-11-21_cost_guards.sql and 2026-11-21_security_fixes.sql first. Nothing changed.';
  end if;
end;
$$;

-- The profile guard refuses data: photos and keeps unchanged values, so it is paused for these two updates only
-- (inside this transaction, which holds the table: nothing else writes profiles meanwhile).
alter table public.profiles disable trigger aa_apex_profile_guard;

update public.profiles
   set avatar_url = nullif(public.apex_clean_image_data_url(avatar_url), '')
 where avatar_url ilike 'data:%';

update public.profiles
   set avatar_url = null
 where avatar_url is not null and avatar_url <> '' and avatar_url not ilike 'data:%'
   and not public.apex_avatar_allowed(avatar_url, id);

alter table public.profiles enable trigger aa_apex_profile_guard;

commit;

-- Check afterwards (read-only): the query above must show no 'outside_link'.
