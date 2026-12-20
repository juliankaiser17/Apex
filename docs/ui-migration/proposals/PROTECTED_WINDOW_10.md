# Window 10 (D59): CarNET cards for cars outside the catalogue. FOR OWNER REVIEW, nothing applied

Status 2026-12-20: R1–R6 answered by the owner (see "Owner answers" below). Waiting for the owner's OK on the final
rarities before any migration code or guard lift.

Status 2026-12-17: step 2 of the window 10 plan (seed tables and worked examples). **STOP here for review.** No guard
is lifted, nothing is applied or deployed. After your answers I write the migration, the unprotected server code and
the tests. The protected edits below then go in one guard-lift window, using the usual 3-commit pattern.

Decided by you on 2026-12-14 (not re-asked):
- the make check: an outside answer is used only when the pipeline names the same make;
- the rarity priority: server model rule > model override > make tier + classic bump > common;
- the legendary cap: mythic stays catalogue-only;
- the classic bump: +1 if the generation ended before 1995, +2 if it ended before 1975;
- an unknown make gives common and goes on the review list;
- the cards get the CarNET credit, no specs, and are clearly not catalogue collectibles.

## Owner answers, 2026-12-20 (these replace the recommendations in the table below)
- **R1:** keep the make list, except for R5.
- **R2:** keep the strict cut-offs: +1 if the generation ended before 1995, +2 if it ended before 1975.
- **R3:** yes. The classic bump also applies to server model rules (E30 M3 → epic). Legendary stays the cap.
- **R4:** add every listed override, including Citroën DS → rare, plus Countach → legendary, Miura → legendary,
  Skyline GT-R (R32–R34) → epic, Supra A80 → epic and NSX (first generation) → epic. **Overrides are final:** no
  classic bump on top.
- **R5:** Ferrari, Lamborghini and McLaren drop to **rare**, matching the catalogue's Ferrari Roma. Old models still
  get the bump, and the icons come from overrides. Rolls-Royce stays epic.
- **R6:** 0.85 for now. Check again after the owner's own photo test.

**What this changes in the 2026-12-14 order.** The order was server model rule > override > make tier. Final
overrides only work if they come first. Example: the server rule "supra" gives rare, so with the old order an A80
override to epic would never be reached. **New order: override (final, no bump) > server model rule + bump > make
tier + bump > common, capped at legendary.**

**Overrides for a single generation.** The Skyline GT-R, A80 and NSX overrides apply to one generation each, so each
gets a year window. The override applies only when CarNET's generation years fall inside it:
- Skyline GT-R: R32–R34, 1989–2002;
- Supra: A80, 1993–2002;
- NSX: first generation, 1990–2005.

Outside its window (a 2016 NSX, say), the car goes through the normal rule.

## Questions for you (answered 2026-12-20, see above)

| # | Question | My recommendation |
|---|---|---|
| R1 | The make table below: move any make? | As written. It matches how the catalogue already rates these makes (Macan / Taycan rare, S-Class / Lexus ES uncommon, Corolla / Civic common). |
| R2 | The 1975 boundary is strict. The Citroën DS comes back from CarNET as "1968–1976", so it gets +1 only → **uncommon**. Keep it? | Keep the rule, and give the DS an override (R4) if you want it higher. Moving the boundary changes every car. |
| R3 | The classic bump applies only to the make tier. An E30 M3 hits the server's model rule ("m3" → rare) and gets **rare**, the same as a plain E30 3 Series (uncommon +1). Also bump model-rule results? | **Yes**: bump them too, still capped at legendary. The E30 M3 becomes epic, and the A80 Supra (1993–1996) stays rare because it ended after 1995. |
| R4 | Seed the model overrides with a few performance and icon models that a common make would rate too low? List below. | **Yes**, the list below. Otherwise a Lancer Evolution card is *common*. |
| R5 | Ferrari, Lamborghini and McLaren are **epic** as makes (your "supercar = epic"). The catalogue's own Ferrari Roma is *rare*, so an outside Ferrari California (epic) would outrank it. Keep epic, or rare + classic bump? | **Epic.** Most outside Ferraris and Lamborghinis are older or rarer than the catalogue ones, and the bump still makes a 308 or Countach legendary. |
| R6 | The minimum CarNET probability for outside answers. | **0.85** until your accuracy run on `carnet-test-owner/`. On the 140-photo set it used 20 answers, all the right make. The make check stopped 2 confident wrong ones. 19 of the 20 named the right model family; one 911 was called a 912 (same make and rarity). |

