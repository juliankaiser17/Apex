/**
 * Launch card discounts (plan docs/ui-migration/PLAN_launch_discount.md): the pure part, no network, runs in Node tests.
 * - The server says which discount an account has (`my_launch_claim`, `redeem_launch_code`; apexcars-site migrations).
 * - Google Play has one offer per discount on the annual base plan: launch-15, launch-25, launch-40, each a free trial
 *   and then a cheaper first year. Every price comes from that offer; nothing is worked out here.
 * - An account with a card whose offer can't be found is told so. It never falls back to the full price silently.
 */
import type { TrialPeriod } from '../onboarding/flow';
import type { ProOffering } from './billing';

// ── the store's options (the parts of RevenueCat's StoreProduct used here) ──
type Phase = { billingPeriod?: { unit?: string; value?: number } | null; billingCycleCount?: number | null; price?: { formatted?: string; amountMicros?: number } | null } | null;
export type StoreOption = { id: string; isBasePlan?: boolean; freePhase?: Phase; introPhase?: Phase };
export type StoreProductOptions = { defaultOption?: StoreOption | null; subscriptionOptions?: StoreOption[] | null };

export type LaunchDeal = {
  pct: number;
  /** RevenueCat's option id, "annual:launch-40" */
  optionId: string;
  /** The account the card is on; the purchase is refused on any other */
  uid: string;
  /** First-year price as Google Play writes it */
  priceString: string;
  trialPeriod: TrialPeriod | null;
};
/** ready: the discount is on the annual plan; unavailable: a card, but no offer from the store; check_failed: not known. */
export type LaunchNoteState = { state: 'ready' | 'unavailable' | 'check_failed'; pct: number | null };

const LAUNCH_ID = /:launch-\d+$/;

/** The free phase as a trial length; null when there is none. */
export function trialPeriodOf(option: StoreOption | null | undefined): TrialPeriod | null {
  const bp = option?.freePhase?.billingPeriod;
  if (!bp || !bp.value) return null;
  const unit = String(bp.unit || '').toLowerCase();
  return unit === 'day' || unit === 'week' || unit === 'month' || unit === 'year' ? { value: bp.value, unit } : null;
}

/** One discounted year, paid once: anything else is not the offer the card promised. */
function isOneYear(p: Phase | undefined): boolean {
  const unit = String(p?.billingPeriod?.unit || '').toLowerCase();
  const value = p?.billingPeriod?.value ?? 0;
  const months = unit === 'year' ? value * 12 : unit === 'month' ? value : 0;
  return months === 12 && (p?.billingCycleCount ?? 1) <= 1;
}

/** The store's offer for this card, or null when it is missing or not a cheaper first year. */
export function findLaunchDeal(product: StoreProductOptions | null, pct: number, uid: string, fullPrice: number): LaunchDeal | null {
  const o = product?.subscriptionOptions?.find(x => x.id.endsWith(`:launch-${pct}`));
  const intro = o?.introPhase;
  const priceString = intro?.price?.formatted;
  const micros = intro?.price?.amountMicros ?? 0;
  if (!o || !priceString || !isOneYear(intro) || !(micros > 0) || micros / 1e6 >= fullPrice) return null;
  return { pct, optionId: o.id, uid, priceString, trialPeriod: trialPeriodOf(o) };
}

/**
 * The option for people without a card. Normally the store's default; if a launch offer was left without its
 * rc-ignore-offer tag it could become the default for everyone, so then: another trial offer, else the base plan.
 */
export function plainOption(product: StoreProductOptions | null): StoreOption | null {
  const d = product?.defaultOption ?? null;
  if (!d || !LAUNCH_ID.test(d.id)) return d;
  const rest = (product?.subscriptionOptions ?? []).filter(o => !LAUNCH_ID.test(o.id));
  return rest.find(o => !o.isBasePlan && trialPeriodOf(o)) ?? rest.find(o => o.isBasePlan) ?? null;
}

/**
 * What a tap on Buy asks the store for. With a card: exactly its offer at the price shown, on the account that holds it,
 * or nothing. Without: the store's default ("package"), unless that is a launch offer meant for card holders.
 */
