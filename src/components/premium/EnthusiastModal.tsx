import React from 'react';
import { X, Crown } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';

/**
 * Apex Pro sheet (review fix 4, DECISIONS D26).
 *
 * The old "Enthusiast Mode" sheet started a "7-day free trial" on the phone without any payment and promised
 * "$4.99/month". Nothing is on sale yet, so this sheet says exactly that: no price, no trial, no subscribe button.
 * Part C (Apex Pro through RevenueCat) replaces it with the real paywall; the store's mock `subscribeEnthusiast` is
 * no longer called from anywhere.
 */
export const EnthusiastModal: React.FC = () => {
  const enthusiastModalOpen = useApexStore(s => s.enthusiastModalOpen);
  const toggleEnthusiastModal = useApexStore(s => s.toggleEnthusiastModal);

  if (!enthusiastModalOpen) return null;
  const close = () => toggleEnthusiastModal(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-not-available-title"
      data-testid="pro-not-available"
      className="fixed inset-0 z-50 bg-[var(--apex-surface)]/95 flex flex-col justify-center p-4 overflow-y-auto select-none"
      style={{ fontFamily: "'Apex Manrope', sans-serif", contain: 'content' }}
    >
      <div className="max-w-md mx-auto w-full space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[var(--apex-text)] font-data text-xs font-semibold uppercase">
            <Crown className="w-5 h-5" /> Apex Pro
          </div>
          <button
            onClick={close}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-text)] hover:bg-[var(--apex-surface)] transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="text-center space-y-3">
          <h2 id="pro-not-available-title" className="font-display text-4xl text-[var(--apex-text)] tracking-wide leading-none">
            Apex Pro isn't available yet
          </h2>
          <p className="text-sm text-[var(--apex-muted)]">Nothing is on sale in Apex right now.</p>
        </div>

        <button
          onClick={close}
          className="w-full py-4 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] font-display text-xl tracking-wider"
        >
          OK
        </button>
      </div>
    </div>
  );
};
