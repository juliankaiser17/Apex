# Window 11: Haiku scanner with estimated specs. edits 1-3 approved and made 2026-12-22, 4-5 open

Everything stays off until `CLAUDE_SCAN_ENABLED=true` is set in Vercel. No paid call has been made; all tests use fake
answers. The exact text of each edit is in `scripts/ui-migration/haiku-protected-edits.mjs`; the tests build the server
handler with its edits in memory, and edits 1-3 are type-checked the same way.

## The protected edits

| # | File | Change | Effect while switched off |
|---|---|---|---|
| 1 | `src/api/analyze.ts` | 2 imports and one block before the pipeline: ask Haiku, return its answer if there is one | none: the test compares the response byte for byte |
| 2 | `src/services/aiVisionService.ts` | keeps the specs, `specs_estimated` and `specs_version` the server sends for a car outside the catalogue (dropped today) | none |
| 3 | `src/components/scanner/ScannerModal.tsx` | uses those specs and the server's rarity on the new card; for a Haiku car outside the catalogue it skips the phone's looser lookup | none |
| 4 | `record_car_scan` (database, inside `2026-12-22_claude_scan.sql`) | new branch 4b2: the saved card gets the same rarity as the reveal, from the server's own row for that photo | none: no rows, no change |
| 5 | `api/analyze.js` | rebuilt from edit 1 with `npm run build:api` (the owner runs it) | none |

Edits 2 and 3 need a new app release (build 40 or later). Older builds still get the right name, without specs, and
the server does not pay for specs they cannot show (`CLAUDE_SPECS_MIN_APP_BUILD`).

Edits 2 and 3 run in the real scanner screen with a pretend camera (`test-claude-screen.mjs`), not yet on a phone.

## Order
1. The owner approves the edits and lifts the guard for files 1-3. Claude applies them, runs every test, re-protects.
2. The owner applies the migration (`db/APPLY_claude_scan.md`) and runs `npm run build:api`.
3. The owner puts `ANTHROPIC_API_KEY` in Vercel and sets a monthly limit in the Claude Console.
4. The paid photo test (about $0.07): `node test-haiku.mjs --live` in `scan-model-test`.
5. The privacy policy names Anthropic as a receiver of scan photos. Check Anthropic's rules for apps used by minors.
6. Deploy, then `CLAUDE_SCAN_ENABLED=true`. After app build 40 is out: `CLAUDE_SPECS_ENABLED=true`.

## Settings (Vercel)
| Name | Default | Meaning |
|---|---|---|
| `CLAUDE_SCAN_ENABLED` | off | Haiku names the car |
| `CLAUDE_SPECS_ENABLED` | off | Haiku writes specs for a car seen for the first time |
| `CLAUDE_DAILY_USD` | 0.50 | limit per UTC day; then today's scanner answers |
| `CLAUDE_TOTAL_USD` | 25 | limit for all days together |
| `CLAUDE_SPECS_MIN_APP_BUILD` | 40 | oldest app build that specs are bought for |

## Expected cost
About $0.0005 per scan and under $0.001 per car seen for the first time (estimates from the price list, not measured on the
API). At 50 scans a day: about $1 a month in total.
