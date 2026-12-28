# Terms of Use and Privacy Policy, version 2.1: proposed changes

> **DRAFT — FOR LAWYER REVIEW.** Each item below is an exact change to the live `public/terms.html` and `public/privacy.html` (v2.0, 26 Nov 2026).
> Nothing is changed in `public/` until the owner approves. Then I apply these edits, set "Version 2.1" and the date, and the next Vercel deploy publishes them.
> Reason for each change in brackets.

## Privacy Policy (`public/privacy.html`)

**P1. §4 table, AI provider row** [Gemini key removed from production 2026-11-26 (A1)]
- Was: `AI provider (Google Gemini or Cloudflare Workers AI) | Identifying the car in a scan photo | The scan photo`
- New: `Cloudflare Workers AI | Identifying the car in a scan photo | The scan photo only (no name, account ID or location)`
- Also in the paragraph under the table, add: "Before a photo or video is posted, we remove the location and device information stored inside the file."

**P2. §5, new paragraph** [moderation A2/A3]

> "When you report something, we keep the report and the reported content for review. Our moderators can see reported posts, comments, profiles, map spots and reported private messages. Content reported as a child-safety concern is hidden at once and kept for the authorities."

**P3. §5, remove the paragraph** "We are closing a technical gap through which other signed-in users could read …" [L6 step 1 is live; step 2 is pending]. **Check first:** keep it if L6 step 2 is still not applied when publishing.

**P4. §6, list item on deletion** [evidence rule A3]. Add:

> "If your content is under review because of a child-safety report, we keep that content (hidden from everyone) for as long as the review and the law require, even after you delete your account."

**LAWYER:** confirm a lawful basis and retention period for this, per market. UNVERIFIED.

**P5. §7 Children**: replace with the text chosen in `AGE_DECISION.md` (option A or B). It must match the Terms and the Child Safety page.

**P6. §4, Google Fonts row**: keep it while `index.html` loads fonts from Google (ASSET_LICENCES §4). Remove it if those fonts are self-hosted.

**P7. §3 What we collect, new paragraph "Card corrections"** ["Wrong car?", DECISIONS D48; publish only when `CARD_CORRECTIONS` is switched on]

> "If you tell us a card shows the wrong car ('Wrong car?'), we store the car the AI named, how sure it was, the car you chose and when. We do not store your location with it. Your choice changes the name shown on your card; other people who can see your card see your choice and an 'Owner-identified' label. If you type your own name for a car, other users can report it. You can undo a correction at any time. Correction records are deleted after 12 months, and straight away if you delete your account."

> "Only if you tick 'Share this photo to help improve Apex' do we keep a copy of that card's photo, in private storage that only the Apex team can see, to improve car recognition. The box is off unless you tick it. The photo copy is deleted after 12 months or when you delete your account." *(Only once age checks exist: the box is not shown today, and must not be offered to under-18s.)*

**LAWYER:** lawful basis for keeping correction records (legitimate interest: improving the scanner?) and for the opt-in photo (consent); confirm 12 months is proportionate. UNVERIFIED.

**P8. §4 table, new row and paragraph: Anthropic** [Haiku scanner, D66; drafted 2026-12-25. Publish **before** `CLAUDE_SCAN_ENABLED=true`]
- New row under the AI provider row: `Anthropic (Claude) | Identifying the car in a scan photo, checking that it is a real car, and estimating a car's specs | The scan photo. For specs: only the car's name and years`
- Change the AI provider row to "Other AI providers", listing only those still in use (P1). They stay needed: when Claude does not answer, today's scanner does.
- Replace the paragraph under the table with:

> "When you scan a car, our server sends the photo to an AI provider to identify the car. We do not send your name, e-mail address, username or account ID with it. The photo itself can show whatever is in the picture, such as people, number plates or a street, so please frame the car. Anthropic's terms for the service we use say it may not train its models on this data, and that photos and answers are normally deleted within 30 days. Anthropic may keep them longer where the law requires it or to enforce its usage policy. Other providers handle photos under their own terms. We do not sell your personal data, and we do not share it with advertisers."

- §2 "When you scan a car", new item:

> "The AI's answer. For some cars we keep the answer with a digital fingerprint of the photo, without your name, account or location, for 180 days."

- Sources: Anthropic Commercial Terms (training), privacy.claude.com article 7996866 (30 days, longer for violations: up to 2 years), both read 2026-12-25.
- **LAWYER:** transfer of photos outside India / the UK, and whether the photo fingerprint is personal data. UNVERIFIED.

**P9. §4 table, new row: CarNET** [the policy never names it. Publish if `CARNET_ENABLED` is true in Vercel; if it is already true, this is overdue]
- `CarNET (carnet.ai) | Identifying the car in a scan photo | The scan photo`

