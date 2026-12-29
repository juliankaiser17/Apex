/**
 * Apex Pro billing (Part C core, C1; DECISIONS D28). RevenueCat through the official `@revenuecat/purchases-capacitor`
 * only, behind the PRO_BILLING flag.
 *
 * - Flag off (default): nothing here runs, no Pro entry point is shown.
 * - Flag on, Android app with a key: RevenueCat. App user id = the Supabase user id (`billingLogIn` after sign-in,
 *   `billingLogOut` on sign-out). Guests cannot buy.
 * - Flag on anywhere else (web, dev, tests): a mock offering so the sheet can be built and tested offline. Its prices
 *   are marked as test prices and buying is refused: there are no mock purchases (C0).
 *
 * The app may show Pro from RevenueCat right after a purchase; anything that limits or grants (the 30-scan cap)
 * reads the server's `apex_entitlements`, written only by the webhook (`proStatus.ts`).
 */
import { Capacitor } from '@capacitor/core';
import { isMonetizationEnabled } from '../../ui/flags';
import type { TrialPeriod } from '../onboarding/flow';
import { PRO_ENTITLEMENT_ID } from './proEntitlement';
import { getLaunchClaim } from './launchClaim';
import { applyLaunchClaim, optionToBuy, plainOption, trialPeriodOf, type LaunchDeal, type LaunchNoteState, type StoreOption, type StoreProductOptions } from './launchOffer';
import { BILLING_ACCOUNT_NOT_READY, BILLING_SIGN_IN_FIRST, ensureRcUser } from './billingUser';
import { logFunnel, offeringError, offeringFailReason, type FunnelSource } from '../funnel/funnelLog';

export type ProPackage = {
  id: string;
  kind: 'monthly' | 'annual';
  priceString: string;
  price: number;
  currency: string;
  /** e.g. "7-day free trial", when the store offers one for this package */
  trial: string | null;
  /** The same free phase, structured (onboarding fine print: "7 days free, then …"); null = no trial for this account */
  trialPeriod: TrialPeriod | null;
  /** The account's launch card (annual only): `priceString` stays the full price, this is the first year's */
  launch?: LaunchDeal | null;
};
export type ProOffering = { monthly: ProPackage | null; annual: ProPackage | null; mock: boolean; launch?: LaunchNoteState };
export type PurchaseOutcome =
  | { kind: 'success'; proNow: boolean }
  | { kind: 'cancelled' }
  /** Google Play accepted the order but the payment is not settled yet (e.g. cash / slow methods). Nothing granted yet. */
  | { kind: 'pending' }
  | { kind: 'offline' }
  | { kind: 'failed'; message: string };

export const PLAY_PACKAGE = 'org.juliankaiser.apex';
// Products are not named here: they come from RevenueCat's "default" offering (Monthly = apex_pro_monthly:monthly,
// Annual = apex_pro_annual:annual, trial on annual only). See proEntitlement.ts.

export function isProBillingEnabled(): boolean {
  if (!isMonetizationEnabled()) return false;
  if (import.meta.env.VITE_PRO_BILLING === 'false') return false;
  if (import.meta.env.VITE_PRO_BILLING === 'true' || import.meta.env.VITE_MONETIZATION_ENABLED === 'true') return true;
  if (import.meta.env.DEV) {
    try {
      return typeof localStorage !== 'undefined' && (
        localStorage.getItem('apex.proBilling') === '1' ||
        localStorage.getItem('apex.monetization') === '1'
      );
    } catch {
      return false;
    }
  }
  return false;
}

function rcKey(): string {
  return String(import.meta.env.VITE_REVENUECAT_ANDROID_KEY || '');
}

/** True when RevenueCat SDK is configured on Android (used for entitlement sync and purchase restoration even when purchase UI is hidden). */
export function hasRevenueCatSdkConfig(): boolean {
  return Capacitor.getPlatform() === 'android' && rcKey().length > 0;
}

