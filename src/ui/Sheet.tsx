/**
 * Bottom sheet and drawer (brief §4.3, 4A.3; Motion board "Bottom sheet · slide + scrim").
 * Opens with translateY(100% → 0) over 250 ms ease-out and the scrim 0 → 1 over 200 ms; closes with ease-in (~200 ms).
 * Drag the handle down, or swipe down anywhere while the content is at the top, to dismiss (distance or velocity). Escape and Android back close the top layer
 * (overlayStack). Focus is trapped and returned. Reduced motion: the sheet fades in instead of sliding.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { cx, prefersReducedMotion } from './internal';
import { motion as m } from './tokens';
import { pushLayer } from './overlayStack';
import { useFocusTrap } from './useFocusTrap';
import { useLayerHost } from './UiRoot';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name; use `labelledBy` instead when the sheet has a visible title. */
  label?: string;
  labelledBy?: string;
  /** `auto`: up to 70% of the screen (brief §4.3). `full`: drawer / full-height sheet. */
  size?: 'auto' | 'full';
  children: ReactNode;
  className?: string;
}

const DISMISS_DISTANCE = 100; // px dragged down
const DISMISS_VELOCITY = 500; // px/s downward

export function Sheet(props: SheetProps) {
  const host = useLayerHost();
  const target = host ?? (typeof document !== 'undefined' ? document.body : null);
  if (!target) return null;
  return createPortal(<AnimatePresence>{props.open && <SheetLayer key="sheet" {...props} />}</AnimatePresence>, target);
}

/** The notifications / hunts drawer: the same sheet motion at full height. */
export function Drawer(props: Omit<SheetProps, 'size'>) {
  return <Sheet {...props} size="full" />;
}

function SheetLayer({ onClose, label, labelledBy, size = 'auto', children, className }: SheetProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const host = useLayerHost();
  const controls = useDragControls();
  const [reduced] = useState(() => prefersReducedMotion(host));
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => pushLayer(() => close.current()), []);
  useFocusTrap(ref, true);

  const enter = { duration: m.duration.sheet / 1000, ease: m.bezier.out };
  const leave = { duration: m.duration.scrim / 1000, ease: m.bezier.in };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_VELOCITY) close.current();
  };

  // Swipe down anywhere on the sheet to close it (owner, 2026-11-29), not only on the small handle. It starts only
  // when the touched content is scrolled to the top and the finger moves mostly downward, so scrolling the list,
  // horizontal swipes and taps behave as before. Touch events, because the browser cancels pointer events once it
  // takes a vertical pan.
  const pullY = useMotionValue(0);
  const pullBottom = useTransform(pullY, v => -v);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    let startX = 0;
    let startY = 0;
    let startT = 0;
    let pulling = false;
    let eligible = false;
    const atTop = (target: EventTarget | null) => {
      for (let n = target as HTMLElement | null; n && n !== el; n = n.parentElement) {
        if (n.scrollTop > 0) return false;
      }
      return true;
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startT = performance.now();
      pulling = false;
      eligible = atTop(e.target);
    };
    const onMove = (e: TouchEvent) => {
      if (!eligible) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!pulling) {
        if (dy > 10 && dy > Math.abs(dx) * 1.5) pulling = true;
        else if (dy < -4 || Math.abs(dx) > 10) { eligible = false; return; }
        else return;
      }
      e.preventDefault(); // keep the list from bouncing while the sheet follows the finger
      pullY.set(Math.max(0, dy));
    };
    const onEnd = () => {
      if (!pulling) return;
      pulling = false;
      const dy = pullY.get();
      const velocity = (dy / Math.max(1, performance.now() - startT)) * 1000;
      if (dy > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) close.current();
      else animate(pullY, 0, { duration: 0.2, ease: m.bezier.out });
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [reduced, pullY]);

  return (
    <>
      <motion.div
        className="ui-scrim"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: m.duration.scrim / 1000, ease: m.bezier.out } }}
        exit={{ opacity: 0, transition: leave }}
        onClick={() => close.current()}
      />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cx('ui-sheet', size === 'full' && 'ui-sheet--full', className)}
        initial={reduced ? { opacity: 0 } : { y: '100%' }}
        animate={reduced ? { opacity: 1, transition: { duration: m.duration.scrim / 1000 } } : { y: 0, transition: enter }}
        exit={reduced ? { opacity: 0, transition: leave } : { y: '100%', transition: leave }}
        drag={reduced ? false : 'y'}
        dragControls={controls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        onDragEnd={onDragEnd}
        // the swipe-anywhere pull moves the sheet with `bottom`, so it never fights the enter/exit transform
        style={{ bottom: pullBottom }}
      >
        <div className="ui-sheet-handle" aria-hidden="true" onPointerDown={e => controls.start(e)} style={{ touchAction: 'none' }} />
        <div className="ui-sheet-body">{children}</div>
      </motion.div>
    </>
  );
}
