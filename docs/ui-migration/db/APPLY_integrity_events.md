# Apply guide: Play Integrity monitor counts (2026-12-14, Part 0b, D57). The owner applies; Claude never does.

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-14_integrity_events.sql` | `integrity_events`: one row per user, day and outcome, with a count (90 days). `integrity_record_event(...)` can be called by the server only. | Yes: `…_rollback.sql`. |

**What it does:**
- Monitor mode never blocks or changes a scan. It only records how each scan's Play Integrity check came out.
- Nothing is written until the server runs with `INTEGRITY_MODE=monitor`.
- No app user can read or write the table.

Tested offline: `node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/ui-migration/test-integrity-monitor.ts`.

## Before turning it on (owner)
1. In Play Console, open App integrity and link a Google Cloud project. Then enable the Play Integrity API in that
   project.
2. Cloud project number: **`911926116096`** (owner, 2026-12-14; the project that also holds the Google sign-in
   client. `487589193595` was linked by mistake first; make sure Play Console now links `911926116096`). It is built
   into the plugin
   (`DEFAULT_CLOUD_PROJECT_NUMBER` in `native/play-integrity/.../PlayIntegrityPlugin.java`), so `capacitor.config.ts`
   needs no edit.
   - To override it, add a `PlayIntegrity: { cloudProjectNumber: '…' }` entry **inside** the existing `plugins: { … }`
     object, next to `GoogleSignIn`. `'0'` turns the plugin off.
3. Create a service account **in project 911926116096** and give it a JSON key. Then set these in Vercel:
   - `PLAY_INTEGRITY_SA_JSON` to the whole JSON. Never put it in the repo or the logs.
   - `INTEGRITY_MODE=monitor`.

Until then the server does nothing with the tokens: with no service account, it counts `no_credentials`. The app
sends a token once the plugin is installed (`npm install ./native/play-integrity`, then the Android sync).

## Weekly look (read-only)
```sql
select day, tier, reason, sum(n) as scans, count(distinct user_id) as users
from public.integrity_events
where day > current_date - 7
group by 1, 2, 3
order by 1 desc, 4 desc;
```

| Result | Meaning |
|---|---|
| `TIER_1_CERTIFIED` / `verified` | a normal phone |
| `TIER_3_VIRTUAL` | an emulator |
| `TIER_4_TAMPERED` | a modified app (`app_unrecognized`), a token reused for another photo (`hash_mismatch`), or a device failing every check (`device_failed`) |
| `UNVERIFIED` / `no_token` | a build-33+ phone sent no token. The plugin wasn't ready yet, or Play services are missing |
