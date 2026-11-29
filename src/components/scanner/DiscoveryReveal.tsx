import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, AlertCircle, X } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { RelicCard } from '../card/RelicCard';
import { PostComposer } from './PostComposer';
import { sounds } from '../../utils/audio';
import { useApexStore } from '../../store/useApexStore';
import { featureFlags } from '../../utils/featureFlags';
import { THEME, getRarityToken } from '../../utils/designTokens';
import { WrongCarButton } from '../../features/corrections/WrongCarButton';

interface DiscoveryRevealProps {
  card: CarCard;
  isDuplicate?: boolean;
  onContinueHunt: () => void;
  onClose: () => void;
}

export const DiscoveryReveal: React.FC<DiscoveryRevealProps> = ({
  card,
  isDuplicate = false,
  onContinueHunt,
  onClose,
}) => {
  if (import.meta.env.DEV) {
    console.log('[Apex Diagnostic Log] UI Render:', {
      cardId: card.id,
      canonicalId: (card as any).canonicalVehicleId || `${card.make}-${card.model}`.toLowerCase(),
      imageAssetId: card.imageHash || (card.imageUrl?.startsWith('data:') ? card.imageUrl.slice(0, 32) + '...' : card.imageUrl),
      renderedCanonicalId: (card as any).canonicalVehicleId || `${card.make}-${card.model}`.toLowerCase()
    });
  }
  const { addCardToGarage, setScannerOpen, setActiveTab } = useApexStore();
  const [revealStep, setRevealStep] = useState<number>(0);
  const [showPostComposer, setShowPostComposer] = useState(false);

  const rarityConf = RARITY_CONFIG[card.rarity] || RARITY_CONFIG.rare;
  const rarityToken = getRarityToken(card.rarity);
  const status = card.identificationStatus || 'identified';
  const isUncertain = status === 'uncertain';
  const isProbable = status === 'probable';

  useEffect(() => {
    const t1 = setTimeout(() => setRevealStep(1), 150);
    const t2 = setTimeout(() => setRevealStep(2), 350);
    const t3 = setTimeout(() => setRevealStep(3), 550);
    const t4 = setTimeout(() => {
      setRevealStep(4);
      sounds.playRarityReveal(card.rarity);
    }, 700);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [card]);

  return (
    <div
      className="absolute inset-0 z-50 overflow-y-auto select-none font-apex-ui"
      // D49: solid background, no sparkle field
      style={{ background: THEME.bg, color: THEME.text }}
    >

      {/* Close button + NEW FIND label */}
      <div className="relative z-10 w-full flex items-center justify-between px-4" style={{ paddingTop: 'calc(var(--sat,28px)+12px)', height: 68 }}>
        <button
          onClick={onClose}
          aria-label="Close"
          className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          style={{ background: THEME.surface, border: `1px solid ${THEME.line}` }}
        >
          <X className="w-[18px] h-[18px]" style={{ color: THEME.text }} />
        </button>
        <span className="text-[11px] font-semibold" style={{ letterSpacing: '0.28em', color: THEME.muted }}>
          {revealStep >= 4 ? (isDuplicate ? 'REPEAT FIND' : 'NEW FIND') : ''}
        </span>
        <span className="w-11" />
      </div>

      <div className="relative min-h-full flex flex-col items-center pb-[calc(var(--sab,16px)+32px)] px-4 text-center w-full max-w-[360px] mx-auto space-y-3.5">
        {/* Confidence state + progressive header, shown before the card lands */}
        <div className="relative z-10 w-full space-y-1">
          <div className="flex items-center justify-center gap-1.5">
            {isUncertain ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider" style={{ border: `1px solid ${THEME.line}`, color: THEME.text }}>
                <AlertCircle className="w-3 h-3" style={{ color: '#b37400' }} />
                <span>UNCERTAIN • VARIANT UNCONFIRMED</span>
              </div>
            ) : isProbable ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider" style={{ border: `1px solid ${THEME.line}`, color: THEME.text }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: THEME.muted }} />
                <span>PROBABLE • LIKELY IDENTIFICATION</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider" style={{ border: `1px solid ${THEME.line}`, color: THEME.text }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#2e7d4f' }} />
                <span>IDENTIFIED • HIGH CONFIDENCE</span>
              </div>
            )}
          </div>

          {((card as any).serverRecorded === false || (card as any).cloudSyncError) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fff1c2] border border-[#e0b84d] text-[#8a5a00] text-[11px] font-medium mt-1">
              <AlertCircle className="w-3.5 h-3.5 text-[#8a5a00] shrink-0" />
              <span>Locally Cached · Cloud Sync Pending</span>
            </div>
          )}

          <AnimatePresence mode="wait">
            {revealStep < 4 && (
              <motion.div
                key="progressive-header"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="py-8 space-y-2"
              >
                {revealStep >= 1 && (
                  <span className="text-sm font-medium uppercase tracking-wider block" style={{ color: THEME.muted }}>
                    {card.make} • {card.originCountry || 'Global'}
                  </span>
                )}

                {revealStep >= 2 && (
                  <h1 className="text-3xl font-bold tracking-tight leading-tight">
                    {card.model && !card.model.toLowerCase().includes('unknown') ? card.model : `${card.make} (Unidentified Model)`}
                  </h1>
                )}

                {revealStep >= 3 && (
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <span className="text-xs font-semibold px-3 py-1 rounded-full" style={{ border: `1px solid ${rarityToken.color}66`, color: rarityToken.textColor }}>
                      {rarityConf.label}
                    </span>
                    {isUncertain && (
                      <p className="text-xs text-[#8a5a00] font-semibold">
                        {card.identificationReason || 'Specific trim unverified from visible angle'}
                      </p>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Collectible card + local-rarity context */}
        <div className="relative z-10 w-full">
          <AnimatePresence>
            {revealStep === 4 && (
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', damping: 22, stiffness: 260 }}
                className="relative w-full space-y-3"
              >
                <RelicCard card={card} />

                {featureFlags.isLocalRarityEnabled() && card.localRarity && card.localRarity.confidenceState !== 'LOCAL_UNKNOWN' && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="w-full rounded-2xl p-3 text-left space-y-1.5"
                    style={{ background: THEME.surface, border: `1px solid ${THEME.line}` }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.muted }}>Local Sighting Rarity</span>
                        <span className="text-[10px]" style={{ color: THEME.muted }}>•</span>
                        <span className="text-[10px] font-semibold">{card.localRarity.coarseAreaName}</span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ border: `1px solid ${getRarityToken(card.localRarity.localRarityTier).color}66`, color: getRarityToken(card.localRarity.localRarityTier).textColor }}>
                        {RARITY_CONFIG[card.localRarity.localRarityTier]?.label || card.localRarity.localRarityTier.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: THEME.muted }}>
                        Global Rarity: <span style={{ color: THEME.text }}>{RARITY_CONFIG[card.rarity]?.label}</span>
                      </span>
                      {card.localRarity.localXpModifier > 1.0 && (
                        <span className="font-semibold text-[#2e7d4f]">
                          +{Math.round((card.localRarity.localXpModifier - 1.0) * 100)}% Local Area Bonus
                        </span>
                      )}
                    </div>

                    <p className="text-[10px] leading-tight" style={{ color: THEME.muted }}>
                      {card.localRarity.explanation}
                    </p>
                  </motion.div>
                )}

                {card.localRarity && card.localRarity.confidenceState === 'LOCAL_UNKNOWN' && (
                  <div className="w-full rounded-2xl p-3 text-left space-y-1" style={{ background: THEME.surface, border: `1px solid ${THEME.line}` }}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.text }}>
                        ESTABLISHING LOCAL CENSUS • UNIVERSAL RARITY
                      </span>
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full" style={{ border: `1px solid ${THEME.line}`, color: THEME.muted }}>
                        INITIAL CENSUS
                      </span>
                    </div>
                    <p className="text-[10px] leading-tight" style={{ color: THEME.muted }}>
                      First observations in this sector. Baseline anchored to global rarity while establishing local prevalence prior.
                    </p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Actions */}
        <AnimatePresence>
          {revealStep === 4 && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative z-10 w-full space-y-2.5 pt-1"
            >
              {isUncertain && (
                <button
                  onClick={onContinueHunt}
                  className="w-full py-3.5 px-6 rounded-2xl font-bold text-base tracking-tight flex items-center justify-center gap-2"
                  style={{ background: THEME.primary, color: THEME.onPrimary }}
                >
                  <Camera className="w-4 h-4" />
                  <span>Try Another Angle for Exact Trim</span>
                </button>
              )}

              <div className="flex items-stretch gap-2.5">
                <button
                  onClick={() => {
                    addCardToGarage(card, undefined, { publishToFeed: false });
                    setScannerOpen(false);
                    setActiveTab('garage');
                  }}
                  className="flex-1 h-[54px] rounded-[14px] font-bold text-[14px] uppercase cursor-pointer"
                  style={{ letterSpacing: '0.14em', background: THEME.text, color: THEME.bg }}
                >
                  Add to Garage
                </button>

                <button
                  onClick={() => setShowPostComposer(true)}
                  className="w-[104px] h-[54px] rounded-[14px] font-bold text-[14px] uppercase cursor-pointer"
                  style={{ letterSpacing: '0.14em', background: 'transparent', border: `1px solid ${THEME.line}`, color: THEME.text }}
                >
                  Share
                </button>
              </div>

              {/* "Wrong car?" (D48): a pick made here is queued and sent after "Add to Garage"; it never blocks the reveal */}
              <div className="flex justify-center">
                <WrongCarButton card={card} />
              </div>

              {!isUncertain && (
                <button
                  onClick={onContinueHunt}
                  className="text-xs font-medium py-1 transition-colors cursor-pointer"
                  style={{ color: THEME.muted }}
                >
                  Continue Scanning →
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {showPostComposer && (
          <PostComposer
            card={card}
            onClose={() => setShowPostComposer(false)}
            onPosted={() => {
              setShowPostComposer(false);
              setScannerOpen(false);
              setActiveTab('social');
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
