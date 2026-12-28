import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, AlertCircle, X } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { CardSpecs, RelicCard } from '../card/RelicCard';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { tierLook, tierVars } from '../../features/home/tierLook';
import { useMotionOn } from '../../ui/motionPref';
import { foldFrames } from './foldToCard';
import { PostComposer } from './PostComposer';
import { sounds } from '../../utils/audio';
import { useApexStore } from '../../store/useApexStore';
import { featureFlags } from '../../utils/featureFlags';
import { THEME } from '../../utils/designTokens';
import { WrongCarButton } from '../../features/corrections/WrongCarButton';
import { ScansLeftLine } from '../../features/scans/ScansLeftLine';
import { LEGAL_LINKS } from '../../features/settings/settingsData';
import { shareStory, storyCopy } from '../../features/share/storyImage';
import { pushLayer } from '../../ui/overlayStack';
import { motion as tokens } from '../../ui/tokens';
import { hapticImpact } from '../../utils/haptics';
import '../../ui/styles';
import './scanStreet.css';

/**
 * Polish (D55, owner 2026-12-13): the build-up (make, model, rarity) overlaps into the card landing; the build-up text
 * leaves the layout as the card enters (popLayout), so the card no longer appears below it and then jumps up. Times
 * in ms from mount; transform + opacity only, written as full transform strings (framer-motion 12 runs those on the
 * compositor). Tapping during the build-up lands the card at once. Reduced motion: card and buttons at once, a fade.
 * D68: with a photo, the build-up lies on the photo itself, which then folds into the card's shape (foldToCard.ts) and
 * the card settles into its tilt. The "Scan and new find" switch off = the reduced-motion version.
 */
const REVEAL_AT = { make: 100, model: 260, rarity: 420, card: 640 } as const;
const FOLD_MS = 620;
const OUT = tokens.bezier.out as unknown as [number, number, number, number];
const rise = (px: number, duration: number, delay = 0) => ({
  initial: { opacity: 0, transform: `translateY(${px}px)` },
  animate: { opacity: 1, transform: 'translateY(0px)' },
  transition: { duration, delay, ease: OUT },
});
const fadeIn = (duration: number) => ({ initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration, ease: OUT } });

/**
 * D54 reveal (owner 2026-12-11): "Add to Garage" stays the largest button, first. Under it: Post to feed (the existing
 * composer), Share story (a 9:16 image, storyImage.ts), Wrong car? (D48) and Scan again; the scans-left line below.
 * Leaving a new, unsaved card (Close, Scan again, Android back, Escape) asks once: "Save this card to your Garage?"
 * Save / Discard. Save makes the same addCardToGarage call as the button. Duplicates (already collected) never ask.
 */
const revealCopy = {
  /** Window 9 (D57): CarNET's required attribution, a tappable link, on results CarNET answered. */
  carnetCredit: 'Powered by CarNET',
  add: 'Add to Garage',
  post: 'Post to feed',
  story: 'Share story',
  storyBusy: 'Making story…',
  again: 'Scan again',
  confirm: 'Save this card to your Garage?',
  save: 'Save',
  discard: 'Discard',
  storyResult: { shared: storyCopy.shared, saved: storyCopy.saved, failed: storyCopy.failed, cancelled: '' },
  /** Window 10 (D59): a car outside the catalogue whose model the scan could not name. */
  makeOnly: (make: string) => `${make} · model not in Apex yet`,
} as const;

/**
 * Window 10 (D59): the line under a card for a car outside the catalogue. CarNET cards: generation · years (the server
 * puts both in `generation`, e.g. "Series 1 · 1961–1968"; the first year alone when it sent no range). Make only:
 * "Volvo · model not in Apex yet". Null for catalogue cards.
 */
