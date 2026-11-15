/**
 * New Daily streak sheet (fix brief F05; png/StreakModal.png, html/StreakModal.html). Bottom sheet from 120 px
 * (Sheet primitive: 250 ms slide, 200 ms scrim, drag the handle down, focus trap, Escape and Android back).
 * Top to bottom: title + close, flame + running streak, this week's strip, the claimable bonus with the primary
 * Claim button (loading → success, 4A.3), streak freezes (behind a flag, see flags.ts), milestones.
 * Shown instead of the old DailyStreakModal only when NEW_UI is on (App.tsx); same store state and claim action.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { Button, IconButton, Sheet, UiRoot, useAsyncButton } from '../../ui';
import { featureFlags } from '../../ui/flags';
import { buildStreakView, formatClock, streakCopy as t } from './streakData';
import './streak.css';

export interface StreakSheetProps {
  open: boolean;
  onClose: () => void;
}

export default function StreakSheet({ open, onClose }: StreakSheetProps) {
  return (
    <UiRoot>
      <Sheet open={open} onClose={onClose} labelledBy="stk-title" className="stk-sheet">
        <SheetContent onClose={onClose} />
      </Sheet>
    </UiRoot>
  );
}

const Check = ({ size, width }: { size: number; width: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

function SheetContent({ onClose }: { onClose: () => void }) {
  const streakDays = useApexStore(s => s.user.streakDays || 0);
  const streakLastAt = useApexStore(s => s.user.streakLastAt);
  const claimDailyStreak = useApexStore(s => s.claimDailyStreak);

  // One tick a second for the reset countdown; it also rolls the sheet over at midnight.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const second = Math.floor(now.getTime() / 1000);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `second` stands in for `now`
  const view = useMemo(() => buildStreakView(streakDays, streakLastAt, now), [streakDays, streakLastAt, second]);

  // The store's claim is idempotent (it returns alreadyClaimed and changes nothing on a second call).
  const claim = useCallback(async () => {
    claimDailyStreak();
  }, [claimDailyStreak]);
  const [status, runClaim] = useAsyncButton(claim);
  const clock = formatClock(view.resetMs);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="stk-title" className="ui-display" style={{ margin: 0, fontSize: 22 }}>{t.title}</h2>
        <IconButton aria-label={t.close} onClick={onClose} style={{ marginRight: -12 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </IconButton>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10 }}>
        <svg className="stk-flame" width="44" height="44" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3c.5 3-2.5 4.6-2.5 8a2.5 2.5 0 005 0c0-1.2-.5-2-1-2.8 2.2.8 4.5 3 4.5 6.3A6 6 0 016 14.5C6 9 11 8 12 3z" fill="var(--streak)" />
        </svg>
        <div>
          <div className="stk-count" data-testid="stk-count">{view.streak}</div>
          <div className="stk-caps" style={{ marginTop: 4 }}>{t.dayStreak}</div>
        </div>
      </div>

      <ol className="stk-week" aria-label={t.week}>
        {view.week.map(d => (
          <li key={d.label} data-testid="stk-day" data-state={d.state} aria-current={d.isToday ? 'date' : undefined}>
            <i className="stk-day" data-state={d.state}>{d.state === 'claimed' && <Check size={14} width={2.4} />}</i>
            <span className="stk-caps" style={{ fontSize: 9, color: d.isToday ? 'var(--text)' : undefined }}>
              {d.label}
              <span className="ui-visually-hidden">, {t.dayState[d.state]}</span>
            </span>
          </li>
        ))}
      </ol>

      <section className="stk-bonus" aria-label={view.claimedToday ? t.tomorrowsBonus : t.todaysBonus}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
          <div className="stk-caps" style={{ color: 'var(--accent)' }}>{view.claimedToday ? t.tomorrowsBonus : t.todaysBonus}</div>
          <div data-testid="stk-reset" style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
            {view.claimedToday ? t.availableIn(clock) : t.resetsIn(clock)}
          </div>
        </div>
        <div className="ui-display" data-testid="stk-reward" style={{ marginTop: 6, fontSize: 22 }}>{t.reward(view.reward)}</div>
        <Button
          size="lg"
          block
          data-testid="stk-claim"
          status={status}
          successLabel={t.claimed}
          disabled={view.claimedToday && status === 'idle'}
          onClick={runClaim}
          style={{ marginTop: 14 }}
        >
          {view.claimedToday ? t.claimedToday : t.claim}
        </Button>
      </section>

      {featureFlags.streakFreeze && <FreezeRow />}

      <div className="stk-caps" style={{ margin: '22px 0 4px' }}>{t.milestones}</div>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {view.milestones.map(m => (
          <li key={m.days} className="stk-row" data-testid="stk-milestone" data-state={m.reached ? 'reached' : m.next ? 'next' : 'open'}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <i className="stk-mark" data-state={m.reached ? 'reached' : m.next ? 'next' : undefined}>{m.reached && <Check size={11} width={2.6} />}</i>
              <span>
                {t.days(m.days)}
                {m.reached && <span className="ui-visually-hidden">, {t.reached}</span>}
              </span>
              {m.next && <span className="stk-caps" style={{ color: 'var(--accent)', marginLeft: 6, whiteSpace: 'nowrap' }}>{t.next(view.streak, m.days)}</span>}
            </div>
            <div style={{ fontSize: 13, textAlign: 'right', color: m.next ? 'var(--text)' : 'var(--text-muted)' }}>{m.badge}</div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Streak freezes (mockup row). Off until freezes really protect a streak: see `featureFlags.streakFreeze`. */
function FreezeRow() {
  const freezes = useApexStore(s => s.user.streakFreezes || 0);
  const purchase = useApexStore(s => s.purchaseStreakFreeze);
  const [error, setError] = useState('');
  return (
    <div style={{ marginTop: 18 }}>
      <div className="stk-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--rarity-rare)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
          </svg>
          <div>
            <div>{t.freezes(freezes)}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.freezesDesc}</div>
          </div>
        </div>
        <button type="button" className="ui-press" onClick={() => setError(purchase().error ?? '')} style={{ display: 'flex', alignItems: 'center', height: 44, padding: 0, background: 'none', border: 0, cursor: 'pointer' }}>
          <span className="stk-pill">{t.getMore}</span>
        </button>
      </div>
      <div role="status" style={{ fontSize: 11, color: 'var(--danger)' }}>{error}</div>
    </div>
  );
}
