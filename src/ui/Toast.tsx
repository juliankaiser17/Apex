/**
 * Toasts: short status messages announced politely (errors assertively). Not specified in the mockups; uses the
 * shared conservative motion (fade 200 ms, DECISIONS D-P1-6). `toast()` can be called from anywhere; <ToastHost/>
 * renders inside the UiRoot layer host.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { create } from 'zustand';
import { motion as m } from './tokens';
import { useLayerHost } from './UiRoot';

type Tone = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  text: string;
  tone: Tone;
  ms: number;
}
interface ToastState {
  items: ToastItem[];
  push: (text: string, tone?: Tone, ms?: number) => number;
  dismiss: (id: number) => void;
}

let seq = 1;
const useToasts = create<ToastState>(set => ({
  items: [],
  push: (text, tone = 'info', ms = 3200) => {
    const id = seq++;
    set(s => ({ items: [...s.items.slice(-2), { id, text, tone, ms }] }));
    return id;
  },
  dismiss: id => set(s => ({ items: s.items.filter(t => t.id !== id) })),
}));

export function toast(text: string, tone: Tone = 'info', ms?: number): number {
  return useToasts.getState().push(text, tone, ms);
}

function ToastView({ item }: { item: ToastItem }) {
  const dismiss = useToasts(s => s.dismiss);
  useEffect(() => {
    const id = setTimeout(() => dismiss(item.id), item.ms);
    return () => clearTimeout(id);
  }, [item, dismiss]);
  const t = { duration: m.duration.scrim / 1000 };
  return (
    <motion.div
      layout={false}
      className="ui-toast"
      data-tone={item.tone}
      role={item.tone === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: t }}
      exit={{ opacity: 0, transition: t }}
      onClick={() => dismiss(item.id)}
    >
      {item.text}
    </motion.div>
  );
}

export function ToastHost() {
  const host = useLayerHost();
  const items = useToasts(s => s.items);
  if (!host) return null;
  return createPortal(
    <div className="ui-toast-host" aria-live="polite">
      <AnimatePresence>
        {items.map(item => (
          <ToastView key={item.id} item={item} />
        ))}
      </AnimatePresence>
    </div>,
    host,
  );
}
