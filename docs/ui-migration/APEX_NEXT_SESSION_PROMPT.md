CHANGE CONTROL RULE: Work on a separate Git branch. Record the current commit hash before making changes. Identify and protect all Scanner AI files. After implementation, compare the Git diff against the protected file list. If any protected file has changed, revert those changes. Do not merge or release until all scanner regression tests pass.

---

# APEX — NEXT SESSIONS: SAFETY FIRST, THEN APEX PRO, THEN UPDATE A

Owner: Prateek. Repo: `C:\Dev\apex-new`, branch `ui/replace-v1`. This file replaces the priority order in `APEX_SESSION_PROMPT.md` until every part below is done. `APEX_MONETIZATION_V1_BRIEF.md` is merged into Part C here; where they differ, this file wins.

## 0. Why this order
Apex is live on Google Play (since 18 Nov 2026) and a creator launch in Hong Kong and the UK is about to start. Before more users arrive, four things must be true:
1. **No one's location can be exposed** beyond what they chose.
2. **No user data can leak** (other users' private data, keys, files).
3. **No surprise bills** (AI, storage, bandwidth, functions) and **no money lost** to fake purchases or abuse.
4. **No promise in the app or policy that the app does not keep.**
Then monetization (Apex Pro + creator attribution), then the remaining UI items.

## 1. How to work (applies to every part)
- Start: read `CLAUDE.md`, `PROGRESS.md`, `DECISIONS.md`, `OPEN_QUESTIONS.md`, `PROTECTED_FILES.md`, this file. Run `git status --short` and `npm run check:protected`. Reply with a session plan of at most 8 lines (which parts fit the time the owner gives), then start.
- Only one Claude Code session may work in this folder. If you see changes you did not make, stop and report.
- Decide routine choices yourself and record them in `DECISIONS.md`. Ask the owner only for: protected files, database migrations, `npm install` / `npx cap sync`, `android/` build files, anything that deletes data, money or pricing, and legal wording.
- Database: write additive migrations (no drops, renames or column-type changes) in `docs/ui-migration/db/migrations/`, each with a rollback file, a step-by-step apply guide and read-only check queries. The owner applies them. Never apply them yourself, even if a Supabase tool is available.
- Every server rule gets offline tests. No test may call live paid APIs or charge money.
- Full gate per finished item: typecheck, lint, build, UI e2e (two halves: `UI_E2E_PART=1` and `2`), guard tests, post-link tests, scanner suite = baseline 12/15, `check:protected` OK. Run it once per item; investigate a flaky test only if the same test fails twice.
- Commit per item with `git commit -F <file>`, explicit paths only, staged list shown. Never push, merge or release.
- Wrap-up (last 15 minutes): gate, commit, update `PROGRESS.md` (done / next / blocked), report in at most 12 lines.
- Never write a label, policy line or UI text that promises protection, deletion, delays or features the app does not actually implement.

---

## PART A — SAFETY BLOCKERS (do first, in this order)

### A1. Image upload fallback (small)
`prepareImage` currently uploads the original file when the browser cannot decode it. Change: if a photo can't be decoded, do not upload it; show "This photo format isn't supported — try a JPEG or a screenshot" (convert it instead if a reliable in-app conversion exists). Keep the composer tests passing with a decodable test image. Commit.

### A2. Location privacy on the server (OQ-19) + saved setting (B-8) — LAUNCH BLOCKER
Today the privacy switch only changes how a user's own pin is drawn on their own map; other users can be shown real coordinates, and the setting resets on every app start.
Build:
- **Three tiers, enforced on the server:**
  - Exact: other users see coordinates only 15 minutes after the sighting/post.
  - Approximate: coordinates shifted by a fixed per-item offset of 800 m–2.5 km in a random direction, stored once (never re-randomised per request, so averaging can't reveal the real spot); visible after 5 minutes.
  - Hidden: no coordinates for other users, ever.
- **One door for other people's locations:** map, feed, posts, cards, hunts, profiles and the public link pages read other users' locations only through a view or security-definer RPC that applies the tiers. Under RLS, raw coordinate columns must not be readable by anyone except the owner of the row.
- **The setting is saved** on the profile on the server and read back on app start (fixes B-8). Default for new users: Approximate.
- **Hunts:** a hunt's zone is the approximate area, never the exact point, and starts only after its delay.
- **Old data:** existing rows get an approximate offset computed once by the migration; nothing exact is exposed in the meantime.
- **Labels:** restore honest labels with the real behaviour ("Exact · shown after 15 min", "Approx. · 0.8–2.5 km, after 5 min", "Hidden").
- Tests: another user's request never returns exact coordinates before 15 minutes, never returns any for Hidden, and returns the same approximate point every time.
- Migration with rollback + apply guide; owner applies; then wire the app and test.

### A3. Stop surprise bills and abuse (cost guards)
1. **Per-user daily scan cap that really works (B-6/S-6):** the counter must increment on every scan on the server, and `/api/analyze` must reject over-cap requests before calling any AI. Free 10/day; Pro 30/day (Part C). This touches protected files (`src/api/analyze.ts`, the scan RPC): show the owner the exact diff and ask first; scanner tests must still match the baseline.
2. **Global daily AI budget / kill switch:** a server-side limit on total scans per day across all users (configurable env value). When reached, the scanner shows "Scanner is busy, try again later" instead of calling the AI. Verify the existing global budget actually works; if it doesn't, fix it (ask first if protected).
3. **Rate limits:** per-user and per-IP limits on scan, upload, post, comment, message, follow and the public link functions, with tests.
4. **Storage limits:** keep the new compression (≤300 KB photos, thumbnails, 60 s / 50 MB video). Add per-user upload limits per day. Report-only orphan-file job as already planned (no deletion without the owner).
5. **Bill report for the owner:** a short `docs/ui-migration/COSTS.md`: what each service charges for (AI per scan, Supabase storage/egress/database, Vercel functions, RevenueCat), the measured tokens per scan from the code (read-only), cost per 1,000 scans on the current model, and which dashboard alerts the owner should set.

### A4. Data-leak audit (report first, then fix)
Read-only first, written to `docs/ui-migration/SECURITY_AUDIT.md`, then propose fixes for the owner's OK:
- **RLS on every table:** list each table, whether RLS is on, and what anon and other signed-in users can read or write. Flag anything that exposes another user's private data (DMs, emails, locations, private/friends-only posts, garage of private profiles, purchase or referral data).
- **Storage buckets:** who can list, read, upload, overwrite and delete; private content must not be listable.
- **Secrets:** confirm no service-role key, AI key or webhook secret is in the client bundle, the repo, the Android copy or git history. Check `.env*` files are gitignored.
- **Public endpoints** (`api/p/[id].js`, the planned profile link, any other public function): only public data, no location, no email, safe on unknown ids.
- **Account deletion:** deleting an account removes the user's profile, garage, posts, comments, messages, media files and referral data, or anonymises them where the ledger must stay. Report the gaps; fixing deletion of files may touch the protected store, so ask.
- **Logs:** no personal data or keys printed in server logs.
- **Anti-cheat:** what happens when someone scans a photo of a screen or a Google Image? Report; if it earns a real card and XP, log it as a HIGH bug with a proposed fix (do not change the protected scanner without asking).

### A5. Children and age (report + small UI)
Car spotting attracts teenagers. Add an age confirmation at sign-up (date of birth or "I am 13 or older" as the owner decides; record the choice in DECISIONS). Propose: for users under 18, location defaults to Hidden, DMs from strangers off, profile not searchable. Do not build until the owner confirms the rules; write the proposal in `OPEN_QUESTIONS.md`.

---

## PART B — HONEST TEXT
- Update `docs/store/PRIVACY_POLICY_DRAFT.md` so every sentence matches what the app now does (location tiers, retention, deletion, referral tracking, subscriptions, analytics, which processors: Supabase, Vercel, Google AI, RevenueCat). Remove any promise the app does not keep.
- Draft a Google Play **Data safety** checklist (what is collected, why, shared with whom, deletion available).
- Draft short **Terms of Use** (acceptable use, no harassment, no stalking or following car owners, no trespassing, content rules, subscription terms).
- Mark all three as drafts for a lawyer to review. Do not present them as legal advice.

---

## PART C — APEX PRO + CREATOR ATTRIBUTION (merged monetization brief)

### C0. Ground rules
- **Never sell winning:** no XP, coins, rarity, rank or hunt advantage for money. Pro sells looks, convenience and depth.
- **The server is the source of truth for Pro.** The app may display Pro from the RevenueCat SDK, but anything that limits or grants (scan cap, Pro-only server features) checks `apex_entitlements` (`is_pro`, `pro_expires_at`), written only by the webhook (service role). Not `profiles`: everyone can read profiles in full, and nobody else may see whether, or until when, someone pays (review fix 8, DECISIONS D26; the table and `apex_pro_active()` exist in `2026-11-21_cost_guards.sql`).
- **No mock purchases.** The old "Enthusiast" / coin-pack mocks are gone (review fix 4). When the app reads Pro from the server, replace `src/features/pro/mockPremiumReset.ts` (it clears `isPremium`), or it will clear the real value.
- No live purchases in tests. Money code gets offline tests with sample webhook payloads.

### C1. Billing stack
- RevenueCat with the official `@revenuecat/purchases-capacitor` only (not the `-ui` package). Ask the owner before `npm install` and `npx cap sync`.
- Keys: the Test Store key is in `.env.local` as `VITE_REVENUECAT_ANDROID_KEY` for development. The release build must use the Google Play key (`goog_…`); record this in DECISIONS and in the release checklist. The webhook secret is server-only (Vercel env). Never commit keys.
- Entitlement `pro`; offering `default` with monthly and annual packages (product IDs from the owner, e.g. `apex_pro_monthly`, `apex_pro_annual`).
- RevenueCat app user ID = Supabase user id: `logIn` after sign-in, `logOut` on sign-out. Guests cannot buy; the paywall asks them to sign in.
- Behind a `PRO_BILLING` flag so it works offline with a mock offering until Play products exist.

### C2. Paywall and Pro UI (new design, `src/features/pro/`)
- Paywall sheet in the Apex style: benefits list (C3), monthly and annual with prices from RevenueCat (never hard-coded), annual marked as better value, free-trial line if the offer exists, Restore purchases, Manage subscription (opens Google Play subscriptions), Terms and Privacy links, auto-renewal text ("Renews automatically. Cancel anytime in Google Play."), and the "Have a Creator Code?" field.
- Entry points: Settings ("Apex Pro" row), Profile (Pro badge spot), and the message when a free user hits the daily scan cap.
- States: loading, purchasing, success, cancelled (not an error), failed (message, stays open), already Pro, offline.
- Pro badge on Profile and in Feed/leaderboard rows when Pro is active: ask `apex_pro_active(user_ids)` (it says only "Pro now", nothing about expiry or product).

### C3. Pro features in v1 (only these)
1. Daily scans: free 10, Pro 30 (enforced on the server via A3.1).
2. Profile accent themes using the existing `[data-accent]` hook: 4–6 accents that pass the contrast check; free users see them locked with a preview.
3. Pro badge.
4. Custom driver title (24 characters, profanity filter).
Pro-only profile values (accent, title) are written through a security-definer function that checks `apex_entitlements`; they are not added to the profile guard's editable list (otherwise any user could set them through the API).
List everything else (card finishes, no-watermark exports, streak freezes, collections, garage stats) in OPEN_QUESTIONS as "Pro v2".

### C4. Creator attribution — install referrer
- Play link: `...details?id=<package>&referrer=utm_source%3D<platform>%26utm_campaign%3D<creatorhandle>`.
- Read the Play Install Referrer once on first launch with `com.android.installreferrer:installreferrer` through a minimal local Capacitor plugin (Kotlin) that returns the raw string. Ask before touching `android/`.
- URL-decode, parse `utm_source` and `utm_campaign`, store raw + parsed values on the device once (a flag prevents re-reading).
- At the first sign-in/sign-up, attach it to the account through the server (C6). Never overwrite an existing referral.

### C5. Creator Code (backup attribution)
- Optional field in onboarding (skippable) and on the paywall; case-insensitive, trimmed.
- Validated on the server against `creators`; unknown or inactive → "Code not found".
- First valid attribution wins (referrer or code). A code can be entered only if the account has no referral and has never bought Pro. After the first purchase the referral is locked. Self-referral is blocked.
- **Lock at the moment of purchase, not when the webhook arrives** (review notes, 2026-11-21): webhooks can arrive late, so a code attached between buying and the webhook must not count. The webhook snapshots `creator_id` only when `referrals.attributed_at` is before the event's `purchased_at`, then sets `locked_at`; `attach_referral` also refuses once the account has any purchase event. "Self-referral blocked" can only compare Apex accounts (a second free account gets around it), so payouts must never depend on it alone: pay only on real, non-refunded, non-sandbox paid periods (C7).

### C6. Server (migrations the owner applies)
- `creators`: id, code (unique, lowercase), handle, display_name, platform, active, revenue_share (default 0.40), share_months (default 5), created_at. Admin-write only; validation through a function.
- `referrals`: user_id (unique), creator_id, source (`install_referrer` | `creator_code`), raw_referrer, utm_source, utm_campaign, attributed_at, locked_at.
- `subscription_events`: id, **event_id (unique: RevenueCat's event `id`)**, user_id, event_type, product_id, period_type (trial/normal), store_transaction_id (not unique), original_transaction_id, purchased_at, expiration_at, event_timestamp, environment, price, currency, price_usd, country, is_refund, cancel_reason, creator_id snapshot, raw jsonb, received_at.
- Pro status: `apex_entitlements` (exists since review fix 8): `is_pro`, `pro_expires_at`, product_id, store, environment; written only by the webhook (service role); each user reads only their own row; badges through `apex_pro_active()`.
- RLS: users read only their own referral and Pro status; nothing here is client-writable except through `attach_referral`.
- `attach_referral(raw_referrer, code)` (security definer): precedence rules, validation, self-referral block, never overwrites, refuses once the account has a purchase event (C5).
- Webhook `api/revenuecat-webhook.js` (Vercel). Offline tests with sample payloads, including duplicates and out-of-order events. Rules (review notes from RevenueCat's docs, 2026-11-21):
  - **Authenticity:** verify the `X-RevenueCat-Webhook-Signature` header (HMAC-SHA256 over the raw body, `t=…,v1=…`; reject old timestamps) **and** the Authorization header value; both secrets server-only (Vercel env); compare in constant time; never log either header or the raw body with them.
  - **Idempotency on the event `id`**, not on the transaction id: RevenueCat delivers at least once, and a cancellation, refund or expiration can refer to the same store transaction as the purchase it ends; deduping on the transaction would drop it (Pro stays on, the payout is never reversed).
  - **Refunds have no event type of their own:** they arrive as `CANCELLATION` with a **negative `price`** (and a cancel reason). Set `is_refund`, end Pro at once, and let C7 exclude / claw back that period. (`REFUND_REVERSED` exists for the App Store only.)
  - **`TRANSFER`** (a restore on another Apex account; sent to the new account, with `transferred_from` / `transferred_to`): move Pro to the new account **and clear it on the old one**, or one subscription leaves Pro on several accounts.
  - **Ignore `environment = 'SANDBOX'`** for real Pro and for payouts (licence testers, Test Store); store such events, flagged, for debugging only.
  - **Out of order:** derive the state from the newest `event_timestamp` per subscription, never from arrival order; an older event never overwrites a newer state.
  - Handle INITIAL_PURCHASE, RENEWAL, CANCELLATION (incl. refunds), UNCANCELLATION, EXPIRATION, BILLING_ISSUE, PRODUCT_CHANGE, TRANSFER, SUBSCRIPTION_EXTENDED; store any other type without acting on it.
  - Map `app_user_id` to a Supabase user only when it is a valid uuid of an existing profile; ignore anonymous RevenueCat ids.

### C7. Creator payout report
- SQL view/query `creator_payouts_monthly(month)`: per creator, each referred user's paid periods (no trials, no refunded transactions — refunds are `CANCELLATION` events with a negative price — and no `SANDBOX` events), whether the period is within that user's first 5 paid months, gross price, and the 40% share of net.
- Net = price − VAT/GST included in the price − Google's service fee (15% for subscriptions); store the rates as columns so they can change.
- Annual plans: share covers 5/12 of the first annual payment (owner to confirm).
- Refunds after a payout are deducted from the next payout. CSV export for the owner.

### C8. Order inside Part C
1. Paywall + Pro state + themes + badge + custom title (flagged, mock offering).
2. Migrations C6 + C7 + webhook, offline tests; owner applies.
3. Install referrer plugin + attach at sign-in + Creator Code.
4. Wire the Pro scan cap into A3.1.
5. Device test on an internal-testing build with a licence tester: buy, restore, cancel, expire, refund; referral-link install; code entry.

---

## PART D — REMAINING UPDATE A ITEMS
Then continue the queue in `PROGRESS.md`: 13 scanner text overlap (protected, ask first), 11 duplicate cards + no repeat XP + honest "Saved to your garage" labels, 12 lighter map, 8c Home text + quests spacing, OQ-18 profile link (rules in DECISIONS), then 15 release (NEW_UI on for finished screens only, device checklist, release build).

## PART E — OWNER CHECKLIST (not code; keep it in PROGRESS.md and remind the owner at wrap-up)
- Supabase: on the Pro plan before the creator launch, with the **spend cap on**; usage alerts set.
- Google Cloud / AI provider: billing budget with email alerts; apply to Google for Startups credits.
- Vercel: spend management / usage alerts.
- RevenueCat: project, Play service account, products, entitlement `pro`, offering `default`, webhook URL + secret.
- Play Console: internal-testing build with billing, subscription products and prices (UK, HK), licence testers, Data safety form, privacy policy URL.
- Legal: a lawyer reviews the privacy policy, terms, creator agreements and the company setup before payouts and before taking investment; check UK and Hong Kong data-protection obligations for this app.
- Creators: written agreements (net definition, 5 months, refunds, payout schedule, #ad disclosure), and until A2 is live, no exact car locations in their posts.
