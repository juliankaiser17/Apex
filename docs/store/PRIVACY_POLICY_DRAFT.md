# Privacy Policy for Apex — DRAFT

> **Superseded 2026-11-26:** the published text is `public/privacy.html` (version 2.0, owner's request), written from
> this draft with the owner's facts (Rainz Group, Lucknow; group.rainz@gmail.com) and updated for what changed since
> (account deletion removes files, server-side photo metadata cleaning, Apex Pro, Creator Codes). Still recommended:
> a lawyer's review (UK / Hong Kong / India consumer and data-protection wording).

> **DRAFT for review by a lawyer. Not legal advice. Do not publish as is.** Rewritten 2026-11-21 so that every
> sentence matches what the app does on that date (checked against the code and the live database settings,
> `docs/ui-migration/SECURITY_AUDIT.md`). Lines marked **[OWNER]** need a fact only you have; lines marked
> **[UNTIL FIXED]** describe a gap honestly and should change when the fix ships. The previous draft promised a
> 15-minute exact location mode, a ~1.5 km blur, a 3-day card recovery, crash reports, Play Integrity checks and
> deletion of photos, none of which the app did; those promises are removed.

**Effective date:** [OWNER] · **App:** Apex (Google Play: `org.juliankaiser.apex`) · **Who we are:** [OWNER: legal
name / company, country] · **Contact:** [OWNER: privacy e-mail]

## 1. What Apex is
Apex lets you photograph cars, turns each photo into a collectible card, and lets you share spots, posts and
messages with other spotters.

## 2. What we collect
**When you create an account**
- Your e-mail address and a sign-in ID (from e-mail sign-up or Google Sign-In). With Google Sign-In we also receive
  your name and profile photo from Google. If you have no profile photo, we copy that Google photo once into Apex’s own
  storage and show it as your profile photo; you can change it any time in Edit profile.
- What you choose to add: username, display name, profile photo, bio, driver title, dream car, city and country.

**When you scan a car**
- The photo. It is sent to our AI provider to identify the car (section 4).
- The card: make, model, rarity, the time of the scan, and the photo, stored on our servers with your card.
- Where you scanned it, if you allow location: your phone's position (see section 3 for who can see it).
- How many scans you made today (to apply the daily scan limit).

**When you use the social features**
- Posts (photos, videos, captions, tagged cars), comments, likes, follows, friend requests, reports and blocks.
- Direct messages: the text, who sent it, when, and when it was read. Messages are stored on our servers and are
  readable by the people in the chat. They are not end-to-end encrypted.

**Automatically**
- Your IP address and device type, in our servers' request logs and to apply limits against abuse (for example how
  many scans or posts come from one network). [OWNER: log retention of Vercel / Supabase plan.]
- We do not use advertising IDs, analytics or crash-reporting services. We do not collect your location in the
  background; the app uses location only while it is open.

**If you buy Apex Pro** (when available): your subscription status, product, price, currency, country and
renewal / cancellation events, received from RevenueCat and Google Play. We never receive your card or bank
details; Google Play handles payment.

**If you came through a creator's link or code:** the link's source and campaign (for example "tiktok" and the
creator's handle) or the creator code you entered, attached to your account, so we can pay that creator a share of
your subscription.

## 3. Your location: who can see what
- **You** always see your own spots at the position where you scanned them.
- **Other people** see a spot either **approximately** — a point 0.8–2.5 km from where you were, in a random
  direction chosen once by our server, shown no earlier than 5 minutes after the scan — or **not at all**
  (Hidden). You choose the default in Settings › Privacy or on the Map, and can choose per spot when you post it.
  Your exact position is kept in a part of our database that only your account can read.
- **The city and country** of a card are shown with the card to anyone who can see it, straight away.
  [UNTIL FIXED: SECURITY_AUDIT L7 — if the city is delayed with the point, update this sentence.]
- **Your live position** on the Map is shown only on your own phone.
- To show place names, your phone sends its position to a map-lookup service (OpenStreetMap Nominatim or
  BigDataCloud) when you open the Map or set your city. Map pictures are loaded from OpenStreetMap's tile servers.
- **Photo metadata:** photos you post are re-encoded on your phone before upload, which removes their camera
  metadata (which can include the GPS position). [UNTIL FIXED: SECURITY_AUDIT L0 — card photos: say "removed by our
  server" only once the fix is applied.]

## 4. Who processes your data for us
| Service | What for | What they receive |
|---|---|---|
| Supabase | database, sign-in, file storage, realtime chat | everything stored in your account |
| Vercel | our server functions and web pages | requests to them, incl. scan photos and IP address |
| Google (Gemini AI) and/or Cloudflare (Workers AI) [OWNER: which one is switched on] | identifying the car in a scan photo | the photo |
| Google (Sign-In, Google Play) | signing in; app distribution; payments | as in Google's own terms |
| RevenueCat (when Apex Pro is on) | managing subscriptions | your account ID and purchase events |
| OpenStreetMap / Nominatim, BigDataCloud | place names and map pictures | your phone's position or the map area you view, and your IP address |
| Google Fonts | the app's typefaces | your IP address |
[OWNER / lawyer: whether the AI provider may use photos to improve its models depends on the plan you use (Google's
paid API terms differ from its free tier). Do not state "not used for training" until this is confirmed.]
We do not sell your personal data and we do not share it with advertisers.

## 5. What other users can see
Your username, display name, profile photo, level, XP, number of spots, your cards (car, rarity, photo, city /
country, scan date) and your public posts and comments. Friends-only posts are shown only to your friends. Who
follows whom is public. [UNTIL FIXED: SECURITY_AUDIT L6 — the profile record also exposes the time of your last
sign-in and last scan to other users; remove this note when fixed.]

## 6. How long we keep data, and deleting it
- We keep your data while your account exists.
- **Deleting a card** removes it from your garage in the app. [UNTIL FIXED: OPEN_QUESTIONS B-2 — the server copy
  of a deleted card is not removed today; it is removed when you delete your account.]
- **Deleting your account** (Settings › Delete account) removes your profile, cards and their positions, posts,
  comments, follows, friend requests, the messages you sent, your blocks and reports, your rewards history and your
  sign-in account. Messages other people sent you stay in their chats. [UNTIL FIXED: SECURITY_AUDIT L1 — photos and
  videos you posted are not yet deleted from file storage; do not publish this section until they are.]
- Subscription and creator-payout records may be kept as required for accounting and tax, with your account
  removed from them. [OWNER / lawyer: period.]
- Server request logs: [OWNER: retention].
- A web page to request deletion without the app: [OWNER: URL — Google Play requires one].

## 7. Children
Apex is not for children under 13. [OWNER: see OPEN_QUESTIONS OQ-22 — age check at sign-up and teen defaults;
describe them here once decided.]

## 8. Your rights
Depending on where you live (for example the UK GDPR or Hong Kong's Personal Data (Privacy) Ordinance), you can ask
to see, correct, export or delete your data, or object to some uses. Contact: [OWNER]. [Lawyer: controller details,
legal bases, international transfers (Supabase / Vercel regions), the right to complain to the ICO / PCPD.]

## 9. Changes
We will show a notice in the app when this policy changes in a way that matters.
