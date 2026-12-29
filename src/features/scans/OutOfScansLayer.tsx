/**
 * Out of scans (plan 2026-12-11), with scan_tiers_live on. Opened by the scanner's shutter at 0 (ScanLimitPaywall,
 * through the protected ScannerModal's existing call) and by the Home line at 0.
 * - Numbers are the server's: get_my_scan_quota() for the count and reset time, get_app_config() for the caps.
 *   Offline with no count yet: the cached free cap and the phone's midnight.
 * - A free user with billing on gets "Get more scans with Pro" → the onboarding plans screen (same component).
 * - Pro at its day or month cap: when it resets, no upsell.
 * D49: white, black text, Manrope, one accent dot; full screen above the scanner (portal).
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, UiRoot } from '../../ui';
import { isProBillingEnabled } from '../pro/billing';
import { useProStatus } from '../pro/proStatus';
import { PlansScreen, useStepMotion } from '../onboarding/ProScreens';
import { usePurchaseFlow } from '../onboarding/usePurchaseFlow';
import { logFunnel } from '../funnel/funnelLog';
import { showProWelcome } from '../pro/ProWelcome';
import { useAppConfig } from '../update/appConfigClient';
import { outOfScansCopy, quotaView, tierCaps, type QuotaView } from './scanQuota';
import { useScanQuota } from './scanQuotaClient';
import '../onboarding/onboarding-pro.css';

export const outOfScansText = {
  getPro: 'Get more scans with Pro',
  ok: 'OK',
};

function nextLocalMidnight(now: number): string {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();
}

/** The server's view, or (offline, no count yet) the cached free cap with the phone's midnight. */
export function useOutOfScansView(now: number): QuotaView {
  const quota = useScanQuota(s => s.quota);
  const cfg = useAppConfig(s => s.config);
  const isPro = useProStatus(s => s.isPro);
  const v = quotaView(quota, cfg);
  if (v) return v;
  const caps = tierCaps(cfg);
  return { left: 0, scope: 'day', resetsAt: nextLocalMidnight(now), isPro, cap: isPro ? caps.proDaily : caps.freeDaily };
}

function OutOfScansScreen({ view, now, onPlans, onClose }: { view: QuotaView; now: number; onPlans: (() => void) | null; onClose: () => void }) {
  const m = useStepMotion();
  const copy = outOfScansCopy(view, now);
  return (
    <motion.section key="oos" className="ob" data-testid="out-of-scans" aria-labelledby="oos-h" {...m}>
      <div className="ob-body" style={{ justifyContent: 'center', flex: 1 }}>
        <p className="ob-kicker" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--apex-highlight)' }} />
          Scans
        </p>
        <h1 id="oos-h" className="ob-title" data-testid="oos-title">{copy.title}</h1>
        <div className="ob-big" aria-hidden="true">
          <b>0</b>
          <span>scans left</span>
        </div>
        <p className="ob-fine" data-testid="oos-line" style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'left', fontSize: 15 }}>{copy.line}</p>
        <div className="ob-actions">
          {onPlans ? (
            <>
              <Button size="lg" block className="ob-cta" data-testid="oos-get-pro" onClick={onPlans}>
                {outOfScansText.getPro}
              </Button>
              <button type="button" className="ob-link" data-testid="oos-ok" onClick={onClose}>
                {outOfScansText.ok}
              </button>
            </>
          ) : (
            <Button size="lg" block variant="outline" className="ob-cta" data-testid="oos-ok" onClick={onClose}>
              {outOfScansText.ok}
            </Button>
          )}
        </div>
      </div>
    </motion.section>
  );
}

function PlansStep({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  // a purchase: the trial-started moment (D55; not after a restore or a pending payment)
  const flow = usePurchaseFlow(true, d => {
    showProWelcome(d);
    onDone();
  }, 'out_of_scans');
  return <PlansScreen key="oos-plans" flow={flow} onBack={onBack} />;
}

export default function OutOfScansLayer({ onClose }: { onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [step, setStep] = useState<'screen' | 'plans'>('screen');
  const view = useOutOfScansView(now);
  const isPro = useProStatus(s => s.isPro);
  const upsell = !view.isPro && !isPro && isProBillingEnabled();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  // funnel (D65): a free user at 0 who is offered Pro (once an hour at most, funnelLog.ts)
  useEffect(() => {
    if (upsell && step === 'screen') logFunnel('out_of_scans_seen', 'out_of_scans');
  }, [upsell, step]);
  // scans came back (new day, Pro bought, a cap raised): nothing to block any more
  useEffect(() => {
    if (step === 'screen' && view.left > 0) onClose();
  }, [view.left, step, onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <UiRoot className="street fixed inset-0 overflow-y-auto" style={{ zIndex: 80, background: 'var(--apex-bg)' }}>
      <div role="dialog" aria-modal="true" aria-label="Out of scans" data-testid="out-of-scans-layer" style={{ minHeight: '100%', display: 'flex' }}>
        <AnimatePresence mode="wait" initial={false}>
          {step === 'screen' ? (
            <OutOfScansScreen key="s" view={view} now={now} onPlans={upsell ? () => setStep('plans') : null} onClose={onClose} />
          ) : (
            <PlansStep key="p" onBack={() => setStep('screen')} onDone={onClose} />
          )}
        </AnimatePresence>
      </div>
    </UiRoot>,
    document.body,
  );
}
