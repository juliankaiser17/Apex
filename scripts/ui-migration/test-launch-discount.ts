/**
 * Launch card discounts (PLAN_launch_discount.md): offer picking, what a tap buys, the server's answers, wording.
 * Offline, fake store and server. Run: tsx scripts/ui-migration/test-launch-discount.ts (part of test:onboarding)
 */
import { readFileSync } from 'node:fs';
import {
  applyLaunchClaim, claimWith, findLaunchDeal, needsFullPriceOk, normalizeLaunchCode, optionToBuy, plainOption, redeemWith,
  type LaunchRpc, type StoreOption,
} from '../../src/features/pro/launchOffer';
import { firstYearFinePrint, trialFinePrint } from '../../src/features/onboarding/flow';
import type { ProOffering } from '../../src/features/pro/billing';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const UID = 'd168e77d-fae0-4eb4-85e7-466a65cac6e8';
const OTHER = '4d8ec738-31cb-4c38-84ed-471cf2f1d933';

const week = { billingPeriod: { unit: 'DAY', value: 7 } };
const launch = (pct: number, price: number, formatted = `$${price}`, period = { unit: 'YEAR', value: 1 }, cycles: number | null = 1): StoreOption => ({
  id: `annual:launch-${pct}`, isBasePlan: false, freePhase: week,
  introPhase: { billingPeriod: period, billingCycleCount: cycles, price: { formatted, amountMicros: price * 1e6 } },
});
const base: StoreOption = { id: 'annual', isBasePlan: true, freePhase: null, introPhase: null };
const trial: StoreOption = { id: 'annual:free-trial', isBasePlan: false, freePhase: week, introPhase: null };
const product = { defaultOption: trial, subscriptionOptions: [base, trial, launch(15, 50.99), launch(25, 44.99), launch(40, 35.99)] };
const offering = (): ProOffering => ({
  mock: false,
  monthly: { id: '$rc_monthly', kind: 'monthly', priceString: '$8.99', price: 8.99, currency: 'USD', trial: null, trialPeriod: null },
  annual: { id: '$rc_annual', kind: 'annual', priceString: '$59.99', price: 59.99, currency: 'USD', trial: '7-day free trial', trialPeriod: { value: 7, unit: 'day' } },
});

// ── the offer ──
for (const [pct, price] of [[15, '$50.99'], [25, '$44.99'], [40, '$35.99']] as const) {
  const o = applyLaunchClaim(offering(), product, { kind: 'claim', pct, uid: UID });
  check(`${pct}% card: its own first-year price, trial kept, full price unchanged`,
    o.launch?.state === 'ready' && o.annual?.launch?.priceString === price && o.annual.priceString === '$59.99' && eq(o.annual.trialPeriod, { value: 7, unit: 'day' }), o);
  const buy = optionToBuy(o.annual!.launch!, product, UID);
  check(`${pct}% card: buys launch-${pct}`, buy.kind === 'option' && buy.option.id === `annual:launch-${pct}`, buy);
  check(`${pct}% card: monthly has no discount`, !o.monthly?.launch);
}
{
  const o = offering();
  check('no card: the offering is untouched', applyLaunchClaim(o, product, { kind: 'none' }) === o);
  check('no card: buys the package as before', optionToBuy(null, product, UID).kind === 'package');
  const f = applyLaunchClaim(offering(), product, { kind: 'failed' });
  check('failed check: said, no discount shown, buying not blocked', f.launch?.state === 'check_failed' && !f.annual?.launch && !needsFullPriceOk(f, 'annual', false));
}
{
  const o = applyLaunchClaim(offering(), { defaultOption: trial, subscriptionOptions: [base, trial] }, { kind: 'claim', pct: 40, uid: UID });
  check('offer missing: said, and annual waits for "Buy at full price"', o.launch?.state === 'unavailable' && !o.annual?.launch && needsFullPriceOk(o, 'annual', false) && !needsFullPriceOk(o, 'annual', true) && !needsFullPriceOk(o, 'monthly', false), o);
}
const deal = (x: StoreOption) => findLaunchDeal({ subscriptionOptions: [x] }, 40, UID, 59.99);
check('another currency: the store’s own text', findLaunchDeal({ subscriptionOptions: [launch(40, 2399, '₹2,399.00')] }, 40, UID, 3999)?.priceString === '₹2,399.00');
check('no trial phase: still a deal, without a trial', deal({ ...launch(40, 35.99), freePhase: null })?.trialPeriod === null);
check('12 months counts as the first year', deal(launch(40, 35.99, '$35.99', { unit: 'MONTH', value: 12 }, null)) !== null);
check('refused: one month, two years, not cheaper, no price phase',
  [launch(40, 2.99, '$2.99', { unit: 'MONTH', value: 1 }), launch(40, 35.99, '$35.99', { unit: 'YEAR', value: 1 }, 2), launch(40, 59.99), { ...launch(40, 1), introPhase: null }].every(x => deal(x) === null));
check('launch-4 is not launch-40', findLaunchDeal(product, 4, UID, 59.99) === null);

