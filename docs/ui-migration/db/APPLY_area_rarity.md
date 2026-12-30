# Apply guide: area rarity v1 (2026-12-30). The owner applies; Claude never does.

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-30_area_rarity.sql` | Every card gets the rarity of its car in the country it was spotted in, from the first scan. | Yes: `…_rollback.sql` puts both functions back exactly (saved in `apex_function_backups`). |
| `src/api/claude/claudePath.ts` (branch commit) | The scanner asks for the area rarity of a car outside the catalogue, so the reveal shows the same tier the card gets. | Yes (git). Safe in either order: without the migration it falls back to today's call. |

## Why
- Live on 2026-12-30, local rarity never ran: it needs a GPS bucket (24 of 461 recent cards had GPS) and skips every
  Claude "outside the catalogue" card (355 of 461). About 96% of cards also say country "Global".
- So every card was the world tier everywhere.

## How the area tier is chosen
1. **Area**: the card's country, else the player's profile country (most profiles have one). Country level only for now.
2. **Prior** (works from the first scan): the world tier moved by
   - the country's car market (`rarity_markets`): high (HK, UAE, Monaco …) premium and exotic cars one tier commoner;
     west (US, UK, Germany …) no change; middle (Czechia, South Africa, Malaysia …) exotics one tier rarer;
     lower (India, Pakistan, Indonesia, Kenya …) premium and exotics one tier rarer;
   - brands sold only in some places (`rarity_make_footprint`), e.g. Maruti outside South Asia, Skoda in the US: +1 or +2;
   - a few models (`rarity_area_models`), e.g. Toyota Fortuner in the US.
   Never more than 2 tiers. A Mythic car stays Mythic. A Legendary car drops at most to Epic. Only a Mythic car is Mythic.
3. **Sightings**: once a country has 200 weighted sightings from 15 players, a car seen 3x more often there than in the
   rest of the world is one tier commoner (3x less often: one tier rarer). One player counts at most 3 times per car
   and country. Existing cards are counted once when the migration runs.
4. **XP**: the world tier's base XP with Module 6's local bonus (+15% per tier rarer here, up to 1.5x; -5% per tier
   commoner, down to 0.9x). Rank, rarest find and the receipt use the card's tier, as before.

All the tables are plain rows: change a market, brand or model with an `update`, no new migration needed.

## Examples (offline test on a copy of the live functions)
| Car | World | India | US (California) | UK | Hong Kong |
|---|---|---|---|---|---|
| Ferrari F40 | Mythic | Mythic | Mythic | Mythic | Mythic |
| Porsche 911 Carrera | Rare | Epic | Rare | Rare | Uncommon |
| Honda Civic | Common | Common | Common | Common | Common |
| Honda Civic Type R | Uncommon | Rare | Uncommon | Uncommon | Common |
| Ferrari Roma | Epic | Legendary | Epic | Epic | Rare |
| Lamborghini Aventador | Legendary | Legendary | Legendary | Legendary | Epic |
| Maruti Suzuki Swift | Common | Common | Rare | Rare | Rare |
| Toyota Fortuner | Common | Common | Rare | Common | Common |
| Ferrari 288 GTO (outside the catalogue) | Legendary | Legendary | Legendary | Legendary | Epic |

## Steps
1. In the SQL editor, paste `migrations/2026-12-30_area_rarity.sql`, run it, expect "Success. No rows returned".
   It stops with "nothing changed" if `record_car_scan` or `claude_record_outside` is not the live 2026-12-22 version.
2. Deploy the branch with the `claudePath.ts` commit (rebuild `api/analyze.js` with `npm run build:api` yourself).

## After (read-only)
```sql
select public.apex_area_rarity('rare', 'Porsche', '911 Carrera', 'in') ->> 'tier';   -- epic
select count(*) from public.rarity_area_sightings;                                    -- > 0 (backfill)
select name from public.apex_function_backups order by 1;                             -- claude_record_outside, record_car_scan
```
Then do one normal scan. The card saves; its rarity is the area tier (see `garage.rarity`).

## Known gaps
- Country level only: California is "United States". States and cities need GPS, which most scans don't send.
- For catalogue cars the reveal still shows the world tier; the saved card has the area tier. Fixing that needs the app
  to show `record_car_scan`'s `rarity` after minting (a protected store file).
- If the scan's IP country differs from the card / profile country (travel, VPN), the reveal and the card can differ.
