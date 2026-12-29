/**
 * The existing-user trial offer itself (lazy chunk of TrialOfferHost): trial screen, then plans, as one full-screen
 * layer. No trial for this account → plans. Plans failed to load → plans with its error and Retry; Back closes.
 */
import { AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import { UiRoot } from '../../ui';
import { PlansScreen, TrialScreen } from '../onboarding/ProScreens';
import { usePurchaseFlow } from '../onboarding/usePurchaseFlow';
import { useProStatus } from './proStatus';
import { showProWelcome } from './ProWelcome';

export default function TrialOfferLayer({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<'trial' | 'plans'>('trial');
  // a purchase: the trial-started moment (D55; not after a restore or a pending payment)
  const flow = usePurchaseFlow(true, d => {
    showProWelcome(d);
    onClose();
  }, 'plans');
  const isPro = useProStatus(s => s.isPro);

  useEffect(() => {
    if (isPro && !flow.busy) onClose();
  }, [isPro, flow.busy, onClose]);

  useEffect(() => {
    if (view !== 'trial' || flow.busy || flow.pendingDone) return;
    if (flow.state === 'error' || (flow.state === 'ready' && !flow.offering?.annual?.trialPeriod)) setView('plans');
  }, [view, flow.state, flow.offering, flow.busy, flow.pendingDone]);

  return (
    <UiRoot
      className="street fixed inset-0 overflow-y-auto"
      style={{ zIndex: 80, background: 'var(--apex-bg)' }}
    >
      <div role="dialog" aria-modal="true" aria-label="Apex Pro" data-testid="trial-offer" style={{ minHeight: '100%' }}>
        <AnimatePresence mode="wait" initial={false}>
          {view === 'trial' ? (
            <TrialScreen key="t" flow={flow} onSeePlans={() => setView('plans')} onNotNow={onClose} />
          ) : (
            <PlansScreen key="p" flow={flow} onBack={onClose} />
          )}
        </AnimatePresence>
      </div>
    </UiRoot>
  );
}