/** RevenueCat is used for offerings and purchases only when billing is enabled on Android with a key; everything else gets the mock offering. */
export function usesRevenueCat(): boolean {
  return isProBillingEnabled() && hasRevenueCatSdkConfig();
}

type RcModule = typeof import('@revenuecat/purchases-capacitor');
// NEVER resolve a promise with the plugin itself: Capacitor plugins are proxies that answer every property, `then`
// included, so a promise resolved with one waits forever on a native "then" (the "Connecting to the store timed out"
// bug on device, 2026-11-26). It is always wrapped in a plain object.
type RcHandle = { P: RcModule['Purchases'] };
let rcPromise: Promise<RcHandle> | null = null;
/** The signed-in Supabase account RevenueCat should use (set by billingLogIn / billingLogOut). */
let wantUser: string | null = null;
/** The account RevenueCat confirmed (set only after a successful log-in, so a failed one is retried). */
let rcUser: string | null = null;

function rc(): Promise<RcHandle> {
  if (!rcPromise) {
    rcPromise = import('@revenuecat/purchases-capacitor').then(async m => {
      // DEBUG logs go to Logcat (tag "[Purchases]") so store problems can be read from a connected phone
      await m.Purchases.setLogLevel({ level: 'DEBUG' as never }).catch(() => {});
      await m.Purchases.configure({ apiKey: rcKey(), appUserID: wantUser ?? undefined });
      return { P: m.Purchases };
    });
    rcPromise.catch(() => {
      rcPromise = null;
    });
  }
  return rcPromise;
}

/** Called when the signed-in Supabase user changes (proStatus.ts). Never with a guest id. */
export async function billingLogIn(userId: string): Promise<void> {
  if (!hasRevenueCatSdkConfig()) return;
  wantUser = userId;
  if (rcUser === userId) return;
  try {
    const { P: p } = await rc();
    if ((await ensureRcUser(p, userId)) && wantUser === userId) rcUser = userId;
  } catch {
    /* not confirmed: purchase() and restore() check again first (item 3, 1.1.1) */
  }
}

/** Before a purchase or restore: RevenueCat must be on the signed-in account, logging in again if needed. */
async function ensureBillingUser(p: RcHandle['P']): Promise<{ ok: true } | { ok: false; message: string }> {
  const uid = wantUser;
  if (!uid) return { ok: false, message: BILLING_SIGN_IN_FIRST };
  if (!(await ensureRcUser(p, uid)) || wantUser !== uid) return { ok: false, message: BILLING_ACCOUNT_NOT_READY };
  rcUser = uid;
  return { ok: true };
}

export async function billingLogOut(): Promise<void> {
  wantUser = null;
  if (!hasRevenueCatSdkConfig() || rcUser === null) return;
  rcUser = null;
  try {
    const { P: p } = await rc();
    await p.logOut();
  } catch {
    /* already anonymous */
  }
}

/** The free phase of the option people without a launch card get (RevenueCat skips offers tagged rc-ignore-offer). */
const plainTrial = (product: StoreProductOptions): TrialPeriod | null => trialPeriodOf(plainOption(product));

function trialText(product: StoreProductOptions): string | null {
  const p = plainTrial(product);
  return p ? `${p.value}-${p.unit} free trial` : null;
}

