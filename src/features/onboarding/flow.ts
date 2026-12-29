/**
 * Update 1 onboarding order (plan 2026-12-10, DECISIONS D52). Pure: no React, Supabase, Capacitor or import.meta.env,
 * so scripts/ui-migration/test-onboarding-flow.ts runs it in Node.
 *
 * Monetization off: exactly the old order (profile → camera → location → notifications → celebration).
 * Monetization on:
 *   profile → [trial | plans] → notifications → interests → frequency → camera → location → celebration.
 *   "See all plans" on the trial screen opens plans at once; plans (bought or skipped with Back) goes on to
 *   notifications, so a permission prompt never sits in the middle of the purchase decision.
 *   Guests, Pro accounts and a failed / missing offering skip trial and plans. Guests also skip the two questions:
 *   their answers have nowhere to be saved (complete_onboarding needs an account).
 * The celebration → "How did you hear about Apex?" step is unchanged and stays in OnboardingModal.
 */

export type OnboardingStep =
  | 'auth'
  | 'email_otp'
  | 'profile_setup'
  | 'trial'
  | 'plans'
  | 'notif_perm'
  | 'interests'
  | 'frequency'
  | 'cam_perm'
  | 'loc_perm'
  | 'celebration'
  | 'discovery';

export type OfferingState = 'loading' | 'ready' | 'error';

export type FlowCtx = {
  monetization: boolean;
  signedIn: boolean;
  isPro: boolean;
  offering: OfferingState;
  /** The annual package has a store free phase for this account. */
  trialEligible: boolean;
  /** "See all plans" was tapped on the trial screen. */
  plansRequested: boolean;
};

/** Trial and plans are offered at all: monetization on, an account, not Pro, and the offering did not fail. */
export function canSell(ctx: FlowCtx): boolean {
  return ctx.monetization && ctx.signedIn && !ctx.isPro && ctx.offering !== 'error';
}

/** The sell screen to show once the offering is known: trial when eligible, else plans; null = skip both. */
export function sellStep(ctx: FlowCtx): 'trial' | 'plans' | null {
  if (!canSell(ctx)) return null;
  if (ctx.offering === 'loading') return 'trial'; // the trial screen waits for the offering, then re-routes
  return ctx.trialEligible ? 'trial' : 'plans';
}

const OLD_ORDER: Partial<Record<OnboardingStep, OnboardingStep>> = {
  profile_setup: 'cam_perm',
  cam_perm: 'loc_perm',
  loc_perm: 'notif_perm',
  notif_perm: 'celebration',
};

/** The step after `step`. 'celebration' → 'discovery' stays with the caller (it checks attribution first). */
export function nextStep(step: OnboardingStep, ctx: FlowCtx): OnboardingStep {
  if (!ctx.monetization) return OLD_ORDER[step] ?? 'celebration';
  const afterSell: OnboardingStep = 'notif_perm';
  switch (step) {
    case 'profile_setup':
      return sellStep(ctx) ?? afterSell;
    case 'trial':
      // Leaving the trial screen: "See all plans" → plans; trial started, already Pro or nothing to sell → notifications.
      return ctx.plansRequested && canSell(ctx) ? 'plans' : afterSell;
    case 'plans':
      return afterSell;
    case 'notif_perm':
      return ctx.signedIn ? 'interests' : 'cam_perm';
    case 'interests':
      return 'frequency';
    case 'frequency':
      return 'cam_perm';
    case 'cam_perm':
      return 'loc_perm';
    case 'loc_perm':
      return 'celebration';
    default:
      return 'celebration';
  }
}

/** Every step in order for a context, from profile setup to celebration (tests and the progress indicator). */
export function stepsFrom(ctx: FlowCtx, start: OnboardingStep = 'profile_setup'): OnboardingStep[] {
  const out: OnboardingStep[] = [start];
  let s = start;
  for (let i = 0; i < 20 && s !== 'celebration'; i++) {
    s = nextStep(s, ctx);
    out.push(s);
  }
  return out;
}

export const notifCopy = {
  trial: {
    title: 'We’ll remind you before your trial ends.',
    body: 'Turn on notifications and we’ll send one reminder 2 days before your free trial ends. You’ll also hear about hunts near you.',
  },
  general: {
    title: 'Stay in the hunt',
    body: 'Get alerts for hunts near you, friend requests and account updates.',
  },
} as const;

export function notifVariant(trialStarted: boolean): (typeof notifCopy)['trial' | 'general'] {
  return trialStarted ? notifCopy.trial : notifCopy.general;
}

export type TrialPeriod = { value: number; unit: 'day' | 'week' | 'month' | 'year' };

/** "7 days", "1 week", "1 month". */
export function periodText(p: TrialPeriod): string {
  return `${p.value} ${p.unit}${p.value === 1 ? '' : 's'}`;
}

/** Zero in the store's currency for the "Try for …" button, e.g. "$0.00", "£0.00", "₹0.00". Never hardcoded. */
export function formatZeroPrice(currency: string, locale?: string): string {
  // narrowSymbol: "$0.00" for USD on a phone set to any English locale (not "US$0.00"), "£0.00", "₹0.00".
  for (const currencyDisplay of ['narrowSymbol', 'symbol'] as const) {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay }).format(0);
    } catch {
      /* older engines without narrowSymbol, or an unknown code */
    }
  }
  return `0.00 ${currency}`;
}

/** Under the trial button: "7 days free, then $59.99/year. Auto-renews. Cancel anytime in Google Play." */
export function trialFinePrint(trial: TrialPeriod, annualPriceString: string, firstYear?: string | null): string {
  const first = firstYear ? `${firstYear} for the first year, then ` : '';
  return `${periodText(trial)} free, then ${first}${annualPriceString}/year. Auto-renews. Cancel anytime in Google Play.`;
}

/** A launch card without a free trial: "$35.99 for the first year, then $59.99/year. …" */
export function firstYearFinePrint(firstYear: string, annualPriceString: string): string {
  return `${firstYear} for the first year, then ${annualPriceString}/year. Auto-renews. Cancel anytime in Google Play.`;
}

export function trialBadge(trial: TrialPeriod): string {
  return `${periodText(trial)} free`;
}

export function monthlyLine(monthlyPriceString: string): string {
  return `${monthlyPriceString}/month, billed today`;
}
