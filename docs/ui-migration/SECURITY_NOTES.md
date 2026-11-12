# Security notes (observed, not changed)

These were noticed during the UI migration. Security behaviour is **not** changed without the owner's decision.

## S-1 Dev server exposes the Gemini proxy on the LAN (medium, dev-only)
`vite.config.ts` sets `server.host: true`, so `npm run dev` binds to every network interface. The same file's `apexVisionApiPlugin` answers `POST /api/analyze` by calling Gemini with the developer's `GEMINI_API_KEY`. Anyone on the same Wi-Fi could spend the key while the dev server runs.
- `vite.config.ts` is protected, so it is not changed here.
- The UI-migration scripts start Vite on `127.0.0.1` only.
- **Owner decision:** bind the dev server to localhost by default.

## S-2 Production Supabase fallback in the client (informational)
`src/lib/supabase.ts` falls back to a hard-coded production project URL and anon key when no env vars are set, so every local dev run talks to production. Anon keys are public by design, so this is not a leak, but local testing hits production data. The migration's tests and screenshots block all non-localhost traffic to avoid this.

## S-3 Local dev scans go to the paid production API (informational)
`src/services/aiVisionService.ts` routes local and Capacitor scans to `https://apex-spotter.vercel.app`. A shutter press during UI development spends production scan budget, so automated UI tests must never press the shutter.

## S-4 Reports are stored only in localStorage (product gap)
`ModerationModal` reports never reach a server, so moderation does not work today. See OPEN_QUESTIONS #2.

## S-5 Environment
`VERCEL_AUTOMATION_BYPASS_SECRET` is set in the developer shell, but nothing in the repo uses it. `test:scanner` strips it.

## S-6 Per-user daily AI scan cap is not enforced (high, cost/abuse)
- `/api/analyze` checks `profiles.daily_scans_count`, but nothing increments it: the live `record_car_scan` doesn't (`docs/ui-migration/db/record_car_scan.sql`).
- No code in this repo increments it either. Unless a database trigger does (owner to check; query in OPEN_QUESTIONS B-6), the `USER_DAILY_SCAN_CAP` limit never triggers, so a signed-in user can run unlimited paid scans, subject only to the global budget and provider quotas.
- **Owner decision:** server-side fix with the cofounder. Not changed here. See OPEN_QUESTIONS B-6.

## S-7 Deleted cards are never erased on the server (privacy)
- Because `garage.pending_deletion_until` doesn't exist, server rows of cards a user deletes are never removed. See OPEN_QUESTIONS B-2.
- `docs/store/PRIVACY_POLICY_DRAFT.md:75` promises permanent erasure after 3 days. Review it before any store submission.