// ── buying ──
{
  const d = findLaunchDeal(product, 40, UID, 59.99)!;
  check('another account: refused', optionToBuy(d, product, OTHER).kind === 'refuse' && optionToBuy(d, product, null).kind === 'refuse');
  check('offer gone since it was shown: refused, never the full price', optionToBuy(d, { defaultOption: trial, subscriptionOptions: [base, trial] }, UID).kind === 'refuse');
  check('price changed since it was shown: refused', optionToBuy(d, { ...product, subscriptionOptions: [launch(40, 39.99)] }, UID).kind === 'refuse');
}
{
  const bad = { defaultOption: launch(40, 35.99), subscriptionOptions: [base, trial, launch(40, 35.99)] };
  const b = optionToBuy(null, bad, UID);
  check('tag forgotten in Play: people without a card get the normal trial', plainOption(bad)?.id === 'annual:free-trial' && b.kind === 'option' && b.option.id === 'annual:free-trial', b);
  const b2 = optionToBuy(null, { ...bad, subscriptionOptions: [base, launch(40, 35.99)] }, UID);
  check('…or the base plan when there is no trial offer', b2.kind === 'option' && b2.option.id === 'annual', b2);
}

// ── the server ──
const fake = (answers: Record<string, { data?: unknown; error?: unknown } | 'throw'>) => {
  const calls: unknown[] = [];
  const rpc: LaunchRpc = async (fn, args) => {
    calls.push([fn, args ?? null]);
    const a = answers[fn];
    if (a === 'throw' || !a) throw new Error('network');
    return { data: a.data ?? null, error: a.error ?? null };
  };
  return { rpc, calls };
};
const main = async () => {
  const me = () => UID;
  const linked = fake({ my_launch_claim: { data: [{ discount_pct: 40, redeemed: true }] } });
  check('card already linked: used, not linked again', eq(await claimWith(linked.rpc, me), { kind: 'claim', pct: 40, uid: UID }) && linked.calls.length === 1);
  const byMail = fake({ my_launch_claim: { data: [{ discount_pct: 25, redeemed: false }] }, redeem_launch_code: { data: [{ status: 'redeemed', discount_pct: 25 }] } });
  check('card found by email: linked without a code', eq(await claimWith(byMail.rpc, me), { kind: 'claim', pct: 25, uid: UID }) && eq(byMail.calls[1], ['redeem_launch_code', { p_code: null }]), byMail.calls);
  check('no card', eq(await claimWith(fake({ my_launch_claim: { data: [] } }).rpc, me), { kind: 'none' }));
  const guest = fake({});
  check('guest: none, no call', eq(await claimWith(guest.rpc, () => null), { kind: 'none' }) && guest.calls.length === 0);
  check('server error or no network: failed, never "none"',
    (await claimWith(fake({ my_launch_claim: { error: { code: '42501' } } }).rpc, me)).kind === 'failed' && (await claimWith(fake({ my_launch_claim: 'throw' }).rpc, me)).kind === 'failed');
  check('found but not linked: failed', (await claimWith(fake({ my_launch_claim: { data: [{ discount_pct: 25, redeemed: false }] }, redeem_launch_code: 'throw' }).rpc, me)).kind === 'failed');
  let id = UID;
  const switching: LaunchRpc = async () => { id = OTHER; return { data: [{ discount_pct: 40, redeemed: true }], error: null }; };
  check('account switched meanwhile: failed', (await claimWith(switching, () => id)).kind === 'failed');
  for (const status of ['not_signed_in', 'code_not_found', 'claim_taken', 'account_has_claim', 'too_many_attempts'] as const)
    check(`code answer ${status}`, eq(await redeemWith(fake({ redeem_launch_code: { data: [{ status, discount_pct: null }] } }).rpc, 'APX-7K2M-XMH9'), { status, pct: null }));
  check('code answer redeemed', eq(await redeemWith(fake({ redeem_launch_code: { data: [{ status: 'redeemed', discount_pct: 15 }] } }).rpc, 'x'), { status: 'redeemed', pct: 15 }));
  check('unknown answer or error: error', (await redeemWith(fake({ redeem_launch_code: { data: [{ status: 'huh' }] } }).rpc, 'x')).status === 'error' && (await redeemWith(fake({}).rpc, 'x')).status === 'error');

  check('codes: any case, spaces or no dashes', ['apx-7k2m-xmh9', ' APX 7K2M XMH9 ', 'apx7k2mxmh9'].every(c => normalizeLaunchCode(c) === 'APX-7K2M-XMH9'));
  check('codes: typos never reach the server', ['', 'APX-7K2M', 'APX-7K2M-XMH0', 'APX-7K2M-XMH99', 'speedhk'].every(c => normalizeLaunchCode(c) === null));

  check('fine print with a card', trialFinePrint({ value: 7, unit: 'day' }, '$59.99', '$35.99') === '7 days free, then $35.99 for the first year, then $59.99/year. Auto-renews. Cancel anytime in Google Play.');
  check('fine print without a card: as before', trialFinePrint({ value: 7, unit: 'day' }, '$59.99') === '7 days free, then $59.99/year. Auto-renews. Cancel anytime in Google Play.');
  check('fine print, card without a trial', firstYearFinePrint('$35.99', '$59.99') === '$35.99 for the first year, then $59.99/year. Auto-renews. Cancel anytime in Google Play.');

  const billing = readFileSync('src/features/pro/billing.ts', 'utf8');
  const buy = billing.slice(billing.indexOf('async function purchaseFromStore('), billing.indexOf('export async function restore('));
  const at = ['ensureBillingUser(p)', 'optionToBuy(pkg.launch ?? null, aPackage.product, wantUser)', "'refuse'", 'purchaseSubscriptionOption({ subscriptionOption: choice.option })', 'purchasePackage({ aPackage })'].map(x => buy.indexOf(x));
  check('purchase: account check, then the choice, then the store', at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), at);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
};
void main();
