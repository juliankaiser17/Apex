/**
 * Bottom sheet and drawer (brief §4.3, 4A.3; Motion board "Bottom sheet · slide + scrim").
 * Opens with translateY(100% → 0) over 250 ms ease-out and the scrim 0 → 1 over 200 ms; closes with ease-in (~200 ms).
 * Drag the handle down to dismiss (distance or velocity). Escape and Android back close the top layer
 * (overlayStack). Focus is trapped and returned. Reduced motion: the sheet fades in instead of sliding.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion';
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
      >
        <div className="ui-sheet-handle" aria-hidden="true" onPointerDown={e => controls.start(e)} style={{ touchAction: 'none' }} />
        <div className="ui-sheet-body">{children}</div>
      </motion.div>
    </>
  );
}