## Make tiers (seed of `make_rarity_tiers`)
Makes are matched normalised, the same as `normMake` in `src/api/carnet/carnetMapping.ts`:
- lower case, accents removed, anything else becomes a space;
- aliases: mercedes / mercedes amg → mercedes benz, vw → volkswagen, rolls → rolls royce.

| Tier | Makes |
|---|---|
| **common** (mass market) | Toyota, Honda, Nissan, Hyundai, Kia, Suzuki, Maruti, Maruti Suzuki, Tata, Mahindra, Renault, Dacia, Peugeot, Citroën, Opel, Vauxhall, Ford, Chevrolet, Volkswagen, Škoda, SEAT, Fiat, Mazda, Mitsubishi, Subaru, MG, BYD, Chery, Geely, Haval, Great Wall, Dodge, Chrysler, Jeep, Ram, Buick, GMC, Isuzu, Daihatsu, Proton, Perodua, Lada, Datsun, Tesla, smart, Hindustan, Premier, SsangYong, Changan, Force, GAZ, UAZ, Trabant, ZAZ |
| **uncommon** (premium) | Mercedes-Benz, BMW, Audi, Lexus, Volvo, Jaguar, Land Rover, Infiniti, Acura, Genesis, Cadillac, Lincoln, Alfa Romeo, DS, Polestar, MINI, Cupra, Lancia, Abarth, Saab, Hummer, Rivian, NIO, Zeekr, Hongqi |
| **rare** (sports, luxury and, from R5, supercar makes) | Porsche, Maserati, Aston Martin, Bentley, Lotus, Alpine, Morgan, TVR, Caterham, Ariel, Lucid, AC, Shelby, Maybach, Ferrari, Lamborghini, McLaren |
| **epic** | Rolls-Royce, De Tomaso, Noble, Spyker, Ascari, Bizzarrini |
| **legendary** (hypercar) | Bugatti, Koenigsegg, Pagani, Rimac, Hennessey, SSC, Gordon Murray, Czinger, Zenvo, Aspark, W Motors |

113 makes. Any other make is **common** and appears in the weekly `carnet_unmapped_weekly` list, so it can be added.

## Model overrides (R4, seed of `model_rarity_overrides`; approved 2026-12-20)

