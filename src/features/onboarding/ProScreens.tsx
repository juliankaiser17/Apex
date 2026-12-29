/**
 * Update 1 trial and plans screens (plan 2026-12-10), used by the onboarding and by the existing-user offer.
 * Prices, currency and the trial length come only from the store offering (billing.ts). A launch-15/25/40 offer shows
 * only to the account that holds that launch card (launchOffer.ts); everyone else sees the plain price.
 * Motion: one step transition, off under reduced motion.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '../../ui';
import { LEGAL_LINKS } from '../settings/settingsData';
import { annualSavingPercent, type ProOffering, type ProPackage } from '../pro/billing';
import { AnnualPrice, LaunchCode, LaunchNote, launchCopy } from '../pro/LaunchDiscount';
import { needsFullPriceOk } from '../pro/launchOffer';
import { NO_PERKS_LINE, visiblePerks } from '../pro/proPerks';
import { isLooksEnabled } from '../../ui/flags';
import { useAppConfig } from '../update/appConfigClient';
import { firstYearFinePrint, formatZeroPrice, monthlyLine, periodText, trialBadge, trialFinePrint } from './flow';
import { ONBOARDING_PHOTOS } from './photos';
import type { PurchaseFlow } from './usePurchaseFlow';
import { logFunnel } from '../funnel/funnelLog';
import './onboarding-pro.css';
import './onboardingStreet.css';

export const proScreenCopy = {
  trialKicker: 'Apex Pro',
  trialTitle: 'We want you to try Apex for free.',
  tryFor: (zero: string) => `Try for ${zero}`,
  seeAll: 'See all plans',
  continue: 'Continue',
  plansTitle: 'Choose your plan',
  annual: 'Annual',
  monthly: 'Monthly',
  perYear: '/year',
  save: (pct: number) => `Save ${pct}% vs monthly`,
  renews: 'Renews automatically. Cancel anytime in Google Play.',
  subscribe: 'Subscribe',
  restore: 'Restore purchases',
  back: 'Back',
  terms: 'Terms',
  privacy: 'Privacy',
  mock: 'Test prices: purchases are off in this build.',
  retry: 'Try again',
  loadError: 'Couldn’t load the plans. Check your connection.',
  notNow: 'Not now',
  includes: 'What Pro includes',
};
const t = proScreenCopy;

/** Step transition: slide + fade, opacity only under reduced motion. */
export function useStepMotion() {
  const reduce = useReducedMotion();
  return reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
    : {
        initial: { opacity: 0, x: 28 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -28 },
        transition: { type: 'spring' as const, stiffness: 420, damping: 38 },
      };
}

const Photo = ({ which, size }: { which: keyof typeof ONBOARDING_PHOTOS; size: 'tall' | 'band' }) => (
  <div className={`ob-photo ob-photo--${size}`}>
    <img src={ONBOARDING_PHOTOS[which].src} alt={ONBOARDING_PHOTOS[which].alt} decoding="async" />
  </div>
);

const Legal = () => (
  <p className="ob-legal">
    <a href={LEGAL_LINKS.terms} target="_blank" rel="noreferrer">{t.terms}</a>
    <a href={LEGAL_LINKS.privacy} target="_blank" rel="noreferrer">{t.privacy}</a>
  </p>
);

const Launch = ({ flow }: { flow: PurchaseFlow }) => (
  <LaunchNote launch={flow.offering?.launch} accepted={flow.fullPriceOk} busy={flow.busy !== null} onRetry={() => void flow.load()} onFullPrice={flow.acceptFullPrice} />
);

type TrialProps = {
  flow: PurchaseFlow;
  onSeePlans: () => void;
  /** Leaves the trial screen without buying (the existing-user offer's "Not now"); onboarding passes none. */
  onNotNow?: () => void;
};

