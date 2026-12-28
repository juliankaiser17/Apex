/**
 * The Home "Today" strip (navigation map, D54): one sideways row of big boxes; each opens its own sheet.
 *   1. Day streak     → tap claims today's reward right there (the existing claim); afterwards the streak sheet
 *   2. Scans left     → only with the server's count on (scan_tiers_live); count, reset, "See plans" while buying is on;
 *                       at 0 it opens the out-of-scans screen instead (as the old Home line did)
 *   3. Daily spotlight → progress, reset countdown, Start (the existing timed-quest confirm, then the scanner)
 *   4. Quests         → today's Quests | Missions list
 *   5. This week      → rank points since Monday (UTC), your rank, the ladder and the leaderboard
 *   6. Apex Pro       → last; only while buying is on and you are not Pro (owner 2026-12-11)
 * D67: one word, one giant number, one short line; only the unclaimed streak box is bright yellow. The sheets stay plain.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useEntryWindow } from './homeEntry';
import { useStripStretch } from './feedSwipe';
import { useApexStore, GLOBAL_QUEST_EXPIRES_AT } from '../../store/useApexStore';
import type { DailyQuest } from '../../types/apex';
import { Sheet } from '../../ui';
import { hapticSuccess, hapticTap } from '../../utils/haptics';
import { TimedQuestConfirmModal } from '../../components/home/TimedQuestConfirmModal';
import { buildStreakView } from '../streak/streakData';
import { useScanQuota } from '../scans/scanQuotaClient';
import { openOutOfScans } from '../scans/OutOfScansHost';
import { useAppConfig } from '../update/appConfigClient';
import { countdown, quotaView, scansLeftLine, scanCopy } from '../scans/scanQuota';
import { isProBillingEnabled } from '../pro/billing';
import { openProPaywall } from '../pro/paywall';
import { useProStatus } from '../pro/proStatus';
import { useMyRankView } from '../rank/rankClient';
import { loadRankWeek, useRankWeek, weekCopy } from '../rank/rankWeek';
import { openLadder, openRankBoard } from '../social/socialLayers';
import QuestList, { listedQuests } from './QuestList';

export const todayCopy = {
  strip: 'Today',
  streak: 'Day streak',
  streakDone: 'Claimed',
  streakOpen: 'Tap to claim',
  scans: 'Scans left',
  scansValue: (n: number) => String(n),
  scansDay: 'Today',
  scansMonth: 'This month',
  seePlans: 'See plans',
  spotlight: 'Spotlight',
  spotlightEmpty: 'Scan a car',
  resets: (t: string) => `Resets in ${t}`,
  start: 'Start',
  done: 'Done',
  quests: 'Quests',
  questsLeft: (n: number) => (n === 0 ? 'All done' : `${n} left today`),
  week: weekCopy.label,
  pro: 'Apex Pro',
  proSub: 'scans a day',
  close: 'Close',
} as const;

/** The number is as big as it fits: 62 px up to 5 characters, then smaller. */
const valueSize = (v: string) => (v.length <= 5 ? undefined : v.length <= 6 ? 'm' : v.length <= 9 ? 's' : 'xs');

interface CardProps {
  testId: string;
  label: string;
  value: string;
  sub?: string;
  /** 0–100: a progress bar in place of the line; the line is still read out */
  bar?: number;
  hot?: boolean;
  jump?: boolean;
  onOpen: () => void;
}

function Card({ testId, label, value, sub, bar, hot, jump, onOpen }: CardProps) {
  return (
    <button
      type="button"
      className={hot ? 'hm-card is-hot ui-press' : 'hm-card ui-press'}
      data-testid={testId}
      aria-label={[label, value, sub].filter(Boolean).join(', ')}
      onClick={() => {
        hapticTap();
        onOpen();
      }}
    >
      <span className="hm-card-label">{label}</span>
      <span className={jump ? 'hm-card-value is-jump' : 'hm-card-value'} data-size={valueSize(value)}>
        {value}
      </span>
      {bar !== undefined ? (
        <span className="hm-card-bar">
          <i style={{ width: `${bar}%` }} />
        </span>
      ) : (
        <span className="hm-card-sub">{sub}</span>
      )}
    </button>
  );
}

