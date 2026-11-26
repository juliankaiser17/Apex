# Apex legal and policy risk program: log

> **DRAFT — FOR LAWYER REVIEW.** This is an engineering audit, not legal advice. Nothing here says Apex "is compliant".
> A rule marked UNVERIFIED has not yet been checked against an official source.

## §0 Change control
- Started 2026-11-26 from commit `2a03ee7` on `ui/replace-v1`. The brief asks for a `legal/risk-reduction` branch from
  `master`; the project rule (CLAUDE.md) is to work on `ui/replace-v1`, and the release is built from it. **Owner
  decision pending** (OQ below). Until then: audit and docs only, no code.
- Protected Scanner AI files (docs/ui-migration/PROTECTED_FILES.md) are not changed by this program without the
  guard-lift process. `/api/analyze` and `src/ai-engine/**` are protected, so the provider-routing task (§2.1) needs a
  guard window.
- No pushes, PRs, merges, releases, or Play Console / Supabase production changes (project rules 3–4). Migrations are
  written here and applied by the owner.

## External rules checked
| Rule | Source | Checked | Result |
|---|---|---|---|
| Gemini API: only Paid Services for users in the EEA, Switzerland or the UK | https://ai.google.dev/gemini-api/terms (redirects to aistudio.google.com/docs/terms), "Effective March 23, 2026" | 2026-11-26 | Confirmed |
| Gemini API: not in a service "directed towards or likely to be accessed by" under-18s; users of the API must be 18+ | same | 2026-11-26 | Confirmed |
| Gemini API: no personal information to Unpaid Services; unpaid content used to improve products, human review possible | same | 2026-11-26 | Confirmed |
| Every other rule cited in the brief (Play UGC and Child Safety policies, Apple 1.2, HK PDPO s.64, UK OSA dates and fines, DMCC dates, DPDP dates, OSM tile and Nominatim usage policies, CARTO limits, Unsplash licence) | — | — | UNVERIFIED |

## Audit (read-only, 2026-11-26): gap list
Status: **HAVE**, **PARTIAL** or **MISSING**. Evidence is a file path, the live database (read-only query) or the
published page.

### P0: highest exposure, cheap to fix (proposed order)
1. **Gemini free tier is live in the scanner. MISSING safeguard.**
   - `pipelineConfig.ts`: `geminiScanningEnabled = env.GEMINI_SCANNING_ENABLED !== 'false'`.
   - The fallback chain is `cloudflare → gemini → retrieval_only`, and the Stage C adjudicator also uses Gemini.
   - Markets are the UK and HK, and the app is likely used by under-18s, so every Gemini call can breach the terms above.
   - **Fix without code:** the owner sets `GEMINI_SCANNING_ENABLED=false` in Vercel (Production) and redeploys.
   - **Fix with code (guard window):** region and age routing in `/api/analyze`.
   - Note: `privacy.html` names Gemini as a provider.
2. **Reports go nowhere. MISSING, and the app's message is untrue.**
   - Every Report button (feed post, comment, public profile, DM) uses `ModerationModal`.
   - It saves the report only in the phone's `localStorage` (`apex_moderation_reports`), then shows "Our moderation team has received your report."
   - Live tables `reports` and `user_blocks` exist with 0 rows; nothing in `src/` or `api/` writes to them.
   - Block is phone-only (store `blockUser`): a blocked user can still DM, friend-request, and appears on other devices.
   - Play's UGC policy requires working report and block (UNVERIFIED citation).
   - Fix: write to `reports` / `user_blocks` with RLS, hide blocked users' content and DMs, and a minimal admin queue. Not protected; needs one migration.
3. **No age gate. MISSING.**
   - No DOB, age band or teen mode anywhere (code or `profiles` columns).
   - `terms.html` states an age rule, and the app has no mechanism behind it.
   - Draft `AGE_DECISION.md` (owner chooses A: 18+ or B: 13+ with Teen mode).
