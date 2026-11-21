# Apex: what costs money, and the alerts to set (A3.5; written 2026-11-21)

Read-only report. Numbers marked **estimate** come from the code, not from a bill. Prices change: check each pricing
page before you rely on a figure (links at the end). Nothing here was measured on the live services.

## 1. AI per scan (the biggest variable cost)
**What runs (from the code):** the beta pipeline is "VLM first" (`src/ai-engine/v2/vlmFirstEngine.ts`, protected):
- Call 1, always: `gemini-3.5-flash` (hard-coded primary model in that file), one image + a ~1,530-character prompt,
  JSON answer, `maxOutputTokens 2048`, thinking off (`thinkingBudget: 0`).
- Call 2, only when the first answer is unsure: `gemini-3.1-flash-lite` (second opinion). The engine allows at most 2
  AI calls per scan (`MAX_GEMINI_REQUESTS_PER_SCAN <= 2`).
- No AI call: a repeat of the exact same photo within 24 hours on the same server instance (image-hash cache), and
  every request refused by the limits (they run before the AI).

**Tokens per call (estimate):** prompt text ≈ 400 tokens (1,533 characters / 4); the photo (the phone sends 1280 px
JPEG) ≈ 1,100 tokens at Gemini's default image resolution; so **≈ 1,500 input tokens**. The answer is a short JSON
object, **≈ 300 output tokens**. The code reads `usageMetadata` (real counts) in `geminiProvider.ts` but does not
store it anywhere you can see; Google's billing page shows the real totals.

**Cost (estimate, standard paid tier, prices found 2026-11-21):**
| | Input $/1M | Output $/1M | Per call | Per 1,000 scans |
|---|---|---|---|---|
| `gemini-3.5-flash` (every scan) | 1.50 | 9.00 | ≈ $0.0050 | ≈ **$5.00** |
| `gemini-3.1-flash-lite` (second opinion, some scans) | 0.25 | 1.50 | ≈ $0.0008 | + up to $0.80 |
| **Total** | | | | **≈ $5–6 per 1,000 scans** |

- At the planned caps: free user 10 scans a day ≈ $0.06 a day at most; Pro 30 ≈ $0.18 a day at most.
- **Worst case per day = the global budget:** `GLOBAL_DAILY_SCAN_BUDGET` (default 500) × ≈ $0.006 ≈ **$3 a day,
  ≈ $90 a month** — only once window 2 makes the budget real (today it is per server instance, so there is no real
  ceiling; see `proposals/PROTECTED_WINDOW_2.md`). Raise it deliberately as users grow.
- **Not covered by any budget until window 2 ships: `/api/scans/ingest`.** It is deployed (every file in `api/`
  becomes a function), takes an image from anyone, with no sign-in, no limit and no budget, and sends it to the AI
  with the server's keys (its only cap is a per-instance $25-a-day estimate). The app never calls it. Window 2
  retires it (410). Until then, the only way to stop it is `VISION_SCANNING_ENABLED=false` (section 6).
- A cheaper primary model would cut this by about 5× (3.1 Flash-Lite as primary); that is a scanner-accuracy decision
  (protected AI engine), not made here.

