# Risk register

> **DRAFT — FOR LAWYER REVIEW.** Status as of 2026-11-26. Evidence for each "Built" item is in `PROGRAM_LOG.md`.
> Severity: **High** (legal or store action likely if unaddressed), **Med**, **Low**.

| # | Risk | Sev | What we built | What's left | Owner |
|---|---|---|---|---|---|
| 1 | Gemini free tier used for UK/EEA users and minors (Gemini terms, verified) | High | Key removed; offline proof that no path calls Gemini without it (A1) | `VLM_FIRST_ENABLED=false`; live log check | Owner |
| 2 | Reports went nowhere while the app said they were received; no real blocking (Play UGC policy) | High | Server reports, success only after save, blocks both ways, auto-hide (A2) | Ship 1.0.19 | Owner (release) |
| 3 | No moderation or enforcement; CSAE handling | High | Admin queue, warn/suspend/ban, audit log, evidence kept (A3); CSAM procedure draft | Admin user; daily checks; alert; lawyer on retention and reporting routes | Owner, lawyer |
| 4 | Simulated Hunts: fake participants and XP, chasing cars | High | Hidden in release (A4) | Real server, safety screens and speed lock before return | Product |
| 5 | Plates, faces and GPS in posts (HK doxxing, UK GDPR) | High | Video metadata wiped; required check; blur editor baked into the upload (A5) | **Scan card photos** not blurred (protected); automatic detection | Guard window |
| 6 | Exact locations public | — | Checked: the public point is 0.8–2.2 km off; the true point is owner-only (withdrawn) | None | — |
| 7 | OSM tiles and Nominatim policy (credit hidden, no app ID, no rate limit) | Med | Credit visible; provider switchable; Nominatim 1/s plus cache (A6) | Keyed provider; app User-Agent (protected config) | Owner |
| 8 | Images of unknown source in the app and the store listing; a real person's face as default avatar | Med | Inventory; own default avatar (A7) | Prove or replace the screenshot photos and `auth-bg.jpg`; delete unused images | Owner |
| 9 | Age: no check while Terms promise one; OSA children's duties | High | Options and mechanism design (AGE_DECISION) | Owner decision, then build | Owner |
| 10 | Legal pages out of date (Gemini, moderation, brands, virtual items, accuracy) | Med | Exact v2.1 changes, Child Safety and Guidelines drafts | Lawyer review, then publish | Owner, lawyer |
| 11 | Google Fonts CDN sends IP addresses to Google | Low | Listed in privacy §4 | Self-host or keep disclosed | Dev |
| 12 | Accuracy claims (market value, specs) | Med | — (catalogue cards: "Est. Market Value Range" in detail) | "Est." on RelicCard (A8b) | Dev |
| 13 | Unexpected AI bills | Low | Cloudflare Free plan hard-stops; app daily budget, fails closed | Never upgrade to Workers Paid without a budget alert | Owner |
| 14 | Terms not accepted before posting (Play UGC) | Med | — | Versioned acceptance (A8b) | Dev |

All laws, policies and dates cited in these documents are **UNVERIFIED** unless `PROGRAM_LOG.md` records a check with a URL and date.
