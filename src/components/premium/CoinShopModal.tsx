import React from 'react';
import { X, Coins } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';

/**
 * Coins (review fix 4, DECISIONS D26).
 *
 * The old coin shop added coin packs on the phone without any payment, under real-looking prices ($1.99–$19.99).
 * Coin packs are not on sale, so this sheet shows the balance and how coins are earned: no prices, no buy buttons.
 * The store's mock `purchaseCoinPack` is no longer called from anywhere.
 */
export const CoinShopModal: React.FC = () => {
  const coinShopOpen = useApexStore(s => s.coinShopOpen);
  const toggleCoinShop = useApexStore(s => s.toggleCoinShop);
  const coins = useApexStore(s => s.user.coins) || 0;

  if (!coinShopOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="coins-title"
      data-testid="coins-sheet"
      className="fixed inset-0 z-50 bg-[var(--apex-surface)]/95 flex flex-col justify-center p-4 overflow-y-auto select-none"
      style={{ fontFamily: "'Apex Manrope', sans-serif" }}
    >
      <div className="max-w-md mx-auto w-full space-y-6">
        <div className="flex items-center justify-between">
          <div id="coins-title" className="flex items-center gap-2 text-[var(--apex-text)] font-data text-xs font-semibold uppercase">
            <Coins className="w-5 h-5" /> Coins
          </div>
          <button
            onClick={() => toggleCoinShop(false)}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-text)] hover:bg-[var(--apex-surface)] transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="text-center space-y-1">
          <p className="text-xs text-[var(--apex-muted)] font-data uppercase tracking-wider">Your balance</p>
          <h2 className="font-display text-4xl text-[var(--apex-text)] flex items-center justify-center gap-2">
            <Coins className="w-7 h-7 text-[var(--apex-text)]" /> {coins.toLocaleString()}
          </h2>
        </div>

        <div className="p-4 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-center space-y-1.5">
          <p className="text-sm text-[var(--apex-text)]">Coin packs aren't on sale yet.</p>
          <p className="text-xs text-[var(--apex-muted)]">You earn coins from daily missions.</p>
        </div>

        <p className="text-center text-[11px] text-[var(--apex-muted)]">Spend coins on card skins in the Skin Shop.</p>
      </div>
    </div>
  );
};
