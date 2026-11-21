# Apex data-leak audit (A4) — report first, fixes proposed for the owner's OK

Written 2026-11-21. **Read-only:** the repo, plus catalog queries on the live project (`nxrtnexhyieiszgglhbn`) through
the Supabase connector: RLS flags, grants, policies, triggers, functions, foreign keys, buckets and a few counts. No
user row, email, position or message was read (DECISIONS D24); for L0, counts over the photo column only (no photo
was opened or decoded beyond its first bytes). Nothing was changed. Fix migration (not applied):
`db/migrations/2026-11-21_security_fixes.sql` (+ rollback, optional `…_storage_list.sql`, `…_legacy_exif.sql`),
guide `db/APPLY_security_fixes.md`, offline test `scripts/ui-migration/test-security-fixes-sql.mjs` (40/40).

Severity: **CRITICAL** = breaks a promise to users or the law today; **HIGH** = another user's private data, or cheating
that pays out, reachable with the public app key; **MEDIUM** = limited exposure or needs a guess; **LOW** = hygiene.

## Summary (most severe first)
| # | Sev | Finding | Fix |
|---|---|---|---|
| L0 | CRITICAL | **Every card stores its full scan photo in `garage.image_url`** (a ~1 MB base64 data URL; 13 of 13 cards), readable by anyone. **2 of 13 carry camera metadata (EXIF), 1 with a GPS tag**: an exact position can sit inside a public photo, past the A2 blur. Also a cost problem: every Feed read of `garage(*)` downloads ~1 MB per card | migration: strip metadata from every JPEG written to `garage` (written + tested); optional file for the 13 stored cards (changes stored photos: your OK); real fix (photo to storage as a ≤300 KB file) needs the protected store |
| L1 | CRITICAL | Account deletion: the server endpoint reports "permanently removed" even when it removed nothing; uploaded photos and videos are never deleted; 13 sign-in accounts with an email have no profile | endpoint fix + file deletion (needs your OK: deletion); check the 13 in the Auth dashboard |
| L2 | HIGH | A friend request's **sender can accept it themselves** → becomes a "friend" → reads friends-only posts and comments on them | migration (1 restrictive policy) |
| L3 | HIGH | Profile stats, coins and the scan counter are **writable by their owner** (xp 999,999, top of every leaderboard; reset the daily scan cap) | A3 migration (profile guard), already written |
| L4 | HIGH | **Photos of a screen or a Google Image earn a card** (and XP); any card with any rarity can be written straight into `garage` | proposal (server-signed scan result); protected scanner + store: your call |
| L5 | HIGH | The `social-media` bucket is **public and listable**: anyone can list every user's folder, including files of friends-only and deleted posts | migration (drop the public list policy, keep public URLs); needs your OK (changes what the old app can do: nothing in the app lists) |
| L6 | MEDIUM | `profiles` columns readable by everyone, including `last_login_at`, `last_scan_at`, `coins`, `daily_scans_count`, `latitude`/`longitude` (all 0 today), `default_privacy_level` | migration: column-level read grants |
| L7 | MEDIUM | Each card's `city` / `country` and `scanned_at` are public at once (the 5-minute delay covers coordinates only) | proposal: delay the city with the point, or show it only after the delay |
| L8 | MEDIUM | `is_conversation_member(conv, user)` is callable by anyone (even signed out): tests whether a user is in a chat | migration: revoke from anon / authenticated (RLS policies still use it) |
| L9 | MEDIUM | DMs: anyone can open a chat with anyone; blocks are not enforced on messages | A5 proposal (minors) + migration option |
| L10 | LOW | Server logs: `/api/analyze` logs the client IP and user agent on every request and the user id when capped | window 2 (protected) |
| L11 | LOW | `.gitignore` ignores `.env` and `*.local` but not `.env.production` / `.env.development` | done in this commit (`.env*`, `!.env.example`) |
| L12 | LOW | Moderation: reports can be written, but nobody can read them in the app (S-4) | product gap, unchanged |

## 1. RLS on every table (live, 2026-11-21)
All 21 tables in `public` have RLS **on** (and an event trigger switches it on for new tables). Supabase's default
grants give `anon` and `authenticated` table rights on every table, so the policies below are the only fence.

| Table | Who can read | Who can write | Private data exposed? |
|---|---|---|---|
| `profiles` | **everyone, all columns** | own row (insert / update / delete), **no column limit** | L3, L6 |
| `garage` | everyone (coordinates = the tiered public point since A2) | own rows, **any column incl. rarity / xp** | L4, L7 |
| `spot_locations`, `post_locations` | owner only | nobody (trigger / functions) | no |
| `posts` | everyone, but `visibility = 'friends'` only for friends (restrictive) | own | via L2 |
| `post_media` | whoever can read the post | post author | via L2 |
| `post_comments` | everyone | own; "who can comment" restrictive | via L2 |
| `follows` | everyone (public social graph) | own | by design |
| `friend_requests` | sender and receiver | insert own (pending); **update by sender or receiver, any status**; delete either | **L2** |
| `conversations`, `conversation_members`, `messages` | members only (`is_conversation_member`) | messages: members as themselves; rest through `get_or_create_direct_conversation` | L8, L9 |
| `user_blocks` | own | own | no |
| `reports` | nobody | own (insert) | no (L12) |
| `economy_ledger`, `reward_claims`, `scan_receipts`, `sighting_contributions` | own | nobody (functions) | no. `sighting_contributions` (geohash + time) is owner-only: OQ-20 (f) answered, no leak. `scan_receipts.client_ip`: owner-only, 0 rows today |
| `vehicle_local_rarity_aggregates` | everyone | nobody | LOW: an area with 1 contributor shows that someone scanned that model there (area names are coarse) |
| `apex_legacy_hidden_log`, `apex_legacy_reblur_log` | nobody (no grants) | nobody | no (they hold the pre-reblur points; owner-only by grants) |

