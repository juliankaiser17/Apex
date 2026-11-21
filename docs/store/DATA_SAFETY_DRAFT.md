# Google Play Data safety form — DRAFT checklist

> **DRAFT for the owner and a lawyer. Not legal advice.** Written 2026-11-21 from the code and the live database
> settings. Google's form wording changes; answer in the Play Console with this as a guide. "Shared" in Google's sense
> means sent to a third party that is not acting as our service provider; data sent to processors acting for us
> (Supabase, Vercel, the AI provider, RevenueCat) is "collected", not "shared". [Lawyer: confirm this reading for
> the map-lookup services, which receive positions under their own terms.]

## Overview answers
| Question | Answer |
|---|---|
| Does the app collect or share user data? | Yes |
| Is all data encrypted in transit? | Yes (all services are HTTPS) |
| Can users request deletion? | Yes — in the app (Settings › Delete account). A web deletion page is also required: [OWNER URL]. **Fix L1 before declaring full deletion.** |
| Independent security review | No |
| Families / target audience | 13+ (see OQ-22). Do not include under-13 in the target audience. |

## Data types
| Type (Play category) | Collected | Shared | Required / optional | Why | Notes |
|---|---|---|---|---|---|
| Location › Precise location | Yes | **Yes?** [lawyer] | Optional | App functionality (spots, nearby cars, place names) | Exact position stored owner-only; others see 0.8–2.5 km after 5 min or nothing. Sent to Nominatim / BigDataCloud for place names. |
| Location › Approximate location | Yes | No | Optional | App functionality | city / country of cards are public |
| Personal info › Email address | Yes | No | Required | Account management | |
| Personal info › Name | Yes | No | Optional | App functionality (display name) | |
| Personal info › User IDs | Yes | No | Required | Account management, fraud prevention | |
| Personal info › Other info | Yes | No | Optional | App functionality | bio, driver title, dream car |
| Financial info › Purchase history | Yes (when Pro is on) | No | Optional | App functionality (subscription), payments to creators | via RevenueCat / Google Play; no card details |
| Messages › Other in-app messages | Yes | No | Optional | App functionality | not end-to-end encrypted |
| Photos and videos › Photos | Yes | No | Optional (needed to scan) | App functionality | scan photos to the AI provider (processor); card photos and posts stored |
| Photos and videos › Videos | Yes | No | Optional | App functionality | posts only |
| App activity › App interactions | Yes | No | Required | App functionality, fraud prevention | scans per day, follows, likes, posts, rate-limit counters |
| App activity › Other user-generated content | Yes | No | Optional | App functionality | captions, comments, reports |
| App info and performance › Crash logs / Diagnostics | No | — | — | — | no crash SDK; server request logs only |
| Device or other IDs | Yes | No | Required | Fraud prevention, security | IP address in server logs and limits [lawyer: Google files IP under device IDs or not] |
| Web browsing, Contacts, Calendar, Health, Audio, Files | No | — | — | — | |
| Advertising ID | No | — | — | — | no ads SDK |

## Before submitting
1. Decide the AI provider in production (Gemini or Cloudflare) and its data-use terms.
2. Apply the A4 fixes L0 (photo metadata) and L1 (deletion of files) or describe the gaps honestly.
3. Privacy policy URL that matches `PRIVACY_POLICY_DRAFT.md` after the lawyer's review.
4. Re-check this form when Apex Pro and creator attribution go live (purchase history; install referrer is "App
   activity › Other actions"? [lawyer]).
