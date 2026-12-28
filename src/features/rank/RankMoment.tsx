/**
 * The celebration after a scan (polish 2b, owner 2026-12-13; DECISIONS D55). Replaces the rank toast.
 *  - "+N RP": a compact card rising above the tab bar (no scrim, Home stays usable). The number counts up, a thin bar
 *    fills from the old rank points to the new ones toward the next step. Gone after 2.6 s, on a tap or a swipe down.
 *  - Rank change: a bottom sheet with the new badge, "You're now Hunter II", the points, "See ladder" and "Done". It
 *    stays until closed.
 *  - Level-ups (the old XP level) are one line in either ("Level 12 reached"): one celebration per scan.
 * rankClient queues it until the scanner has closed. Plain toasts (notifyRank, "Link copied") show here too.
 * D49: black and white, no glow; transform + opacity only; reduced motion shows the end values with a fade.
 */
import { useEffect, useRef } from 'react';
import { AnimatePresence, animate, motion, type PanInfo } from 'framer-motion';
import { Button, Sheet, UiRoot } from '../../ui';
import { useStill } from '../../ui/motionPref';
import { motion as m } from '../../ui/tokens';
import { hapticSuccess } from '../../utils/haptics';
import { openLadder } from '../social/socialLayers';
import { RankBadge } from './RankBadge';
import { dismissRankMoment, dismissRankToast, useRank, type RankMoment as Moment } from './rankClient';
import { rankLabel, stepFor, type LadderStep } from './rankMath';
import './rank.css';

export const momentCopy = {
  points: (n: number) => `+${n.toLocaleString('en-US')} RP`,
  rankPoints: 'rank points',
  level: (n: number) => `Level ${n} reached`,
  total: (n: number) => `${n.toLocaleString('en-US')} RP`,
  rankUp: (label: string) => `You're now ${label}`,
  toNext: (n: number, label: string) => `${n.toLocaleString('en-US')} RP to ${label}`,
  seeLadder: 'See ladder',
  done: 'Done',
};

const OUT = m.bezier.out as unknown as [number, number, number, number];
const COMPACT_MS = 2600;

/** 0..1 toward the next step of the ladder (1 at the top). */
function stepFraction(points: number, ladder: readonly LadderStep[]): { f: number; next: LadderStep | null } {
  const step = stepFor(points, ladder);
  const next = ladder[ladder.indexOf(step) + 1] ?? null;
  if (!next) return { f: 1, next: null };
  return { f: Math.min(1, Math.max(0, (points - step.minPoints) / (next.minPoints - step.minPoints))), next };
}

function CountUp({ to, still }: { to: number; still: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (still) {
      shown.current = to;
      el.textContent = momentCopy.points(to);
      return;
    }
    const c = animate(shown.current, to, {
      duration: 0.45,
      ease: OUT,
      onUpdate: v => {
        shown.current = v;
        el.textContent = momentCopy.points(Math.round(v));
      },
    });
    return () => c.stop();
  }, [to, still]);
  return <span ref={ref} className="tabular-nums" data-testid="rank-moment-points" data-value={to} />;
}

function Compact({ moment, ladder, still }: { moment: Moment; ladder: readonly LadderStep[]; still: boolean }) {
  useEffect(() => {
    const id = setTimeout(dismissRankMoment, COMPACT_MS);
    return () => clearTimeout(id);
  }, [moment.id, moment.points, moment.level]);
  const from = stepFraction(moment.from, ladder);
  const to = stepFraction(moment.to, ladder);
  const enter = still
    ? { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.15 } }, exit: { opacity: 0, transition: { duration: 0.15 } } }
    : {
        initial: { opacity: 0, transform: 'translateY(16px)' },
        animate: { opacity: 1, transform: 'translateY(0px)', transition: { transform: { type: 'spring' as const, duration: 0.4, bounce: 0 }, opacity: { duration: 0.2, ease: OUT } } },
        exit: { opacity: 0, transform: 'translateY(16px)', transition: { duration: 0.2, ease: OUT } },
      };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 40 || info.velocity.y > 400) dismissRankMoment();
  };
  return (
    <motion.div
      key={moment.id}
      {...enter}
      className="rk-moment"
      role="status"
      data-testid="rank-moment"
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.6 }}
      onDragEnd={onDragEnd}
      onClick={dismissRankMoment}
    >
      <p className="rk-moment-big">{moment.points > 0 ? <CountUp to={moment.points} still={still} /> : <span data-testid="rank-moment-level-only">{momentCopy.level(moment.level ?? 0)}</span>}</p>
      <p className="rk-moment-sub" data-testid="rank-moment-sub">
        {moment.points > 0 && moment.level ? momentCopy.level(moment.level) : moment.points > 0 ? momentCopy.rankPoints : to.next ? momentCopy.toNext(to.next.minPoints - moment.to, rankLabel(to.next.rank, to.next.tier)) : ''}
      </p>
      <div className="rk-moment-bar" aria-hidden="true">
        <motion.i
          initial={{ transform: `scaleX(${still ? to.f : from.f})` }}
          animate={{ transform: `scaleX(${to.f})` }}
          transition={{ duration: still ? 0 : 0.45, delay: still ? 0 : 0.1, ease: OUT }}
        />
      </div>
    </motion.div>
  );
}

