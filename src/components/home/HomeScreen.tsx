import React, { useState, useEffect, memo, useMemo } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { useApexStore, GLOBAL_QUEST_EXPIRES_AT } from '../../store/useApexStore';
import type { Mission, DailyQuest } from '../../types/apex';
import { sounds } from '../../utils/audio';
import { hapticTap, hapticImpact } from '../../utils/haptics';
import { getProgressToNextLevel } from '../../utils/mastery';
import { MasteryTierModal } from './MasteryTierModal';
import { TimedQuestConfirmModal } from './TimedQuestConfirmModal';
import { RelicCard } from '../card/RelicCard';
import { COLORS, GOLD_FRAME_GRADIENT } from '../../utils/designTokens';

// Smooth shield silhouette for the Daily Drop mystery card (not the ragged torn-card shape).
const DAILY_DROP_SHIELD_CLIP = 'polygon(2% 1%, 30% 2%, 60% 0.5%, 98% 1.5%, 99% 30%, 98.5% 60%, 99.5% 88%, 75% 94%, 50% 100%, 25% 94%, 0.5% 88%, 1.5% 60%, 0.5% 30%)';

// Isolated, high-performance micro-countdown (prevents root page re-rendering).
const LiveCountdownTimer = memo(({ targetTimestamp, className }: { targetTimestamp: number; className?: string }) => {
  const [secondsRemaining, setSecondsRemaining] = useState(() =>
    Math.max(0, Math.floor((targetTimestamp - Date.now()) / 1000))
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.floor((targetTimestamp - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining <= 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [targetTimestamp]);

  const hours = Math.floor(secondsRemaining / 3600);
  const minutes = Math.floor((secondsRemaining % 3600) / 60);

  return <span className={className}>{hours > 0 ? `${hours}h ` : ''}{minutes}m</span>;
});
LiveCountdownTimer.displayName = 'LiveCountdownTimer';

const QUEST_ROW_LIMIT = 3;

/** One quest or mission rendered as a torn ticket stub with a dashed tear-line and XP stub. */
const QuestTicket: React.FC<{
  title: string;
  current: number;
  target: number;
  xpReward: number;
  completed?: boolean;
  onClick: () => void;
}> = ({ title, current, target, xpReward, completed, onClick }) => {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <article onClick={onClick} className="relative flex rounded-[10px] overflow-hidden cursor-pointer active:scale-[0.99] transition-transform" style={{ height: 46 }}>
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 px-3.5" style={{ background: 'linear-gradient(90deg, #1E1C17 0%, #19191B 100%)' }}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[14px] font-semibold whitespace-nowrap truncate" style={{ color: COLORS.text }}>{title}</h3>
          <span className="text-[12px] whitespace-nowrap" style={{ color: COLORS.textMuted }}>{completed ? 'Done' : `${current} of ${target}`}</span>
        </div>
        <span className="block h-[3px] rounded overflow-hidden" style={{ background: '#2C2A26' }}>
          <span className="block h-full" style={{ width: `${completed ? 100 : pct}%`, background: '#F2C14E' }} />
        </span>
      </div>
      <div className="w-[74px] shrink-0 flex items-baseline justify-center gap-[3px] pt-3 box-border" style={{ background: '#2A2418', borderLeft: '1.5px dashed #5A4A2E' }}>
        <span style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontStyle: 'italic', fontWeight: 600, fontSize: 22, lineHeight: 1, color: '#F2C14E' }}>+{xpReward}</span>
        <span className="text-[10px] font-bold" style={{ letterSpacing: '0.1em', color: COLORS.goldLabel }}>XP</span>
      </div>
      <span aria-hidden="true" className="absolute rounded-lg" style={{ right: 66, top: -8, width: 16, height: 16, background: COLORS.background }} />
      <span aria-hidden="true" className="absolute rounded-lg" style={{ right: 66, bottom: -8, width: 16, height: 16, background: COLORS.background }} />
    </article>
  );
};

