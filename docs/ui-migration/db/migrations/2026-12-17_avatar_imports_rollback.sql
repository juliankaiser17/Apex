-- Rollback of 2026-12-17_avatar_imports.sql. Photos already imported stay on the profiles (they are ordinary
-- social-media files the user owns); only the once-per-user record goes, so a later import would run once more for
-- users without a photo.
drop table if exists public.apex_avatar_imports;
