/**
 * Trial started / welcome to Pro (polish 2c, owner 2026-12-13; DECISIONS D55): shown once after a successful purchase
 * (not after a restore or a pending payment).
 *  - Full screen after the existing-user trial offer and the out-of-scans plans (ProWelcomeHost, App.tsx).
 *  - Inside the paywall sheet's success state (ProWelcomeBody), above its server check line.
 *  - Onboarding goes on to its notifications step (which says the trial started); only the tick is added there.
 * Choreography: a circle draws, then the tick (360 ms, then 240 ms, 60 ms overlap); the title and the fine print rise
 * with the circle; the perks fade in after the tick. The button is there from the start. Perks: only what the build
 * delivers (visiblePerks; never "coming soon"). Reduced motion: the tick shows complete, everything fades together.
 * D49: black and white, no glow.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, UiRoot } from '../../ui';
import { useStill } from '../../ui/motionPref';
import { motion as m } from '../../ui/tokens';
import { pushLayer } from '../../ui/overlayStack';
import { hapticSuccess } from '../../utils/haptics';
import { useApexStore } from '../../store/useApexStore';
import { useAppConfig } from '../update/appConfigClient';
import { trialFinePrint, type TrialPeriod } from '../onboarding/flow';
import type { PurchaseDone } from '../onboarding/usePurchaseFlow';
import { NO_PERKS_LINE, visiblePerks } from './proPerks';
import { isLooksEnabled } from '../../ui/flags';
import './pro-welcome.css';

export const welcomeCopy = {
  trialTitle: 'Your free trial has started',
  paidTitle: 'Welcome to Apex Pro',
  includes: 'What Pro includes',
  start: 'Start scanning',
};

const OUT = m.bezier.out as unknown as [number, number, number, number];

export type WelcomeInfo = { trial: TrialPeriod | null; price: string | null; firstYear?: string | null };

/** What a finished purchase should say (null: restore or pending, no moment). */
export function welcomeFor(d: PurchaseDone): WelcomeInfo | null {
  if (d.pending || !d.pkg) return null;
  return { trial: d.trialStarted ? d.pkg.trialPeriod ?? null : null, price: d.pkg.priceString ?? null, firstYear: d.pkg.launch?.priceString ?? null };
}

/** Circle, then tick (cause → effect). */
export function WelcomeTick({ size = 72, still }: { size?: number; still: boolean }) {
  const draw = (delay: number, duration: number) =>
    still
      ? { initial: { pathLength: 1 }, animate: { pathLength: 1 } }
      : {
          // opacity: a round line cap at length 0 still paints a dot, so each stroke appears as it starts drawing
          initial: { pathLength: 0, opacity: 0 },
          animate: { pathLength: 1, opacity: 1 },
          transition: { delay, duration, ease: OUT, opacity: { delay, duration: 0.01 } },
        };
  return (
    <svg className="pw-tick" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" data-testid="welcome-tick">
      <motion.circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" {...draw(0, 0.36)} style={{ rotate: -90, transformOrigin: '50% 50%' }} />
      <motion.path d="M20 33 L28.5 41.5 L45 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" {...draw(0.3, 0.24)} />
    </svg>
  );
}

export function ProWelcomeBody({ info, still, titleId = 'pw-welcome-title' }: { info: WelcomeInfo; still: boolean; titleId?: string }) {
  const cfg = useAppConfig(s => s.config);
  const perks = visiblePerks(cfg, { looks: isLooksEnabled() });
  useEffect(() => {
    const id = setTimeout(() => void hapticSuccess(), still ? 0 : 540);
    return () => clearTimeout(id);
  }, [still]);
  const rise = (delay: number, px = 6) =>
    still
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
      : { initial: { opacity: 0, transform: `translateY(${px}px)` }, animate: { opacity: 1, transform: 'translateY(0px)' }, transition: { delay, duration: 0.24, ease: OUT } };
  // perks after the tick lands (540 ms): 50 / 90 / 120 ms, shrinking gaps
  const perkAt = [0.59, 0.63, 0.66];
  const fade = (i: number) => (still ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } } : { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay: perkAt[Math.min(i, 2)], duration: 0.2, ease: OUT } });
  return (
    <div className="pw-welcome" data-testid="pro-welcome-body">
      <WelcomeTick still={still} />
      <motion.h2 {...rise(0.12, 8)} id={titleId} className="pw-welcome-title" data-testid="pro-welcome-title">
        {info.trial ? welcomeCopy.trialTitle : welcomeCopy.paidTitle}
      </motion.h2>
      {info.trial && info.price && (
        <motion.p {...rise(0.16)} className="pw-welcome-fine" data-testid="pro-welcome-fine">
          {trialFinePrint(info.trial, info.price, info.firstYear)}
        </motion.p>
      )}
      <motion.p {...fade(0)} className="pw-welcome-kicker">
        {welcomeCopy.includes}
      </motion.p>
      {perks.length > 0 ? (
        <ul className="pw-welcome-perks" data-testid="pro-welcome-perks">
          {perks.map((p, i) => (
            <motion.li key={p.id} {...fade(i)}>
              {p.title}
              <span>{p.detail}</span>
            </motion.li>
          ))}
        </ul>
      ) : (
        <motion.p {...fade(0)} className="pw-welcome-fine" data-testid="pro-welcome-no-perks">
          {NO_PERKS_LINE}
        </motion.p>
      )}
    </div>
  );
}

const useProWelcome = create<{ info: WelcomeInfo | null }>(() => ({ info: null }));

/** After the trial offer / out-of-scans plans bought something. Restore and pending show nothing. */
export function showProWelcome(d: PurchaseDone): void {
  const info = welcomeFor(d);
  if (info) useProWelcome.setState({ info });
}

export function closeProWelcome(): void {
  useProWelcome.setState({ info: null });
}

export default function ProWelcomeHost() {
  const info = useProWelcome(s => s.info);
  const still = useStill();
  useEffect(() => (info ? pushLayer(closeProWelcome) : undefined), [info]);
  const start = () => {
    closeProWelcome();
    useApexStore.getState().setScannerOpen(true);
  };
  return (
    <AnimatePresence>
      {info && (
        <UiRoot className="fixed inset-0 overflow-y-auto" style={{ zIndex: 85, background: 'var(--apex-bg)' }}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pw-welcome-title"
            data-testid="pro-welcome"
            className="pw-welcome-page"
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          >
            <ProWelcomeBody info={info} still={still} />
            <div className="pw-welcome-actions">
              <Button size="lg" block data-testid="pro-welcome-start" onClick={start}>
                {welcomeCopy.start}
              </Button>
            </div>
          </motion.div>
        </UiRoot>
      )}
    </AnimatePresence>
  );
}
