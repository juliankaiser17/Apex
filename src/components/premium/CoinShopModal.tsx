import React, { useState } from 'react';
import { X, Coins, Check } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { COIN_PACKS } from '../../utils/coinPacks';
import { sounds } from '../../utils/audio';

export const CoinShopModal: React.FC = () => {
  const { coinShopOpen, toggleCoinShop, purchaseCoinPack, user } = useApexStore();
  const [justPurchased, setJustPurchased] = useState<string | null>(null);

  if (!coinShopOpen) return null;

  const handleBuy = (packId: string) => {
    sounds.playTargetLock();
    const res = purchaseCoinPack(packId);
    if (res.success) {
      setJustPurchased(packId);
      setTimeout(() => setJustPurchased(null), 1500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#080808]/95 flex flex-col justify-between p-4 overflow-y-auto select-none" style={{ fontFamily: 'DM Sans' }}>
      <div className="max-w-md mx-auto w-full my-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#E8B84B] font-data text-xs font-semibold uppercase">
            <Coins className="w-5 h-5" /> Coin Shop
          </div>
          <button
            onClick={() => toggleCoinShop(false)}
            className="w-10 h-10 rounded-full bg-[#1A1A1A] border border-[#2C2C2C] flex items-center justify-center text-[#F0EBE3] hover:bg-[#2C2C2C] transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="text-center space-y-1">
          <p className="text-xs text-[#9A9088] font-data uppercase tracking-wider">Your balance</p>
          <h2 className="font-display text-4xl text-[#F0EBE3] flex items-center justify-center gap-2">
            <Coins className="w-7 h-7 text-[#E8B84B]" /> {(user.coins || 0).toLocaleString()}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {COIN_PACKS.map((pack) => (
            <button
              key={pack.id}
              onClick={() => handleBuy(pack.id)}
              className="relative p-4 rounded-xl bg-[#111111] border border-[#2C2C2C] hover:border-[#E8B84B]/60 transition-all flex flex-col items-center gap-1.5 active:scale-95"
            >
              {pack.bonusLabel && (
                <span className="absolute -top-2 px-2 py-0.5 rounded-full bg-[#E8B84B] text-black text-[9px] font-bold uppercase">
                  {pack.bonusLabel}
                </span>
              )}
              <Coins className="w-6 h-6 text-[#E8B84B]" />
              <span className="font-display text-xl text-[#F0EBE3]">{pack.coins.toLocaleString()}</span>
              <span className="text-xs text-[#9A9088] font-data">{pack.priceLabel}</span>
              {justPurchased === pack.id && (
                <span className="absolute inset-0 rounded-xl bg-emerald-950/80 flex items-center justify-center gap-1.5 text-emerald-300 text-sm font-bold">
                  <Check className="w-4 h-4" /> Added
                </span>
              )}
            </button>
          ))}
        </div>

        <p className="text-center text-[11px] text-[#6A6560]">
          Spend coins on card skins in the Skin Shop.
        </p>
      </div>
    </div>
  );
};
