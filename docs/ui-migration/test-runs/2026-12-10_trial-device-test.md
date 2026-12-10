# Device test: annual free trial + cancel with a licence tester (Update 1, branch `update1/onboarding`)

Nothing here was run by Claude: these are the owner's steps on a real phone.

## Before you start
1. **Database (owner applies, in this order):** `2026-12-10_revenuecat_entitlement_id.sql` (without it the webhook never
   turns Pro on for `apex_pro`), then `2026-12-06_profile_settings.sql` (for `complete_onboarding`; without it the two
   answers wait on the phone, nothing breaks), then `2026-12-10_app_config.sql` (optional for this test).
2. **Play Console → Settings → License testing:** add the tester Gmail, licence response `RESPOND_NORMALLY`.
   That Gmail must be the first Google account in the Play Store app on the phone.
3. **Build:** versionCode **above 32**, `VITE_MONETIZATION_ENABLED=true`, the RevenueCat Android key set, built with
   `scripts/build-android-release.mjs` (its Capacitor sync step adds `@capacitor/local-notifications` to Android).
   Upload to **Internal testing**, open the opt-in link with the tester account, install from Google Play.
4. **RevenueCat:** offering `default` is current; Annual = `apex_pro_annual:annual` (7-day trial, new customers),
   Monthly = `apex_pro_monthly:monthly`. Entitlement `apex_pro` on both.
5. Optional, to watch the reminder: phone on USB with `adb` (Developer options → USB debugging).

Licence-tester clock (Google Play): a free trial lasts **3 minutes**, a yearly renewal **30 minutes**. The app's own
reminder uses the store's real trial length (7 days → it is set for **5 days** after the purchase), so on a tester
account you check that it is **scheduled** and **removed**, not that it fires.

## A. New account: trial purchase
1. Uninstall and reinstall (clean phone storage). Create a new account → profile setup.
2. **Trial screen:** F40 photo, "We want you to try Apex for free.", big "7 days free",
   button **"Try for $0.00"** (zero in the tester's Play currency, e.g. £0.00 / ₹0.00), and under it
   "7 days free, then *[Play's annual price]*/year. Auto-renews. Cancel anytime in Google Play."
   The price must be the full annual price: never a launch-15/25/40 discount.
3. Tap **Try for …**. The Google Play sheet must say *free trial* and the full price after it, with
   "Test card, always approves". Subscribe.
4. The app goes to **"We'll remind you before your trial ends."** → Enable notifications → allow the Android prompt.
5. Questions: "What excites you most…" (pick a few) → "How often…" (pick one) → camera → location → celebration →
   "How did you hear about Apex?" → Home.
6. Check:
   - App: Pro shows (Settings / paywall says you're Pro) within a few seconds.
   - RevenueCat → Customers → this user: `apex_pro` active, period **Trial**, will renew **yes**, sandbox.
   - Supabase (read-only): `select outcome from subscription_events order by created_at desc limit 3;` → `applied`;
     `select is_pro, pro_expires_at from apex_entitlements where user_id = '<uid>';` → `true`.
   - `select interests, spotting_frequency, onboarding_completed_at from profile_private where user_id = '<uid>';`
     → your answers (only once `profile_settings` is applied).
   - Reminder scheduled (adb): `adb shell dumpsys alarm | findstr juliankaiser` lists an alarm from the app.

## B. Cancel during the trial
1. Within the 3 minutes: Play Store → profile → **Payments & subscriptions → Subscriptions → Apex Pro → Cancel**.
2. Switch back to Apex (the app re-checks Pro and the reminder whenever it comes back to the front).
3. Check:
   - RevenueCat: will renew **no** (cancellation detected).
   - Reminder removed: `adb shell dumpsys alarm | findstr juliankaiser` no longer lists it.
   - Pro stays until the trial ends (3 min), then the webhook's expiration turns it off: `is_pro = false`, and the app
     drops Pro after it comes back to the front.

## C. Other paths (same build)
- **See all plans:** on the trial screen → Plans: Annual with the "7 days free" badge and "Save N% vs monthly",
  Monthly "*[price]*/month, billed today", Restore purchases, Terms / Privacy. **Back** skips buying and onboarding
  continues with the general notifications wording ("Stay in the hunt").
- **Not eligible for a trial** (an account that already had one): no trial screen; Plans opens with no badge and a
  "Subscribe" button.
- **Cancelled in the Play sheet:** back on the same screen, no error.
- **Pending:** Play sheet → "Slow test card, approves after a few minutes" → "Payment pending. Pro turns on once
  Google Play confirms it." → Continue; Pro appears once Play confirms.
- **Declined:** "Test card, always declines" → "The purchase didn't go through. You were not charged."
- **Offline:** airplane mode before the trial screen → trial and plans are skipped, onboarding continues.
- **Existing user** (finished onboarding on 1.0.24, not Pro): update to this build, open → after the daily streak
  popup is closed, the trial screen appears once. "Not now" → it never comes back for that account.
- **Please update:** `update public.apex_settings set value = '<this versionCode + 1>' where key = 'min_supported_version_code';`
  → reopen the app → blocking "Please update Apex" → the button opens the Play Store page. Set it back to `'32'`.
- **Flag off build** (`VITE_MONETIZATION_ENABLED` unset): onboarding is exactly the old order, no trial / plans /
  questions, no offer, no update screen.

## Restore
Uninstall, reinstall, sign in with the same account → Plans → **Restore purchases** → Pro (while the test
subscription is still active).
