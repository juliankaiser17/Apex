# Apply guide: close the remaining block gaps (Update 1, step 2 d)

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_block_gaps.sql` | RESTRICTIVE select policies: across a block the other's **profile**, **follow rows**, **friend requests** and the **conversation** (list + members) are hidden, both ways; trigger `apex_block_cleanup` ends follows / friend requests for every new block (also direct inserts into `user_blocks`); one-time cleanup for existing blocks | `2026-11-27_moderation.sql` (live) |
| `migrations/2026-12-06_block_gaps_rollback.sql` | undo (removed follows between blocked pairs are not restored) | — |

Already covered by `2026-11-27_moderation.sql`: posts, comments, cards and messages hidden both ways; no new message,
comment, friend request or follow across a block. Reports stay admin-only; 11 reason codes unchanged, and the app's
report sheet shows those 11 directly (owner, 2026-12-06: no mapping; list in `src/features/moderation/moderationData.ts`).

**When to apply:** whenever you approve it (owner, 2026-12-06). Only `scan_tiers` waits for the Update 1 app release.

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Blocks"). Without this file
7 of those checks fail (mutation run, 2026-12-06).

## Steps (owner)
1. Before (read-only, how many rows the one-time cleanup removes):
   ```sql
   select (select count(*) from public.follows f join public.user_blocks b
             on (f.follower_id, f.following_id) in ((b.blocker_id, b.blocked_id), (b.blocked_id, b.blocker_id))) as follows_to_remove,
          (select count(*) from public.friend_requests r join public.user_blocks b
             on (r.sender_id, r.receiver_id) in ((b.blocker_id, b.blocked_id), (b.blocked_id, b.blocker_id))) as requests_to_remove;
   ```
2. SQL editor → paste the whole file → Run.
3. Check: `select polname from pg_policy where polname like 'apex_block_%' order by 1;` → 5 rows.

Note: anonymous readers are not affected (no one to be blocked from). Every profile read now also asks "blocked with
me?" (an index lookup on `user_blocks`' primary key).