| Make | Model (CarNET's name, normalised) | Years | Rarity | Why |
|---|---|---|---|---|
| Mitsubishi | lancer evolution | any | rare | otherwise common |
| Volkswagen | golf gti | any | uncommon | otherwise common |
| Honda | s2000 | any | rare | otherwise common |
| Mazda | rx 7 | any | rare | otherwise uncommon at most |
| Ford | gt40 | any | legendary | the server rule "ford gt" doesn't match "GT40" |
| Toyota | 2000gt | any | legendary | otherwise rare (common +2) |
| Mercedes-Benz | 300 sl | any | legendary | otherwise epic |
| Citroën | ds | any | rare | otherwise uncommon (R2) |
| Lamborghini | countach | any | legendary | otherwise epic (rare +1) |
| Lamborghini | miura | any | legendary | otherwise legendary by the bump; the override makes it independent of CarNET's years |
| Nissan | skyline gt r | 1989–2002 | epic | R32–R34 |
| Toyota | supra | 1993–2002 | epic | A80; replaces the server rule's rare |
| Honda | nsx | 1990–2005 | epic | first generation |

Overrides are **final**: they come before the server model rule and get no classic bump. The new rows are matched on
CarNET's name as written above. For the final match on spelling ("Skyline GT-R" against "GT-R"), see step 7's SQL
test, which uses CarNET's real labels.

### Earlier draft (2026-12-17, replaced)

| Make | Model (CarNET's name, normalised) | Rarity | Why |
|---|---|---|---|
| Mitsubishi | lancer evolution | rare | otherwise common |
| Volkswagen | golf gti | uncommon | otherwise common (the Golf R is already uncommon by the server's model rule) |
| Honda | s2000 | rare | otherwise common |
| Mazda | rx 7 | rare | otherwise uncommon at most |
| Ford | gt40 | legendary | the server rule "ford gt" doesn't match "GT40" |
| Toyota | 2000gt | legendary | otherwise rare (common +2) |
| Mercedes-Benz | 300 sl | legendary | otherwise epic |
| Citroën | ds | rare | only if you want the DS higher (R2) |

An override replaces the make tier. The classic bump still applies (R3), and the result is capped at legendary.

## Worked examples

### Final rarities under the 2026-12-20 rules
Checked with the offline script `w10.mjs` (kept in the session scratchpad). The order is: override (final) > server
model rule + bump > make tier + bump, capped at legendary.

| Car | Card rarity | Why | Change from the 2026-12-17 draft |
|---|---|---|---|
| Ferrari California · T · 2014–2017 | **rare** | make rare (R5) | epic → rare |
| Ferrari 308 · GTB/GTS · 1975–1985 | **epic** | make rare +1 (ended 1985) | legendary → epic |
| Lamborghini Countach · LP400 · 1974–1978 | **legendary** | override | same |
| BMW M3 · E30 · 1986–1991 | **epic** | server rule rare +1 (R3) | rare → epic |
| BMW 3 Series · E30 · 1982–1994 | **rare** | make uncommon +1 | same |
| Citroën DS · 1968–1976 | **rare** | override | uncommon → rare |
| Mercedes-Benz 300 SL · W198 · 1954–1963 | **legendary** | override | epic → legendary |
| Mitsubishi Lancer Evolution · VIII · 2003–2005 | **rare** | override | common → rare |
| Volkswagen Golf GTI · VIII · 2020– | **uncommon** | override | common → uncommon |
| Volvo XC60 · II · 2017– | **uncommon** | make uncommon | same |

Other changes in the examples below under the new rules:
- Lamborghini Urus becomes **rare**, the same as the Roma.
- The A80 Supra becomes **epic** (override).
- The Porsche, Jaguar, Rolls-Royce, Bentley, Lexus, Cadillac, Golf R, Civic and Volvo rows don't change.

The tables below are the 2026-12-17 draft, kept for the record.

### Draft examples (2026-12-17 rules)
**From the 140-photo test set.** These are CarNET's real cached answers (`carnet-results.csv`), run through today's
mapping and the proposed rule. The rule is applied exactly as decided, without R3 or R4.
- 67 answers map to the catalogue (unchanged, today's path).
- 20 would become outside cards.
- 2 are confident but the makes disagree: not used, logged.
- 18 are below 0.85.
- 33 are "Other" or no answer.

| Photo | CarNET answer | Prob. | Card rarity | Why |
|---|---|---|---|---|
| jaguar-e-type-01 | Jaguar E-type · Series 1 · 1961–1968 | 0.98 | **epic** | make uncommon +2 (ended 1968) |
| jaguar-e-type-02 | Jaguar E-type · Series 2 · 1968–1971 | 1.00 | **epic** | make uncommon +2 (ended 1971) |
| porsche-911-01 | Porsche 911 · I (901, 911) · 1963–1973 | 0.98 | **legendary** | make rare +2 (ended 1973) |
| porsche-911-02 | Porsche 912 · I · 1965–1969 (label says 911) | 0.95 | **legendary** | make rare +2 (ended 1969) |
| porsche-911-03 | Porsche 911 · II (911, 930) · 1973–1989 | 1.00 | **epic** | make rare +1 (ended 1989) |
| citroen-ds-01 | Citroën DS · II facelift · 1968–1976 | 1.00 | **uncommon** | make common +1 (ended 1976; see R2) |
| cadillac-escalade-02 | Cadillac Escalade · IV · 2014–2020 | 1.00 | **uncommon** | make uncommon |
| cadillac-escalade-03 | Cadillac Escalade · III · 2006–2014 | 0.98 | **uncommon** | make uncommon |
| cadillac-escalade-04 | Cadillac Escalade · I · 1998–2000 | 0.98 | **uncommon** | make uncommon (ended after 1995) |
| rolls-royce-ghost-01/03 | Rolls-Royce Ghost · I (Series II) facelift · 2014–2020 | 0.96 / 1.00 | **epic** | make epic |
| bentley-continental-gt-02 | Bentley Continental GT · II · 2011–2015 | 0.99 | **rare** | make rare |
| lexus-ls-01/03 | Lexus LS · V facelift · 2021– | 1.00 / 0.99 | **uncommon** | make uncommon |
| volkswagen-golf-02 | Volkswagen Golf R · VIII · 2020– | 1.00 | **uncommon** | server model rule |
| volkswagen-golf-03 | Volkswagen Golf GTI · VIII · 2020– | 0.99 | **common** | make common (R4 → uncommon) |
| toyota-supra-01 | Toyota Supra · IV (A80) · 1993–1996 | 0.88 | **rare** | server model rule |
| honda-civic-04 | Honda Civic · VII facelift · 2003–2006 | 0.99 | **common** | make common |
| mitsubishi-lancer-evolution-01 | Mitsubishi Lancer Evolution · VIII · 2003–2005 | 0.95 | **common** | make common (R4 → rare) |
| mahindra-xuv700-01 | Mitsubishi Outlander · III facelift 3 · 2018– | 0.90 | — | pipeline make would be Mahindra: **not used**, today's result, logged |
| mahindra-xuv700-03 | Polestar 2 · I · 2020–2023 | 0.93 | — | pipeline make would be Mahindra: **not used**, logged |

The test set has no Volvo, no 1990 Corolla, and no Ambassador that CarNET recognised (it calls the Ambassador a GAZ or
"Other"). For the make check above, the photo's labelled make stands in for the pipeline's make.

**Other examples** (CarNET-style input, same rule):

| Car | Card rarity | Why |
|---|---|---|
| Toyota Corolla · VI (E90) · 1987–1992 (a 1990 Corolla) | **uncommon** | make common +1 (ended 1992) |
| Volvo XC60 · II · 2017– | **uncommon** | make uncommon |
| VinFast VF 8 · I · 2022– (make not in the table) | **common** | unknown make → common, listed for review |
| Hindustan Ambassador · Nova · 1990–2014 | **common** | make common (ended after 1995) |
| Maruti Suzuki 800 · II · 1986–2014 | **common** | make common |
| Mercedes-Benz 190 · W201 · 1982–1993 | **rare** | make uncommon +1 |
| BMW 3 Series · E30 · 1982–1994 | **rare** | make uncommon +1 |
| BMW M3 · E30 · 1986–1991 | **rare** | server model rule (R3 → epic) |
| Mercedes-Benz 300 SL · W198 · 1954–1963 | **epic** | make uncommon +2 (R4 → legendary) |
| Ferrari 308 · GTB/GTS · 1975–1985 | **legendary** | make epic +1 |
| Ferrari California · T · 2014–2017 | **epic** | make epic (see R5) |
| Lamborghini Countach · LP400 · 1974–1978 | **legendary** | make epic +1 |
| Lamborghini Urus · I · 2018– | **epic** | make epic |
| Bugatti EB110 · I · 1991–1995 | **legendary** | make legendary |
| Ferrari F40 · 1987–1992, if it weren't in the catalogue | **legendary** | server model rule says mythic, capped |

The examples come from an offline script that applies the same rule (kept in the session scratchpad). After review,
the same cases become the SQL test of `apex_outside_rarity` (step 7).

## The rule as SQL (draft; goes in `2026-12-xx_carnet_outside.sql` after review)
```sql
-- apex_outside_rarity(make, model, years): rarity of a server-confirmed CarNET answer outside the catalogue
--   1. derive_authoritative_rarity(make, model, years) if it isn't common   (today's server model rule)
--   2. else model_rarity_overrides (normalised make + model)
--   3. else make_rarity_tiers (normalised make), else common
--   classic bump (+1 ended < 1995, +2 ended < 1975) on 3 (and on 1-2 if R3 = yes); "2018-" = still built, no bump
--   cap: legendary (mythic stays catalogue-only)
-- Normalisation = normMake / normName: lower, accents folded with translate(), [^a-z0-9]+ → ' ', trimmed, aliases.
```
`record_car_scan` uses it only when all of these hold:
- the scan is a server-confirmed outside answer: a `carnet_answers` row with this `p_image_hash`, a null
  `mapped_canonical_id` and the same normalised make;
- XP and rank points follow from `garage.rarity` through the existing functions, as today;
- nothing comes from the phone.

## Exact protected edits (window 10; for the guard lift after review)

**1. `src/api/analyze.ts`**: one branch next to the window 9 CarNET merge (today lines 924–931).
```ts
      if (carnet.answer && carnet.answer.ids.length > 1) {
        const merged = mergeMultiVariant(responsePayload, carnet.answer, imageSha256, formatScanResponse);
        console.log('[api/analyze] carnet_variant', { agreed: merged.agreed });
        responsePayload = merged.payload;
+     } else if (carnet.outside) {
+       // Window 10 (D59): CarNET named a car outside the catalogue; used only if the pipeline names the same make
+       const merged = await mergeOutside(responsePayload, carnet.outside, { imageSha256, db: supabase });
+       console.log('[api/analyze] carnet_outside', { used: merged.used });
+       responsePayload = merged.payload;
      } else if (carnet.path !== 'off') {
        responsePayload = withSource(responsePayload, 'pipeline');
      }
```
Plus `mergeOutside` added to the existing `./carnet/carnetPath` import (line 20). Then `api/analyze.js` is rebuilt
from `analyze.ts` only, with the same esbuild options, and diffed so that only these lines change.

**2. `src/services/aiVisionService.ts`**: the `not_in_catalogue` branch (today lines 676–694) keeps what the server
sent for CarNET outside cards. Today it drops all of it.
```ts
      rejection_reason: 'not_in_catalogue',
      confidence: typeof r.confidence === 'number' ? r.confidence : 0,
+     recognition_source: typeof r.recognition_source === 'string' ? r.recognition_source : undefined,
+     generation: typeof r.generation === 'string' && r.generation ? r.generation : 'Unknown',
+     year_estimate: typeof r.year_estimate === 'string' && r.year_estimate ? r.year_estimate : 'N/A',
+     color: typeof r.color === 'string' && r.color ? r.color : 'Unknown',
      scan_id: r.scan_id,
```

**3. `src/components/scanner/ScannerModal.tsx`**: the stage label (today line 478).
```ts
      onAnalysisStageResolved(2, isAiGuess
-       ? `${finalMake}${finalModel ? ` ${finalModel}` : ''} · AI guess`
+       ? `${finalMake}${finalModel ? ` ${finalModel}` : ''} · ${aiResult?.recognition_source === 'carnet' ? 'CarNET' : 'AI guess'}`
        : …
```
`yearEstimate` already takes `aiResult.year_estimate` when the catalogue has no years (line 546). For these cards the
server sends the first year ("1961"), and the generation line shows the full range.

**4. Scan RPC `record_car_scan`** (migration): the outside-rarity branch above. `useApexStore.ts` is not changed: it
already passes status, year and image hash.

**Not protected** (normal commits):
- `src/api/carnet/*`:
  - `CARNET_OUTSIDE_ENABLED` (default false) and `CARNET_OUTSIDE_MIN_APP_BUILD` = **38** (1.1.2). Both are already
    in `carnetConfig.ts` (2026-12-17; nothing reads them yet). Window 10 moved to 1.1.2 / 38 on the owner's
    decision, because 1.1.1 / 37 ships without it;
  - the `outside` candidate in `tryCarnet`;
  - `mergeOutside`.
- `RelicCard.tsx`: the card back reads "CarNET · Not a catalogue card".
- `DiscoveryReveal.tsx`: shows generation · years and the credit, and "Volvo · model not in Apex yet" when only the
  make is known.

## After your answers
1. Write the migration and its rollback, apply nothing, and add the SQL test (examples above, the cap, an unknown make,
   XP for one outside card).
2. Write the server code and tests outside the protected list.
3. Ask you for the guard lift and `--no-verify` for edits 1–3, then commit, re-protect, and move GUARD_COMMIT.
4. Rollout, each step on your OK:
   1. migration;
   2. preview deploy and smoke test;
   3. promote with the switches off;
   4. AAB 38 (1.1.2);
   5. `CARNET_ENABLED`, then `CARNET_OUTSIDE_ENABLED`;
   6. watch the weekly views.
