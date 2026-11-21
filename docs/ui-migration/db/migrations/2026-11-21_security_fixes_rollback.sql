-- Apex: undo 2026-11-21_security_fixes.sql. Restores is_conversation_member exactly as it was live on 2026-11-21.
-- Run 2026-11-21_security_fixes_storage_list_rollback.sql first if you applied the optional storage file.
begin;

drop trigger if exists aa_apex_garage_image_guard on public.garage;
drop function if exists public.apex_garage_image_guard();
drop function if exists public.apex_photo_metadata_report();
drop function if exists public.apex_photo_verdict(text);
drop function if exists public.apex_clean_image_data_url(text);
drop function if exists public.apex_strip_webp_metadata(bytea);
drop function if exists public.apex_strip_png_metadata(bytea);
drop function if exists public.apex_strip_jpeg_metadata(bytea);
drop trigger if exists aa_apex_friend_request_guard on public.friend_requests;
drop function if exists public.apex_friend_request_guard();

create or replace function public.is_conversation_member(p_conv_id uuid, p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
set row_security to 'off'
as $function$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM conversation_members
    WHERE conversation_id = p_conv_id AND user_id = p_user_id
  );
END;
$function$;

drop policy if exists "apex_own_media_select" on storage.objects;

commit;
