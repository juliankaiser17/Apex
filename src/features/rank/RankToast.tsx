/**
 * "+25 RP" / "You're now Hunter II" after a scan (rankClient queues it and releases it once the scanner has closed,
 * so it never covers the reveal). D49: the shared toast look, plain, no colour. Tap to dismiss; gone after 3.2 s.
 */
import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { UiRoot } from '../../ui';
import { motion as m } from '../../ui/tokens';
import { dismissRankToast, useRank } from './rankClient';
import './rank.css';

export default function RankToast() {
  const toast = useRank(s => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismissRankToast, 3200);
    return () => clearTimeout(id);
  }, [toast]);
  const t = { duration: m.duration.scrim / 1000 };
  return (
    <UiRoot className="rk-toast-root">
      <div className="ui-toast-host" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              className="ui-toast rk-toast"
              role="status"
              data-testid="rank-toast"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: t }}
              exit={{ opacity: 0, transition: t }}
              onClick={dismissRankToast}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </UiRoot>
  );
}
