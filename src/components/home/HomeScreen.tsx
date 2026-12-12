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
import { isNewUiEnabled } from '../../ui/flags';
import { HeroCardCarousel } from './HeroCardCarousel';
import { THEME } from '../../utils/designTokens';
import { isProBillingEnabled } from '../../features/pro/billing';
import { openProPaywall } from '../../features/pro/paywall';
import { useProStatus } from '../../features/pro/proStatus';
import { useAppConfig } from '../../features/update/appConfigClient';
import { scanCopy } from '../../features/scans/scanQuota';
import { ScansLeftLine } from '../../features/scans/ScansLeftLine';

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

/** One quest as a plain row (D49): title, progress, a thin black bar and the XP reward. No box, no ticket stub. */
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
    // A row inside a grouped list (D49 follow-up): lighter text than the section headings, the count under the title,
    // and the XP as a small tag, so headings and rows read as different levels.
    <article onClick={onClick} className="flex items-center gap-3 px-4 py-3.5 cursor-pointer">
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <h3 className="text-[15px] font-medium truncate" style={{ color: THEME.text }}>{title}</h3>
        <div className="flex items-center gap-2.5">
          <span className="flex-1 block h-[3px] rounded-full overflow-hidden" style={{ background: THEME.track }}>
            <span className="block h-full rounded-full" style={{ width: `${completed ? 100 : pct}%`, background: THEME.primary }} />
          </span>
          <span className="text-[12px] whitespace-nowrap tabular-nums" style={{ color: THEME.muted }}>{completed ? 'Done' : `${current} of ${target}`}</span>
        </div>
      </div>
      <span className="shrink-0 text-[12px] font-semibold px-2.5 py-1 rounded-full tabular-nums" style={{ color: THEME.text, background: THEME.card, border: `1px solid ${THEME.line}` }}>+{xpReward} XP</span>
    </article>
  );
};

// D54 (navigation map): the new UI's Home is feed-first; this file keeps the old Home for NEW_UI off.
const HomeFeedScreen = React.lazy(() => import('../../features/home/HomeFeedScreen'));

export const HomeScreen: React.FC = () => {
  if (isNewUiEnabled()) {
    return (
      <React.Suspense fallback={null}>
        <HomeFeedScreen />
      </React.Suspense>
    );
  }
  return <OldHomeScreen />;
};