Purchase / referral data: no tables yet (Part C adds them owner-read-only).

## 2. Storage
One bucket, `social-media`: **public** (anyone with a file URL can read it), 50 MB limit, images and videos only.
| Action | Who |
|---|---|
| Read a file by URL | anyone (public bucket) |
| **List files** | **anyone**: the SELECT policy "Public media is readable by everyone" (`bucket_id = 'social-media'`) is what the list API uses (L5) |
| Upload | signed-in users, only into their own `<user id>/` folder (+ A3 daily limits) |
| Overwrite / delete | own folder only |
Fix (L5): drop the listing policy. Public URLs keep working (a public bucket serves files without any SELECT policy);
the app never lists the bucket (checked: `composerData.ts`, `MediaPostComposerModal.tsx` only upload / remove / get URLs).
Friends-only posts still have guessable-never-but-public URLs (random names): a full fix needs a private bucket with
signed URLs (bigger change, listed for later).

## 3. Secrets
- **Repo, all tracked files:** no service-role key, AI key, webhook secret, private key or store key (searched by
  pattern, including the base64 of `service_role` inside a JWT). The only key in code is the public anon key (meant to
  be public; RLS protects the data).
- **`.env` / `.env.local`:** exist, ignored, never committed (`git log --all` on them is empty). L11 for other names.
- **Android web copy (`android/app/src/main/assets`):** no service-role or AI key (same search).
- **Client bundle (`dist/`):** see the line written after the build (section 3a).
- **Git history:** see section 3a.

## 4. Public endpoints
| Endpoint | Data | Location / email | Unknown ids |
|---|---|---|---|
| `api/p/[id].js` | caption, @handle, tagged car, image from own storage | none (tested: none read, none shown) | calm 404 page; malformed ids never reach the database; per-IP limit (A3) |
| `api/missions/claim` | own mission rewards (signed in) | none | 401 without a session |
| `api/account/delete` | — | — | L1 |
| `api/analyze`, `api/scans/*`, `api/admin/*` | protected; not changed | analyze logs IP / user agent (L10) | — |
| Planned profile link (OQ-18) | must follow `api/p`'s rules; must not select `last_login_at` etc. (L6) | — | — |

## 5. Account deletion (L1)
What happens today when a user taps Delete account (store `deleteAccount`, then `api/account/delete`):
1. The endpoint (service role) deletes the `profiles` row **without checking the result**. `garage.user_id` and
   `posts.user_id` reference `profiles` with no cascade, so for anyone with a card or a post the delete fails. Then
   `auth.admin.deleteUser` fails too (`profiles.id` references `auth.users`), is only logged, and the endpoint answers
   **200 "Account and associated data have been permanently removed."**
2. The store then calls `delete_user_account()` (security definer, owned by `postgres`, which can delete from
   `auth.users`): it deletes reward claims, ledger, receipts, comments, follows, friend requests, own messages,
   memberships, blocks, own reports, posts (→ post media, post locations), garage (→ spot locations), the profile and
   the sign-in account. Its result is **not checked** either; the app signs out and says done.
3. **Never deleted:** the user's files in `social-media/<user id>/` (their public URLs keep working after deletion);
   `sighting_contributions` and the local-rarity aggregates they fed (rows cascade with the profile, aggregates stay as
   anonymous counts: acceptable as anonymised); RevenueCat customer and referral rows (Part C: anonymise, keep the
   payout ledger).
4. **13 sign-in accounts with an email have no profile** (live count; the sign-up trigger creates a profile for every
   new account). These may be deleted accounts whose sign-in record (email) stayed. Please look at them in
   Supabase → Authentication → Users (I did not read emails).