export function TrialScreen({ flow, onSeePlans, onNotNow }: TrialProps) {
  const m = useStepMotion();
  const annual = flow.offering?.annual ?? null;
  const trial = annual?.trialPeriod ?? null;
  const ready = flow.state === 'ready' && annual && trial;
  const [days, unit] = trial ? [String(trial.value), periodText(trial).replace(/^\d+\s/, '')] : ['7', 'days'];
  // funnel (D65): "seen" once the trial and its button are on screen, not while it loads or before it moves on
  const shown = Boolean(ready);
  useEffect(() => {
    if (shown) logFunnel('trial_seen', flow.source);
  }, [shown, flow.source]);
  return (
    <motion.section key="ob-trial" className="ob" data-testid="ob-trial" aria-labelledby="ob-trial-h" {...m}>
      <Photo which="trial" size="tall" />
      <div className="ob-body">
        <p className="ob-kicker">{t.trialKicker}</p>
        <h1 id="ob-trial-h" className="ob-title">{t.trialTitle}</h1>
        <div className="ob-big" aria-hidden={!ready}>
          <b>{days}</b>
          <span>{unit} free</span>
        </div>
        {flow.offering?.mock && <p className="ob-mock" data-testid="ob-mock">{t.mock}</p>}
        {flow.message && <p className="ob-msg" role="alert" data-testid="ob-msg">{flow.message}</p>}
        <div className="ob-actions">
          {flow.state === 'loading' && <div className="ob-skel" aria-busy="true" aria-label="Loading plans" />}
          {ready && !flow.pendingDone && (
            <>
              <Launch flow={flow} />
              <Button
                size="lg"
                block
                className="ob-cta"
                data-testid="ob-try"
                status={flow.busy === 'buy' ? 'loading' : 'idle'}
                disabled={flow.busy !== null || needsFullPriceOk(flow.offering, 'annual', flow.fullPriceOk)}
                onClick={() => {
                  logFunnel('try_tapped', flow.source, { plan: 'annual' });
                  void flow.buy(annual);
                }}
              >
                {t.tryFor(formatZeroPrice(annual.currency))}
              </Button>
              <p className="ob-fine" data-testid="ob-fine">{trialFinePrint(trial, annual.priceString, annual.launch?.priceString)}</p>
            </>
          )}
          {flow.pendingDone && (
            <Button size="lg" block className="ob-cta" data-testid="ob-continue" onClick={flow.continueAfterPending}>
              {t.continue}
            </Button>
          )}
          {!flow.pendingDone && (
            <button type="button" className="ob-link" data-testid="ob-see-plans" disabled={flow.busy !== null} onClick={onSeePlans}>
              {t.seeAll}
            </button>
          )}
          {onNotNow && !flow.pendingDone && (
            <button type="button" className="ob-link" data-testid="ob-not-now" disabled={flow.busy !== null} onClick={onNotNow}>
              {t.notNow}
            </button>
          )}
        </div>
      </div>
    </motion.section>
  );
}

type PlansProps = { flow: PurchaseFlow; onBack: () => void };

