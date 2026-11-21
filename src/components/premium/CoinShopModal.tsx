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
      className="fixed inset-0 z-50 bg-[#080808]/95 flex flex-col justify-center p-4 overflow-y-auto select-none"
      style={{ fontFamily: 'DM Sans' }}
    >
      <div className="max-w-md mx-auto w-full space-y-6">
        <div className="flex items-center justify-between">
          <div id="coins-title" className="flex items-center gap-2 text-[#E8B84B] font-data text-xs font-semibold uppercase">
            <Coins className="w-5 h-5" /> Coins
          </div>
          <button
            onClick={() => toggleCoinShop(false)}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-[#1A1A1A] border border-[#2C2C2C] flex items-center justify-center text-[#F0EBE3] hover:bg-[#2C2C2C] transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="text-center space-y-1">
          <p className="text-xs text-[#9A9088] font-data uppercase tracking-wider">Your balance</p>
          <h2 className="font-display text-4xl text-[#F0EBE3] flex items-center justify-center gap-2">
            <Coins className="w-7 h-7 text-[#E8B84B]" /> {coins.toLocaleString()}
          </h2>
        </div>

        <div className="p-4 rounded-xl bg-[#111111] border border-[#2C2C2C] text-center space-y-1.5">
          <p className="text-sm text-[#F0EBE3]">Coin packs aren't on sale yet.</p>
          <p className="text-xs text-[#9A9088]">You earn coins from daily missions.</p>
        </div>

        <p className="text-center text-[11px] text-[#6A6560]">Spend coins on card skins in the Skin Shop.</p>
      </div>
    </div>
  );
};
