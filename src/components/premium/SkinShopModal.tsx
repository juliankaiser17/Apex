import React from 'react';
import { X, Coins, Crown, Check } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { CARD_SKINS } from '../../utils/cardSkins';
import { sounds } from '../../utils/audio';

export const SkinShopModal: React.FC = () => {
  const { skinShopCardId, closeSkinShop, purchaseCardSkin, equipCardSkin, toggleEnthusiastModal, toggleCoinShop, user, garage } = useApexStore();

  if (!skinShopCardId) return null;
  const card = garage.find(c => c.id === skinShopCardId);
  if (!card) return null;

  const owned = user.unlockedSkinIds || [];

  const handleTapSkin = (skinId: string | null) => {
    if (skinId === null) {
      sounds.playTargetLock();
      equipCardSkin(card.id, null);
      return;
    }
    const skin = CARD_SKINS.find(s => s.id === skinId)!;
    const isOwned = owned.includes(skinId) || (skin.enthusiastOnly && user.isPremium);

    if (isOwned) {
      sounds.playTargetLock();
      equipCardSkin(card.id, skinId);
      return;
    }

    if (skin.enthusiastOnly) {
      toggleEnthusiastModal(true);
      return;
    }

    if ((user.coins || 0) < skin.priceCoins) {
      toggleCoinShop(true);
      return;
    }

    const res = purchaseCardSkin(skinId);
    if (res.success) {
      sounds.playXpPop();
      equipCardSkin(card.id, skinId);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--apex-surface)]/95 flex flex-col justify-between p-4 overflow-y-auto select-none" style={{ fontFamily: "'Apex Manrope', sans-serif" }}>
      <div className="max-w-md mx-auto w-full my-auto space-y-5">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[10px] text-[var(--apex-muted)] font-data uppercase tracking-wider">Card skins for</p>
            <h2 className="font-display text-xl text-[var(--apex-text)] truncate">{card.make} {card.model}</h2>
          </div>
          <button
            onClick={closeSkinShop}
            className="w-10 h-10 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-text)] hover:bg-[var(--apex-surface)] transition-colors shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <button
          onClick={() => toggleCoinShop(true)}
          className="flex items-center justify-center gap-1.5 text-xs text-[var(--apex-muted)] font-data"
        >
          <Coins className="w-3.5 h-3.5 text-[var(--apex-text)]" /> {(user.coins || 0).toLocaleString()} coins · How to earn more
        </button>

        <div className="grid grid-cols-2 gap-3">
          {/* Default / classic finish */}
          <button
            onClick={() => handleTapSkin(null)}
            className={`relative p-4 rounded-xl border flex flex-col items-center gap-2 transition-all active:scale-95 ${!card.skinId ? 'border-[var(--apex-line)]' : 'border-[var(--apex-line)] hover:border-[#444]'}`}
            style={{ background: 'linear-gradient(145deg, #B8925A 0%, #E2C48A 50%, #B8925A 100%)' }}
          >
            <div className="w-full h-12 rounded-lg bg-[var(--apex-surface)]/70" />
            <span className="text-xs font-bold text-black/80">Classic Gold</span>
            <span className="text-[10px] text-black/60">Free</span>
            {!card.skinId && <Check className="absolute top-2 right-2 w-4 h-4 text-black" />}
          </button>

          {CARD_SKINS.map((skin) => {
            const isOwned = owned.includes(skin.id) || (skin.enthusiastOnly && user.isPremium);
            const isEquipped = card.skinId === skin.id;
            return (
              <button
                key={skin.id}
                onClick={() => handleTapSkin(skin.id)}
                className={`relative p-4 rounded-xl border flex flex-col items-center gap-2 transition-all active:scale-95 ${isEquipped ? 'border-[var(--apex-line)]' : 'border-[var(--apex-line)] hover:border-[#444]'}`}
                style={{ background: skin.edgeGradient }}
              >
                <div className="w-full h-12 rounded-lg bg-[var(--apex-surface)]/70" />
                <span className="text-xs font-bold text-[var(--apex-text)] drop-">{skin.name}</span>
                {skin.enthusiastOnly ? (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-[var(--apex-on-primary)] bg-[var(--apex-primary)] px-1.5 py-0.5 rounded-full">
                    <Crown className="w-2.5 h-2.5" /> Apex Pro
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-[var(--apex-muted)] drop- flex items-center gap-1">
                    <Coins className="w-3 h-3" /> {skin.priceCoins}
                  </span>
                )}
                {isEquipped && <Check className="absolute top-2 right-2 w-4 h-4 text-[var(--apex-text)] drop-" />}
                {!isOwned && !skin.enthusiastOnly && (
                  <span className="absolute inset-0 rounded-xl bg-[var(--apex-bg)] flex items-center justify-center text-[11px] font-bold text-[var(--apex-text)] uppercase tracking-wider">
                    Buy
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
