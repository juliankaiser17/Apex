import { getTotalXpProgress } from '../../features/progress/totalXp';
import React, { useState, useEffect, memo, useMemo, useRef } from 'react';
import { ChevronRight, CheckCircle2 } from 'lucide-react';
import { useApexStore, GLOBAL_QUEST_EXPIRES_AT } from '../../store/useApexStore';
import type { Mission, DailyQuest } from '../../types/apex';
import { sounds } from '../../utils/audio';
import { hapticTap } from '../../utils/haptics';
import { MasteryTierModal } from './MasteryTierModal';
import { TimedQuestConfirmModal } from './TimedQuestConfirmModal';
import { HomeHeader } from './HomeHeader';
import { LazyAppHeader } from '../../features/header/lazy';
import { isNewUiEnabled } from '../../ui/flags';
import { HeroCardCarousel } from './HeroCardCarousel';
import { AmbientGlow } from './AmbientGlow';
import { COLORS } from '../../utils/designTokens';
import { isProBillingEnabled } from '../../features/pro/billing';
import { openProPaywall } from '../../features/pro/paywall';
import { useProStatus } from '../../features/pro/proStatus';

// Isolated, high-performance micro-countdown (prevents root page re-rendering).
const LiveCountdownTimer = memo(({ targetTimestamp, className, format = 'short' }: { targetTimestamp: number; className?: string; format?: 'short' | 'clock' }) => {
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
  const seconds = secondsRemaining % 60;

  if (format === 'clock') {
    const pad = (n: number) => String(n).padStart(2, '0');
    return <span className={className}>{pad(hours)}:{pad(minutes)}:{pad(seconds)}</span>;
  }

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
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const startTimedQuest = useApexStore(s => s.startTimedQuest);
  const claimMissionReward = useApexStore(s => s.claimMissionReward);
  const userLevel = useApexStore(s => s.user.level);
  const userXp = useApexStore(s => s.user.xp);
  const isPro = useProStatus(s => s.isPro);
  const showProEntry = isProBillingEnabled() && !isPro;

  const [section, setSection] = useState<'quests' | 'missions'>('quests');
  const [isTierModalOpen, setIsTierModalOpen] = useState(false);
  const [selectedQuestForModal, setSelectedQuestForModal] = useState<DailyQuest | null>(null);
  const [missionClaimingId, setMissionClaimingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);

  const heroInfoRef = useRef<HTMLDivElement>(null);

  const { level, tierConfig, currentXp, requiredXp, percentage } = useMemo(
    () => getTotalXpProgress(userXp), // D42: total XP (userLevel kept for the old store only)
    [userLevel, userXp]
  );

  const activeQuest = dailyQuests[0];
  const listedQuests = dailyQuests.slice(0, QUEST_ROW_LIMIT);
  const [pinnedHeroName, setPinnedHeroName] = useState<string | null>(null);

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
    <div className="relative flex-1 w-full font-apex-ui" style={{ background: '#0A0A0B', color: COLORS.text }}>
      <AmbientGlow />
      {isNewUiEnabled() ? (
        <React.Suspense fallback={null}>
          <LazyAppHeader
            pinTriggerRef={heroInfoRef}
            pinnedTitle={pinnedHeroName}
            onPinnedTitleClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          />
        </React.Suspense>
      ) : (
        <HomeHeader
          pinTriggerRef={heroInfoRef}
          pinnedTitle={pinnedHeroName}
          onPinnedTitleClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        />
      )}

      <div className="relative pb-40 px-5 space-y-3" style={{ zIndex: 1 }}>
        {/* ─── DRIVER LEVEL / COCKPIT PANEL ─── */}
        <section
          aria-label="Your level"
          onClick={() => { hapticTap(); sounds.playTargetLock(); setIsTierModalOpen(true); }}
          className="flex items-center gap-3.5 px-4 py-3 rounded-2xl cursor-pointer"
          style={{ background: 'rgba(23,24,27,0.6)', border: `1px solid ${COLORS.border}` }}
        >
          <div className="w-11 h-11 rounded-full flex items-center justify-center shrink-0" style={{ border: `1.5px solid ${COLORS.accentGold}` }}>
            <span className="font-apex-heading text-[12px]" style={{ color: COLORS.text }}>L{level}</span>
          </div>
          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[14px] font-semibold truncate">{tierConfig?.label || 'Apex Hunter'}</span>
              <span className="font-apex-mono text-[11px] shrink-0 ml-2" style={{ color: COLORS.textMuted }}>{currentXp.toLocaleString()} / {requiredXp.toLocaleString()} XP</span>
            </div>
            <div className="h-1 rounded-full overflow-hidden" style={{ background: '#222328' }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, percentage)}%`, background: COLORS.accentGold }} />
            </div>
          </div>
          <ChevronRight className="w-4 h-4 shrink-0" style={{ color: COLORS.textMuted }} />
        </section>

        {/* ─── APEX PRO ENTRY (owner, 2026-11-24; D34): only while buying is on and the server does not say Pro ─── */}
        {showProEntry && (
          <button
            type="button"
            data-testid="home-pro-entry"
            onClick={() => { hapticTap(); openProPaywall('home'); }}
            className="w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl cursor-pointer text-left"
            style={{ background: 'rgba(23,24,27,0.6)', border: '1px solid rgba(255,210,63,0.35)', color: COLORS.text }}
          >
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="font-apex-heading text-[14px] uppercase" style={{ letterSpacing: '0.06em', color: '#ffd23f' }}>Apex Pro</span>
              <span className="text-[12px] truncate" style={{ color: COLORS.textMuted }}>30 scans a day instead of 10</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: COLORS.textMuted }} />
          </button>
        )}

        {/* ─── HERO CARD CAROUSEL ─── */}
        <HeroCardCarousel infoRowRef={heroInfoRef} onHeroChange={(card) => setPinnedHeroName(card ? `${card.make} ${card.model}` : null)} />

        {/* ─── DAILY SPOTLIGHT ─── */}
        <section
          aria-label="Daily spotlight"
          className="relative rounded-[14px] overflow-hidden flex flex-col gap-3 p-5"
          style={{ background: 'rgba(23,24,27,0.6)', border: `1px solid ${COLORS.border}` }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold" style={{ letterSpacing: '0.22em', color: COLORS.accentGold }}>DAILY SPOTLIGHT</span>
            {activeQuest && (
              <span className="text-[11px]" style={{ color: COLORS.textMuted }}>
                Resets in <LiveCountdownTimer targetTimestamp={activeQuest.expiresAtTimestamp || GLOBAL_QUEST_EXPIRES_AT} format="clock" className="font-apex-mono" />
              </span>
            )}
          </div>
          <h2 className="font-apex-heading text-[22px] leading-tight truncate">
            {activeQuest ? activeQuest.title : 'Scan a car'}
          </h2>
          {activeQuest && (
            <div className="flex flex-col gap-1.5">
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: '#222328' }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${activeQuest.targetCount > 0 ? Math.min(100, (activeQuest.currentCount / activeQuest.targetCount) * 100) : 0}%`, background: COLORS.accentGold }}
                />
              </div>
              <span className="font-apex-mono text-[11px]" style={{ color: COLORS.textMuted }}>
                {activeQuest.currentCount} / {activeQuest.targetCount} spotted
              </span>
            </div>
          )}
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
      </div>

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
