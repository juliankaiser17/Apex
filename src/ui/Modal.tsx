/**
 * Centered modal dialog (e.g. confirmations). Motion is not specified in the mockups, so it uses the conservative
 * shared set (DECISIONS D-P1-6): scrim and dialog fade over 200 ms (ease-out in, ease-in out). Escape / Android back
 * close it (overlayStack), focus is trapped and returned.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cx } from './internal';
import { motion as m } from './tokens';
import { pushLayer } from './overlayStack';
import { useFocusTrap } from './useFocusTrap';
import { useLayerHost } from './UiRoot';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  children: ReactNode;
  className?: string;
}

export function Modal(props: ModalProps) {
  const host = useLayerHost();
  const target = host ?? (typeof document !== 'undefined' ? document.body : null);
  if (!target) return null;
  return createPortal(<AnimatePresence>{props.open && <ModalLayer key="modal" {...props} />}</AnimatePresence>, target);
}

function ModalLayer({ onClose, label, labelledBy, children, className }: ModalProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => pushLayer(() => close.current()), []);
  useFocusTrap(ref, true);
  const t = (ease: readonly number[]) => ({ duration: m.duration.scrim / 1000, ease: ease as [number, number, number, number] });
  return (
    <>
      <motion.div
        className="ui-scrim"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: t(m.bezier.out) }}
        exit={{ opacity: 0, transition: t(m.bezier.in) }}
        onClick={() => close.current()}
      />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cx('ui-modal', className)}
        style={{ x: '-50%', y: '-50%' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: t(m.bezier.out) }}
        exit={{ opacity: 0, transition: t(m.bezier.in) }}
      >
        {children}
      </motion.div>
    </>
  );
}