export const HomeScreen: React.FC = () => {
  const dailyQuests = useApexStore(s => s.dailyQuests);
  const dailyMissions = useApexStore(s => s.dailyMissions);
  const garage = useApexStore(s => s.garage);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const startTimedQuest = useApexStore(s => s.startTimedQuest);
  const claimMissionReward = useApexStore(s => s.claimMissionReward);
  const userLevel = useApexStore(s => s.user.level);
  const userXp = useApexStore(s => s.user.xp);

  const [section, setSection] = useState<'quests' | 'missions'>('quests');
  const [isTierModalOpen, setIsTierModalOpen] = useState(false);
  const [selectedQuestForModal, setSelectedQuestForModal] = useState<DailyQuest | null>(null);
  const [missionClaimingId, setMissionClaimingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);

  const { level, tierConfig, currentXp, requiredXp, percentage } = useMemo(
    () => getProgressToNextLevel(userLevel, userXp),
    [userLevel, userXp]
  );

  const activeQuest = dailyQuests[0];
  const listedQuests = dailyQuests.slice(0, QUEST_ROW_LIMIT);
  const recentCards = useMemo(() => [...garage].slice(0, 2), [garage]);

  const handleMissionClick = async (m: Mission) => {
    if (m.completed || missionClaimingId) return;
    hapticTap();
    sounds.playTargetLock();
    if (m.type === 'login') {
      setMissionClaimingId(m.id);
      const res = await claimMissionReward(m.id);
      setMissionClaimingId(null);
      setToast(res.success
        ? { message: `Reward claimed! +${res.xpAwarded} XP`, isError: false }
        : { message: res.error || 'Login bonus already claimed today.', isError: true });
      setTimeout(() => setToast(null), 3000);
      return;
    }
    setToast({ message: `${m.title}: scan vehicles to fulfill this objective.`, isError: true });
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div className="relative flex-1 w-full font-apex-ui pb-40 px-5 pt-1 space-y-3" style={{ background: COLORS.background, color: COLORS.text }}>

      {/* ─── LEVEL STRIP ─── */}
      <section
        aria-label="Your level"
        onClick={() => { hapticTap(); sounds.playTargetLock(); setIsTierModalOpen(true); }}
        className="flex items-center gap-3.5 cursor-pointer pt-2"
      >
        <div className="w-10 h-10 rounded-xl flex items-center justify-center font-apex-heading text-[15px] shrink-0" style={{ background: '#1C1D21', border: `1px solid ${COLORS.borderStrong}` }}>
          {String(level).padStart(2, '0')}
        </div>
        <div className="flex-1 flex flex-col gap-2 min-w-0">
          <div className="flex justify-between items-baseline">
            <span className="text-[15px] font-semibold truncate">{tierConfig?.label || 'Rookie collector'}</span>
            <span className="font-apex-mono text-[12px] shrink-0 ml-2" style={{ color: COLORS.textMuted }}>{currentXp.toLocaleString()} / {requiredXp.toLocaleString()} XP</span>
          </div>
          <div className="h-1 rounded-full overflow-hidden" style={{ background: '#222328' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, percentage)}%`, background: COLORS.text }} />
          </div>
        </div>
      </section>

      {/* ─── DAILY DROP HERO ─── */}
      <section
        aria-label="Daily drop"
        className="relative rounded-[22px] overflow-hidden flex items-center gap-4 p-[18px]"
        style={{ background: 'radial-gradient(90% 120% at 85% 20%, #2A2216 0%, #17181B 60%)', border: '1px solid #3A3024' }}
      >
        <div
          aria-hidden="true"
          className="relative shrink-0"
          style={{ width: 82, height: 114, filter: 'drop-shadow(0 0 12px rgba(242,193,78,0.45))' }}
        >
          <div className="absolute inset-0" style={{ clipPath: DAILY_DROP_SHIELD_CLIP, background: GOLD_FRAME_GRADIENT }} />
          <div
            className="absolute flex items-center justify-center pb-2.5 box-border"
            style={{ inset: 2, clipPath: DAILY_DROP_SHIELD_CLIP, background: '#141318' }}
          >
            <span style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontStyle: 'italic', fontWeight: 600, fontSize: 46, color: '#F2C14E' }}>?</span>
          </div>
        </div>
        <div className="flex-1 flex flex-col gap-1.5 min-w-0">
          <span className="text-[10px] font-bold" style={{ letterSpacing: '0.22em', color: '#F2C14E' }}>DAILY DROP</span>
          <h2 className="leading-none truncate" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontStyle: 'italic', fontWeight: 600, fontSize: 28 }}>
            {activeQuest ? activeQuest.title : 'Scan a car'}
          </h2>
          <span className="text-[13px] truncate" style={{ color: '#B3B5BB' }}>
            {activeQuest ? activeQuest.description : 'Point your camera at a real vehicle to start.'}
          </span>
          <div className="flex items-center gap-2.5 mt-1">
            <button
              onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
              className="h-[38px] px-4 rounded-full flex items-center text-[13px] font-bold cursor-pointer"
              style={{ background: COLORS.text, color: COLORS.background }}
            >
              Start hunting
            </button>
            <LiveCountdownTimer targetTimestamp={activeQuest?.expiresAtTimestamp || GLOBAL_QUEST_EXPIRES_AT} className="font-apex-mono text-[12px]" />
          </div>
        </div>
      </section>

      {/* ─── RECENT FINDS ─── */}
      <section aria-label="Recent finds" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-apex-heading text-[16px]">Recent finds</h2>
          <button onClick={() => { hapticTap(); sounds.playTargetLock(); setActiveTab('garage'); }} className="text-[14px] font-medium cursor-pointer" style={{ color: '#B3B5BB' }}>
            Garage →
          </button>
        </div>
        <div className="flex items-start gap-3 overflow-x-auto no-scrollbar -mr-5 pl-0.5 py-0.5">
          {recentCards.map((card, i) => (
            <div key={card.id} className="shrink-0" style={{ width: 150 }}>
              <RelicCard
                card={card}
                index={i}
                variant="mini"
                onClick={() => { hapticTap(); sounds.playTargetLock(); setSelectedCardForDetail(card); }}
              />
            </div>
          ))}
          <button
            onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
            className="shrink-0 rounded-2xl flex flex-col items-center justify-center gap-2 cursor-pointer"
            style={{ width: 150, height: 250, border: '1.5px dashed #33343A' }}
          >
            <Plus className="w-[22px] h-[22px]" style={{ color: '#C9CACF' }} strokeWidth={2} />
            <span className="text-[14px] font-semibold">Card #{String(garage.length + 1).padStart(3, '0')}</span>
          </button>
        </div>
      </section>

      {/* ─── QUESTS ─── */}
      <section aria-label="Quests" className="flex flex-col gap-2 pb-2">
        <div className="flex items-center justify-between">
          <h2 className="font-apex-heading text-[16px]">Quests</h2>
          <div className="flex rounded-xl p-0.5" style={{ background: '#15161A', border: `1px solid ${COLORS.border}` }}>
            {(['quests', 'missions'] as const).map((s) => (
              <button
                key={s}
                onClick={() => { hapticTap(); sounds.playTargetLock(); setSection(s); }}
                className="px-2.5 py-1 rounded-[9px] text-[11px] font-semibold capitalize cursor-pointer transition-colors"
                style={section === s ? { background: COLORS.text, color: COLORS.background } : { color: COLORS.textMuted }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {section === 'quests' ? (
          <div className="flex flex-col gap-2">
            {listedQuests.map((q) => (
              <QuestTicket
                key={q.id}
                title={q.title}
                current={q.currentCount}
                target={q.targetCount}
                xpReward={q.xpReward}
                completed={q.isCompleted}
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  if (q.isCompleted) { sounds.playXpPop(); return; }
                  setSelectedQuestForModal(q);
                }}
              />
            ))}
            {dailyQuests.length === 0 && (
              <p className="text-[12px] text-center py-4" style={{ color: COLORS.textMuted }}>
                All daily quests completed — check back after rotation.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {dailyMissions.map((m) => (
              <div
                key={m.id}
                onClick={() => handleMissionClick(m)}
                className="flex items-center justify-between px-3.5 rounded-[10px] cursor-pointer"
                style={{ height: 46, background: m.completed ? '#15161A' : COLORS.surface, border: `1px solid ${COLORS.border}`, opacity: m.completed ? 0.55 : 1 }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {m.completed ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#4ADE80' }} />
                  ) : missionClaimingId === m.id ? (
                    <div className="w-4 h-4 rounded-full border-2 shrink-0 animate-spin" style={{ borderColor: '#F2C14E', borderTopColor: 'transparent' }} />
                  ) : (
                    <div className="w-4 h-4 rounded-full shrink-0" style={{ border: `1px solid ${COLORS.borderStrong}` }} />
                  )}
                  <span className={`text-[13px] truncate ${m.completed ? 'line-through' : 'font-medium'}`} style={{ color: m.completed ? COLORS.textMuted : COLORS.text }}>
                    {m.title}
                  </span>
                </div>
                <span className="font-apex-mono text-[12px] shrink-0 ml-2" style={{ color: '#F2C14E' }}>+{m.xpReward} XP</span>
              </div>
            ))}
            {toast && (
              <div
                className="p-2.5 rounded-xl text-[12px] font-medium flex items-center justify-between"
                style={{ background: toast.isError ? 'rgba(220,38,38,0.12)' : 'rgba(74,222,128,0.12)', border: `1px solid ${toast.isError ? 'rgba(220,38,38,0.3)' : 'rgba(74,222,128,0.3)'}`, color: toast.isError ? '#FCA5A5' : '#86EFAC' }}
              >
                <span>{toast.message}</span>
                {toast.isError && (
                  <button onClick={() => setScannerOpen(true)} className="ml-2 px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer" style={{ background: 'rgba(255,255,255,0.1)', color: COLORS.text }}>
                    Scan →
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <MasteryTierModal isOpen={isTierModalOpen} onClose={() => setIsTierModalOpen(false)} />
      <TimedQuestConfirmModal
        quest={selectedQuestForModal}
        isOpen={Boolean(selectedQuestForModal)}
        onClose={() => setSelectedQuestForModal(null)}
        onStartQuest={(questId: string) => {
          startTimedQuest(questId);
          setSelectedQuestForModal(null);
          setScannerOpen(true);
        }}
      />
    </div>
  );
};
