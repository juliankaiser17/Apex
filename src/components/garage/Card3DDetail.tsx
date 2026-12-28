import React, { useState, useEffect } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { RotateCw, Trash2, Undo2, Clock, ArrowLeft, Edit3, Sparkles, CloudOff } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { CardSpecs, RelicCard } from '../card/RelicCard';
import { tierVars } from '../../features/home/tierLook';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { useApexStore } from '../../store/useApexStore';
import { DeleteCardConfirmModal } from './DeleteCardConfirmModal';
import { CorrectionModal } from './CorrectionModal';
import { CorrectionSheet } from '../../features/corrections/CorrectionSheet';
import { WrongCarButton } from '../../features/corrections/WrongCarButton';
import { correctionsEnabled } from '../../features/corrections/flag';
import { getEstimatedMarketValue } from '../../utils/marketValuation';
import { isMonetizationEnabled, isNewUiEnabled } from '../../ui/flags';
import { CardActions } from '../../features/garage/CardActions';
import './garageStreet.css';

interface Card3DDetailProps {
  card: CarCard | null;
  onClose: () => void;
}

const Fact: React.FC<{ label: string; value: string | null | undefined }> = ({ label, value }) => (
  <div>
    <span>{label}</span>
    <span>{value || 'Not known'}</span>
  </div>
);

