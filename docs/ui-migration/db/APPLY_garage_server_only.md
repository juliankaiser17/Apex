# Apply guide: only the scan creates cards (2026-12-28)

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-28_garage_server_only.sql` | The app can no longer add a card to `garage` itself (only update a card `record_car_scan` made). On its own cards it may change display columns only; horsepower, top speed, body style and confidence can be filled once, not changed; it can no longer clear a moderation hide. | yes: `…_rollback.sql` puts back the old insert policy and the exact 2026-12-13 reward lock. Cards already saved stay. |

One transaction; checks the live reward lock (md5) and the policies first and stops with "nothing changed" if anything is
unexpected. Can be applied twice.

Tested offline on a local Postgres 16, no network: `PGHOST=… PGPORT=… PGUSER=postgres node
scripts/ui-migration/test-garage-server-only-sql.mjs` (31 checks: today's hole, the app's normal post-scan upsert still
works, new ids refused, fill-once, moderation, other users' cards, delete, a hand-edited lock stops it, rollback, re-apply).

## Order and timing
Any time, before or after the app release (window 13). The installed app keeps working: its normal save after a scan is
an upsert on the scan's own card id, which is still allowed. Only its backup write of a card the server never recorded is
refused; the app already shows such a card as not synced.

## Before (read-only)
```sql
select policyname, cmd from pg_policies where tablename = 'garage' order by cmd;
select count(*) from public.garage g where g.scanned_at >= now() - interval '7 days'
   and not exists (select 1 from public.scan_receipts r where r.card_id = g.id);   -- 2 on 2026-12-28
```

## After (read-only)
```sql
select policyname from pg_policies where tablename = 'garage' and cmd = 'INSERT';  -- "Users can only save over their own cards."
-- next day: new cards without a receipt should stay at 0
select count(*) from public.garage g where g.scanned_at >= now() - interval '1 day'
   and not exists (select 1 from public.scan_receipts r where r.card_id = g.id);
```