function TodaySheet({ open, onClose, title, testId, children }: { open: boolean; onClose: () => void; title: string; testId: string; children: ReactNode }) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id}>
      <div className="hm-sheet" data-testid={testId}>
        <h2 id={id} className="hm-sheet-title">
          {title}
        </h2>
        {children}
      </div>
    </Sheet>
  );
}

/** "05:55:55" until the given time, ticking once a second while shown. */
function Clock({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((until - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return <span className="tabular-nums">{`${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`}</span>;
}

type SheetId = 'scans' | 'spotlight' | 'quests' | 'week' | null;

export default function TodayStrip({ enter = false }: { enter?: boolean }) {
  const entering = useEntryWindow(enter, true);
  const user = useApexStore(s => s.user);
  const dailyQuests = useApexStore(s => s.dailyQuests);
  const dailyMissions = useApexStore(s => s.dailyMissions);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const claimDailyStreak = useApexStore(s => s.claimDailyStreak);
  const [claimedNow, setClaimedNow] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useStripStretch(strip);
  const startTimedQuest = useApexStore(s => s.startTimedQuest);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const quota = useScanQuota(s => s.quota);
  const cfg = useAppConfig(s => s.config);
  const isPro = useProStatus(s => s.isPro);
  const rank = useMyRankView();
  const week = useRankWeek(s => s.points);
  const [sheet, setSheet] = useState<SheetId>(null);
  const [confirmQuest, setConfirmQuest] = useState<DailyQuest | null>(null);

  useEffect(() => {
    void loadRankWeek(user.id).catch(() => {});
  }, [user.id]);

  const streak = buildStreakView(user.streakDays || 0, user.streakLastAt, new Date());
  const scans = quotaView(quota, cfg);
  const spot = dailyQuests[0];
  const spotUntil = spot?.expiresAtTimestamp || GLOBAL_QUEST_EXPIRES_AT;
  const quests = listedQuests(dailyQuests);
  const questsLeft = quests.filter(q => !q.isCompleted).length + dailyMissions.filter(m => !m.completed).length;
  const showPro = isProBillingEnabled() && !isPro;
  const close = () => setSheet(null);
  const onStreak = () => {
    if (streak.claimedToday) return setStreakModalOpen(true);
    // the same claim as the streak sheet's button; idempotent in the store
    claimDailyStreak();
    void hapticSuccess();
    setClaimedNow(true);
  };

  return (
    <section aria-label={todayCopy.strip} className="hm-today-wrap">
      <div ref={strip} className={entering ? 'hm-today hm-enter' : 'hm-today'} data-testid="today-strip">
        <Card
          testId="today-streak"
          label={todayCopy.streak}
          value={String(streak.streak)}
          sub={streak.claimedToday ? todayCopy.streakDone : todayCopy.streakOpen}
          hot={!streak.claimedToday}
          jump={claimedNow && streak.claimedToday}
          onOpen={onStreak}
        />
        {scans && (
          <Card
            testId="today-scans"
            label={todayCopy.scans}
            value={todayCopy.scansValue(scans.left)}
            sub={scans.left === 0 ? todayCopy.resets(countdown(scans.resetsAt, Date.now())) : scans.scope === 'day' ? todayCopy.scansDay : todayCopy.scansMonth}
            // at 0 the out-of-scans screen (as the old Home line did); otherwise the sheet
            onOpen={() => (scans.left === 0 ? openOutOfScans() : setSheet('scans'))}
          />
        )}
        <Card
          testId="today-spotlight"
          label={todayCopy.spotlight}
          value={spot ? `${spot.currentCount} / ${spot.targetCount}` : todayCopy.spotlightEmpty}
          sub={spot ? (spot.isCompleted ? todayCopy.done : spot.title) : undefined}
          bar={spot && !spot.isCompleted && spot.targetCount > 0 ? Math.min(100, (spot.currentCount / spot.targetCount) * 100) : undefined}
          onOpen={() => setSheet('spotlight')}
        />
        <Card testId="today-quests" label={todayCopy.quests} value={String(quests.length + dailyMissions.length)} sub={todayCopy.questsLeft(questsLeft)} onOpen={() => setSheet('quests')} />
        <Card testId="today-week" label={todayCopy.week} value={week === null ? rank.label : weekCopy.points(week)} sub={week === null ? undefined : rank.label} onOpen={() => setSheet('week')} />
        {showPro && <Card testId="today-pro" label={todayCopy.pro} value={String(parseInt(scanCopy(cfg).proBenefit, 10))} sub={todayCopy.proSub} onOpen={() => openProPaywall('home')} />}
      </div>

      <TodaySheet open={sheet === 'scans'} onClose={close} title={todayCopy.scans} testId="sheet-scans">
        {scans && (
          <>
            <p className="hm-sheet-big tabular-nums">{scans.left}</p>
            <p className="hm-sheet-line" data-testid="scans-left-text">{scansLeftLine(scans, Date.now())}</p>
            {scans.left > 0 && <p className="hm-sheet-muted">{todayCopy.resets(countdown(scans.resetsAt, Date.now()))}</p>}
            <p className="hm-sheet-muted" data-testid="sheet-scans-pro">{scanCopy(cfg).homeProEntry}</p>
            {isProBillingEnabled() && !scans.isPro && (
              <button type="button" className="hm-btn ui-press" data-testid="sheet-scans-plans" onClick={() => { close(); openProPaywall('home'); }}>
                {todayCopy.seePlans}
              </button>
            )}
          </>
        )}
      </TodaySheet>

      <TodaySheet open={sheet === 'spotlight'} onClose={close} title={spot ? spot.title : todayCopy.spotlightEmpty} testId="sheet-spotlight">
        {spot ? (
          <>
            <div className="hm-bar" aria-hidden="true">
              <i style={{ width: `${spot.targetCount > 0 ? Math.min(100, (spot.currentCount / spot.targetCount) * 100) : 0}%` }} />
            </div>
            <p className="hm-sheet-line tabular-nums">
              {spot.currentCount} / {spot.targetCount} · +{spot.xpReward} XP
            </p>
            <p className="hm-sheet-muted">
              {todayCopy.resets('')}
              <Clock until={spotUntil} />
            </p>
            {!spot.isCompleted && (
              <button type="button" className="hm-btn ui-press" data-testid="sheet-spotlight-start" onClick={() => { close(); setConfirmQuest(spot); }}>
                {todayCopy.start}
              </button>
            )}
          </>
        ) : (
          <button type="button" className="hm-btn ui-press" onClick={() => { close(); setScannerOpen(true); }}>
            {todayCopy.spotlightEmpty}
          </button>
        )}
      </TodaySheet>

      <TodaySheet open={sheet === 'quests'} onClose={close} title={todayCopy.quests} testId="sheet-quests">
        <QuestList onStartQuest={q => { close(); setConfirmQuest(q); }} onScan={() => { close(); setScannerOpen(true); }} />
      </TodaySheet>

      <TodaySheet open={sheet === 'week'} onClose={close} title={weekCopy.sheetTitle} testId="sheet-week">
        <p className="hm-sheet-big tabular-nums">{week === null ? '—' : weekCopy.points(week)}</p>
        <p className="hm-sheet-line">{weekCopy.sheetLine(week)}</p>
        <p className="hm-sheet-muted">
          {rank.label} · {rank.points.toLocaleString()} RP · {weekCopy.resets}
        </p>
        <div className="hm-btn-row">
          <button type="button" className="hm-btn hm-btn-ghost ui-press" data-testid="sheet-week-ladder" onClick={() => { close(); openLadder(); }}>
            {weekCopy.ladder}
          </button>
          <button type="button" className="hm-btn ui-press" data-testid="sheet-week-board" onClick={() => { close(); openRankBoard(); }}>
            {weekCopy.board}
          </button>
        </div>
      </TodaySheet>

      <TimedQuestConfirmModal
        quest={confirmQuest}
        isOpen={Boolean(confirmQuest)}
        onClose={() => setConfirmQuest(null)}
        onStartQuest={(questId: string) => {
          startTimedQuest(questId);
          setConfirmQuest(null);
          setScannerOpen(true);
        }}
      />
    </section>
  );
}
