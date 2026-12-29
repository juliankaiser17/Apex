/**
 * Offering + purchase state for the onboarding trial / plans screens and the existing-user offer (plan 2026-12-10).
 * Reuses billing.ts and proStatus.ts as they are: prices only from the store ("default" offering), Pro only from the
 * server (the webhook), RevenueCat's own answer only to move on. Outcomes:
 *   success → onDone({ trialStarted }) (the server check runs in the background, onboarding never waits for it)
 *   cancelled → stay, no error;  pending → message + continue;  offline / failed → message, stay.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeBillingError, loadOffering, purchase, type ProOffering, type ProPackage } from '../pro/billing';
import { offeringFailReason, type FunnelSource, type OfferingFailReason } from '../funnel/funnelLog';
import { restoreExistingSubscription, waitForServerPro } from '../pro/proStatus';
import { loadAppConfig } from '../update/appConfigClient';
import type { OfferingState } from './flow';

export const purchaseCopy = {
  offline: 'You’re offline. Nothing was charged.',
  pending: 'Payment pending. Pro turns on once Google Play confirms it.',
  restoredNone: 'No active Apex Pro plan was found for this Google account.',
  restoreSignIn: 'Sign in to restore a purchase.',
};

export type PurchaseDone = { trialStarted: boolean; pending: boolean; pkg: ProPackage | null };

/** `source`: where these screens are, for the funnel log (D65): onboarding, plans (the existing-user offer), out_of_scans. */
export function usePurchaseFlow(enabled: boolean, onDone: (d: PurchaseDone) => void, source: FunnelSource) {
  const [state, setState] = useState<OfferingState>('loading');
  const [offering, setOffering] = useState<ProOffering | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  /** Why the plans did not load, as a fixed code (the funnel log; never shown). */
  const [failReason, setFailReason] = useState<OfferingFailReason | null>(null);
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingDone, setPendingDone] = useState(false);
  /** The account's launch offer is missing and the user chose the full price (needsFullPriceOk). */
  const [fullPriceOk, setFullPriceOk] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const load = useCallback(async () => {
    setState('loading');
    setErrorDetail(null);
    setFailReason(null);
    setFullPriceOk(false);
    try {
      const o = await loadOffering(source);
      setOffering(o);
      setState(o.annual || o.monthly ? 'ready' : 'error');
      if (!o.annual && !o.monthly) setFailReason('no_packages');
    } catch (err) {
      setErrorDetail(describeBillingError(err));
      setFailReason(offeringFailReason(err));
      setState('error');
    }
  }, [source]);

  useEffect(() => {
    if (!enabled) return;
    void load();
    void loadAppConfig().catch(() => {}); // scan_tiers_live for the perks list
  }, [enabled, load]);

  const buy = useCallback(async (pkg: ProPackage) => {
    if (busy) return;
    setBusy('buy');
    setMessage(null);
    const r = await purchase(pkg, source);
    setBusy(null);
    if (r.kind === 'cancelled') return;
    if (r.kind === 'pending') {
      setMessage(purchaseCopy.pending);
      setPendingDone(true);
      return;
    }
    if (r.kind === 'offline') return setMessage(purchaseCopy.offline);
    if (r.kind === 'failed') return setMessage(r.message);
    const trial = pkg.kind === 'annual' ? pkg.trialPeriod : null;
    // Reminder first (needs notification permission; onboarding schedules it again once it is granted), then the
    // server check, so its first "not Pro yet" falls inside the reminder's grace period.
    if (trial) await import('../pro/trialReminder').then(m => m.scheduleTrialReminder(trial)).catch(() => false);
    void waitForServerPro().catch(() => {});
    doneRef.current({ trialStarted: Boolean(pkg.kind === 'annual' && pkg.trialPeriod), pending: false, pkg });
  }, [busy, source]);

  const restore = useCallback(async () => {
    if (busy) return;
    setBusy('restore');
    setMessage(null);
    const r = await restoreExistingSubscription();
    setBusy(null);
    if (r.kind === 'restored') return doneRef.current({ trialStarted: false, pending: false, pkg: null });
    if (r.kind === 'none') return setMessage(purchaseCopy.restoredNone);
    if (r.kind === 'sign_in') return setMessage(purchaseCopy.restoreSignIn);
    setMessage(r.kind === 'offline' ? purchaseCopy.offline : r.message);
  }, [busy]);

  /** After a pending payment the user moves on with the "Continue" button. */
  const continueAfterPending = useCallback(() => {
    doneRef.current({ trialStarted: false, pending: true, pkg: null });
  }, []);

  const acceptFullPrice = useCallback(() => setFullPriceOk(true), []);

  return { fullPriceOk, acceptFullPrice, state, offering, errorDetail, failReason, source, busy, message, pendingDone, load, buy, restore, continueAfterPending };
}

export type PurchaseFlow = ReturnType<typeof usePurchaseFlow>;
