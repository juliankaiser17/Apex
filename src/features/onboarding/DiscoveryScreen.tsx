/**
 * Final onboarding step: "How did you hear about Apex?" discovery attribution screen.
 * Uses D49 theme tokens via UiRoot (automatically adapts to light/dark & system theme changes),
 * accessible radiogroup semantics, subtle reduced-motion-safe animations, and fixed bottom actions.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Button, UiRoot, tokens } from '../../ui';
import { feedback, prefersReducedMotion } from '../../ui/internal';
import { useThemeMode } from '../../ui/themeMode';
import {
  DISCOVERY_OPTIONS,
  skipDiscoveryAttribution,
  submitDiscoveryAttribution,
  type DiscoverySource,
} from './discoveryAttribution';
import './discovery.css';

export interface DiscoveryScreenProps {
  onComplete: (outcome: { source: DiscoverySource | null; skipped: boolean }) => void;
}

const EXIT_DELAY_MS = 180;

export function DiscoveryScreen({ onComplete }: DiscoveryScreenProps) {
  useThemeMode(); // subscribe cleanly to light/dark/system theme transitions
  const osReduced = useReducedMotion();
  const [selected, setSelected] = useState<DiscoverySource | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const busyRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const reduced = Boolean(osReduced || prefersReducedMotion());

  const finishTransition = (outcome: { source: DiscoverySource | null; skipped: boolean }) => {
    if (reduced) {
      onComplete(outcome);
      return;
    }
    setExiting(true);
    timerRef.current = window.setTimeout(() => {
      onComplete(outcome);
    }, EXIT_DELAY_MS);
  };

  const selectIndex = (idx: number, moveFocus = false) => {
    const nextIdx = (idx + DISCOVERY_OPTIONS.length) % DISCOVERY_OPTIONS.length;
    const next = DISCOVERY_OPTIONS[nextIdx];
    if (next && next.id !== selected) {
      feedback.selection();
      setSelected(next.id);
      setError(null);
    }
    if (moveFocus) optionRefs.current[nextIdx]?.focus();
  };

  const onGroupKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (submitting || exiting) return;
    const curIdx = selected ? DISCOVERY_OPTIONS.findIndex(o => o.id === selected) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      selectIndex(curIdx === -1 ? 0 : curIdx + 1, true);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      selectIndex(curIdx === -1 ? DISCOVERY_OPTIONS.length - 1 : curIdx - 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectIndex(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectIndex(DISCOVERY_OPTIONS.length - 1, true);
    }
  };

  const handleContinue = async () => {
    if (!selected || busyRef.current || submitting || exiting) return;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitDiscoveryAttribution(selected);
      if (!res.ok) {
        setError(res.error);
        busyRef.current = false;
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
      finishTransition({ source: res.source, skipped: false });
    } catch {
      busyRef.current = false;
      setSubmitting(false);
      setError('Could not save your choice. Please try again or tap Skip.');
    }
  };

  const handleSkip = () => {
    if (busyRef.current || submitting || exiting) return;
    busyRef.current = true;
    feedback.press();
    skipDiscoveryAttribution();
    finishTransition({ source: null, skipped: true });
  };

  const motionProps = reduced
    ? { initial: false as const, animate: { opacity: 1 } }
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.28, ease: tokens.motion.bezier.out as [number, number, number, number] },
      };

  return (
    <UiRoot className="od-host street">
      <div
        className="od-root"
        data-testid="discovery-screen"
        data-exiting={exiting ? 'true' : undefined}
      >
        <motion.div className="od-shell" {...motionProps}>
        <div className="od-scroll" data-testid="discovery-scroll">
          <header className="od-header">
            <span className="od-brand">APEX</span>
            <h1 id="discovery-heading" className="od-title">
              How did you hear about Apex?
            </h1>
            <p className="od-sub">
              &ldquo;We&rsquo;d love to know how you found your way into the automotive world.&rdquo;
            </p>
          </header>

          <div
            role="radiogroup"
            aria-labelledby="discovery-heading"
            className="od-list"
            data-testid="discovery-options"
            onKeyDown={onGroupKeyDown}
          >
            {DISCOVERY_OPTIONS.map((opt, i) => {
              const checked = selected === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={el => {
                    optionRefs.current[i] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked || (selected === null && i === 0) ? 0 : -1}
                  disabled={submitting || exiting}
                  data-testid={`discovery-option-${opt.id}`}
                  className="od-row"
                  onClick={() => selectIndex(i)}
                >
                  <span className="od-row-label">{opt.label}</span>
                  <span className="od-radio-ring" aria-hidden="true">
                    <i className="od-radio-dot" />
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <p role="alert" data-testid="discovery-error" className="od-error">
              {error}
            </p>
          )}
        </div>

        <footer className="od-footer" data-testid="discovery-footer">
          <Button
            variant="primary"
            size="lg"
            block
            disabled={!selected || exiting}
            status={submitting ? 'loading' : 'idle'}
            data-testid="discovery-continue"
            onClick={() => void handleContinue()}
          >
            Continue
          </Button>
          <button
            type="button"
            className="od-skip"
            disabled={submitting || exiting}
            data-testid="discovery-skip"
            onClick={handleSkip}
          >
            Skip
          </button>
        </footer>
      </motion.div>
      </div>
    </UiRoot>
  );
}

export default DiscoveryScreen;
