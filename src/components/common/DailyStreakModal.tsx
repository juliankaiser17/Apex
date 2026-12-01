import React, { useState, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flame, X, Check, Sparkles, Gift } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { getAuthoritativeStreak, STREAK_REWARDS } from '../../utils/streak';
import { ConfettiCelebration, type ConfettiCelebrationRef } from './ConfettiCelebration';
import { isMonetizationEnabled } from '../../ui/flags';

export const STREAK_DAYS = STREAK_REWARDS;

export const DailyStreakModal: React.FC = () => {
  // Fine-grained selectors prevent full-app and cross-modal rerenders
  const streakModalOpen = useApexStore(s => s.streakModalOpen);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const claimDailyStreak = useApexStore(s => s.claimDailyStreak);
  const streakDays = useApexStore(s => s.user.streakDays || 0);
  const streakLastAt = useApexStore(s => s.user.streakLastAt);

  const [justClaimed, setJustClaimed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const confettiRef = useRef<ConfettiCelebrationRef | null>(null);

  // Authoritative streak derivation
  const streakInfo = useMemo(() => {
    return getAuthoritativeStreak(streakDays, streakLastAt, new Date());
  }, [streakDays, streakLastAt]);

  const isClaimed = justClaimed || streakInfo.isClaimedToday;
  const currentStreak = Math.max(1, streakInfo.isClaimedToday ? streakInfo.currentStreak : streakInfo.targetStreak);
  const activeDayIndex = streakInfo.activeTrackIndex;
  const displayDayNumber = streakInfo.displayDayNumber;
  const currentDayReward = streakInfo.reward;

  const handleClaim = () => {
    if (isClaimed || isSubmitting) {
      setStreakModalOpen(false);
      return;
    }

    setIsSubmitting(true);
    const res = claimDailyStreak();
    if (!res.alreadyClaimed) {
      // Trigger lightweight, isolated canvas confetti (zero React renders per frame)
      confettiRef.current?.trigger();
    }
    setJustClaimed(true);
    setIsSubmitting(false);
  };

  return (
    <AnimatePresence>
      {streakModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setStreakModalOpen(false)}
            className="absolute inset-0 bg-[var(--apex-bg)]"
            style={{ willChange: 'opacity' }}
          />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-sm rounded-3xl bg-[var(--apex-surface)] border border-[var(--apex-line)] p-6 select-none font-apex-ui text-center overflow-hidden"
          style={{ contain: 'content', willChange: 'transform, opacity' }}
        >
          {/* Subtle Ambient Radial Glow */}
          <div 
            className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-32 pointer-events-none rounded-full"
            style={{ background: 'radial-gradient(ellipse at top, var(--accent-subtle) 0%, transparent 70%)' }}
          />

          {/* Close Button */}
          <button
            onClick={() => setStreakModalOpen(false)}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors z-10"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Hero Flame Icon */}
          <div 
            className="relative mx-auto mt-2 mb-3 w-18 h-18 rounded-2xl flex items-center justify-center border"
            style={{ 
              backgroundColor: 'var(--accent-subtle)', 
              borderColor: 'var(--accent-border)'
            }}
          >
            <motion.div
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Flame 
                className="w-10 h-10" 
                style={{ color: 'var(--accent-color)', fill: 'var(--accent-subtle)' }}
              />
            </motion.div>
            <div 
              className="absolute -bottom-1.5 px-2 py-0.5 rounded-full text-[var(--apex-text)] font-bold text-[10px] tracking-wider uppercase"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {currentStreak} {currentStreak === 1 ? 'DAY' : 'DAYS'}
            </div>
          </div>

          <h3 className="text-2xl font-bold text-[var(--apex-text)] tracking-tight mt-3">
            Daily Spotting Streak
          </h3>
          <p className="text-xs text-[var(--apex-muted)] mt-1 max-w-xs mx-auto leading-relaxed">
            Spot cars daily to increase your XP streak multiplier and unlock mythic rewards.
          </p>

          {/* 7-Day Rewards Track */}
          <div className="grid grid-cols-4 gap-2 my-5">
            {STREAK_DAYS.map((item, idx) => {
              const isPast = idx < activeDayIndex;
              const isToday = idx === activeDayIndex;

              return (
                <div
                  key={item.day}
                  className={`relative p-2.5 rounded-xl border flex flex-col items-center justify-between min-h-[76px] transition-all ${
                    isToday
                      ? isClaimed
                        ? 'bg-emerald-500/10 border-emerald-500/40 ring-1 ring-emerald-500/30'
                        : 'border-2'
                      : isPast
                      ? 'bg-[var(--apex-surface)] border-[var(--apex-line)] opacity-60'
                      : 'bg-[var(--apex-surface)] border-[var(--apex-line)]'
                  } ${idx === 6 ? 'col-span-2 flex-row px-4 py-2 justify-between' : ''}`}
                  style={
                    isToday && !isClaimed ? {
                      backgroundColor: 'var(--accent-subtle)',
                      borderColor: 'var(--accent-color)',
                      boxShadow: '0 0 12px var(--accent-subtle)'
                    } : undefined
                  }
                >
                  {/* Day Label */}
                  <span className="text-[10px] font-semibold text-[var(--apex-muted)] uppercase tracking-wider">
                    {item.label}
                  </span>

                  {/* Center Icon / Reward */}
                  <div className="my-1 flex items-center gap-1">
                    {isPast || (isToday && isClaimed) ? (
                      <div className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[#2e7d4f]">
                        <Check className="w-3 h-3" />
                      </div>
                    ) : item.isMystery ? (
                      <div className="flex items-center gap-2">
                        <Gift className="w-5 h-5" style={{ color: 'var(--accent-color)' }} />
                        <div className="text-left">
                          <span className="text-[11px] font-bold text-[var(--apex-text)] block">Mythic Crate</span>
                          <span className="text-[9px]" style={{ color: 'var(--accent-color)' }}>+{item.xp} XP</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <span className="text-xs font-bold text-[var(--apex-text)]">+{item.xp}</span>
                        <span className="text-[9px] text-[var(--apex-muted)]">XP</span>
                      </div>
                    )}
                  </div>

                  {/* Status Indicator */}
                  {idx !== 6 && (
                    <span 
                      className="text-[9px] font-medium"
                      style={isToday ? { color: isClaimed ? '#34D399' : 'var(--accent-color)', fontWeight: 'bold' } : { color: 'rgba(255,255,255,0.4)' }}
                    >
                      {isToday ? (isClaimed ? 'Claimed' : 'Today') : isPast ? 'Done' : isMonetizationEnabled() ? `+${item.coins}c` : `Day ${item.day}`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Action Button */}
          <button
            onClick={isClaimed ? () => setStreakModalOpen(false) : handleClaim}
            className={`w-full py-3.5 rounded-2xl font-bold text-sm tracking-tight transition-all flex items-center justify-center gap-2 active:scale-98 ${
              isClaimed
                ? 'bg-[var(--apex-surface)] text-[var(--apex-muted)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)]'
                : 'text-[var(--apex-text)]'
            }`}
            style={!isClaimed ? {
              backgroundColor: 'var(--accent-color)',
              boxShadow: '0 4px 20px var(--accent-glow)'
            } : undefined}
          >
            {isClaimed ? (
              <>
                <Check className="w-4 h-4 text-[#2e7d4f]" />
                <span>Streak Claimed For Today (Day {displayDayNumber})</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Claim Day {displayDayNumber} Bonus (+{currentDayReward.xp} XP)</span>
              </>
            )}
          </button>
        </motion.div>

        {/* Isolated high-performance canvas celebration */}
        <ConfettiCelebration ref={confettiRef} />
      </div>
      )}
    </AnimatePresence>
  );
};
