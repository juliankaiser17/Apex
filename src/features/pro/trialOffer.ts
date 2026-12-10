/**
 * One-time trial offer for people who finished the OLD onboarding (plan 2026-12-10): on a later launch they see the
 * trial screen and plans once. Dismissing, buying or failing all count as "seen" (per account, on this phone). Pure.
 */

export const offerSeenKey = (uid: string) => `apex.trialOffer.v1.${uid}`;

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export type OfferCtx = {
  monetization: boolean;
  uid: string | null;
  onboardingCompleted: boolean;
  /** The server's Pro answer has arrived for this account (never offer on a guess). */
  proChecked: boolean;
  isPro: boolean;
};

export function shouldShowTrialOffer(ctx: OfferCtx, kv: KV): boolean {
  if (!ctx.monetization || !ctx.uid || !ctx.onboardingCompleted || !ctx.proChecked || ctx.isPro) return false;
  try {
    return kv.getItem(offerSeenKey(ctx.uid)) === null;
  } catch {
    return false; // no storage: we could not remember a dismissal, so do not show it at all
  }
}

export function markTrialOfferSeen(uid: string, kv: KV): void {
  try {
    kv.setItem(offerSeenKey(uid), new Date().toISOString());
  } catch {
    /* storage unavailable */
  }
}
