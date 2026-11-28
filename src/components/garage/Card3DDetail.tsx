import React, { useState, useEffect } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { X, RotateCw, Trash2, Undo2, Clock, ArrowLeft, Edit3, Sparkles, CloudOff } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { RelicCard } from '../card/RelicCard';
import { sounds } from '../../utils/audio';
import { useApexStore } from '../../store/useApexStore';
import { DeleteCardConfirmModal } from './DeleteCardConfirmModal';
import { CorrectionModal } from './CorrectionModal';
import { CorrectionSheet } from '../../features/corrections/CorrectionSheet';
import { WrongCarButton } from '../../features/corrections/WrongCarButton';
import { correctionsEnabled } from '../../features/corrections/flag';
import { getEstimatedMarketValue } from '../../utils/marketValuation';

interface Card3DDetailProps {
  card: CarCard | null;
  onClose: () => void;
}

export const Card3DDetail: React.FC<Card3DDetailProps> = ({ card, onClose }) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'mods' | 'history' | 'specs'>('overview');
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);

  // Finger/cursor tilt — follows the pointer across the card for a holographic parallax feel.
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const springTiltX = useSpring(tiltX, { stiffness: 300, damping: 22, mass: 0.5 });
  const springTiltY = useSpring(tiltY, { stiffness: 300, damping: 22, mass: 0.5 });

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const maxTilt = 10;
    tiltY.set((px - 0.5) * maxTilt * 2);
    tiltX.set((0.5 - py) * maxTilt * 2);
  };
  const resetTilt = () => {
    tiltX.set(0);
    tiltY.set(0);
  };

  const scheduleCardDeletion = useApexStore(s => s.scheduleCardDeletion);
  const cancelCardDeletion = useApexStore(s => s.cancelCardDeletion);
  const openSkinShop = useApexStore(s => s.openSkinShop);
  const currentUser = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);

  const isCardOwner = Boolean(
    card && (
      ((card as any)?.userId && (card as any)?.userId === currentUser?.id) ||
      garage.some(c => c.id === card.id)
    )
  );

  useEffect(() => {
    if (!card) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    // Push dummy history entry so Android hardware back button closes this modal
    window.history.pushState({ modal: 'card-detail' }, '');
    const handlePopState = () => {
      onClose();
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [card, onClose]);

  if (!card) return null;

  const rarityConf = RARITY_CONFIG[card.rarity] || RARITY_CONFIG.rare;

  const valuation = getEstimatedMarketValue({
    make: card.make,
    model: card.model,
    rarity: card.rarity,
    marketValueLowUsd: card.marketValueLowUsd,
    marketValueHighUsd: card.marketValueHighUsd
  });

  const handleFlip = () => {
    sounds.playCardFlip();
    setIsFlipped(!isFlipped);
  };

  // Remaining time computation for deletion grace period
  const getRemainingTimeStr = (untilStr: string) => {
    const diffMs = Math.max(0, new Date(untilStr).getTime() - Date.now());
    const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    if (days > 0) return `${days}d ${hours}h`;
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  };

  const isPendingDeletion = Boolean(
    card.pendingDeletionUntil && new Date(card.pendingDeletionUntil).getTime() > Date.now()
  );

  return (
    <div 
      className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-2xl flex flex-col items-center justify-between overflow-y-auto select-none font-sans"
      style={{
        paddingTop: 'max(env(safe-area-inset-top), 12px)',
        paddingBottom: 'max(env(safe-area-inset-bottom), 12px)'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Sticky Top Bar with High-Visibility Back & Close Navigation */}
      <div className="sticky top-0 z-40 w-full max-w-sm bg-black/90 backdrop-blur-xl px-4 py-2.5 border-b border-white/10 flex items-center justify-between shadow-xl">
        <button
          onClick={onClose}
          className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center gap-1.5 text-white text-xs font-bold active:scale-95 transition-all shadow-md"
          title="Return to feed"
        >
          <ArrowLeft className="w-4 h-4 text-white" />
          <span>BACK</span>
        </button>

        <span className="text-xs font-semibold text-white/70 tracking-wider uppercase">
          CARD DETAILS
        </span>

        <div className="flex items-center gap-2">
          {isCardOwner && (
            <button
              onClick={() => setIsCorrectionOpen(true)}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors"
              title="Suggest Identification Correction"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          {isCardOwner && (
            isPendingDeletion ? (
              <button
                onClick={() => cancelCardDeletion(card.id)}
                className="px-2.5 py-1 rounded-full bg-amber-400 text-black text-[11px] font-bold flex items-center gap-1 active:scale-95 transition-transform"
                title="Cancel Deletion"
              >
                <Undo2 className="w-3 h-3" /> Restore
              </button>
            ) : (
              <button
                onClick={() => setIsConfirmDeleteOpen(true)}
                className="w-9 h-9 rounded-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 flex items-center justify-center text-red-400 hover:text-red-300 transition-colors"
                title="Schedule Card for Deletion (3-day grace period)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )
          )}
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white active:scale-95 transition-all shadow-md"
            aria-label="Close vehicle inspection"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Deletion Grace Period Banner */}
      {isPendingDeletion && card.pendingDeletionUntil && (
        <div className="w-full max-w-sm mt-2 p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="text-left">
              <span className="text-[11px] font-bold text-amber-300 block leading-tight">
                Scheduled for Deletion
              </span>
              <span className="text-[10px] text-white/70 font-data">
                {getRemainingTimeStr(card.pendingDeletionUntil)} remaining · Tap Restore to cancel
              </span>
            </div>
          </div>
          <button
            onClick={() => cancelCardDeletion(card.id)}
            className="px-3 py-1.5 rounded-xl bg-amber-400 text-black font-bold text-xs flex items-center gap-1 hover:bg-amber-300 active:scale-95 transition-all shadow"
          >
            <Undo2 className="w-3.5 h-3.5" /> Cancel Deletion
          </button>
        </div>
      )}

      {/* Unconfirmed Cloud Persistence / Local Cache Warning Banner */}
      {(card.serverRecorded === false || card.cloudSyncError) && (
        <div className="w-full max-w-sm mt-2 p-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center gap-2.5">
          <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="text-left min-w-0">
            <span className="text-[11px] font-bold text-amber-300 block leading-tight">
              Locally Cached · Cloud Persistence Unconfirmed
            </span>
            <span className="text-[10px] text-white/70 font-data block truncate">
              {card.cloudSyncError ? `Notice: ${card.cloudSyncError}` : 'Will sync to server when connected'}
            </span>
          </div>
        </div>
      )}


      {/* 3D Trading Card Center Container */}
      <div className="w-full max-w-sm my-auto py-4 space-y-4 flex flex-col items-center">
        <motion.div
          onClick={handleFlip}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={resetTilt}
          onPointerUp={resetTilt}
          onPointerCancel={resetTilt}
          className="relative cursor-pointer perspective-1000 group flex items-center justify-center"
          style={{ rotateX: springTiltX, rotateY: springTiltY, transformStyle: 'preserve-3d' }}
        >
          <motion.div
            animate={{ rotateY: isFlipped ? 180 : 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-[300px]"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {/* FRONT OF CARD — both faces render at once; backfaceVisibility hides
                whichever one is facing away, so the crossover happens for free at
                the 90° mark instead of being timed in JS against the animation. */}
            <div style={{ backfaceVisibility: 'hidden' }}>
              <RelicCard card={card} face="front" />
            </div>

            {/* BACK OF CARD (TICKET-STYLE SIGHTING RECORD) */}
            <div
              className="absolute inset-0"
              style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
            >
              <RelicCard card={card} face="back" />
            </div>
          </motion.div>
        </motion.div>

        {/* Flip Instruction */}
        <div className="flex items-center gap-1.5 text-xs text-white/50 bg-white/[0.06] px-3 py-1 rounded-full border border-white/[0.08]">
          <RotateCw className="w-3 h-3" style={{ color: rarityConf.color }} />
          <span>Tap card to flip</span>
        </div>

        {/* "Wrong car?" (D48): owner only; the "Owner-identified" tag on the card shows for everyone */}
        {isCardOwner && <WrongCarButton card={card} />}

        {/* Supplementary Data: Mods, History & Foil — kept available below the card */}
        <div className="w-full max-w-sm rounded-2xl border border-white/[0.08] bg-[#141414] overflow-hidden">
          <div className="flex gap-1 p-2 border-b border-white/[0.06]">
            {(['overview', 'mods', 'history', 'specs'] as const).map((tab) => (
              <button
                key={tab}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab(tab);
                }}
                className={`px-3 py-1 rounded-full text-xs font-label uppercase tracking-wide transition-colors ${
                  activeTab === tab ? 'text-black' : 'text-white/50 hover:text-white bg-white/[0.04]'
                }`}
                style={activeTab === tab ? { backgroundColor: rarityConf.color } : undefined}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="p-4">
            {activeTab === 'overview' && (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Production</span>
                  <span className="text-white font-medium">{card.productionYears || '2022–Present'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Body Style</span>
                  <span className="text-white font-medium">{card.bodyStyle || 'Coupe'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Horsepower</span>
                  <span className="font-bold" style={{ color: rarityConf.color }}>{card.horsepower ? `${card.horsepower} hp` : '525 hp'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Top Speed</span>
                  <span className="text-white font-medium">{card.topSpeedKmH ? `${card.topSpeedKmH} km/h` : '296 km/h'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">0–100 km/h</span>
                  <span className="text-white font-medium">{card.zeroToHundredSec ? `${card.zeroToHundredSec.toFixed(1)} s` : '3.2 s'}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-white/50">Engine</span>
                  <span className="text-white font-medium truncate max-w-[170px]">{card.engine || '4.0L Flat-6 NA'}</span>
                </div>
              </div>
            )}

            {activeTab === 'mods' && (
              <div className="space-y-2 text-xs">
                {card.modsDetected && card.modsDetected.length > 0 ? (
                  card.modsDetected.map((m, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                      <strong className="block" style={{ color: rarityConf.color }}>{m.part}</strong>
                      <span className="text-white/60 text-[11px]">{m.description}</span>
                    </div>
                  ))
                ) : (
                  <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.06] text-center space-y-1">
                    <span className="text-white font-medium block">Factory OEM Specification</span>
                    <p className="text-white/40 text-[11px]">Factory aerodynamics, lightweight forged wheels, titanium exhaust.</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'history' && (
              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.06] space-y-1">
                  <span className="text-white/40 block text-[10px]">Origin & Assembly</span>
                  <p className="text-white text-xs">{card.originCountry || 'Germany'}</p>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.06] space-y-1">
                  <span className="text-white/40 block text-[10px]">Estimated Market Value</span>
                  <p className="text-sm font-bold" style={{ color: rarityConf.color }}>${valuation.lowUsd.toLocaleString()} – ${valuation.highUsd.toLocaleString()} USD</p>
                  <span className="text-[10px] text-white/40 block">Est. Market Value Range</span>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => openSkinShop(card.id)}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 via-amber-400/20 to-yellow-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 hover:border-amber-400/50 transition-all shadow-md active:scale-98"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Change Card Skin
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'specs' && (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Kerb Weight</span>
                  <span className="text-white font-medium">{card.kerbWeightKg || 1450} kg</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.04]">
                  <span className="text-white/50">Torque</span>
                  <span className="text-white font-medium">{card.torqueNm || 465} Nm</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-white/50">Power-to-Weight</span>
                  <span className="font-bold" style={{ color: rarityConf.color }}>{(525 / 1.45).toFixed(0)} hp / ton</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action */}
      <div className="sticky bottom-0 z-40 w-full max-w-sm bg-black/90 backdrop-blur-xl px-4 py-3 border-t border-white/10 shadow-2xl">
        <button
          onClick={onClose}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#E8B84B] to-[#C9972F] text-black font-bold text-sm tracking-wide shadow-[0_4px_24px_rgba(232,184,75,0.35)] active:scale-[0.98] transition-all flex items-center justify-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> CLOSE CARD & RETURN
        </button>
      </div>

      {/* 3-Day Delayed Deletion Confirmation Modal */}
      <DeleteCardConfirmModal
        isOpen={isConfirmDeleteOpen}
        card={card}
        onConfirmSchedule={() => {
          scheduleCardDeletion(card.id);
          setIsConfirmDeleteOpen(false);
        }}
        onClose={() => setIsConfirmDeleteOpen(false)}
      />

      {/* User correction: the new "Wrong car?" sheet when corrections are on (D48), the old note form otherwise */}
      {correctionsEnabled() ? (
        <CorrectionSheet card={card} open={isCorrectionOpen} onClose={() => setIsCorrectionOpen(false)} />
      ) : (
        <CorrectionModal
          isOpen={isCorrectionOpen}
          card={card}
          onClose={() => setIsCorrectionOpen(false)}
        />
      )}
    </div>
  );
};