**P10. §7 Children, add** [Anthropic's rules for products used by minors: say publicly that you follow child-privacy law, and say that AI is used. Publish only once the lawyer confirms the first sentence is true]

> "We follow the child-safety and children's privacy laws that apply to us. We ask for your age when you sign up and do not let anyone under 13 continue. The scanner is an automated AI system, not a person, and it can be wrong."

- **Note for P5 and T1:** they say nothing in the app checks age. Sign-up now asks for an age and refuses under 13 (`src/features/onboarding/ageVerification.ts`). It is a typed number, not proof of age, and the age is saved with the sign-in account: add "your age" to §2 "Your account".

**P11. §2 and §4: Anthropic and Cloudflare together** [Gemma 4 for places where Claude is not offered; drafted 2026-12-28. Use this **instead of** P8. Publish before `GEMMA_SCAN_ENABLED=true`; the Anthropic part is overdue, because Haiku is already on]
- §4 table: replace the row "AI provider (Google Gemini or Cloudflare Workers AI)" with these three:
  - `Anthropic (Claude) | Identifying the car in a scan photo, checking that it is a real car, and estimating a car's specs | The scan photo. For specs: only the car's name and years`
  - `Cloudflare (Workers AI) | Identifying the car in a scan photo, mainly where Claude is not available, such as Hong Kong and Macau, or as a backup | The scan photo`
  - `Google (Gemini) | Identifying the car in a scan photo, as a backup | The scan photo` (leave out if Gemini is off in Vercel)
- §4: replace the paragraph under the table with:

> "When you scan a car, our server sends the photo to an AI provider to identify the car. Which provider we use depends on the country you scan from, which we work out from your IP address, and on whether the first one answers. We do not send your name, e-mail address, username or account ID with the photo. The photo itself can show whatever is in the picture, such as people, number plates or a street, so please frame the car."

> "Anthropic's terms for the service we use say it may not train its models on this data, and that photos and answers are normally deleted within 30 days. It may keep them longer where the law requires it or to enforce its usage policy. Cloudflare says it does not use the photos to train AI models and does not keep them after answering, except where it must for legal or security reasons. Other providers handle photos under their own terms. We do not sell your personal data, and we do not share it with advertisers."

- §2 "When you scan a car", new item:

> "The AI's answer. For some cars we keep the answer with a digital fingerprint of the photo, without your name, account or location, for 180 days."

- Header: change the date and make it Version 2.1. §9 of the policy promises to tell players in the app when a change matters.
- Sources: P8's, plus Cloudflare "Data usage" for Workers AI (page dated 2026-10-16, read 2026-12-28).
- **LAWYER:** photos sent outside the player's country, for Hong Kong and Macau too (the policy's §8 names Hong Kong's law, not Macau's). UNVERIFIED.

**Blocker to settle before Haiku is switched on: Hong Kong.** Anthropic's Supported Regions Policy (effective 2026-11-12) does not list Hong Kong or mainland China. India and the UK are listed. It covers people using the service while in an unsupported region, and companies incorporated, headquartered or majority-owned there. So the planned Hong Kong launch and Hong Kong company both conflict with using Claude. The code has no country check today.

## Terms of Use (`public/terms.html`)

**T1. §2 Who can use Apex**: replace with the AGE_DECISION text. Today it says "at least 13; under 18 needs a parent's permission", but nothing in the app checks it.

**T2. §4 Spot safely and legally**: add:

> "Never use Apex while driving, and never follow or chase a car."

Plus a link: "See our Community Guidelines."

**T3. §5 What you post**:
- Replace "We encourage you to blur faces and registration plates before posting." with:

> "Do not post readable registration plates, faces of other people or anything showing where someone lives. Use 'Blur plates or faces' in the app. Each post asks you to confirm this."

- Add a licence clause:

> "You keep ownership of your photos. You give us a worldwide, non-exclusive, royalty-free licence to host, show, blur, resize and use them to run Apex. We do not use them in advertising without your separate permission."

**LAWYER:** the licence wording.

**T4. §8 Moderation**: replace with:

> "You can report posts, comments, messages, profiles and map spots, and block people, in the app. Our moderators review reports. We may hide or remove content, warn you, suspend you (you cannot post, comment, message or add friends for a time) or close your account. Child-safety reports hide content at once. You can ask us to review a decision at group.rainz@gmail.com."

**T5. New §: Brands**:

> "Apex is not affiliated with, endorsed or sponsored by any vehicle manufacturer. Makes, models and logos belong to their owners. If you own a brand or copyright and believe content on Apex infringes it, write to group.rainz@gmail.com with the details."

**T6. New §: Virtual items**:

> "XP, levels, coins, badges and rarities have no cash value. They cannot be sold, transferred or exchanged for money."

**LAWYER:** check against Indian online-gaming rules. UNVERIFIED.

**T7. New §: Accuracy**:

> "Car identification is done by AI and can be wrong. Specs, rarity and value ranges are estimates, not valuations or financial advice."

**T8. §7 Apex Pro**: add:

> "Cancel any time in Google Play › Subscriptions. Cancelling stops the next renewal; you keep Pro until the end of the period you paid for."

Check that this matches the paywall text.

**T9. Footer**: add links to Community Guidelines and Child Safety Standards.

**T10. Governing law**: still left out on purpose (D36). The lawyer decides once the HK company exists.
