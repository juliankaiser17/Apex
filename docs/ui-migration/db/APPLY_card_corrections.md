# Apply: "Wrong car?" card corrections + card reward lock (2026-11-28, DECISIONS D48)

Files:
- `migrations/2026-11-28_card_corrections.sql` (the change; one transaction);
- `migrations/2026-11-28_card_corrections_rollback.sql` (the undo).

Tested offline: `node scripts/ui-migration/test-card-corrections-sql.mjs` (81/81, real `record_car_scan`, location and XP-compat triggers; apply → rollback → apply).

## What it changes on the live database
- **New tables:**
  - `card_identity`: the user's chosen name per card; readable exactly where the card is;
  - `scan_corrections`: the log, owner and admins only, no location, deleted after 12 months.
- **New functions:**
  - `apex_card_correction`, the only writer, service role only;
  - the purge helpers;
  - `apex_is_profane`;
  - `apex_is_adult` (returns false for everyone until the age work).
- **New private bucket** `correction-photos`, and a daily purge job at 03:17 UTC.
- **Card reward lock** (new trigger on `garage`): the app can no longer change a card's make, model, rarity or XP after it exists. Server functions and the service role still can. Nothing else about saving a card changes.

## Before applying (checklist)
1. **Export the garage table first.** Supabase dashboard → Table Editor → `garage` → "Export to CSV". Keep the file.
2. **Confirm the moderation migration is live.** Run this in the SQL editor; it must return `true | true`:
   ```sql
   select to_regprocedure('public.apex_is_admin()') is not null as admin_fn,
          to_regclass('public.apex_admins') is not null as admins_table;
   ```
   If either is `false`, apply `2026-11-27_moderation.sql` first. This migration refuses to run without it, and changes nothing.
3. **Check pg_cron is installed** (optional; without it the purge runs from the endpoint only):
   ```sql
   select extname from pg_extension where extname = 'pg_cron';
   ```

## Apply
4. Paste the whole of `2026-11-28_card_corrections.sql` into the SQL editor and run it. Expected: "Success. No rows returned".
5. Check:
   ```sql
   select to_regclass('public.card_identity') ci, to_regclass('public.scan_corrections') sc,
          (select count(*) from pg_trigger where tgname = 'aa_apex_garage_reward_lock') lock_trigger,
          (select public from storage.buckets where id = 'correction-photos') bucket_public;
   ```
   Expected: both tables named, `lock_trigger = 1`, `bucket_public = false`.

## Turn it on
6. In Vercel → Settings → Environment Variables, add `CARD_CORRECTIONS` = `on` (Production), then redeploy (push the branch as usual).
7. The app shows "Wrong car?" only in a build made with `VITE_CARD_CORRECTIONS=on` (the next AAB). With the app on and the server off, the sheet says "Not available right now".

## 3 smoke checks on your phone (after steps 4–7)
1. **Scan and mint:** scan a car and press Add to Garage. Expected: exactly as before (name, rarity, XP), and the card appears in the garage. This proves the lock doesn't block minting.
2. **Correction:** open that card in the garage → "Wrong car?" → search and pick a car. Expected:
   - the card shows your pick with the "Owner-identified" tag and "Est." stats (or "Specs unavailable" for "Other");
   - your XP, coins and the card's rarity are unchanged;
   - in the SQL editor, `select ai_make, ai_model, user_make, user_model from scan_corrections order by created_at desc limit 1;` shows both identities.
3. **Revert:** "Wrong car?" → "Use the AI's answer". Expected:
   - the AI's name is back and the tag is gone;
   - `select count(*) from card_identity;` is one less;
   - a `revert` row is in `scan_corrections`.

## Undo
Run `2026-11-28_card_corrections_rollback.sql`.
- It removes the correction tables (all corrections), the functions, the lock and the purge job.
- Cards keep their AI identity.
- The bucket and any files in it are kept: Storage files can only be removed from the dashboard or the API.
- Set `CARD_CORRECTIONS` to `off` first, so the app shows "Not available right now" instead of errors.