## 2. Supabase (database, storage, bandwidth)
| Charges for | Apex today | Watch |
|---|---|---|
| Plan | Must be **Pro** before the creator launch (Part E), **spend cap on** | the spend cap stops surprise overage; with it on, the project slows / pauses features at the quota instead of billing |
| Database size | tiny (11 profiles, 13 cards on 2026-11-21) | counters from A3 are pruned daily |
| File storage (`social-media` bucket) | photos ≤ 300 KB + thumbnail; videos ≤ 50 MB / 60 s (sizes the app makes; the server allows 2 MB a photo) | upload limits from A3 (per user a day: 120 files, 10 videos, 200 MB; counted on Storage's own write, by declared type and real size); orphan report `apex_orphan_media_report()` |
| Egress (bandwidth: every photo / video someone views) | public bucket, served from Supabase | the largest storage-side cost driver; videos dominate. Reads cannot be counted in the database (PostgREST runs reads in read-only transactions), so the guards are: the spend cap and an egress alert (section 5), the owner switches of `read_limits.sql` (pause signed-out requests, block an account or network; review fix 10), and the structural fix below |
| **Card photos inside the database** | every card stores its full scan photo as text in `garage.image_url` (~1 MB per card, 13 of 13 cards on 2026-11-21) | every Feed / profile read of `garage(*)` downloads ~1 MB per card shown (database egress), and 1,000 users × 20 cards ≈ 20 GB of database (the Pro plan includes 8 GB). Fix: photo to storage as a ≤300 KB file (protected store; SECURITY_AUDIT L0) |
| Realtime, auth (monthly active users) | chat, follows, friend requests | well inside Pro quotas at this size |

## 3. Vercel (functions)
- Functions: `/api/analyze` (scans, up to ~35 s each), `/api/p/[id]` (post links, cached 5 minutes at the CDN),
  `/api/missions/claim`, `/api/account/delete`, `/api/admin/ai-control`, `/api/scans/*`, and Part C's webhook.
- Charges for: function invocations and run time (GB-hours), bandwidth.
- **Plan:** Vercel's free Hobby plan is for non-commercial use only; once Apex sells subscriptions it needs a paid
  plan. (Owner / lawyer to confirm for your setup.)
- **Firewall rule to add (dashboard, no code):** rate-limit `/api/p/*` and `/api/analyze` per IP (for example 60 a
  minute). The code now limits `/api/p` per instance (A3.3) and `/api/analyze` per user / IP once the migration is
  applied; the firewall rule stops floods before a function even starts.

## 4. RevenueCat and Google Play (Part C)
- RevenueCat: free up to a monthly tracked revenue threshold, then a percentage of revenue (check their pricing page).
- Google Play: service fee on subscriptions (15 % in the first year of a subscriber under Google's current terms;
  the payout report stores the rate as a column so it can change).
- No purchases run in tests (sample webhook payloads only).

## 5. Alerts the owner should set (Part E)
1. **Google Cloud billing** (the project that owns `GEMINI_API_KEY`): a budget with email alerts at 50 %, 90 %, 100 %,
   e.g. a $50 monthly budget to start. Optionally cap the API quota per day in the Cloud console.
2. **Supabase:** Pro plan, spend cap on, usage e-mails on; check Reports → Storage / Egress weekly at launch. Keep
   API "Max rows" at 1000: the store reads up to 1000 of a user's own cards in one request (`useApexStore.ts`), so a
   lower number would silently hide cards. In an egress incident, use the switches in `db/APPLY_read_limits.md`.
3. **Vercel:** Spend Management with a monthly amount and a notification; the firewall rule in section 3.
4. **RevenueCat:** webhook failure notifications on (so Pro status never silently stops updating).
5. **Daily look (2 minutes, SQL editor, read-only)** after the A3 migration:
   `select split_part(bucket, ':', 2) as kind, sum(hits) from public.apex_rate_counters where window_start > now() - interval '1 day' group by 1;`

## 6. Kill switches (from the code)
- `GLOBAL_DAILY_SCAN_BUDGET=0` → every `/api/analyze` scan answers "Scanner is busy, try again later" (after window
  2). It does **not** stop `/api/scans/ingest` (no budget there) until window 2 retires that endpoint.
- `VISION_SCANNING_ENABLED=false` → maintenance message on `/api/analyze`; on `/api/scans/ingest` the paid provider
  is skipped and a mock answer is returned (works today; the only switch that stops both).
- `GEMINI_SCANNING_ENABLED=false` / `CLOUDFLARE_SCANNING_ENABLED=false` → same for that provider only (works today).
A Vercel env change needs a redeploy to take effect.

Sources: [Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing),
[Google Cloud Agent Platform pricing](https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing),
[Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite).