function RankUp({ moment, still }: { moment: Moment; still: boolean }) {
  const up = moment.rankUp!;
  useEffect(() => {
    const id = setTimeout(() => void hapticSuccess(), still ? 0 : 380);
    return () => clearTimeout(id);
  }, [moment.id, still]);
  const badge = still
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
    : {
        initial: { opacity: 0, transform: 'scale(0.9)' },
        animate: { opacity: 1, transform: 'scale(1)' },
        transition: { transform: { type: 'spring' as const, duration: 0.5, bounce: 0.2, delay: 0.12 }, opacity: { duration: 0.2, delay: 0.12, ease: OUT } },
      };
  const text = still
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
    : { initial: { opacity: 0, transform: 'translateY(6px)' }, animate: { opacity: 1, transform: 'translateY(0px)' }, transition: { duration: 0.22, delay: 0.16, ease: OUT } };
  const close = dismissRankMoment;
  return (
    <div className={`rk-up${still ? ' is-still' : ''}`} data-testid="rank-up-sheet">
      <motion.div {...badge} className="rk-up-badge">
        <RankBadge rank={up.rank} tier={up.tier} size={84} newMark={!still} />
      </motion.div>
      <motion.div {...text}>
        <h2 id="rk-up-title" className="rk-up-title" data-testid="rank-up-title">
          {momentCopy.rankUp(up.label)}
        </h2>
        <p className="rk-up-line tabular-nums" data-testid="rank-up-points">
          {moment.points > 0 ? `${momentCopy.points(moment.points)} · ` : ''}
          {momentCopy.total(moment.to)}
        </p>
        {moment.level ? (
          <p className="rk-up-line" data-testid="rank-up-level">
            {momentCopy.level(moment.level)}
          </p>
        ) : null}
      </motion.div>
      <div className="rk-up-actions">
        <Button
          variant="outline"
          block
          data-testid="rank-up-ladder"
          onClick={() => {
            close();
            openLadder();
          }}
        >
          {momentCopy.seeLadder}
        </Button>
        <Button block data-testid="rank-up-done" onClick={close}>
          {momentCopy.done}
        </Button>
      </div>
    </div>
  );
}

export default function RankMoment() {
  const toast = useRank(s => s.toast);
  const moment = useRank(s => s.moment);
  const ladder = useRank(s => s.ladder);
  const still = useStill();
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismissRankToast, 3200);
    return () => clearTimeout(id);
  }, [toast]);
  const t = { duration: m.duration.scrim / 1000 };
  const compact = moment && !moment.rankUp ? moment : null;
  const rankUp = moment && moment.rankUp ? moment : null;
  return (
    <UiRoot className="rk-toast-root">
      <div className="ui-toast-host" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={`t${toast.id}`}
              className="ui-toast rk-toast"
              role="status"
              data-testid="rank-toast"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: t }}
              exit={{ opacity: 0, transition: t }}
              onClick={dismissRankToast}
            >
              {toast.text}
            </motion.div>
          )}
          {compact && <Compact key={`m${compact.id}`} moment={compact} ladder={ladder} still={still} />}
        </AnimatePresence>
      </div>
      <Sheet open={!!rankUp} onClose={dismissRankMoment} labelledBy="rk-up-title">
        {rankUp && <RankUp moment={rankUp} still={still} />}
      </Sheet>
    </UiRoot>
  );
}