**Proposed fix (needs your OK: it deletes data on the user's request):** the endpoint calls `delete_user_account()`
first with the user's session and checks its result; then (service role) removes every file under
`social-media/<user id>/` and checks that `auth.users` no longer has the id; answers 200 only if all of that worked,
otherwise 500 and the app shows "Could not delete your account. Try again or contact support." (store protected:
the store ignores the answer today, so the new Settings screen would read the endpoint's answer itself). Plus an
additive migration making `delete_user_account()` also clear `post_media`/`post_locations` explicitly (already
cascaded) and, in Part C, anonymise referral rows.

## 6. Logs (L10)
`/api/analyze` (protected): every request logs the client IP (`analyze_request_received`) and the user agent (CORS
line); a capped user is logged with their user id (removed by window 2). Other functions log errors only, no keys or
personal data. The app's own `console.*` lines: no coordinates, payloads or tokens (searched in window 1 and again).

## 7. Anti-cheat (L4) — HIGH
- **Photo of a screen / a Google Image:** the scan path has no screen or stock-photo check. `authenticityPipeline.ts`
  (EXIF "software" field) and `qualityGate.ts` (file-name keywords like "screenshot") are not called by the scanner;
  a camera photo of a monitor has normal camera EXIF anyway. The AI prompt does not ask whether the car is on a
  screen. So it earns a card and the scan XP (today phone XP; server XP once B-5 is applied).
- **No scan needed at all:** `garage` accepts any row the user writes (make, model, rarity, xp_earned), and the
  public profile / Rank show those cards. Once B-5 is applied, `record_car_scan` is also callable directly with any
  make and model (server rarity from the name), so XP could be minted without a photo.
- **Proposed fix (protected scanner, AI engine and store; your decision, not built):**
  (a) `/api/analyze` signs its identification (HMAC with a server secret: user id, make, model, rarity, image hash,
  time) and returns the token; `record_car_scan` (and only it) creates cards, verifying the token; direct `garage`
  inserts / rarity updates from the app are refused by a trigger once the app uses the RPC.
  (b) Add "is this a photo of a screen, print or digital image?" to the AI's JSON answer and refuse to mint when yes
  (scanner accuracy work; needs the scanner suite and your OK).
  (c) Play Integrity (`verifyIntegrity`) is built but not required by `/api/analyze`; requiring it blocks emulators
  and scripts.

## 3a. Build and history checks (2026-11-21, after the gate's build)
- **`dist/` (the web bundle that becomes the app):** no service-role key, no `SUPABASE_SERVICE_ROLE` / `GEMINI_API_KEY`
  name, no Google API key, webhook or live store secret (pattern search).
- **Git history (66 commits, all branches):** `git log --all -G <patterns>` finds no commit that ever added or
  removed any of those patterns.

## 9. Second review of A3 / A4 (2026-11-21) and where each fix lands (DECISIONS D26)
Section 4 above skipped `api/scans/*` as "protected; not changed"; the review read them. Commit = the fix's own commit.
| # | Sev | Finding | Fix |
|---|---|---|---|
| R1 | CRITICAL | `/api/scans/ingest` sends anyone's image to the AI: no sign-in, no limit, no budget; outside every A3 guard and the `GLOBAL_DAILY_SCAN_BUDGET=0` switch | fix 1: retired (410) in window 2 |
| R2 | HIGH | No token = guest: past the daily cap at 300 / IP / day; guests and users share one global budget (two IPs drain it) | fix 2 |
| R3 | HIGH | `apex_strip_jpeg_metadata` callable by anyone and quadratic (database CPU); `garage` writes unlimited | fix 3 (+ linear rewrite in fix 5) |
| R4 | HIGH | Live "Enthusiast" purchase and coin packs are mocks: free premium / coins, fake prices | fix 4 |
| R5 | MEDIUM | L0 cleaner keeps metadata after the first SOS (appended images), skips other prefixes, fails open; its check reads 48 bytes | fix 5 |
| R6 | MEDIUM | Upload limits count files, detect videos by name, not atomic | fix 6 |
| R7 | MEDIUM | Profile guard: INSERT is a denylist; delete + re-insert resets the scan counter | fix 7 |
| R8 | MEDIUM | A3 writes a per-scan counter to world-readable `profiles`; Pro expiry would be public there; `avatar_url` free-form (viewers' IPs) | fix 8 |
| R9 | MEDIUM | `/api/missions/claim` fallback: check, award, then record (race, stacked rewards) | fix 9 |
| R10 | MEDIUM | Reads unlimited (egress) | fix 10 |
| R11 | LOW | Per-IP limits trust the first `X-Forwarded-For` entry | fix 11 |

## 8. Card photos inside the database (L0)
- Measured (counts only, no photo opened): 13 cards, all with a `data:image/jpeg;base64,…` photo in `image_url`
  (average 974 kB of text each); 2 start with an EXIF block; in 1 of those the EXIF has a GPS directory tag.
- `garage` is readable by everyone, so anyone with the public app key can download the photo and read its metadata.
  The A2 location rules (0.8–2.5 km, 5 minutes, Hidden) do not apply to what is inside the photo.
- Where the metadata comes from is the protected scanner path (a photo picked or captured keeps its EXIF); the
  composer's posts are re-encoded and clean (D21).
- **Fix now (migration, written and tested offline 40/40):** a trigger strips EXIF / XMP / IPTC / comments from every
  JPEG data URL written to `garage` (picture bytes kept exactly), plus an optional one-off file for the stored cards.
- **Fix later (protected store + scanner):** upload the card photo to storage as a small re-encoded file and keep only
  its URL in `garage`, as the composer does. This also removes the ~1 MB per card from every Feed read (egress bill,
  COSTS.md) and from the database size.