const MOCK: ProOffering = {
  mock: true,
  monthly: { id: '$rc_monthly', kind: 'monthly', priceString: 'Test £3.99', price: 3.99, currency: 'GBP', trial: null, trialPeriod: null },
  annual: {
    id: '$rc_annual',
    kind: 'annual',
    priceString: 'Test £29.99',
    price: 29.99,
    currency: 'GBP',
    trial: '7-day free trial',
    trialPeriod: { value: 7, unit: 'day' },
  },
};
/** Test launch offers for the mock (web, tests), shaped like RevenueCat's options. */
const mockLaunchOption = (pct: number, first: number): StoreOption => ({
  id: `annual:launch-${pct}`,
  freePhase: { billingPeriod: { unit: 'DAY', value: 7 } },
  introPhase: { billingPeriod: { unit: 'YEAR', value: 1 }, billingCycleCount: 1, price: { formatted: `Test £${first}`, amountMicros: first * 1e6 } },
});
const MOCK_ANNUAL: StoreProductOptions = { subscriptionOptions: [mockLaunchOption(15, 25.49), mockLaunchOption(25, 22.49), mockLaunchOption(40, 17.99)] };

/** Rejects after `ms` so a stuck store connection never leaves the paywall spinning (owner report, 2026-11-26). */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${Math.round(ms / 1000)} s`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** Short, safe text for why plans could not load (shown small on the paywall, for support). */
export function describeBillingError(err: unknown): string {
  const e = err as { code?: string; message?: string; readableErrorCode?: string; underlyingErrorMessage?: string } | null;
  const parts = [e?.readableErrorCode || e?.code, e?.message, e?.underlyingErrorMessage].filter(Boolean).map(String);
  return parts.join(' · ').replace(/goog_[A-Za-z0-9]+/g, 'goog_…').slice(0, 220) || 'unknown error';
}

/**
 * The store's "default" offering. With a source, the outcome is logged for the funnel (D65): offering_loaded (does the
 * annual plan have a trial) or offering_failed with a fixed reason code. Logging never changes what is returned.
 */
export async function loadOffering(source?: FunnelSource): Promise<ProOffering> {
  try {
    const o = await loadOfferingFromStore();
    if (source) {
      if (!o.annual && !o.monthly) logFunnel('offering_failed', source, { reason: 'no_packages' });
      else logFunnel('offering_loaded', source, { result: o.annual?.trialPeriod ? 'trial' : 'no_trial' });
    }
    return o;
  } catch (err) {
    if (source) logFunnel('offering_failed', source, { reason: offeringFailReason(err) });
    throw err;
  }
}

async function loadOfferingFromStore(): Promise<ProOffering> {
  if (!isProBillingEnabled()) throw offeringError('Purchases are temporarily unavailable.', 'billing_disabled');
  const claim = getLaunchClaim(); // alongside the store; it never rejects
  if (!usesRevenueCat()) return applyLaunchClaim(MOCK, MOCK_ANNUAL, await claim);
  const { P: p } = await withTimeout(rc(), 15000, 'Connecting to the store');
  const { current } = await withTimeout(p.getOfferings(), 15000, 'Loading plans');
  if (!current) throw offeringError('No current offering in RevenueCat', 'no_current_offering');
  const map = (pkg: (typeof current)['monthly'], kind: ProPackage['kind']): ProPackage | null =>
    pkg
      ? {
          id: pkg.identifier,
          kind,
          priceString: pkg.product.priceString,
          price: pkg.product.price,
          currency: pkg.product.currencyCode,
          trial: trialText(pkg.product as never),
          trialPeriod: plainTrial(pkg.product as never),
        }
      : null;
  const o: ProOffering = { monthly: map(current.monthly, 'monthly'), annual: map(current.annual, 'annual'), mock: false };
  return applyLaunchClaim(o, (current.annual?.product ?? null) as StoreProductOptions | null, await claim);
}

function errorOutcome(err: unknown): PurchaseOutcome {
  const e = err as { code?: string; userCancelled?: boolean | null; message?: string } | null;
  if (e?.userCancelled || e?.code === '1') return { kind: 'cancelled' };
  if (e?.code === '20') return { kind: 'pending' }; // PAYMENT_PENDING_ERROR
  if (e?.code === '10' || e?.code === '35') return { kind: 'offline' };
  return { kind: 'failed', message: 'The purchase didn’t go through. You were not charged.' };
}

/**
 * Buys one package. With a source, the funnel gets purchase_tapped before the store sheet opens and then
 * purchase_result with the outcome kind (D65; never the error text).
 */
export async function purchase(pkg: ProPackage, source?: FunnelSource): Promise<PurchaseOutcome> {
  if (source) logFunnel('purchase_tapped', source, { plan: pkg.kind });
  const r = await purchaseFromStore(pkg);
  if (source) logFunnel('purchase_result', source, { plan: pkg.kind, result: r.kind });
  return r;
}

const LAUNCH_GONE = 'This price isn’t available any more. Close this and open it again. You were not charged.';

async function purchaseFromStore(pkg: ProPackage): Promise<PurchaseOutcome> {
  if (!isProBillingEnabled()) return { kind: 'failed', message: 'Purchases are temporarily unavailable.' };
  if (!usesRevenueCat()) return { kind: 'failed', message: 'Purchases aren’t available in this build.' };
  try {
    const { P: p } = await rc();
    const who = await ensureBillingUser(p);
    if (!who.ok) return { kind: 'failed', message: who.message };
    const { current } = await p.getOfferings();
    const aPackage = current?.availablePackages.find(x => x.identifier === pkg.id);
    if (!aPackage) return { kind: 'failed', message: 'This plan isn’t available right now.' };
    // A launch card buys its own offer, and only on the account that holds it: never the full price instead.
    const choice = optionToBuy(pkg.launch ?? null, aPackage.product, wantUser);
    if (choice.kind === 'refuse') return { kind: 'failed', message: LAUNCH_GONE };
    const { customerInfo } = choice.kind === 'option'
      ? await p.purchaseSubscriptionOption({ subscriptionOption: choice.option })
      : await p.purchasePackage({ aPackage });
    return { kind: 'success', proNow: Boolean(customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]) };
  } catch (err) {
    return errorOutcome(err);
  }
}

export async function restore(): Promise<PurchaseOutcome> {
  if (!hasRevenueCatSdkConfig()) return { kind: 'failed', message: 'Purchases aren’t available in this build.' };
  try {
    const { P: p } = await rc();
    const who = await ensureBillingUser(p);
    if (!who.ok) return { kind: 'failed', message: who.message };
    const { customerInfo } = await p.restorePurchases();
    return { kind: 'success', proNow: Boolean(customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]) };
  } catch (err) {
    const o = errorOutcome(err);
    return o.kind === 'cancelled' ? { kind: 'failed', message: 'Restore didn’t finish. Try again.' } : o;
  }
}

/** RevenueCat's view of apex_pro for the trial reminder (will it renew, is it still the trial); null = unknown. */
export async function getProEntitlementInfo(): Promise<{ active: boolean; willRenew: boolean; periodType: string | null } | null> {
  if (!usesRevenueCat()) return null;
  try {
    const { P: p } = await rc();
    const { customerInfo } = await withTimeout(p.getCustomerInfo(), 15000, 'Reading your plan');
    const e = customerInfo.entitlements.active[PRO_ENTITLEMENT_ID];
    return e
      ? { active: true, willRenew: Boolean(e.willRenew), periodType: e.periodType ?? null }
      : { active: false, willRenew: false, periodType: null };
  } catch {
    return null;
  }
}

/** Google Play's own subscription page (cancel, change plan, payment method). */
export function manageSubscriptionUrl(): string {
  return `https://play.google.com/store/account/subscriptions?package=${PLAY_PACKAGE}`;
}

/** Annual saving against 12 monthly payments, rounded down; null when it can't be compared honestly. */
export function annualSavingPercent(o: ProOffering): number | null {
  const m = o.monthly;
  const a = o.annual;
  if (!m || !a || m.currency !== a.currency || !(m.price > 0) || !(a.price > 0)) return null;
  const pct = Math.floor((1 - a.price / (m.price * 12)) * 100);
  return pct >= 5 ? pct : null;
}