export function outsideLine(card: Pick<CarCard, 'make' | 'model' | 'generation' | 'yearEstimate' | 'identificationStatus'>, recognitionSource: string | null): string | null {
  if ((card.identificationStatus as string | undefined) !== 'not_in_catalogue') return null;
  const model = (card.model || '').trim();
  if (!model || /unknown/i.test(model)) return card.make ? revealCopy.makeOnly(card.make) : null;
  if (recognitionSource !== 'carnet' && recognitionSource !== 'haiku') return null;
  const gen = (card.generation || '').trim();
  const year = /^\d{4}$/.test(String(card.yearEstimate || '').trim()) ? String(card.yearEstimate).trim() : '';
  const parts = [gen && !/^unknown$/i.test(gen) ? gen : '', /\d{4}/.test(gen) ? '' : year].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

interface DiscoveryRevealProps {
  card: CarCard;
  isDuplicate?: boolean;
  /** Window 9 (D57): 'carnet' when /api/analyze answered through CarNET; shows the credit line. */
  recognitionSource?: string | null;
  onContinueHunt: () => void;
  onClose: () => void;
}

export const DiscoveryReveal: React.FC<DiscoveryRevealProps> = ({
  card,
  isDuplicate = false,
  recognitionSource = null,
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
  const status = card.identificationStatus || 'identified';
  const isUncertain = status === 'uncertain';
  const isProbable = status === 'probable';
  const outside = outsideLine(card, recognitionSource);
  const makeOnly = (status as string) === 'not_in_catalogue' && !(card.model && !card.model.toLowerCase().includes('unknown'));

  const still = !useMotionOn('scan');
  const landed = useRef(false);
  // the photo that folds into the card: 'on' until the card has taken its place, 'off' without a photo or motion
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const [fold, setFold] = useState<'on' | 'folding' | 'off'>(still || !card.imageUrl ? 'off' : 'on');
  useLayoutEffect(() => {
    if (fold !== 'folding') return;
    const root = rootRef.current?.getBoundingClientRect();
    const box = stageRef.current?.querySelector('.sk-card')?.getBoundingClientRect();
    const photo = photoRef.current;
    if (!root || !box || !photo) return setFold('off');
    const { from, to } = foldFrames(tierLook(card.rarity).shape, root, box);
    const run = photo.animate([from, to], { duration: FOLD_MS, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' });
    // the photo brightens on its way, and the finished card shows through as it arrives
    const light = photo.querySelector('.rv-fold-dim')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FOLD_MS / 2, easing: 'ease-out', fill: 'forwards' });
    const melt = photo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, delay: FOLD_MS - 180, easing: 'ease-in', fill: 'forwards' });
    run.onfinish = () => setFold('off');
    return () => [run, light, melt].forEach(a => a?.cancel());
  }, [fold, card.rarity]);
  /** `now`: a tap skips the fold and shows the card straight away. */
  const land = (now = false) => {
    if (landed.current) return;
    landed.current = true;
    setFold(f => (f === 'on' && !now ? 'folding' : 'off'));
    setRevealStep(4);
    sounds.playRarityReveal(card.rarity);
    void hapticImpact('light');
  };
  useEffect(() => {
    landed.current = false;
    if (still) {
      land();
      return;
    }
    setRevealStep(0);
    setFold(card.imageUrl ? 'on' : 'off');
    const ts = [
      setTimeout(() => setRevealStep(s => Math.max(s, 1)), REVEAL_AT.make),
      setTimeout(() => setRevealStep(s => Math.max(s, 2)), REVEAL_AT.model),
      setTimeout(() => setRevealStep(s => Math.max(s, 3)), REVEAL_AT.rarity),
      setTimeout(() => land(), REVEAL_AT.card),
    ];
    return () => ts.forEach(clearTimeout);
  }, [card]);
  // the card's own entrance: a spring that settles (bounce 0.15) on the transform, a short fade on the opacity.
  // Under the folding photo it only waits in place: the photo is the entrance.
  const cardMotion = still || fold !== 'off'
    ? { hidden: { opacity: 0, transition: { duration: 0 } }, shown: { opacity: 1, transition: { duration: still ? 0.15 : 0, ease: OUT } } }
    : {
        hidden: { opacity: 0, transform: 'translateY(16px) scale(0.96)', transition: { duration: 0 } },
        shown: {
          opacity: 1,
          transform: 'translateY(0px) scale(1)',
          transition: { transform: { type: 'spring' as const, duration: 0.5, bounce: 0.15 }, opacity: { duration: 0.2, ease: OUT } },
        },
      };

  return (
    <>
    <div
      ref={rootRef}
      // D68: the ground is the rarity's colour
      className="street street-tier absolute inset-0 z-50 overflow-y-auto overflow-x-hidden select-none font-apex-ui"
      style={{ ...tierVars(card.rarity), background: THEME.bg, color: THEME.text }}
      // tap during the build-up: land the card now
      onClick={revealStep < 4 ? e => !(e.target as HTMLElement).closest('button') && land(true) : undefined}
    >
      {fold !== 'off' && (
        <div className="rv-fold" data-testid="reveal-fold" aria-hidden="true">
          <div ref={photoRef} className="rv-fold-photo">
            <img src={getOptimizedImageUrl(card.imageUrl, 'card')} alt="" onError={() => setFold('off')} />
            <div className="rv-fold-dim" />
          </div>
        </div>
      )}
      {/* The build-up: make, model, tier. On the photo when there is one, else on the tier colour. */}
      <AnimatePresence>
        {revealStep < 4 && (
          <motion.div
            key="progressive-header"
            exit={{ opacity: 0, transition: { duration: 0.14, ease: OUT } }}
            className="rv-build z-30"
            style={fold === 'off' ? { color: THEME.text } : undefined}
          >
            {revealStep >= 1 && (
              <motion.span {...rise(6, 0.22)} className="rv-build-make">
                {card.make} • {card.originCountry || 'Global'}
              </motion.span>
            )}
            {revealStep >= 2 && (
              <motion.h1 {...rise(10, 0.26)} className="rv-build-model">
                {card.model && !card.model.toLowerCase().includes('unknown') ? card.model : makeOnly ? revealCopy.makeOnly(card.make) : `${card.make} (Unidentified Model)`}
              </motion.h1>
            )}
            {revealStep >= 3 && (
              <motion.div {...fadeIn(0.18)}>
                <span className="rv-build-tier">{rarityConf.label}</span>
                {isUncertain && (
                  <p className="text-[15px] font-bold mt-2">{card.identificationReason || 'Specific trim unverified from visible angle'}</p>
                )}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Close button + NEW FIND label */}
      <div className={`relative w-full flex items-center justify-between px-3 ${fold === 'on' ? 'z-30' : 'z-10'}`} style={{ paddingTop: 'calc(var(--sat,28px)+12px)', height: 68, color: fold === 'on' ? '#ffffff' : THEME.text }}>
        <button
          onClick={() => request('close')}
          aria-label="Close"
          className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <X className="w-[26px] h-[26px]" strokeWidth={2.2} />
        </button>
        {revealStep >= 4 ? (
          <motion.span {...fadeIn(0.18)} className="text-[17px] font-bold">
            {isDuplicate ? 'Repeat find' : 'New find'}
          </motion.span>
        ) : (
          <span />
        )}
        <span className="w-11" />
      </div>

      <div className="relative min-h-full flex flex-col items-center pb-[calc(var(--sab,16px)+32px)] px-4 text-center w-full max-w-[360px] mx-auto space-y-3.5">
        {/* Confidence state + progressive header, shown before the card lands */}
        <div className="relative z-10 w-full space-y-1">
          <div className="flex items-center justify-center gap-1.5">
            {isUncertain ? (
              <div className="rv-chip">
                <AlertCircle className="w-4 h-4" aria-hidden="true" />
                <span>Uncertain, variant unconfirmed</span>
              </div>
            ) : isProbable ? (
              <div className="rv-chip">
                <i style={{ background: THEME.muted }} aria-hidden="true" />
                <span>Probable, likely identification</span>
              </div>
            ) : (
              <div className="rv-chip">
                <i style={{ background: '#1f8a4c' }} aria-hidden="true" />
                <span>Identified, high confidence</span>
              </div>
            )}
          </div>

          {((card as any).serverRecorded === false || (card as any).cloudSyncError) && (
            <div className="rv-chip mt-1">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Locally Cached · Cloud Sync Pending</span>
            </div>
          )}

        </div>

        {/* Collectible card + local-rarity context. The card is mounted (hidden) from the start, so landing is only an
            animation (no layout jump). */}
        <div className="relative z-10 w-full">
              <motion.div
                variants={cardMotion}
                initial="hidden"
                animate={revealStep === 4 ? 'shown' : 'hidden'}
                data-testid="reveal-card"
                data-landed={revealStep === 4 ? '' : undefined}
                aria-hidden={revealStep === 4 ? undefined : true}
                className="relative w-full space-y-3"
                style={{ transformOrigin: '50% 30%', pointerEvents: revealStep === 4 ? undefined : 'none' }}
              >
                <div ref={stageRef} className="sk-stage flex justify-center">
                  <span className="sk-stage-word" aria-hidden="true">{rarityConf.label}</span>
                  <div className="rv-tilt" data-still={still ? '' : undefined} data-settled={revealStep === 4 && fold === 'off' ? '' : undefined}>
                    <RelicCard card={card} />
                  </div>
                </div>
                <div className="pt-5">
                  <CardSpecs card={card} />
                </div>
                {outside && (
                  <p data-testid="reveal-outside-line" className="text-center text-[15px] font-bold">
                    {outside}
                  </p>
                )}

                {/* carried by the card's entrance (one entrance per container) */}
                {featureFlags.isLocalRarityEnabled() && card.localRarity && card.localRarity.confidenceState !== 'LOCAL_UNKNOWN' && (
                  <div className="rv-panel">
                    <b>
                      {RARITY_CONFIG[card.localRarity.localRarityTier]?.label || card.localRarity.localRarityTier} in {card.localRarity.coarseAreaName}
                    </b>
                    <p>
                      Global rarity: {RARITY_CONFIG[card.rarity]?.label}
                      {card.localRarity.localXpModifier > 1.0 && `, +${Math.round((card.localRarity.localXpModifier - 1.0) * 100)}% local area bonus`}
                    </p>
                    <p>{card.localRarity.explanation}</p>
                  </div>
                )}

                {card.localRarity && card.localRarity.confidenceState === 'LOCAL_UNKNOWN' && (
                  <div className="rv-panel">
                    <b>One of the first finds in this area</b>
                    <p>There are not enough sightings here yet to say how rare it is locally, so the global rarity is used.</p>
                  </div>
                )}
              </motion.div>
        </div>

        {/* Actions: Add to Garage follows the card's settle (+120 ms), the rest 40 ms after it, a shorter rise */}
        {revealStep === 4 && (
          <div className="relative z-10 w-full space-y-2.5 pt-1">
            <motion.div {...(still ? fadeIn(0.15) : rise(8, 0.22, 0.12))} className="w-full space-y-2.5">
              {isUncertain && (
                <button
                  onClick={() => request('again')}
                  className="rv-btn flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>Try Another Angle for Exact Trim</span>
                </button>
              )}

              {/* D54: Add to Garage is the largest button, first */}
              <button
                data-testid="reveal-add"
                onClick={addToGarage}
                className="rv-btn"
                data-solid=""
              >
                {revealCopy.add}
              </button>
            </motion.div>

            <motion.div {...(still ? fadeIn(0.15) : rise(4, 0.2, 0.16))} className="w-full space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  data-testid="reveal-post"
                  onClick={() => setShowPostComposer(true)}
                  className="rv-btn"
                >
                  {revealCopy.post}
                </button>
                <button
                  data-testid="reveal-story"
                  onClick={() => void story()}
                  disabled={storyBusy}
                  className="rv-btn"
                  style={{ opacity: storyBusy ? 0.6 : 1 }}
                >
                  {storyBusy ? revealCopy.storyBusy : revealCopy.story}
                </button>
              </div>
              {storyNote && (
                <p data-testid="reveal-story-note" role="status" className="text-center text-[15px]">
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
                    className="min-h-[44px] px-2 text-[16px] font-bold cursor-pointer"
                  >
                    {revealCopy.again}
                  </button>
                )}
              </div>

              <div className="pt-1">
                <ScansLeftLine />
              </div>
              {recognitionSource === 'carnet' && (
                <a
                  data-testid="reveal-carnet-credit"
                  href={LEGAL_LINKS.carnet}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center text-[14px] font-bold min-h-[44px] leading-[44px] cursor-pointer"
                >
                  {revealCopy.carnetCredit}
                </a>
              )}
            </motion.div>
          </div>
        )}
      </div>

      {/* D54: one line before a new card is left unsaved */}
      {confirm && (
        <div className="fixed inset-0 z-[70] flex items-end" role="dialog" aria-modal="true" aria-labelledby="reveal-confirm-title" data-testid="reveal-confirm">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} onClick={() => setConfirm(null)} aria-hidden="true" />
          <div className="relative w-full px-5 pt-5 rounded-t-[24px]" style={{ background: THEME.bg, borderTop: `2px solid ${THEME.line}`, paddingBottom: 'calc(var(--sab, 0px) + 24px)' }}>
            <p id="reveal-confirm-title" className="text-[20px] font-bold mb-4">
              {revealCopy.confirm}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button data-testid="reveal-confirm-discard" onClick={discardAndLeave} className="rv-btn">
                {revealCopy.discard}
              </button>
              <button data-testid="reveal-confirm-save" onClick={saveAndLeave} className="rv-btn" data-solid="">
                {revealCopy.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

      {/* outside the coloured screen, so the composer keeps its own plain look */}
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
    </>
  );
};