export const Card3DDetail:React.FC<Card3DDetailProps> = ({ card, onClose }) => {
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
    // D68: the card stands on its rarity's colour, in front of the tier word (ui/street.css, garageStreet.css)
    <div
      className="street street-tier fixed inset-0 z-[120] bg-[var(--apex-bg)] text-[var(--apex-text)] flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden select-none font-apex-ui"
      style={{
        ...tierVars(card.rarity),
        paddingTop: 'max(env(safe-area-inset-top), 12px)',
        paddingBottom: 'max(env(safe-area-inset-bottom), 12px)'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Sticky Top Bar with High-Visibility Back & Close Navigation */}
      <div className="cd-bar sticky top-0 z-40 w-full max-w-sm px-4 py-1.5 flex items-center justify-between">
        {/* D52: the card view's one close action (Escape and tapping outside the card still close it too) */}
        <button
          onClick={onClose}
          className="h-11 px-4 rounded-full bg-[var(--apex-surface)] flex items-center gap-1.5 text-[var(--apex-text)] text-[15px] font-bold active:scale-95 transition-all"
          aria-label="Close card"
          data-testid="card-close"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--apex-text)]" />
          <span>BACK</span>
        </button>

        <span className="text-[15px] font-bold">
          Card details
        </span>

        <div className="flex items-center gap-2">
          {isCardOwner && (
            <button
              onClick={() => setIsCorrectionOpen(true)}
              className="w-11 h-11 rounded-full bg-[var(--apex-surface)] flex items-center justify-center text-[var(--apex-text)]"
              title="Suggest Identification Correction"
            >
              <Edit3 className="w-[18px] h-[18px]" />
            </button>
          )}
          {/* D54: the new UI's Delete / Restore sit in the action row under the card */}
          {isCardOwner && !isNewUiEnabled() && (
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
        </div>
      </div>

      {/* Deletion Grace Period Banner */}
      {isPendingDeletion && card.pendingDeletionUntil && (
        <div className="w-full max-w-sm mt-2 p-3 rounded-2xl bg-[#fff1c2] border border-[#e0b84d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#8a5a00] shrink-0" />
            <div className="text-left">
              <span className="text-[11px] font-bold text-[#8a5a00] block leading-tight">
                Scheduled for Deletion
              </span>
              <span className="text-[10px] text-[var(--apex-muted)] font-data">
                {getRemainingTimeStr(card.pendingDeletionUntil)} remaining · Tap Restore to cancel
              </span>
            </div>
          </div>
          <button
            onClick={() => cancelCardDeletion(card.id)}
            className="px-3 py-1.5 rounded-xl bg-amber-400 text-black font-bold text-xs flex items-center gap-1 hover:bg-amber-300 active:scale-95 transition-all"
          >
            <Undo2 className="w-3.5 h-3.5" /> Cancel Deletion
          </button>
        </div>
      )}

      {/* Unconfirmed Cloud Persistence / Local Cache Warning Banner */}
      {(card.serverRecorded === false || card.cloudSyncError) && (
        <div className="w-full max-w-sm mt-2 p-3 rounded-2xl bg-[#fff1c2] border border-[#e0b84d] flex items-center gap-2.5">
          <CloudOff className="w-4 h-4 text-[#8a5a00] shrink-0" />
          <div className="text-left min-w-0">
            <span className="text-[11px] font-bold text-[#8a5a00] block leading-tight">
              Locally Cached · Cloud Persistence Unconfirmed
            </span>
            <span className="text-[10px] text-[var(--apex-muted)] font-data block truncate">
              {card.cloudSyncError ? `Notice: ${card.cloudSyncError}` : 'Will sync to server when connected'}
            </span>
          </div>
        </div>
      )}


      {/* 3D Trading Card Center Container */}
      <div className="w-full max-w-sm my-auto pt-3 pb-4 space-y-4 flex flex-col items-center">
        <div className="sk-stage flex justify-center">
        <span className="sk-stage-word" aria-hidden="true">{RARITY_CONFIG[card.rarity]?.label || card.rarity}</span>
        <motion.div
          onClick={handleFlip}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={resetTilt}
          onPointerUp={resetTilt}
          onPointerCancel={resetTilt}
          className="relative cursor-pointer perspective-1000 group flex items-center justify-center"
          style={{ rotateX: springTiltX, rotateY: springTiltY, transformStyle: 'preserve-3d' }}
        >
          <div className="cd-tilt">
          <motion.div
            animate={{ rotateY: isFlipped ? 180 : 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-[290px]"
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
          </div>
        </motion.div>
        </div>

        <div className="pt-4 px-4">
          <CardSpecs card={card} />
        </div>

        {/* Flip Instruction */}
        <div className="flex items-center gap-1.5 text-[14px] font-bold">
          <RotateCw className="w-4 h-4" aria-hidden="true" />
          <span>Tap card to flip</span>
        </div>

        {/* "Wrong car?" (D48): owner only; the "Owner-identified" tag on the card shows for everyone */}
        {isCardOwner && <WrongCarButton card={card} />}

        {/* D54: Post · Share · Favourite · Delete (owner, new UI) */}
        {isCardOwner && isNewUiEnabled() && (
          <CardActions
            card={card}
            pending={isPendingDeletion}
            onDelete={() => setIsConfirmDeleteOpen(true)}
            onRestore={() => void cancelCardDeletion(card.id)}
            onClose={onClose}
          />
        )}

        {/* Supplementary Data: Mods, History & Foil — kept available below the card */}
        <div className="w-full max-w-sm px-4 box-border">
          <div className="cd-tabs">
            {(['overview', 'mods', 'history', 'specs'] as const).map((tab) => (
              <button
                key={tab}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab(tab);
                }}
                aria-pressed={activeTab === tab}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* D68: a value we do not have says so; this used to show a made-up one (525 hp, 296 km/h …) */}
          <div className="cd-rows">
            {activeTab === 'overview' && (
              <>
                <Fact label="Production" value={card.productionYears} />
                <Fact label="Body Style" value={card.bodyStyle} />
                <Fact label="Horsepower" value={card.horsepower ? `${card.horsepower} hp` : null} />
                <Fact label="Top Speed" value={card.topSpeedKmH ? `${card.topSpeedKmH} km/h` : null} />
                <Fact label="0–100 km/h" value={card.zeroToHundredSec ? `${card.zeroToHundredSec.toFixed(1)} s` : null} />
                <Fact label="Engine" value={card.engine} />
              </>
            )}

            {activeTab === 'mods' &&
              (card.modsDetected && card.modsDetected.length > 0 ? (
                card.modsDetected.map((m, idx) => (
                  <div key={idx} className="cd-note">
                    <strong>{m.part}</strong>
                    <p>{m.description}</p>
                  </div>
                ))
              ) : (
                <div className="cd-note">
                  <strong>No mods spotted</strong>
                  <p>Nothing on this car looked changed from the factory.</p>
                </div>
              ))}

            {activeTab === 'history' && (
              <>
                <Fact label="Origin & Assembly" value={card.originCountry} />
                <div className="cd-note">
                  <span>Est. Market Value Range</span>
                  <p style={{ fontSize: 20, fontWeight: 700 }}>${valuation.lowUsd.toLocaleString()} – ${valuation.highUsd.toLocaleString()} USD</p>
                </div>
                {isMonetizationEnabled() && (
                  <button onClick={() => openSkinShop(card.id)} className="gr-btn w-full mt-1">
                    <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" /> Change Card Skin
                  </button>
                )}
              </>
            )}

            {activeTab === 'specs' && (
              <>
                <Fact label="Kerb Weight" value={card.kerbWeightKg ? `${card.kerbWeightKg} kg` : null} />
                <Fact label="Torque" value={card.torqueNm ? `${card.torqueNm} Nm` : null} />
                <Fact label="Power-to-Weight" value={card.horsepower && card.kerbWeightKg ? `${Math.round(card.horsepower / (card.kerbWeightKg / 1000))} hp / ton` : null} />
              </>
            )}
          </div>
        </div>
      </div>

      {/* D52: no second / third close control (the old ✕ and "CLOSE CARD & RETURN" bar); the top-left Back closes */}
      <div aria-hidden="true" style={{ height: 12 }} />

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
