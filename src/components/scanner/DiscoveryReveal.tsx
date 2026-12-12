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
import { ScansLeftLine } from '../../features/scans/ScansLeftLine';
import { shareStory, storyCopy } from '../../features/share/storyImage';
import { pushLayer } from '../../ui/overlayStack';

/**
 * D54 reveal (owner 2026-12-11): "Add to Garage" stays the largest button, first. Under it: Post to feed (the existing
 * composer), Share story (a 9:16 image, storyImage.ts), Wrong car? (D48) and Scan again; the scans-left line below.
 * Leaving a new, unsaved card (Close, Scan again, Android back, Escape) asks once: "Save this card to your Garage?"
 * Save / Discard. Save makes the same addCardToGarage call as the button. Duplicates (already collected) never ask.
 */
const revealCopy = {
  add: 'Add to Garage',
  post: 'Post to feed',
  story: 'Share story',
  storyBusy: 'Making story…',
  again: 'Scan again',
  confirm: 'Save this card to your Garage?',
  save: 'Save',
  discard: 'Discard',
  storyResult: { shared: storyCopy.shared, saved: storyCopy.saved, failed: storyCopy.failed, cancelled: '' },
} as const;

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
  const handle = useApexStore(s => s.user.username) || '';
  const [revealStep, setRevealStep] = useState<number>(0);
  const [showPostComposer, setShowPostComposer] = useState(false);
  // D54: a used scan is not lost by accident; ask before leaving a new card that was not saved
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState<null | 'close' | 'again'>(null);
  const [guard, setGuard] = useState(0);
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyNote, setStoryNote] = useState('');
  const needsConfirm = !saved && !isDuplicate;
  const leave = (a: 'close' | 'again') => (a === 'close' ? onClose() : onContinueHunt());
  const request = (a: 'close' | 'again') => (needsConfirm ? setConfirm(a) : leave(a));
  // Android back / Escape on the reveal itself (layers above it, like Wrong car?, close first)
  useEffect(() => {
    if (!needsConfirm || confirm) return;
    return pushLayer(() => {
      setConfirm('close');
      setGuard(g => g + 1);
    });
  }, [needsConfirm, confirm, guard]);
  useEffect(() => (confirm ? pushLayer(() => setConfirm(null)) : undefined), [confirm]);
  const addToGarage = () => {
    addCardToGarage(card, undefined, { publishToFeed: false });
    setSaved(true);
    setScannerOpen(false);
    setActiveTab('garage');
  };
  const saveAndLeave = () => {
    const a = confirm ?? 'close';
    addCardToGarage(card, undefined, { publishToFeed: false });
    setSaved(true);
    setConfirm(null);
    leave(a);
  };
  const discardAndLeave = () => {
    const a = confirm ?? 'close';
    setConfirm(null);
    leave(a);
  };
  const story = async () => {
    if (storyBusy) return;
    setStoryBusy(true);
    setStoryNote('');
    try {
      const r = await shareStory(card, handle);
      setStoryNote(revealCopy.storyResult[r]);
    } finally {
      setStoryBusy(false);
    }
  };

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
          onClick={() => request('close')}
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
                  onClick={() => request('again')}
                  className="w-full py-3.5 px-6 rounded-2xl font-bold text-base tracking-tight flex items-center justify-center gap-2"
                  style={{ background: THEME.primary, color: THEME.onPrimary }}
                >
                  <Camera className="w-4 h-4" />
                  <span>Try Another Angle for Exact Trim</span>
                </button>
              )}

              {/* D54: Add to Garage is the largest button, first */}
              <button
                data-testid="reveal-add"
                onClick={addToGarage}
                className="w-full h-[58px] rounded-[14px] font-bold text-[15px] uppercase cursor-pointer"
                style={{ letterSpacing: '0.14em', background: THEME.text, color: THEME.bg }}
              >
                {revealCopy.add}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  data-testid="reveal-post"
                  onClick={() => setShowPostComposer(true)}
                  className="h-[48px] rounded-[14px] font-semibold text-[14px] cursor-pointer"
                  style={{ background: 'transparent', border: `1px solid ${THEME.line}`, color: THEME.text }}
                >
                  {revealCopy.post}
                </button>
                <button
                  data-testid="reveal-story"
                  onClick={() => void story()}
                  disabled={storyBusy}
                  className="h-[48px] rounded-[14px] font-semibold text-[14px] cursor-pointer"
                  style={{ background: 'transparent', border: `1px solid ${THEME.line}`, color: THEME.text, opacity: storyBusy ? 0.6 : 1 }}
                >
                  {storyBusy ? revealCopy.storyBusy : revealCopy.story}
                </button>
              </div>
              {storyNote && (
                <p data-testid="reveal-story-note" role="status" className="text-center text-[12px]" style={{ color: THEME.muted }}>
                  {storyNote}
                </p>
              )}

              {/* "Wrong car?" (D48): a pick made here is queued and sent after "Add to Garage"; it never blocks the reveal */}
              <div className="flex items-center justify-between gap-2">
                <WrongCarButton card={card} />
                {!isUncertain && (
                  <button
                    data-testid="reveal-again"
                    onClick={() => request('again')}
                    className="min-h-[44px] px-2 text-[14px] font-semibold cursor-pointer"
                    style={{ color: THEME.text }}
                  >
                    {revealCopy.again}
                  </button>
                )}
              </div>

              <div className="pt-1">
                <ScansLeftLine />
              </div>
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
              setSaved(true); // the composer saved the card (same record path)
              setShowPostComposer(false);
              setScannerOpen(false);
              setActiveTab('social');
            }}
          />
        )}
      </AnimatePresence>

      {/* D54: one line before a new card is left unsaved */}
      {confirm && (
        <div className="fixed inset-0 z-[70] flex items-end" role="dialog" aria-modal="true" aria-labelledby="reveal-confirm-title" data-testid="reveal-confirm">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} onClick={() => setConfirm(null)} aria-hidden="true" />
          <div className="relative w-full px-5 pt-5 rounded-t-[24px]" style={{ background: THEME.bg, borderTop: `1px solid ${THEME.line}`, paddingBottom: 'calc(var(--sab, 0px) + 24px)' }}>
            <p id="reveal-confirm-title" className="text-[16px] font-semibold mb-4" style={{ color: THEME.text }}>
              {revealCopy.confirm}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                data-testid="reveal-confirm-discard"
                onClick={discardAndLeave}
                className="h-[50px] rounded-[14px] font-semibold text-[14px] cursor-pointer"
                style={{ background: 'transparent', border: `1px solid ${THEME.line}`, color: THEME.text }}
              >
                {revealCopy.discard}
              </button>
              <button
                data-testid="reveal-confirm-save"
                onClick={saveAndLeave}
                className="h-[50px] rounded-[14px] font-semibold text-[14px] cursor-pointer"
                style={{ background: THEME.text, color: THEME.bg }}
              >
                {revealCopy.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