const OldHomeScreen: React.FC = () => {
  const dailyQuests = useApexStore(s => s.dailyQuests);
  const dailyMissions = useApexStore(s => s.dailyMissions);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const startTimedQuest = useApexStore(s => s.startTimedQuest);
  const claimMissionReward = useApexStore(s => s.claimMissionReward);
  const userLevel = useApexStore(s => s.user.level);
  const userXp = useApexStore(s => s.user.xp);
  const isPro = useProStatus(s => s.isPro);
  const showProEntry = isProBillingEnabled() && !isPro;
  // the limits named in the Pro row: today's 30 / 10 until scan_tiers_live, then the server's caps
  const scanText = scanCopy(useAppConfig(s => s.config));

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
  // D52: the spotlight quest is shown once (in Daily spotlight), not again in the Quests list
  const listedQuests = dailyQuests.filter(q => q.id !== activeQuest?.id).slice(0, QUEST_ROW_LIMIT);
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
    <div className="relative flex-1 w-full font-apex-ui" style={{ background: THEME.bg, color: THEME.text }}>
      <HomeHeader
        pinTriggerRef={heroInfoRef}
        pinnedTitle={pinnedHeroName}
        onPinnedTitleClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      />

      <div className="relative pb-40 px-5 space-y-7" style={{ zIndex: 1 }}>
        {/* ─── LEVEL (D49): a plain row, big text, thin black bar ─── */}
        <section
          aria-label="Your level"
          onClick={() => { hapticTap(); sounds.playTargetLock(); setIsTierModalOpen(true); }}
          className="flex items-center gap-4 pt-2 cursor-pointer"
        >
          <div className="flex-1 flex flex-col gap-2 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[22px] font-bold truncate">
                Level {level} <span style={{ color: THEME.muted, fontWeight: 500 }}>· {tierConfig?.label || 'Apex Hunter'}</span>
              </span>
              <span className="text-[13px] shrink-0 ml-2 tabular-nums" style={{ color: THEME.muted }}>{currentXp.toLocaleString()} / {requiredXp.toLocaleString()} XP</span>
            </div>
            <div className="h-1 rounded-full overflow-hidden" style={{ background: THEME.track }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, percentage)}%`, background: THEME.primary }} />
            </div>
          </div>
          <ChevronRight className="w-5 h-5 shrink-0" style={{ color: THEME.muted }} />
        </section>

        {/* ─── SCANS LEFT (2026-12-11): the server's count, only with scan_tiers_live on ─── */}
        <ScansLeftLine />

        {/* ─── APEX PRO ENTRY (owner, 2026-11-24; D34): only while buying is on and the server does not say Pro ─── */}
        {showProEntry && (
          <button
            type="button"
            data-testid="home-pro-entry"
            onClick={() => { hapticTap(); openProPaywall('home'); }}
            className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl cursor-pointer text-left"
            style={{ background: THEME.surface, color: THEME.text }}
          >
            <span aria-hidden="true" className="w-2 h-2 rounded-full shrink-0" style={{ background: THEME.highlight }} />
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">Apex Pro</span>
              <span className="text-[13px] truncate" style={{ color: THEME.muted }}>{scanText.homeProEntry}</span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0" style={{ color: THEME.muted }} />
          </button>
        )}

        {/* ─── HERO CARD CAROUSEL ─── */}
        <HeroCardCarousel infoRowRef={heroInfoRef} onHeroChange={(card) => setPinnedHeroName(card ? `${card.make} ${card.model}` : null)} />

        {/* ─── DAILY SPOTLIGHT ─── */}
        <section aria-label="Daily spotlight" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase" style={{ letterSpacing: '0.08em', color: THEME.muted }}>Daily spotlight</span>
            {activeQuest && (
              <span className="text-[13px]" style={{ color: THEME.muted }}>
                Resets in <LiveCountdownTimer targetTimestamp={activeQuest.expiresAtTimestamp || GLOBAL_QUEST_EXPIRES_AT} format="clock" className="tabular-nums" />
              </span>
            )}
          </div>
          <div className="flex flex-col gap-3 px-4 py-4 rounded-2xl" style={{ background: THEME.surface }}>
          <h2 className="text-[20px] font-bold leading-snug line-clamp-2">
            {activeQuest ? activeQuest.title : 'Scan a car'}
          </h2>
          {activeQuest && (
            <div className="flex flex-col gap-2">
              <div className="h-1 rounded-full overflow-hidden" style={{ background: THEME.track }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${activeQuest.targetCount > 0 ? Math.min(100, (activeQuest.currentCount / activeQuest.targetCount) * 100) : 0}%`, background: THEME.primary }}
                />
              </div>
              <span className="text-[13px] tabular-nums" style={{ color: THEME.muted }}>
                {activeQuest.currentCount} / {activeQuest.targetCount} spotted
              </span>
            </div>
          )}
          </div>
        </section>

        {/* ─── QUESTS ─── */}
        <section aria-label="Quests" className="flex flex-col gap-3 pb-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[24px] font-bold" style={{ letterSpacing: '-0.01em' }}>Quests</h2>
          <div className="flex gap-4">
            {(['quests', 'missions'] as const).map((s) => (
              <button
                key={s}
                onClick={() => { hapticTap(); sounds.playTargetLock(); setSection(s); }}
                className="py-1 text-[14px] font-semibold capitalize cursor-pointer"
                style={section === s ? { color: THEME.text, borderBottom: `2px solid ${THEME.text}` } : { color: THEME.muted, borderBottom: '2px solid transparent' }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {section === 'quests' ? (
          <div className="flex flex-col rounded-2xl overflow-hidden [&>*+*]:border-t [&>*+*]:border-[var(--apex-line)]" style={{ background: THEME.surface }}>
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
            {listedQuests.length === 0 && (
              <p className="text-[14px] text-center py-4" style={{ color: THEME.muted }}>
                {dailyQuests.length === 0 ? 'All daily quests completed — check back after rotation.' : "Today's only quest is the Daily spotlight above."}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col rounded-2xl overflow-hidden [&>*+*]:border-t [&>*+*]:border-[var(--apex-line)]" style={{ background: THEME.surface }}>
            {dailyMissions.map((m) => (
              <div
                key={m.id}
                onClick={() => handleMissionClick(m)}
                className="flex items-center justify-between px-4 py-3.5 cursor-pointer"
                style={{ opacity: m.completed ? 0.55 : 1 }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {m.completed ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: THEME.text }} />
                  ) : missionClaimingId === m.id ? (
                    <div className="w-5 h-5 rounded-full border-2 shrink-0 animate-spin" style={{ borderColor: THEME.text, borderTopColor: 'transparent' }} />
                  ) : (
                    <div className="w-5 h-5 rounded-full shrink-0" style={{ border: `1.5px solid ${THEME.line}` }} />
                  )}
                  <span className={`text-[15px] truncate ${m.completed ? 'line-through' : 'font-medium'}`} style={{ color: m.completed ? THEME.muted : THEME.text }}>
                    {m.title}
                  </span>
                </div>
                <span className="text-[12px] font-semibold shrink-0 ml-2 px-2.5 py-1 rounded-full tabular-nums" style={{ color: THEME.text, background: THEME.card, border: `1px solid ${THEME.line}` }}>+{m.xpReward} XP</span>
              </div>
            ))}
            {toast && (
              <div
                className="px-4 py-3 text-[13px] font-medium flex items-center justify-between"
                style={{ color: THEME.text }}
              >
                <span>{toast.message}</span>
                {toast.isError && (
                  <button onClick={() => setScannerOpen(true)} className="ml-2 px-3 py-1 rounded-full text-[12px] font-bold shrink-0 cursor-pointer" style={{ background: THEME.primary, color: THEME.onPrimary }}>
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