4. **Third-party photos. PARTIAL.**
   - `public/spot_ferrari458.jpg`, `spot_porsche996.jpg`, `spot_porsche997.jpg` are used by `src/components/dev/StoreScreenshotFixtures.tsx`, so they may appear in the **Play store screenshots**.
   - Source and licence unknown, and they may show badges or plates.
   - 32 `images.unsplash.com` URLs in `src/` (incl. the protected store's default avatar).
   - Needs `ASSET_LICENCES.md`; replace anything without a clear licence.
5. **Map tiles and geocoding. PARTIAL.**
   - `MapScreen.tsx` and `HuntScreen.tsx` load tiles straight from `tile.openstreetmap.org` (attribution present).
   - `utils/geolocation.ts` calls `nominatim.openstreetmap.org`.
   - The OSM usage policies are believed to forbid heavy app use (UNVERIFIED).
   - Needs a tile provider choice (owner: cost) before growth.

### P0: larger builds
6. **Plate and face blur. MISSING.**
   - Bucket `social-media` is **public=true** (live).
   - Published photos are the originals: no blur, readable by anyone with the URL.
   - Plate text is not OCR'd anywhere (good).
7. **Location. PARTIAL.**
   - The post composer offers only `approx_delayed_5` or `private_hidden` (default approx, good).
   - Friends' map spots use the same approximate, delayed point (D36).
   - Not yet checked:
     - the scan-time default (`profiles.default_privacy_level`);
     - whether "delayed" is enforced on the server;
     - Hunt target precision.
8. **Physical safety. MISSING.** No speed lock, no safety interstitial, no "public road" confirmation for Hunts, no exclusion zones.
9. **Terms acceptance before posting, commenting or DMs. MISSING.** No versioned record.
10. **Public `community-guidelines` and `child-safety` pages. MISSING.** `public/` has privacy, terms and account-deletion only. Play's Child Safety Standards need a published page and contact (UNVERIFIED citation).
11. **Media metadata. PARTIAL.**
    - Photos are re-encoded through a canvas before upload, which strips EXIF.
    - Scans are downscaled.
    - **Videos are uploaded as recorded**: phone MP4s can carry GPS (UNVERIFIED for our capture path).

### P1
12. **Accuracy labels. PARTIAL.**
    - `Card3DDetail` says "Est. Market Value Range".
    - `RelicCard` says "Market Value" with no estimate label.
    - No "AI can be wrong" line on the result screen (to check).
    - No per-spec source flag.
13. **Brands. MISSING.**
    - No "not affiliated with any manufacturer" line in the app, terms or privacy policy.
    - No manufacturer logo files found in `public/` or `src/assets` by name; the card art audit is still to do.
14. **OSS and font licences. MISSING.** No in-app screen and no `OSS_LICENCES.md`. Font OFL files are already an owner to-do (D-P1-3).
15. **Monetization. HAVE (mostly).**
    - The paywall shows store prices, "Renews automatically. Cancel anytime in Google Play.", and Restore purchases.
    - Coins are not sold; no paid random items.
    - Still to do:
      - the ToS line "coins/XP have no cash value";
      - a direct link to the Play subscriptions page;
      - UK renewal reminders (DMCC, UNVERIFIED dates).
16. **Rights. HAVE / PARTIAL.**
    - Delete account: HAVE (L1, `api/account/delete.js`: files, rows, verify).
    - Web deletion page: HAVE (`account-deletion.html`, mail request).
    - Download my data: MISSING.
17. **Privacy pack.** Not started: DATA_MAP, sub-processors, DPIA, breach playbook, retention jobs, Data Safety answers.
18. **OSA pack, creator agreement, terms and guidelines rewrite, OWNER_ACTIONS, RISK_REGISTER.** Not started.
19. **Security hygiene. PARTIAL.**
    - Every public table has RLS (live check: none without).
    - DMs participant-only (D40).
    - No rate limits on report, DM or friend-request.

## Open questions for the owner
- **OQ-L1 Branch:** `ui/replace-v1` (project rule, release branch) or a new `legal/risk-reduction` from `main`?
- **OQ-L2:** set `GEMINI_SCANNING_ENABLED=false` in Vercel now? This costs scan quality when Cloudflare is busy.
- **OQ-L3:** age policy A (18+) or B (13+ Teen mode). Needed before the age gate is built.
- **OQ-L4:** map tile provider and budget.
- **OQ-L5:** source and licence of the three `spot_*.jpg` photos, and which images are in the live store screenshots.

## Sprint (owner brief, 2026-11-26): change record
Plan approved 2026-11-26 (Part A: A1–A8 legal sprint, Part B: clef-flash design). Owner choices: hide simulated
Hunts until real; manual blur + required confirmation for redaction. Status words: **DONE** = works end to end
with evidence; **CODE DONE, OWNER STEP PENDING**; **OPEN**.

### A1 Gemini off in production: CODE DONE, OWNER STEP PENDING
Where Gemini can be reached (read-only trace of the protected scanner):
- v1 router fallback: only when `GEMINI_API_KEY` is set (`providerRouter.ts`).
- v2 Stage C chain `[cloudflare, gemini, retrieval_only]`: Gemini is skipped when the key is missing
  (`executeLiveGemini` → `isAvailable()` false). Note: `GEMINI_SCANNING_ENABLED=false` would switch off **all** of
  Stage C, Cloudflare included: do not use it as the switch.
- vlm-first engine: calls Gemini whenever a key exists and ignores the flag.
- Dev server only: a `vite.config.ts` middleware (protected) calls Gemini on `npm run dev`; never in production builds.
So the switch is: **remove `GEMINI_API_KEY`** from Vercel.

Evidence (offline; `scripts/legal/test-no-gemini.ts`, run with `node node_modules/tsx/dist/cli.mjs scripts/legal/test-no-gemini.ts`):
```
1. v1 router: PASS fallback is not Gemini / Cloudflare was called / no Gemini request (Cloudflare ok)
   PASS Cloudflare answer returned as the result / no Gemini request (Cloudflare down) / honest failure, no mock success
2. v2 Stage C: PASS no Gemini request (Cloudflare down) / does not invent an identification
3. vlm-first: PASS no Gemini request (no key) / ends uncertain or error, not identified
hosts contacted in 1-3: api.cloudflare.com
4. control (fake key set): PASS fallback becomes Gemini / the Gemini request is recorded
ALL PASSED
```
`check:protected` OK (749/749); `test:scanner` 12/15 = the recorded baseline (same 3 pre-existing failures:
m4_csl_collapse_prevention, registry_and_prompt_invariants, fine_grained_regression).

**Owner step (Vercel → Project → Settings → Environment Variables):**
1. Delete `GEMINI_API_KEY` from Production, Preview and Development.
2. Check `VISION_PROVIDER` is `cloudflare` or absent.
3. Check `AI_PIPELINE` is not `vlm-first`, and `VLM_FIRST_ENABLED` is not `true`. Tell me both values (OQ-L6).
4. Redeploy.
5. Verify live: do one scan, then open Vercel → Logs for `/api/analyze`. The router line must show
   `fallbackProvider: 'ApexFallbackEngine'`, never `'GeminiProvider'`. The database does not record the provider
   (checked: no provider column in `public`).

**After the owner confirms**, remove Gemini from `public/privacy.html` (A8).

Outstanding risk: with no AI fallback, a Cloudflare outage or the daily 10k-neuron cap means "Scanner is busy"
(honest failure, no wrong card). clef-flash cannot be a replacement fallback (Part B: it only chooses among candidates).

### A2 Persistent reports and blocks (items 2, 3, 5): CODE DONE, OWNER STEP PENDING (apply migration)
**Server:** `docs/ui-migration/db/migrations/2026-11-27_moderation.sql`, rollback `..._rollback.sql`. Built on the live
`reports` / `user_blocks` (definitions read 2026-11-26).

`submit_report()` is now the only way to report:
- It checks that the target exists and that the reporter can see it (messages: members only).
- Own content is refused.
- One report per person and target.
- Content is auto-hidden at 3 distinct reporters (setting `report_autohide_threshold`); `child_safety` hides at once.
- Direct inserts into `reports` are closed.

Blocking:
- `block_user()` also ends the friendship and follows both ways. `unblock_user()` and `get_my_blocks()` (with names) were added too.
- RESTRICTIVE policies: across a block, neither side sees the other's posts, comments, cards (garage) or messages.
- Neither side can message, comment, friend-request or follow the other. `get_or_create_direct_conversation` refuses.

Hidden content: `hidden_at` / `hidden_reason` on posts, comments and garage. Hidden rows are visible only to the owner
and admins (`apex_admins`, filled by the owner).

**App:**
- `src/features/moderation/moderationData.ts`: report, block, unblock and the block-list sync. Blocks that were saved only on the phone are sent up once.
- `ModerationModal.tsx`:
  - the full reason list;
  - "Report received" appears **only after the server saved it**;
  - a failure shows an honest error with "Try again";
  - guests get "Sign in to report or block";
  - the localStorage report log is removed.
- Settings blocked list: names instead of ids; Unblock is saved on the server; the "applies on this device" note is gone.
- Chat: a "blocked" state when the server refuses.
- Map: a Report button on friends' spots.

**Evidence:**
- `node scripts/ui-migration/test-moderation-sql.mjs` gives **132 passed, 0 failed**. The suite runs on first apply, re-apply, after rollback, and again after re-apply. It covers:
  - row contents, duplicates, own content, unknown reason or target, guests, closed direct inserts, unreadable reports;
  - messages only by members, and auto-hide at 3;
  - hidden rows visible to owner and admin only, child-safety auto-hide;
  - block both directions (posts, comments, cards, messages; chat, friend request, follow and comment refused);
  - third parties unaffected and unable to learn about the block;
  - unblock restores everything.
- e2e "moderation (A2)" passes (twice in a row):
  - a server failure shows an error and no success;
  - success appears only after the server answers, and the request body is checked;
  - no localStorage log;
  - block is sent to the server and applied;
  - the Settings list shows `@apex_rival`, and unblock is sent and applied;
  - a guest is refused and nothing is sent.
- Full `test:ui:e2e`: the other 58 tests pass. `lint` boundary PASSED; `check:protected` OK; `tsc -b` clean.

**Owner step:** apply `2026-11-27_moderation.sql` in the Supabase SQL editor **before** releasing 1.0.19. Without it the
new app shows "Couldn't send it" for reports and blocks: honest, but not working. After it is applied I verify live
with read-only queries and a rolled-back write test.

**Outstanding:**
- Nobody reads reports yet (A3: admin queue).
- No e-mail or push alert for child-safety reports.
- The live `garage` table is publicly readable **with exact `latitude` / `longitude`**. The app's "approximate, delayed" map point is computed on the phone, so anyone calling the API directly gets the exact spot. This is a **P0 location risk**, added to A6. Fixing it needs a column revoke plus an approximate view. The protected store reads these columns, so a guard window is likely needed.

### A3 Admin moderation queue and enforcement (item 4): CODE DONE, OWNER STEP PENDING (apply migration, add admin)
**Server:** `2026-11-27_moderation_admin.sql`, rollback `..._admin_rollback.sql` (run before the A2 rollback).

Admin functions:
- `admin_list_reports(status)` returns, per report: reason, details, reporter and target names, number of distinct reporters on the target, preview text/image, hidden flag and current restriction. Child-safety reports come first.
- `admin_act(report, hide|restore|dismiss|warn|suspend|ban, note, days)`:
  - settles every open report on the same target;
  - dismiss undoes only an *automatic* hide; restore undoes a moderator hide;
  - a warning never lowers a running suspension;
  - an admin cannot restrict themselves.
- `admin_lift_restriction`.

Audit log, restrictions and evidence:
- `moderation_actions` is an append-only audit log, unreadable and unchangeable through the API (even for admins); every action is logged.
- `user_restrictions` (warn / suspend with end date / ban): RESTRICTIVE insert policies stop suspended or banned people from posting, commenting, messaging, friend-requesting or following.
- `get_my_restrictions` and `ack_my_warning` serve the app.
- **Evidence:** a post or comment (and the post's media rows) under an open child-safety report cannot be deleted by its author.

**App:**
- `src/features/admin/` (`adminData.ts`, `ModerationQueue.tsx`): a Settings row "Moderation queue" shown only when `apex_is_admin()` is true. Open / Actioned / Dismissed tabs. Hide, Dismiss, Warn, Suspend 7 days (confirmed), Ban (confirmed), Restore, Lift.
- `RestrictionNotice.tsx`:
  - a warning dialog with the reason, shown once and acknowledged on the server;
  - a banner while suspended or banned;
  - an appeal address.
- `deleteOwnPost` now asks for the deleted rows. Row security refuses a delete silently (0 rows), so it now reports "Could not delete" and removes **no files** when the server kept the post. Before this, evidence files would have been deleted.

**Evidence:**
- `test-moderation-sql.mjs`: **218 passed, 0 failed**. That is A2 (×3) plus A3 on first apply, re-apply, after the admin rollback and re-apply. It covers:
  - non-admins refused, and the queue content and order;
  - the author's delete refused under child-safety review, with media rows kept;
  - hide, suspend (end date ~7 days), and each blocked write;
  - restriction visible only to its owner;
  - warn keeps a suspension; lift, warn plus acknowledge, ban without end;
  - dismiss vs restore; no self-restriction;
  - 8 audit rows by the admin; audit log unreadable and unchangeable; invalid action refused.
- e2e "moderation queue (A3)":
  - the queue is hidden for non-admins;
  - an admin sees the child-safety item, and Suspend sends `{report, 'suspend', days 7}`;
  - the suspension banner shows;
  - the warning shows its reason and is acknowledged on the server.
- e2e "delete post (D39)": the refused delete keeps the post and files and shows an honest message; the allowed delete still removes rows and own files only.
- **Full `test:ui:e2e` 60/60**; lint boundary PASSED; `check:protected` OK (749/749); `tsc -b` clean.

**Owner steps (in this order):**
1. Apply `2026-11-27_moderation.sql`.
2. Apply `2026-11-27_moderation_admin.sql`.
3. Make yourself admin:
   `insert into public.apex_admins (user_id) select id from public.profiles where username = '<your username>';`
4. Tell me, and I verify live (read-only plus a rolled-back write test).

**Outstanding:**
- No e-mail or push alert when a child-safety report arrives. It only shows first in the queue. **Owner action:** check the queue daily until an alert exists (proposal: a Supabase database webhook to an e-mail function).
- Account deletion (`api/account/delete.js`) still deletes everything, including content under child-safety review. Whether to keep evidence on account deletion is a legal question for the lawyer (DRAFT, UNVERIFIED). Logged for A8.
- The written CSAM procedure is in A8.

### A4 Simulated Hunts hidden (item 10, owner choice "hide until real"): DONE
Before:
- A Hunt was simulated entirely on the phone, with a made-up leaderboard, a fake "8 participants", and "+300 XP" that was never paid.
- It was started by default from the post composer (`allowHunts` on).
- It rewarded reaching a car first, which encourages chasing.

Now:
- `src/features/hunts/huntsFlag.ts`: Hunts are off unless `VITE_HUNTS=true`. On the dev server only, a localStorage switch turns them on for the Hunt screens' own tests; a release build never reads it.
- Composer: the Hunt toggle is hidden, and `allowHunts` is false. That is the same value as the toggle switched off, so the store's save-card call is unchanged, which keeps the boundary rule for `PostComposer.tsx`. With `allowHunts` false the store never calls `triggerMockHunt`, so no Hunt is created.
- Also hidden: the Hunt screen, the active-Hunt banner, Hunt pins, rows and banners on the map, and Hunt cards plus the Hunts tab in notifications.
- Onboarding no longer promises a "nearby hunt radar".

Evidence:
- e2e "hunts hidden (A4)" with a Hunt seeded in the store: no Hunts tab, no Hunt card, no Hunt screen or "JOIN HUNT" / "First to verify", and no Hunt row on the map.
- The 5 existing Hunt-screen tests pass with the dev switch.
- Full `test:ui:e2e` **61/61**.
- `npm run build` exit 0, and `dist/` has 0 occurrences of `apex.devHunts`. No `VITE_HUNTS` is set in any `.env*`.
- `check:protected` OK.

Before Hunts return they need: a real server, safety screens, a speed lock, "public road" confirmation, exclusion zones, and walkable rules.

Note on onboarding copy: I removed my first replacement line, "never your exact position". It is not true while
`garage` exposes exact coordinates (A2 outstanding / A6).

### A5 Redaction and metadata (item 6, owner choice "manual blur + confirmation"): PART DONE
**Done, end to end:**
1. **Video metadata stripped before upload.** `src/features/media/stripMp4Metadata.ts`:
   - Every `udta` / `meta` box in `moov` and in each `trak`, plus top-level `udta` / `meta` / `uuid` (XMP), becomes a `free` box **with its bytes zeroed**. That covers phone GPS `©xyz`, Apple `ISO6709` location keys, the device model and XMP GPS.
   - Sizes and offsets are unchanged, so the video plays.
   - `prepareVideoForUpload`: a video that cannot be cleaned (a damaged MP4, or an unknown container other than WebM) is **refused** (`UnsupportedVideoError`). Nothing is uploaded and the composer shows why.
   - Used by the new composer (`composerData.uploadItem`) and the legacy `MediaPostComposerModal` (reachable only with the new UI off).
   - Photos were already re-encoded on a canvas, which drops EXIF.
2. **A required check on every post** with media: "No readable number plates, faces of other people or home addresses". Post stays disabled, with the reason shown, until it is ticked. Ticking resets for each new composer.

**Evidence:**
- `node node_modules/tsx/dist/cli.mjs scripts/legal/test-strip-mp4.ts` **ALL PASSED (16)**:
  - GPS, Apple key, model (moov and trak) and XMP gone from the bytes;
  - size unchanged; samples at the same offset; `mvhd` byte-identical;
  - exactly the 4 metadata boxes wiped; input not modified; running twice is harmless;
  - WebM, truncated MP4 and a bad box size are all left untouched (and then refused at upload, except WebM).
- e2e "video metadata (A5)" calls the app's real `uploadItem` in the browser:
  - the body the storage server receives has no GPS and no model, and holds the same 228-byte MP4 with its samples;
  - a damaged MP4 gives `UnsupportedVideoError` and nothing is uploaded.
- e2e composer tests: Post is disabled with the reason shown until the check is ticked; then all 4 composer tests pass.
- Full `test:ui:e2e`: 61/62 in the full run. The one failure was a Windows file lock while saving a screenshot (`paywall-pro.png` open elsewhere); that test passes alone.
- Lint boundary PASSED; `check:protected` OK; `tsc -b` clean.

**Design note:** the check row is not in the design pack. It is a legal requirement and uses the composer's own row and Toggle style.

**OPEN in A5:**
- The tap-to-blur editor (`BlurEditor.tsx`) is not built yet.
- **Scan card photos** (`garage.image_url`, readable by everyone) are written by the protected store and are not blurred or checked. A guard window is needed (proposal to follow).
- Automatic plate and face detection is planned for later.

### Correction (2026-11-26): the "garage exposes exact coordinates" P0 was WRONG
My A2 note said `garage.latitude/longitude` were public exact coordinates. Checked live, read-only:
- The location-sharing migration (2026-11-20, D19/D20) is applied. Trigger `zz_apex_location_guard` on `garage` moves the recorded position into `spot_locations`, which only its owner can read (1 policy).
- `garage` keeps only the public point. It stays null until the delay is over and is always null for Hidden.
- The pg_cron job `apex_publish_due_locations` is scheduled.
- All 8 cards with coordinates have a true point, and **all 8 public points differ from it by 0.82–2.19 km** (0 equal). No legacy rows were left without a true point.

So reading `garage` directly does **not** reveal the exact spot. Risk withdrawn. A6 is now only the map-provider and OSM policy work. The onboarding sentence I removed in A4 stays neutral.

**Still open, from the same design:** until the protected scanner change "A2 step 2" lands, the phone also blurs the position before sending it. So the owner's own "true" point is the phone-blurred one. That is a feature gap, not a privacy risk.

### A6 Replaceable map provider; OpenStreetMap policies (item 8): CODE DONE, OWNER STEPS PENDING
**Rules checked** (official pages read 2026-11-26; no "last updated" date on either):
- https://operations.osmfoundation.org/policies/tiles/
  - Apps are allowed, but they must send a distinct User-Agent naming the app.
  - Attribution must be shown clearly, "typically bottom-right", and **not hidden beneath UI**.
  - Server cache headers must be honoured. No offline use, prefetch or bulk download.
  - Access "may be blocked without prior notice", and commercial services should expect access may be withdrawn.
- https://operations.osmfoundation.org/policies/nominatim/
  - At most 1 request per second; results cached on our side.
  - Autocomplete or search-as-you-type is **forbidden**.
  - The app must identify itself, and must be able to switch service on request.

**Found and fixed:**
1. **Credit hidden beneath UI.** Measured in the browser, the Leaflet credit sat under the Nearby sheet: covered at both ends, every time. It is now a line inside the top overlay, under the chips and left-aligned. At 11 px and 85% opacity it is visible and uncovered at 320×640, 375×812 and 430×932, also after moving the sheet. The Leaflet box is removed. The Hunt screen uses the same provider and keeps Leaflet's credit (Hunts are hidden anyway).
2. **One place for the provider:** `src/features/map/mapProvider.ts`. Switch with env only: `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`, `VITE_MAP_SUBDOMAINS`, `VITE_MAP_MAX_ZOOM`. A provider without attribution text still credits OpenStreetMap (ODbL).
3. **Nominatim gate** in `src/utils/geolocation.ts`:
   - every call goes one at a time, at least 1.1 s apart;
   - forward lookups are cached for 30 days (last 50);
   - reverse lookups keep their 1-hour cache;
   - the fake `User-Agent` header is removed (browsers cannot set it).
   - The only forward lookup runs once when onboarding is submitted, so it is not autocomplete.

**Evidence:**
- `scripts/legal/test-map-provider.ts` **ALL PASSED (7)**:
  - default provider, env switch, OSM credit kept;
  - 3 parallel calls spaced at least 1.1 s apart, reverse calls too;
  - a repeat lookup is served from the cache.
- e2e "map credit (A6)" at three phone sizes: text present, uncovered, in view, ≥ 11 px, old box gone. Screenshot: `docs/ui-migration/visual-diff/legal/map-credit-375.png`.
- **Full `test:ui:e2e` 63/63**. Lint boundary PASSED; `check:protected` OK; `tsc -b` clean.

**Owner steps:**
- **OQ-L4: choose a tile provider with commercial terms and an API key**, then set the env values above. OSM's own servers stay the default until then, and OSM may withdraw access.
  - The existing code note: CARTO's keyless tiles showed a watermark, so it was reverted.
  - Check each provider's current free tier and terms before choosing. UNVERIFIED: I have not compared providers.
- **App identity for OSM / Nominatim:** add `android.appendUserAgent` (and `ios.appendUserAgent`) to `capacitor.config.ts`, for example `"ApexSpotter/1.0.19 (+https://apex-spotter.vercel.app)"`. `capacitor.config.ts` is protected, so this needs a guard window or the owner, then a sync. I have not checked that the WebView sends it on tile image requests.
- **Privacy policy (A8):** reverse geocoding sends the phone's position to **BigDataCloud** (first) and Nominatim (fallback). Both must be listed as recipients.

### A5 Blur editor (item 6, owner choice "manual blur + confirmation"): DONE
- The composer has a **"Blur plates or faces"** button for the selected photo. It opens `src/features/composer/BlurEditor.tsx`:
  - drag a box over each plate, face or house number;
  - remove a box with ×; Undo, Clear, Cancel;
  - a box smaller than 2 % of the photo is treated as a tap and ignored.
- **Apply** prepares the photo again with the boxes baked into the pixels **before** anything is encoded (`prepareImage(file, { blur })` → `redactCanvas`):
  - true block averages (blocks ≥ 16 px, or a fifth of the box), then a blur pass;
  - both the full image and the thumbnail are made from the redacted pixels only.
- The photo is uploaded again; the earlier **unblurred upload is deleted** after the blurred one is stored.
- If the re-upload fails, the item is marked failed, so the post cannot go out unblurred.
- The button then reads "Blurred: N areas · Edit".
- Video cannot be blurred by hand. Its metadata is stripped (A5 part 1), and the required no-plates/faces check covers it.

**Evidence:** e2e "blur (A5)". It uploads a sharp 4 px checkerboard, draws 3 boxes (one is tap-sized and ignored), removes one, then applies. It decodes **the image the storage server received**. Contrast (standard deviation of luminance):

| Area | Contrast |
|---|---|
| Inside the box | **0.43** |
| Outside the box | **127.5** |
| Where the removed box was | **127.5** |

The first, unblurred file is in the storage delete request.
- First run found a weak blur: 87.8 vs 127.5, because a canvas downscale samples a few pixels and keeps fine patterns. Fixed with true block averages.
- **Full `test:ui:e2e` 64/64**. Lint boundary PASSED; `check:protected` OK; `tsc -b` clean.

**Still OPEN (protected):**
- Scan card photos (`garage.image_url`, readable by everyone) are written by the protected store or scanner with no blur and no check. A guard window is needed (proposal to write).
- Automatic plate and face detection is planned for later.

### A7 Images, fonts and licences (item 7): DONE (inventory + one fix); OWNER DECISIONS PENDING
- **`docs/legal/ASSET_LICENCES.md`** lists:
  - every image in `public/` (all of it ships, used or not) and `src/assets/`, with where it is used and its source and licence;
  - all 33 Unsplash links;
  - every font and how it loads;
  - the brand rules.
- Unsplash terms checked 2026-11-26: the licence does not cover logos and brands, recognisable people, or works of art (Terms §5).
- **`docs/legal/OSS_LICENCES.md`** is generated by `node scripts/legal/gen-oss-licences.mjs`: 47 direct dependencies, **0 runtime packages with a copyleft or unknown licence**.

**Fixed: the default avatar was a real person's portrait.**
- Every user without a photo was shown with the same Unsplash portrait (`photo-1534528741775`) in the feed, comments, friends and profiles.
- Now:
  - our own neutral icon `public/avatar-default.svg`, or initials in the new UI's `Avatar`;
  - `src/utils/avatar.ts` recognises the old URL wherever it comes from (stored profiles, the protected store's fallback) and replaces it on screen;
  - the profile save path writes `null` instead of the portrait.
- Screens changed: `Avatar` (UI primitive), the feed card, comments, the old social screens, the public profile window, DM, Settings and the profile editor.
- **Evidence:** `tsc -b` clean.
  - Full e2e: 62/64 in one run. The two failures were one real regression (the profile editor treated the default icon as a photo), fixed, and one browser that closed mid-run.
  - "profile photo (review fix 8)" passes after the fix. One rerun timed out loading `/dev/ui` on a strained machine; the next run passed.
  - "apex pro (Part C)" passes alone.
  - `check:protected` OK; lint boundary PASSED.

**OWNER decisions (from ASSET_LICENCES.md):**
1. **Store-screenshot car photos** (`spot_*.jpg`, `bugatti-chiron.png`): prove the source, or replace them with your own photos (plates blurred) and re-upload the Play screenshots.
2. `auth-bg.jpg` (onboarding background): prove the source or replace.
3. Delete the 11 unused `public/` images of unknown source. I have not deleted anything without your OK.
4. Confirm the logo is yours, or assigned to you.
5. Add the OFL licence files for the fonts (already D-P1-3).
6. The Google Fonts CDN link sends users' IP addresses to Google: self-host those fonts, or list Google in the privacy policy (A8).

### A8 Age, child safety, legal documents (items 9, 10): DRAFTS DONE, OWNER AND LAWYER PENDING
Written as drafts, all marked DRAFT — FOR LAWYER REVIEW. **Nothing in `public/` was changed:** your rule is to ask before legal wording, and anything in `public/` goes live on the next deploy.
- `docs/legal/drafts/child-safety.html`: names "Apex" and the Play id, zero tolerance for CSAE, how to report in the app and by e-mail, the child-safety contact. The age line waits for the decision.
- `docs/legal/drafts/community-guidelines.html`: spot safely (no driving, chasing or trespass); privacy (plates, faces, homes, tracking); decency; fair play (own photos, no GPS faking, the not-affiliated line); enforcement and appeals.
- `docs/legal/drafts/TERMS_PRIVACY_v2.1.md`: exact edits.
  - Privacy: AI provider row is now Cloudflare only; metadata removal; moderators see reported content; evidence kept; children.
  - Terms: age; no driving or chasing; the plates/faces rule plus a content licence; moderation; brands; virtual items have no cash value; accuracy; how to cancel Pro; footer links.
- `docs/legal/AGE_DECISION.md`: option A (18+) or B (13+ with Teen mode), costs and rule work, and the shared mechanism. Not chosen.
- `docs/legal/CHILD_SAFETY_PROCEDURE.md`: the moderator's steps (do not copy material; ban; keep hidden; report). Candidate reporting routes for IN, UK, HK and US are all UNVERIFIED. Gaps: no alert; account deletion removes evidence.
- `docs/legal/OWNER_ACTIONS.md` and `docs/legal/RISK_REGISTER.md` (14 risks with status).

### A8b Terms acceptance; "Est." on the card value: CODE DONE, OWNER STEPS PENDING
**Terms acceptance:**
- Migration `2026-11-27_terms_acceptance.sql` (+ rollback) adds:
  - `terms_acceptances` (who, version, when; owner-only read; no direct writes);
  - `accept_terms(version)`, which accepts only the version that is required now;
  - `get_terms_status()`;
  - RESTRICTIVE insert policies on posts, comments and messages.
- **Enforcement is off until the owner sets `apex_settings.terms_required_version`**, so the app already installed keeps working.
- App: `src/features/legal/termsGate.tsx`. Before posting (both composers), commenting or sending a message, it asks once if a version is required and not accepted. "Not now" does nothing; "I agree" records the acceptance. It never blocks when nothing is required or the server cannot be asked; the server enforces anyway.

**"Est. Market Value"** on the card (RelicCard). It said "Market Value"; the card detail already said "Est. Market Value Range".

**Evidence:**
- `node scripts/ui-migration/test-terms-sql.mjs` gives **47 passed, 0 failed**. The suite runs on first apply, re-apply, after rollback, and again after re-apply. It covers:
  - off by default (everything works, nothing to accept);
  - on: post, comment and message refused until accepted; wrong version and guests refused;
  - accepting twice is harmless; own rows only; no direct writes;
  - a new version must be accepted again; rollback leaves no block.
- e2e "terms gate (A8)": with version 2.1 required, Post opens the gate naming 2.1. "Not now" posts nothing; "I agree" sends `accept_terms('2.1')` and the post goes through.
- Full e2e **64/65**. The one failure, "error state: danger + shake", is a button-animation timing test I did not touch; it passes alone.
- Lint PASSED; `check:protected` OK; `tsc -b` clean.

**Owner steps, in order:**
1. Apply `2026-11-27_terms_acceptance.sql`.
2. Publish Terms v2.1, the Community Guidelines and Child Safety pages (after the lawyer).
3. Release 1.0.19 or later (it has the gate).
4. Then switch enforcement on:
   `update public.apex_settings set value = '2.1' where key = 'terms_required_version';`

### B1 clef-flash verification: PLAN WRITTEN (no code, no production change)
`docs/ui-migration/proposals/SCAN_VERIFY_CLEF_FLASH.md` covers:
- verified model facts: a decision model that only picks among candidates, so it cannot replace Gemini;
- costs (~5 neurons per check, an estimate) and the free-tier guarantee (Workers Free hard-stops, plus a kill switch, a daily cap that fails closed, and per-call usage);
- when to verify, the files needed (all outside the protected set), phases B1–B3, and the accuracy risks;
- the missing 173-car set (OQ-L8);
- the separate "uncatalogued cars" proposal from the owner's Countach report.

## Sprint status (2026-11-26, end of session)
| Item | Status |
|---|---|
| 1. Gemini off | Key removed by owner; offline proof; `VLM_FIRST_ENABLED=false` pending |
| 2, 3, 5. Reports and blocks | Built, migrations live; ships with 1.0.19 |
| 4. Admin queue | Built, live; owner must add self to `apex_admins` |
| 6. Redaction and metadata | Done for posts (blur, video metadata, check); scan card photos pending (protected) |
| 7. Image licences | Inventory plus default-avatar fix; owner decisions pending |
| 8. Map provider and OSM | Done; keyed provider and app User-Agent pending |
| 9. Age and child safety | Drafts and decision document; owner decision pending |
| 10. Hunts and legal documents | Hunts hidden; documents drafted; lawyer review and publish pending |

Owner checklist: `OWNER_ACTIONS.md`. Risks: `RISK_REGISTER.md`.
