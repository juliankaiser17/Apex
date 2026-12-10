/**
 * One-time trial offer for people who finished the OLD onboarding (plan 2026-12-10). Small and always mounted (only
 * with the monetization flag); the screens load lazily the one time they are needed.
 * - Waits until the daily streak popup has had its chance and is closed, and the scanner is not open.
 * - Never for Pro, guests, or before the server's Pro answer for this account arrives (trialOffer.ts).
 * - Marked seen when it closes, whatever happened (bought, Not now, Back, error).
 * Also sends onboarding answers left on this phone (complete_onboarding unreachable earlier) once per launch.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApexStore } from '../../store/useApexStore';
import { isValidUuid, supabase } from '../../lib/supabase';
import { retryPendingAnswers, type RpcFn } from '../onboarding/onboardingAnswers';
import { useProStatus } from './proStatus';
import { markTrialOfferSeen, shouldShowTrialOffer } from './trialOffer';

const TrialOfferLayer = lazy(() => import('./TrialOfferLayer'));
const answersRpc: RpcFn = (name, args) => supabase.rpc(name, args);
/** After the streak popup's own 1.2 s delay, so the two never race. */
const SETTLE_MS = 2500;

export default function TrialOfferHost() {
  const onboardingCompleted = useApexStore(s => s.onboardingCompleted);
  const authStatus = useApexStore(s => s.authStatus);
  const rawId = useApexStore(s => s.user.id);
  const streakOpen = useApexStore(s => s.streakModalOpen);
  const scannerOpen = useApexStore(s => s.scannerOpen);
  const pro = useProStatus();
  const uid = authStatus === 'AUTHENTICATED' && isValidUuid(rawId) ? rawId : null;
  const [openFor, setOpenFor] = useState<string | null>(null);

  useEffect(() => {
    if (uid && onboardingCompleted) void retryPendingAnswers(uid, answersRpc, localStorage).catch(() => {});
  }, [uid, onboardingCompleted]);

  const eligible =
    !streakOpen &&
    !scannerOpen &&
    shouldShowTrialOffer(
      { monetization: true, uid, onboardingCompleted, proChecked: pro.checked && pro.userId === uid, isPro: pro.isPro },
      localStorage,
    );

  useEffect(() => {
    if (!eligible || openFor || !uid) return;
    const t = setTimeout(() => setOpenFor(uid), SETTLE_MS);
    return () => clearTimeout(t);
  }, [eligible, openFor, uid]);

  // Signed out or switched account while open: close without marking the other account.
  useEffect(() => {
    if (openFor && openFor !== uid) setOpenFor(null);
  }, [openFor, uid]);

  if (!openFor || openFor !== uid || typeof document === 'undefined') return null;
  const close = () => {
    markTrialOfferSeen(openFor, localStorage);
    setOpenFor(null);
  };
  return createPortal(
    <Suspense fallback={null}>
      <TrialOfferLayer onClose={close} />
    </Suspense>,
    document.body,
  );
}