export function PlansScreen({ flow, onBack }: PlansProps) {
  const m = useStepMotion();
  const reduce = useReducedMotion();
  const cfg = useAppConfig(s => s.config);
  const o: ProOffering | null = flow.offering;
  const [sel, setSel] = useState<'annual' | 'monthly'>('annual');
  const pkg: ProPackage | null = o ? ((sel === 'annual' ? o.annual : o.monthly) ?? o.annual ?? o.monthly) : null;
  const saving = o ? annualSavingPercent(o) : null;
  const perks = visiblePerks(cfg, { looks: isLooksEnabled() });
  // funnel (D65): "seen" once the plans are on screen (not the loading or error state)
  const shown = Boolean(o && flow.state === 'ready');
  useEffect(() => {
    if (shown) logFunnel('plans_seen', flow.source);
  }, [shown, flow.source]);

  const Plan = ({ p }: { p: ProPackage }) => {
    const on = pkg?.id === p.id;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        className="ob-plan"
        data-testid={`ob-plan-${p.kind}`}
        disabled={flow.busy !== null}
        onClick={() => setSel(p.kind)}
      >
        <span className="ob-radio" aria-hidden="true">
          {on && <motion.i initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 28 }} />}
        </span>
        <span>
          <span className="ob-plan-head">
            <span className="ob-plan-name">{p.kind === 'annual' ? t.annual : t.monthly}</span>
            {p.kind === 'annual' && p.trialPeriod && <span className="ob-badge" data-testid="ob-trial-badge">{trialBadge(p.trialPeriod)}</span>}
          </span>
          {p.kind === 'annual' ? (
            <>
              <span className="ob-price" style={{ display: 'block' }}><AnnualPrice pkg={p} per={<small>{t.perYear}</small>} /></span>
              {saving && <span className="ob-plan-note" style={{ display: 'block' }} data-testid="ob-saving">{t.save(saving)}</span>}
            </>
          ) : (
            <span className="ob-price" style={{ display: 'block', fontSize: 20 }}>{monthlyLine(p.priceString)}</span>
          )}
        </span>
      </button>
    );
  };

  const trialPkg = pkg?.kind === 'annual' && pkg.trialPeriod ? pkg : null;
  return (
    <motion.section key="ob-plans" className="ob" data-testid="ob-plans" aria-labelledby="ob-plans-h" style={{ position: 'relative' }} {...m}>
      <div className="ob-top">
        <button type="button" className="ob-back" aria-label={t.back} data-testid="ob-plans-back" disabled={flow.busy !== null} onClick={onBack}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <Photo which="plans" size="band" />
      <div className="ob-body">
        <h1 id="ob-plans-h" className="ob-title">{t.plansTitle}</h1>
        {flow.state === 'loading' && <div className="ob-skel" style={{ height: 180 }} aria-busy="true" aria-label="Loading plans" />}
        {flow.state === 'error' && (
          <>
            <p className="ob-msg" role="alert" data-testid="ob-load-error">{t.loadError}</p>
            <Button variant="outline" block onClick={() => void flow.load()}>{t.retry}</Button>
          </>
        )}
        {o && flow.state === 'ready' && (
          <>
            {o.mock && <p className="ob-mock" data-testid="ob-mock">{t.mock}</p>}
            <Launch flow={flow} />
            <div role="radiogroup" aria-label={t.plansTitle} className="ob-plans">
              {o.annual && <Plan p={o.annual} />}
              {o.monthly && <Plan p={o.monthly} />}
            </div>
            <h2 className="ob-kicker" style={{ marginTop: 6 }}>{t.includes}</h2>
            {perks.length > 0 ? (
              <ul className="ob-perks" data-testid="ob-perks">
                {perks.map(p => <li key={p.id}>{p.title}<span>{p.detail}</span></li>)}
              </ul>
            ) : (
              <p className="ob-sub" data-testid="ob-no-perks">{NO_PERKS_LINE}</p>
            )}
            {flow.message && <p className="ob-msg" role="alert" data-testid="ob-msg">{flow.message}</p>}
            <div className="ob-actions">
              {pkg && !flow.pendingDone && (
                <Button
                  size="lg"
                  block
                  className="ob-cta"
                  data-testid="ob-buy"
                  status={flow.busy === 'buy' ? 'loading' : 'idle'}
                  disabled={flow.busy !== null || needsFullPriceOk(o, pkg.kind, flow.fullPriceOk)}
                  onClick={() => {
                    if (trialPkg) logFunnel('try_tapped', flow.source, { plan: 'annual' });
                    void flow.buy(pkg);
                  }}
                >
                  {trialPkg ? t.tryFor(formatZeroPrice(trialPkg.currency)) : t.subscribe}
                </Button>
              )}
              {flow.pendingDone && (
                <Button size="lg" block className="ob-cta" data-testid="ob-continue" onClick={flow.continueAfterPending}>{t.continue}</Button>
              )}
              <p className="ob-fine" data-testid="ob-fine">
                {trialPkg && trialPkg.trialPeriod
                  ? trialFinePrint(trialPkg.trialPeriod, trialPkg.priceString, trialPkg.launch?.priceString)
                  : pkg?.launch ? firstYearFinePrint(pkg.launch.priceString, pkg.priceString) : t.renews}
              </p>
              <button type="button" className="ob-link" data-testid="ob-restore" disabled={flow.busy !== null} onClick={() => void flow.restore()}>
                {flow.busy === 'restore' ? '…' : t.restore}
              </button>
              {(!o.launch || o.launch.state === 'check_failed') && !flow.pendingDone && (
                <LaunchCode
                  onApplied={() => void flow.load()}
                  toggle={open => <button type="button" className="ob-link" data-testid="launch-code-toggle" disabled={flow.busy !== null} onClick={open}>{launchCopy.toggle}</button>}
                />
              )}
              <Legal />
            </div>
          </>
        )}
      </div>
    </motion.section>
  );
}
