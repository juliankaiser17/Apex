import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, MessageSquare, Flame, Check, Lock } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { sharingCopy, useLocationSharing } from '../../features/privacy/locationSharing';
import { huntsEnabled } from '../../features/hunts/huntsFlag';

interface PostComposerProps {
  card: CarCard;
  onClose?: () => void;
  onPosted?: () => void;
  onBack?: () => void;
  onPostComplete?: () => void;
}

// D19: Exact is not offered; the store still accepts the old value from older callers.
export type LocationPrivacyOption = 'approx_delayed_5' | 'private_hidden';

export const PostComposer: React.FC<PostComposerProps> = ({ 
  card, 
  onClose, 
  onPosted, 
  onBack, 
  onPostComplete 
}) => {
  const handleExit = onClose || onBack || (() => {});
  const handleFinished = onPosted || onPostComplete || (() => {});
  const { addCardToGarage, setActiveTab, setScannerOpen, friends } = useApexStore();
  
  const [caption, setCaption] = useState('');
  // default = your saved setting (Map switch / Settings › Privacy; A2, D22)
  const saved = useLocationSharing(s => s.mode);
  const [privacyMode, setPrivacyMode] = useState<LocationPrivacyOption>(saved === 'hidden' ? 'private_hidden' : 'approx_delayed_5');
  const [allowComments, setAllowComments] = useState(true);
  // legal sprint A4: Hunts are off (simulated); the toggle is hidden and no Hunt is started (allowHunts false,
  // the same value as the toggle switched off)
  const [startHunt, setStartHunt] = useState(huntsEnabled());
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'success'>('idle');

  const activeSpottersInCity = (friends || []).filter(f => f.city && card.city && f.city.toLowerCase() === card.city.toLowerCase()).length;
  const isSoloHunt = activeSpottersInCity < 2;

  const rarityConf = RARITY_CONFIG[card.rarity] || RARITY_CONFIG.rare;
  const charCount = caption.length;
  const remainingChars = 280 - charCount;

  const handlePost = async (publishToFeed: boolean = true) => {
    if (uploadState !== 'idle') return;

    sounds.playTargetLock();
    setUploadState('uploading');

    setTimeout(async () => {
      setUploadState('success');
      sounds.playXpPop();

      await addCardToGarage(card, caption, {
        publishToFeed,
        privacyMode,
        allowComments,
        allowHunts: startHunt && privacyMode !== 'private_hidden'
      });

      setTimeout(() => {
        setScannerOpen(false);
        handleFinished();
        if (publishToFeed) {
          setActiveTab('social');
        } else {
          setActiveTab('garage');
        }
      }, 600);
    }, 700);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 15 }}
      className="fixed inset-0 z-50 bg-[var(--apex-bg)] flex flex-col justify-between overflow-y-auto select-none font-apex-ui text-[var(--apex-text)]"
    >
      <div>
        {/* HEADER BAR */}
        <div className="sticky top-0 z-40 bg-[var(--apex-bg)] px-4 h-14 flex items-center justify-between border-b border-[var(--apex-line)]">
          <div className="flex items-center gap-2">
            <button 
              onClick={handleExit}
              className="w-9 h-9 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
              title="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-lg font-bold text-[var(--apex-text)] tracking-tight">
              Publish Spot
            </span>
          </div>

          <button
            onClick={() => handlePost(true)}
            disabled={uploadState !== 'idle'}
            className="px-4 py-1.5 rounded-full bg-[var(--apex-primary)] hover:bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-semibold text-xs disabled:opacity-50 transition-colors"
          >
            {uploadState === 'uploading' ? 'Posting...' : uploadState === 'success' ? 'Posted!' : 'Post'}
          </button>
        </div>

        <div className="p-4 space-y-4 max-w-md mx-auto pb-32">
          {/* VEHICLE PREVIEW STRIP */}
          <div className="flex gap-3 bg-[var(--apex-surface)] p-3 rounded-2xl border border-[var(--apex-line)]">
            <img 
              src={card.imageUrl} 
              alt={card.model} 
              className="w-20 h-20 rounded-xl object-cover border border-[var(--apex-line)] bg-[var(--apex-bg)]"
            />
            <div className="flex-1 flex flex-col justify-center">
              <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${rarityConf.badgeBg} w-max`}>
                {rarityConf.label}
              </span>
              <h3 className="text-base font-bold text-[var(--apex-text)] mt-1 leading-tight">
                {card.make} {card.model}
              </h3>
              <p className="text-xs text-[var(--apex-muted)] mt-0.5">{card.city || 'Global Radar'}</p>
            </div>
          </div>

          {/* CAPTION TEXTAREA */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
              Caption
            </label>
            <div className="relative">
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={280}
                rows={3}
                placeholder="Spotted this beauty today..."
                className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl p-3.5 text-sm text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:outline-none focus:border-[var(--apex-line)] transition-colors resize-none"
              />
              <span className="absolute right-3.5 bottom-3 text-[10px] text-[var(--apex-muted)] font-medium">
                {remainingChars}
              </span>
            </div>
          </div>

          {/* LOCATION PRIVACY MODE */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
              Location Privacy
            </label>
            <div className="space-y-2">
              {/* Option 1: Approx. (the server publishes the ~1.5 km grid cell's centre after 5 minutes; A2, D56) */}
              <div
                data-testid="psp-approx"
                onClick={() => setPrivacyMode('approx_delayed_5')}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer flex items-center justify-between ${
                  privacyMode === 'approx_delayed_5' 
                    ? 'bg-[var(--apex-primary)]/10 border-[var(--apex-line)]' 
                    : 'bg-[var(--apex-surface)] border-[var(--apex-line)]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--apex-text)]">{sharingCopy.approx}</span>
                    {saved !== 'hidden' && <span className="text-[9px] font-semibold px-2 py-0.2 rounded-full bg-[var(--apex-primary)] text-[var(--apex-on-primary)]">Default</span>}
                  </div>
                  <p className="text-xs text-[var(--apex-muted)] mt-0.5">{sharingCopy.approxDesc}</p>
                </div>
                <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  privacyMode === 'approx_delayed_5' ? 'border-[var(--apex-line)] bg-[var(--apex-primary)]' : 'border-[var(--apex-line)]'
                }`}>
                  {privacyMode === 'approx_delayed_5' && <Check className="w-2.5 h-2.5 text-black" />}
                </div>
              </div>

              {/* Option 2: Hidden (Exact is not offered, D19) */}
              <div
                data-testid="psp-hidden"
                onClick={() => setPrivacyMode('private_hidden')}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer flex items-center justify-between ${
                  privacyMode === 'private_hidden' 
                    ? 'bg-[var(--apex-primary)]/10 border-[var(--apex-line)]' 
                    : 'bg-[var(--apex-surface)] border-[var(--apex-line)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[var(--apex-muted)]" />
                  <div>
                    <span className="text-sm font-semibold text-[var(--apex-text)]">{sharingCopy.hidden}</span>
                    {saved === 'hidden' && <span className="ml-1.5 text-[9px] font-semibold px-2 py-0.2 rounded-full bg-[var(--apex-primary)] text-[var(--apex-on-primary)]">Default</span>}
                    <p className="text-xs text-[var(--apex-muted)] mt-0.5">{sharingCopy.hiddenDesc}</p>
                  </div>
                </div>
                <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  privacyMode === 'private_hidden' ? 'border-[var(--apex-line)] bg-[var(--apex-primary)]' : 'border-[var(--apex-line)]'
                }`}>
                  {privacyMode === 'private_hidden' && <Check className="w-2.5 h-2.5 text-black" />}
                </div>
              </div>
            </div>
          </div>

          {/* HUNT MODE TOGGLE */}
          {huntsEnabled() && <div className="bg-[var(--apex-surface)] border border-[var(--apex-line)] p-4 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[var(--apex-primary)]/10 border border-[var(--apex-line)] text-[var(--apex-text)]">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-[var(--apex-text)] block">
                    {isSoloHunt ? 'Start Solo Time-Attack Hunt' : 'Start Community Hunt'}
                  </span>
                  <span className="text-xs text-[var(--apex-muted)]">
                    {isSoloHunt ? '15-min personal challenge with +50% XP bonus' : 'Launches a 7-minute radar hunt with tiered XP'}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setStartHunt(!startHunt)}
                className={`w-11 h-6 rounded-full transition-colors relative ${
                  startHunt ? 'bg-[var(--apex-primary)]' : 'bg-[var(--apex-surface)]'
                }`}
              >
                <div className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-all ${
                  startHunt ? 'left-6' : 'left-1'
                }`} />
              </button>
            </div>

            {startHunt && isSoloHunt && (
              <div className="p-2.5 rounded-xl bg-[#fff1c2] border border-[#e0b84d] text-left space-y-1">
                <span className="text-[11px] font-bold text-[#8a5a00] block">
                  ⚡ Low Spotter Density in {card.city || 'Sector'}
                </span>
                <p className="text-[10px] text-[var(--apex-muted)] leading-snug">
                  Fewer than 2 spotters active nearby. A 15-minute <strong>Solo Time-Attack Hunt</strong> will be initiated with +50% XP bonus instead of an unjoinable multiplayer lobby.
                </p>
              </div>
            )}
          </div>}

          {/* COMMENTS TOGGLE */}
          <div className="bg-[var(--apex-surface)] border border-[var(--apex-line)] p-4 rounded-2xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)]">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <span className="text-sm font-semibold text-[var(--apex-text)] block">Allow Comments</span>
                <span className="text-xs text-[var(--apex-muted)]">Let other spotters discuss this car</span>
              </div>
            </div>

            <button
              onClick={() => setAllowComments(!allowComments)}
              className={`w-11 h-6 rounded-full transition-colors relative ${
                allowComments ? 'bg-[var(--apex-primary)]' : 'bg-[var(--apex-surface)]'
              }`}
            >
              <div className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-all ${
                allowComments ? 'left-6' : 'left-1'
              }`} />
            </button>
          </div>
        </div>
      </div>

      {/* FOOTER ACTIONS */}
      <div className="sticky bottom-0 bg-[var(--apex-bg)] p-4 border-t border-[var(--apex-line)] max-w-md mx-auto w-full space-y-2 pb-safe">
        <button
          onClick={() => handlePost(true)}
          disabled={uploadState !== 'idle'}
          className="w-full py-3.5 rounded-2xl bg-[var(--apex-primary)] hover:bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-semibold text-base tracking-tight transition-colors disabled:opacity-50"
        >
          {uploadState === 'uploading' ? 'Publishing...' : 'Publish Spot'}
        </button>

        <button
          onClick={() => handlePost(false)}
          disabled={uploadState !== 'idle'}
          className="w-full py-3 rounded-2xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] font-medium text-sm transition-colors disabled:opacity-50"
        >
          Save to Private Garage Only
        </button>
      </div>
    </motion.div>
  );
};
