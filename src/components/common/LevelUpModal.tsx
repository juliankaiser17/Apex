import React, { useEffect, useRef } from 'react';
import { Zap, Trophy } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { GLOW_ORANGE } from '../../utils/animationConfig';
import { sounds } from '../../utils/audio';
import { hapticImpact } from '../../utils/haptics';
import { ConfettiCelebration, type ConfettiCelebrationRef } from './ConfettiCelebration';
import { isMonetizationEnabled } from '../../ui/flags';

export const LevelUpModal: React.FC = () => {
  const levelUpLevel = useApexStore(s => s.levelUpLevel);
  const dismissLevelUp = useApexStore(s => s.dismissLevelUp);
  const confettiRef = useRef<ConfettiCelebrationRef | null>(null);

  useEffect(() => {
    if (levelUpLevel) {
      hapticImpact('heavy');
      sounds.playXpPop();
      confettiRef.current?.trigger();
    }
  }, [levelUpLevel]);

  if (!levelUpLevel) return null;

  return (
    <div
      className="fixed inset-0 z-[999] bg-[var(--apex-surface)]/95 flex flex-col items-center justify-center p-6 text-center select-none animate-fadeIn"
      style={{ fontFamily: "'Apex Manrope', sans-serif", contain: 'content', willChange: 'opacity' }}
    >
      {/* Ambient Orange Underglow (Clean gradient, zero blur overhead) */}
      <div 
        className="absolute w-72 h-72 rounded-full pointer-events-none opacity-40"
        style={{
          background: 'radial-gradient(circle, rgba(232, 184, 75,0.2) 0%, transparent 70%)',
        }}
      />

      {/* Level Up Headline */}
      <h1 className="font-display text-[64px] text-[var(--apex-text)] tracking-[6px] leading-none drop- animate-slideDown">
        LEVEL UP!
      </h1>

      {/* Giant Level Indicator */}
      <div className="my-6 relative animate-scalePop">
        <div 
          className="w-32 h-32 rounded-full bg-[var(--apex-surface)] border-2 border-[var(--apex-line)] flex flex-col items-center justify-center relative z-10"
          style={{ boxShadow: GLOW_ORANGE }}
        >
          <span className="text-[10px] font-data font-semibold text-[var(--apex-text)] tracking-widest uppercase">
            LEVEL
          </span>
          <span className="font-display text-[58px] text-[var(--apex-text)] leading-none">
            {levelUpLevel}
          </span>
        </div>
        <div className="absolute -inset-1 rounded-full border border-[var(--apex-line)] pointer-events-none" />
      </div>

      {/* Milestone Unlocks */}
      <div className="space-y-2 max-w-xs w-full mb-8 animate-slideUp">
        <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-left">
          <div className="w-8 h-8 rounded-xl bg-[var(--apex-primary)]/20 flex items-center justify-center text-[var(--apex-text)] shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[13px] font-semibold text-[var(--apex-text)]">Hunter Rank Promoted</div>
            <div className="text-[11px] text-[var(--apex-muted)] font-data">Higher discovery multiplier</div>
          </div>
        </div>

        {isMonetizationEnabled() && (
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-left">
            <div className="w-8 h-8 rounded-xl bg-[var(--apex-primary)]/20 flex items-center justify-center text-[#FFA500] shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[var(--apex-text)]">+100 Coin Reward</div>
              <div className="text-[11px] text-[var(--apex-muted)] font-data">Added directly to your balance</div>
            </div>
          </div>
        )}
      </div>

      {/* Continue Button */}
      <button
        onClick={() => {
          sounds.playTargetLock();
          dismissLevelUp();
        }}
        className="w-full max-w-xs h-13 py-3 rounded-2xl bg-[var(--apex-primary)] font-display text-[20px] tracking-wider text-[var(--apex-on-primary)] active:scale-95 transition-transform animate-slideUp cursor-pointer"
        style={{ boxShadow: GLOW_ORANGE }}
      >
        CONTINUE HUNTING →
      </button>

      {/* Isolated high-performance canvas celebration */}
      <ConfettiCelebration ref={confettiRef} />
    </div>
  );
};
