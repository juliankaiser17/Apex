# APEX — MONETIZATION V1 BRIEF (Apex Pro + creator attribution)

Owner priority as of 2026-11-20: this comes BEFORE the remaining Update A items. Same rules as the session prompt (no protected files without asking, no push/merge, explicit git add, owner applies all database changes). Work fast; ask only for protected files, database changes, money/pricing decisions, or anything that deletes data.

## 0. Ground rules
- Never sell winning: no XP, coins, rarity, rank or hunt advantages for money. Pro sells looks, convenience and depth.
- Entitlement truth lives on the server. The app may show Pro from the RevenueCat SDK, but anything that limits or grants (scan cap) is checked server-side.
- Everything money-related gets an offline test. No live purchases from tests.

## 1. Billing stack
- Use RevenueCat with the official `@revenuecat/purchases-capacitor` plugin. Ask the owner before `npm install` and `npx cap sync`.
- One entitlement: `pro`. One offering `default` with two packages: monthly and annual (product IDs to be given by the owner, e.g. `apex_pro_monthly`, `apex_pro_annual`).
- RevenueCat app user ID = the Supabase user id (call `logIn` after sign-in, `logOut` on sign-out). Guests cannot buy; the paywall asks them to sign in first.
- Keys: the RevenueCat public Android SDK key goes in an env variable (`VITE_REVENUECAT_ANDROID_KEY`). The webhook secret is server-only (Vercel env). Never commit keys.

## 2. Paywall and Pro UI (new style, src/features/pro/)
- Paywall sheet in the new design: title, the Pro benefits list (section 3), monthly and annual options with prices from RevenueCat (never hard-coded), annual marked as the better value, Restore purchases, Manage subscription (opens Play subscriptions), terms and privacy links, and the "Have a Creator Code?" field (section 5).
- Entry points: Settings ("Apex Pro" row), Profile (Pro badge spot), and the scan-limit message when a free user hits the daily cap.
- States: loading offerings, purchase in progress, success, cancelled (not an error), failed (message, sheet stays open), already Pro.
- Pro badge on Profile and in Feed/leaderboard rows when `pro` is active.

## 3. Pro features in v1 (only these)
1. More daily scans: free 10, Pro 30. Must be enforced on the server (see 6.3); the client cap only mirrors it.
2. Profile accent themes: use the existing `[data-accent]` hook; 4–6 accents that pass the contrast check. Free users see them locked with a preview.
3. Pro badge.
4. Custom driver title (free text, 24 chars, filtered for profanity; others keep the earned-title picker).
Everything else (card finishes, no watermark, streak freezes, collections, stats) is a later update. List them in OPEN_QUESTIONS as "Pro v2".

## 4. Install referrer (creator links)
- Play link format: `...details?id=<package>&referrer=utm_source%3D<platform>%26utm_campaign%3D<creatorhandle>`.
- Read the Play Install Referrer on first launch with `com.android.installreferrer:installreferrer`. There is no official Capacitor plugin: write a minimal local Capacitor plugin (Kotlin) that returns the raw referrer string. Ask before touching `android/` build files.
- URL-decode and parse `utm_source` and `utm_campaign`. Save the raw string and parsed values locally (once; a flag prevents re-reading).
- The user usually has no account yet at install: attach the stored referral to the account at the first sign-in/sign-up, through the server (section 6.2). Never overwrite an existing referral.

## 5. Creator Code (backup attribution)
- Optional field in onboarding (skippable) and on the paywall. Case-insensitive, trimmed.
- Validated on the server against the `creators` table; unknown or inactive codes show "Code not found".
- Precedence: first valid attribution wins (install referrer or code). A code can be entered only if the account has no referral yet and has never bought Pro. Once a Pro purchase exists, the referral is locked.
- Block self-referral (a creator's own account cannot use their code).

## 6. Server (owner applies migrations; write them additive-only with rollback files, as with the posts migration)
### 6.1 Tables
- `creators`: id, code (unique, lowercase), handle, display_name, platform, active, revenue_share (default 0.40), share_months (default 5), created_at. Readable only for code validation via a function; writable by admins only.
- `referrals`: user_id (unique), creator_id, source (`install_referrer` | `creator_code`), raw_referrer, utm_source, utm_campaign, attributed_at, locked_at.
- `subscription_events`: id, user_id, event_type, product_id, period_type (trial/normal), store_transaction_id (unique), purchased_at, expiration_at, price, currency, price_usd, country, is_refund, raw jsonb, creator_id snapshot, received_at.
- `profiles.is_pro` (bool) and `profiles.pro_expires_at`, updated only by the webhook.
- RLS: users can read their own referral and Pro status; nothing in these tables is client-writable except through the functions below.

### 6.2 Functions
- `attach_referral(raw_referrer text, code text)` (security definer): applies the precedence rules in 4–5, validates the creator, blocks self-referral, never overwrites.
- Webhook: a Vercel function `api/revenuecat-webhook.js` that checks the Authorization header secret, stores every event idempotently in `subscription_events` (unique transaction id), snapshots the user's creator_id, and updates `profiles.is_pro` / `pro_expires_at`. Handle INITIAL_PURCHASE, RENEWAL, CANCELLATION, EXPIRATION, BILLING_ISSUE, PRODUCT_CHANGE, REFUND, UNCANCELLATION. Offline tests with sample payloads.
### 6.3 Scan cap
- The per-user daily cap is currently never enforced (B-6/S-6). The fix touches protected files (`src/api/analyze.ts`) and the scan RPC: show the owner the exact change and ask first. Cap = 30 when `is_pro` and not expired, else 10; the counter must actually increment per scan.

## 7. Creator payout report
- A SQL view or saved query `creator_payouts_monthly(month)`: per creator, each referred user's paid periods (excluding trials and refunded transactions), whether the period is within that user's first 5 paid months, gross price, and the 40% share of net.
- "Net" = price minus VAT/GST included in the price minus Google's service fee (15% for subscriptions). Store the assumptions as columns so they can change.
- Annual plans: count as 12 months of value; the creator share covers 5/12 of the first annual payment (owner to confirm).
- Refunds/chargebacks after payout are deducted from the next payout.
- An export to CSV for the owner.

## 8. Legal/text (draft only; owner reviews)
- Update the privacy policy draft and a Play "Data safety" checklist: referral source/campaign and subscription status are collected and why.
- Paywall text: auto-renewal, price per period, cancel anytime in Google Play.

## 9. Order of work
1. Paywall UI + Pro state + accent themes + Pro badge + custom title, with RevenueCat behind a `PRO_BILLING` flag (works with a mock offering offline).
2. Migrations (6.1–6.2, 7) and the webhook function, with offline tests. Owner applies migrations.
3. Install referrer plugin + attach at sign-in + Creator Code field.
4. Scan cap server fix (ask first).
5. Device test on an internal-testing build with a licence tester: buy, restore, cancel, expire; referral link install; code entry.

## 10. What the owner does in parallel (not code)
- Play Console: upload a build that includes the billing library to the internal testing track (needed before products can be created), then create subscription `apex_pro` with monthly and annual base plans, prices per country, and an optional 7-day trial offer.
- Set up a RevenueCat project, connect Google Play (service account JSON), add the products, entitlement `pro`, offering `default`, and the webhook URL + secret.
- Add licence testers in Play Console.
- Creator agreements: payout terms in writing (net definition, 5 months, refunds, payout schedule), and ad disclosure (#ad) for UK/HK posts. Check payout tax handling with an accountant.
