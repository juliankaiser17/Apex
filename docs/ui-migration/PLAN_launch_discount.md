# Plan: launch card discounts in the app

Status: approved by the owner and built (D72, 2026-12-29), from `fef3708` on `ui/street-home`. Not yet tried against real Google Play offers.

## What the user gets
1. They sign in. If their email claimed a card on apexcars.app, the app finds it and links it to that account.
2. If they used another email, they open Settings > "Redeem launch code" and type the `APX-…` code. The same link sits on the Pro screen.
3. Pro Yearly shows the normal price crossed out, their first-year price, and the trial. Example at 40%:
   "7 days free, then $35.99 for the first year, then $59.99 a year. Cancel any time."
4. They pay in Google Play as usual.

The prices always come from Google Play, in the user's own currency. Nothing is typed into the app.

## Rules
- **Never charge full price by surprise.** If the account has a card but Google Play doesn't return its offer, or the
  lookup fails, the screen says so and offers Retry. Buying at full price must be the user's own choice.
- One card per account and one account per card. The server already enforces this, and limits wrong codes to 10 a day.
- The server decides the percentage. The app only asks for the offer with that number.
- Monthly has no discount. People without a card see exactly what they see today.
- Same layout, wording and buttons as now; only the discount lines and the code field are new.
- Nothing shows while Pro is switched off.

## App changes
| File | Change |
|---|---|
| `src/features/pro/launchClaim.ts` (new) | Calls `my_launch_claim` and `redeem_launch_code`, and handles all six answers. Clears on sign-out or account change. |
| `src/features/pro/launchOffer.ts` (new) | Picks the yearly option whose offer id is `launch-<pct>` and reads its trial, first-year and later price. No network, so it is fully testable. |
| `src/features/pro/billing.ts` | Adds the discount to the yearly plan and buys that exact option with `purchaseSubscriptionOption`. Everything else keeps using `purchasePackage`. |
| `src/features/pro/ProPaywallSheet.tsx` | Discounted price, clear fine print, "Have a launch code?" |
| `src/features/onboarding/ProScreens.tsx`, `usePurchaseFlow.ts` | The same price on the trial, plans and out-of-scans screens. |
| `src/features/settings/SettingsGroups.tsx` | "Redeem launch code" row. |

No scanner file, protected file or new package. `@revenuecat/purchases-capacitor` 14.1.0 already has
`purchaseSubscriptionOption`.

## Catching cheats
A changed copy of the app could ask Google Play for the 40% offer. The webhook already stores RevenueCat's events in the
database, so the first version adds a read-only SQL report for the owner. It compares each yearly purchase with that
account's card. It does not cancel anyone automatically, and the webhook is not changed.

To confirm with the first test purchase: which event field names the offer for Google Play (`discount_identifier` is
documented, but the free trial event may leave it empty). If it is empty, the report compares the first paid price.

## Google Play: one correction to the website's notes
`M7_GO_LIVE.md` says "developer-determined" and also "new customers only". An offer can be only one of these.
**Use developer determined.** The app decides who gets it, and someone who bought Pro before linking their card isn't
shut out by Google. The trade-off is that Google won't block a second trial, so the owner report lists repeat trials too.
Each offer needs the tag `rc-ignore-offer`. Without it, RevenueCat could give the discount to everyone.

## Order
1. Owner creates the three offers and checks the database update.
2. Claude builds the app part with offline tests: each percentage, no card, missing offer, failed lookup, wrong code,
   used code, too many tries, account switch, other currencies.
3. Full checks: types, lint, build, `check:protected`, scanner tests, e2e, light and dark screenshots.
4. Owner builds an internal-testing AAB and makes one test purchase per card as a license tester.
5. Only then: turn Pro on for everyone, set `proLive = true` on the website and republish it.

## Not included
iPhone (needs Apple's own offers later) and the confirmation email.
