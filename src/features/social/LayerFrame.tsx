/**
 * The frame every full-screen social layer shares (D54 screen rules): back top left, title, screen actions top right,
 * then a scrolling body. Registers with the overlay stack, so Android back and Escape close it; focus stays inside.
 * D49: plain, the theme background, a hairline under the header once the body scrolls.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { UiRoot } from '../../ui';
import { useStill } from '../../ui/motionPref';
import { pushLayer } from '../../ui/overlayStack';
import { useFocusTrap } from '../../ui/useFocusTrap';
import './layers.css';

export interface LayerFrameProps {
  title: string;
  onClose: () => void;
  testId: string;
  /** screen actions, top right */
  actions?: ReactNode;
  /** D68: the street skin (ui/street.css); `street street-night` is dark in both themes. Without it the layer is plain. */
  look?: 'street' | 'street street-night';
  children: ReactNode;
}

export default function LayerFrame({ title, onClose, testId, actions, look, children }: LayerFrameProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [scrolled, setScrolled] = useState(false);
  const [settled, setSettled] = useState(false);
  const still = useStill();
  useEffect(() => pushLayer(() => close.current()), []);
  useFocusTrap(ref, true);

  return createPortal(
    <UiRoot className={look ? `sl-layer ${look}` : 'sl-layer'}>
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
        className="sl-screen"
        data-settled={settled || undefined}
        initial={still ? false : { opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
        onAnimationComplete={() => setSettled(true)}
      >
        <header className="sl-top" data-scrolled={scrolled || undefined}>
          <button type="button" className="sl-icon ui-press" data-testid={`${testId}-back`} aria-label="Back" onClick={() => close.current()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <h1 className="sl-title">{title}</h1>
          <div className="sl-actions">{actions}</div>
        </header>
        <div className="sl-body" onScroll={e => setScrolled(e.currentTarget.scrollTop > 4)}>
          {children}
        </div>
      </motion.div>
    </UiRoot>,
    document.body,
  );
}