export function optionToBuy<T extends StoreOption>(
  deal: LaunchDeal | null,
  product: { defaultOption?: T | null; subscriptionOptions?: T[] | null },
  uid: string | null,
): { kind: 'package' } | { kind: 'option'; option: T } | { kind: 'refuse' } {
  const find = (id: string | undefined) => product.subscriptionOptions?.find(o => o.id === id);
  if (deal) {
    const o = deal.uid === uid ? find(deal.optionId) : undefined;
    return o && o.introPhase?.price?.formatted === deal.priceString ? { kind: 'option', option: o } : { kind: 'refuse' };
  }
  const plain = plainOption(product);
  if ((plain?.id ?? null) === (product.defaultOption?.id ?? null)) return { kind: 'package' };
  const o = find(plain?.id);
  return o ? { kind: 'option', option: o } : { kind: 'refuse' };
}

// ── the server's answers ──
export type Claim = { kind: 'none' } | { kind: 'failed' } | { kind: 'claim'; pct: number; uid: string };

/** Puts the card on the annual plan. No card: the offering is returned as it was. */
export function applyLaunchClaim(o: ProOffering, product: StoreProductOptions | null, claim: Claim): ProOffering {
  if (claim.kind === 'none' || !o.annual) return o;
  if (claim.kind === 'failed') return { ...o, launch: { state: 'check_failed', pct: null } };
  const deal = findLaunchDeal(product, claim.pct, claim.uid, o.annual.price);
  if (!deal) return { ...o, launch: { state: 'unavailable', pct: claim.pct } };
  const p = deal.trialPeriod;
  return {
    ...o,
    launch: { state: 'ready', pct: claim.pct },
    annual: { ...o.annual, launch: deal, trialPeriod: p, trial: p ? `${p.value}-${p.unit} free trial` : null },
  };
}

/** The annual plan waits for "Buy at full price" while the card's offer is missing. */
export function needsFullPriceOk(o: ProOffering | null, kind: 'monthly' | 'annual' | undefined, accepted: boolean): boolean {
  return kind === 'annual' && o?.launch?.state === 'unavailable' && !accepted;
}

export type RedeemStatus = 'redeemed' | 'not_signed_in' | 'code_not_found' | 'claim_taken' | 'account_has_claim' | 'too_many_attempts' | 'error';
export type RedeemResult = { status: RedeemStatus; pct: number | null };
export type LaunchRpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

const STATUSES: readonly string[] = ['redeemed', 'not_signed_in', 'code_not_found', 'claim_taken', 'account_has_claim', 'too_many_attempts'];
const row = (data: unknown): Record<string, unknown> | null => {
  const r = Array.isArray(data) ? data[0] : data;
  return r && typeof r === 'object' ? (r as Record<string, unknown>) : null;
};
const pctOf = (v: unknown): number | null => (typeof v === 'number' && v > 0 && v < 100 ? v : null);

/** "apx 7k2m xmh9" → "APX-7K2M-XMH9"; null when it can't be a launch code (so a typo costs no server attempt). */
export function normalizeLaunchCode(text: string): string | null {
  const s = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^APX([A-HJ-NP-Z2-9]{4})([A-HJ-NP-Z2-9]{4})$/.exec(s);
  return m ? `APX-${m[1]}-${m[2]}` : null;
}

/** Links a card to the signed-in account: by code, or by the account's email without one. Never throws. */
export async function redeemWith(rpc: LaunchRpc, code: string | null): Promise<RedeemResult> {
  try {
    const { data, error } = await rpc('redeem_launch_code', { p_code: code });
    const r = error ? null : row(data);
    const status = String(r?.status ?? '');
    if (!r || !STATUSES.includes(status)) return { status: 'error', pct: null };
    const pct = pctOf(r.discount_pct);
    return status === 'redeemed' && pct === null ? { status: 'error', pct: null } : { status: status as RedeemStatus, pct };
  } catch {
    return { status: 'error', pct: null };
  }
}

/** The account's card, linking one found by email. `uid` is read before and after: an account switch gives "failed". */
export async function claimWith(rpc: LaunchRpc, currentUid: () => string | null): Promise<Claim> {
  const uid = currentUid();
  if (!uid) return { kind: 'none' };
  try {
    const { data, error } = await rpc('my_launch_claim');
    if (error) return { kind: 'failed' };
    const r = row(data);
    if (!r) return currentUid() === uid ? { kind: 'none' } : { kind: 'failed' };
    let pct = pctOf(r.discount_pct);
    if (r.redeemed !== true) {
      const linked = await redeemWith(rpc, null);
      pct = linked.status === 'redeemed' ? linked.pct : null;
    }
    return pct !== null && currentUid() === uid ? { kind: 'claim', pct, uid } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
