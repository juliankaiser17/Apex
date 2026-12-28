# Protected-change window 13: the 3 old scanner test failures

> Status: **approved by the owner 2026-12-29, with all three recommendations. Guard opened by the owner and the edits
> applied the same day** (`PROTECTED_WINDOW_13.patch`, start commit `21e1c7c`). Committed and re-protected on `ui/street-home`.
> `api/analyze.js` was rebuilt by the owner on 2026-12-29 (Haiku tests on the built file: 84/84). Not pushed or deployed,
> so the live scanner is unchanged.
>
> **What differs from the plan below:**
> - B2 only settles ties. A first version also reordered cars and turned a 911 Turbo into a 718 Boxster.
> - B5 (new): a readable 650S or 675LT badge decides between those two. Without one, the answer stays open.
> - B6 (new): the Chiron Pur Sport came out as Super Sport, and a plain "Chiron" too. Both fixed.
> - A plain "Huracán" now uses the filled record (602 hp), not its unfilled duplicate.
> - `src/api/claude/catalogueMatch.ts` (not protected) recognises the new "Not known" marker.
> - `test_fine_grained_regression`: case 5 gets a 650S badge plus a no-badge check, and case 17 no longer fails for its
>   correct answer. `test_m4_csl_collapse_prevention` now expects the exact version for five cars.
>
> **Still open:** a plain "Audi R8" becomes the V10 Performance (there is no base R8 record). In
> `test_targeted_release_matrix`, Jesko gives no model and 458 gives 458 Speciale; that test only prints these.
> Method: offline runs only. "Tried" means the edit was made in a throwaway copy outside the repo and the test was run.
> The code below is used by the Gemini and Cloudflare scan routes. Which route production uses today was not checked.

## What is really wrong
| # | Problem | Seen by users? | Cause |
|---|---|---|---|
| 1 | A plain "Corvette" or "Corvette C8" becomes a **Corvette Z06, 670 hp** | Can be | `canonicalVehicleRegistry.ts` ~879 lists `corvette`, `corvette c8`, `c8 corvette`, `chevrolet corvette` as names for the Z06 |
| 2 | "Porsche 911" and "911 Carrera" get **filler specs** (450 hp, 290 km/h) | Can be | Two 992 Carrera records. The names point to the unfilled `porsche-911-carrera`, not the real `porsche-911-carrera-992` (379 hp) |
| 3 | **67 of 226 records** carry the same filler specs (OQ-33) | Can be | Never filled in. Also `power_hp \|\| 500`, `torque_nm \|\| 500` and so on: blanking a value today would show 500 hp instead |
| 4 | Mustang and NSX give no model | Can be | Unfilled records with no visual fingerprint. A rival with a fingerprint but **no evidence** (Ford GT, Integra) outranks them, and then no model is accepted. 60 records have neither specs nor fingerprint |
| 5 | Rear light text is lost for rear traits | Can be | `evidenceNormalizer.ts`: "led strips" counts as a headlight word, and rear traits drop any clause with one, even "Rear: two vertical LED strips" |
| 6 | "Mclaren" instead of "McLaren" | Can be | `hierarchicalClassifier.ts` ~869: no spelling entry, so only the first letter is made a capital |

`test_fine_grained_regression.ts` stops at its first failure. With that stop removed, **three more cars fail** on the
unchanged code:

| Car | Result | Cause |
|---|---|---|
| Porsche 911 GT3 RS | No model | It has 3 pieces of evidence and the Cayman GT4 RS has 2, but both scores hit the 0.99 cap, so it counts as a tie |
| McLaren 650S Spider | McLaren Artura | The Artura gets "model-specific" credit for doors and a roofline that the 650S also has |
| Lamborghini Huracán | No model | "Dual Y-shaped daytime running light" is not recognised as the Huracán's Y-shaped light |

## Fix, step A: small and safe
| Edit | File | Tried? |
|---|---|---|
| A1. Point `porsche 911`, `911`, `porsche 911 carrera`, `911 carrera` to `porsche-911-carrera-992` | `canonicalVehicleRegistry.ts` | Yes: both name checks pass |
| A2. In the rear zones, drop a headlight clause only if it does not also say rear or taillight | `evidenceNormalizer.ts` | Yes: `test_registry_and_prompt_invariants` passes |
| A3. Add `mclaren` → `McLaren` | `hierarchicalClassifier.ts` | Yes: that check passes |
| A4. Move the four plain Corvette names from the Z06 to the Stingray | `canonicalVehicleRegistry.ts` | No |
| A5. Filler specs: return 0 ("Not known" on the card) when the record says "OEM Verified Spec", and remove the made-up 500 / 300 / 3.5 / 1500 fallbacks | `canonicalVehicleRegistry.ts` | No. Check first that nothing divides by or ranks on these |

## Fix, step B: changes how a winner is picked
Each needs its own before and after run of the whole scanner suite, because it can move other cars.
| Edit | File |
|---|---|
| B1. A rival with zero evidence may not outrank the car the AI named with evidence (Mustang, NSX) | `hierarchicalClassifier.ts` |
| B2. Two scores at the cap: the one with more model-specific evidence wins (GT3 RS) | `hierarchicalClassifier.ts` |
| B3. Mark the Artura's doors and roofline as shared by the family (650S) | `fineGrainedModelDiscriminator.ts` |
| B4. Accept "daytime running light" wording for the Y-shaped light (Huracán) | `fineGrainedModelDiscriminator.ts` |

## Tests that expect the wrong thing
| Check | Suggestion |
|---|---|
| Skyline → "Skyline GT-R"; Huracán → "Huracán LP 610-4" | The test cars are exactly these. Accept the full name |
| R8 → "R8 V10 Performance"; Chiron → "Chiron Super Sport" | Accept only if the test car is that version. A plain "Audi R8" or "Bugatti Chiron" also gets the top version's name and power, the same fault as the Corvette. Real base records are the proper fix |
| 650S → no model (first test) | A later rule refuses to choose between 650S and 675LT without proof. Update the test, unless a readable "650S" badge should count as proof (recommended: count it) |
| `test_fine_grained_regression` stops at the first failure | Let it list every failure, so none stay hidden |

## Owner decisions
1. Filler specs: show "Not known" (recommended), or wait until real specs are filled in?
2. A plain "Corvette": the Stingray (recommended), or no exact version?
3. A readable "650S" badge counts as proof (recommended)?

## Order
1. The owner lifts the guard for the four `src/ai-engine` files above and the two test files.
2. Step A, full offline scanner suite, commit. Then B1 to B4 one at a time, with the suite after each.
3. The owner runs `npm run build:api`; Claude re-protects the files and updates the checksums.
4. Real photos: the owner scans a Corvette, a 911, a Mustang and a McLaren before release.

## Limits
- After A1 to A3 only one of the three files is green. The other two need step B and the test updates.
- Cards already saved keep the numbers they were saved with.
- These tests use written descriptions, not photos, so passing them does not prove accuracy on real scans.
