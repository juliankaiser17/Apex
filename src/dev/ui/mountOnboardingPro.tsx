/**
 * Dev / screenshot only: renders the Update 1 trial, plans and question screens and the update screen inside the
 * running app with a fixed, store-like offering (no RevenueCat). Nothing imports this file, so release builds never
 * include it; scripts load it through the dev server.
 */
import ReactDOM from 'react-dom/client';
import { useState } from 'react';
import { UiRoot } from '../../ui';
import { PlansScreen, TrialScreen } from '../../features/onboarding/ProScreens';
import { QuestionScreen } from '../../features/onboarding/QuestionScreen';
import { FREQUENCY_OPTIONS, INTEREST_OPTIONS } from '../../features/onboarding/onboardingAnswers';
import type { PurchaseFlow } from '../../features/onboarding/usePurchaseFlow';
import type { ProOffering } from '../../features/pro/billing';
import { useAppConfig } from '../../features/update/appConfigClient';
import UpdateRequiredScreen from '../../features/update/UpdateRequiredScreen';

export type DemoKind = 'trial' | 'plans' | 'plans-no-trial' | 'interests' | 'frequency' | 'update';

const offering = (trial: boolean): ProOffering => ({
  mock: false,
  monthly: { id: '$rc_monthly', kind: 'monthly', priceString: '$8.99', price: 8.99, currency: 'USD', trial: null, trialPeriod: null },
  annual: {
    id: '$rc_annual',
    kind: 'annual',
    priceString: '$59.99',
    price: 59.99,
    currency: 'USD',
    trial: trial ? '7-day free trial' : null,
    trialPeriod: trial ? { value: 7, unit: 'day' } : null,
  },
});

const fakeFlow = (trial: boolean): PurchaseFlow => ({
  state: 'ready',
  offering: offering(trial),
  errorDetail: null,
  failReason: null,
  source: 'onboarding',
  busy: null,
  message: null,
  pendingDone: false,
  load: async () => {},
  buy: async () => {},
  restore: async () => {},
  continueAfterPending: () => {},
});

function Demo({ kind }: { kind: DemoKind }) {
  const [sel, setSel] = useState<string[]>(kind === 'interests' ? ['hunting', 'crowns'] : kind === 'frequency' ? ['weekends'] : []);
  if (kind === 'update') return <UpdateRequiredScreen />;
  return (
    <UiRoot style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: 'var(--apex-bg)' }}>
      {kind === 'trial' && <TrialScreen flow={fakeFlow(true)} onSeePlans={() => {}} />}
      {kind === 'plans' && <PlansScreen flow={fakeFlow(true)} onBack={() => {}} />}
      {kind === 'plans-no-trial' && <PlansScreen flow={fakeFlow(false)} onBack={() => {}} />}
      {kind === 'interests' && (
        <QuestionScreen id="ob-interests" step={1} of={2} title="What excites you most about Apex?" hint="Pick as many as you like."
          options={INTEREST_OPTIONS} multi selected={sel} onChange={setSel} onContinue={() => {}} />
      )}
      {kind === 'frequency' && (
        <QuestionScreen id="ob-frequency" step={2} of={2} title="How often do you go carspotting?" hint="Pick one."
          options={FREQUENCY_OPTIONS} multi={false} selected={sel} onChange={setSel} onContinue={() => {}} />
      )}
    </UiRoot>
  );
}

export function mountOnboardingPro(kind: DemoKind, opts: { scanTiersLive?: boolean } = {}): () => void {
  useAppConfig.setState({ config: { minSupportedVersionCode: null, scanTiersLive: Boolean(opts.scanTiersLive) }, fresh: false, loaded: true });
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'dev-onboarding-pro-root');
  el.style.cssText = 'position:fixed;inset:0;z-index:2000;';
  document.body.appendChild(el);
  const root = ReactDOM.createRoot(el);
  root.render(<Demo kind={kind} />);
  return () => {
    root.unmount();
    el.remove();
  };
}
