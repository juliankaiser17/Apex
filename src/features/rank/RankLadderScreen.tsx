/**
 * Rank ladder (D53): a full-screen layer opened from the Profile plate. The season and its days left, every rank and
 * tier with its minimum rank points (reached: solid; yours: a strip of road with your car, D69; ahead: muted), "How to earn" from
 * rank_point_rules (the same numbers the server pays), and the season note. Back / Escape / the arrow close it.
 */
import { openRankBoard } from '../social/socialLayers';
import { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { RankBadge } from './RankBadge';
import { earnLines, rankLabel, seasonLine, type RankView } from './rankMath';
import { useRank } from './rankClient';
import { RankCar } from './RankRoad';
import './rank.css';
import './rankRoad.css';

export default function RankLadderScreen({ view, onClose }: { view: RankView; onClose: () => void }) {
  const ladder = useRank(s => s.ladder);
  const rules = useRank(s => s.rules);
  const season = useRank(s => s.season);
  useEffect(() => pushLayer(onClose), [onClose]);
  const rows = useMemo(() => [...ladder].reverse(), [ladder]);
  const dates = season
    ? `${new Date(season.startsAt ?? season.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${new Date(season.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : null;
  return (
    <UiRoot className="rk-ladder-root street">
      <motion.div className="rk-ladder" role="dialog" aria-modal="true" aria-labelledby="rk-ladder-h" data-testid="rank-ladder"
        initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15 } }}>
        <header className="rk-ladder-top">
          <button type="button" className="rk-back ui-press" aria-label="Back" data-testid="rank-ladder-back" onClick={onClose}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h1 id="rk-ladder-h">Ranks</h1>
          <button type="button" className="rk-board-link ui-press" data-testid="rank-ladder-board" onClick={openRankBoard}>
            Leaderboard
          </button>
        </header>
        <div className="rk-ladder-body">
          {season && (
            <p className="rk-ladder-season" data-testid="rank-ladder-season">
              <b>{seasonLine(season)}</b>
              {season.startsAt && <span>{dates}</span>}
            </p>
          )}
          <ol className="rk-steps" aria-label="All ranks, highest first">
            {rows.map(s => {
              const mine = s.rank === view.rank && s.tier === view.tier;
              const reached = view.points >= s.minPoints;
              return (
                <li key={`${s.rank}-${s.tier}`} className={mine ? 'mine' : reached ? 'reached' : 'ahead'} data-testid={mine ? 'rank-step-mine' : undefined} aria-current={mine ? 'step' : undefined}>
                  <RankBadge rank={s.rank} tier={s.tier} size={24} filled={reached} markColor={mine ? '#07080a' : undefined} />
                  <span className="rk-step-name">{rankLabel(s.rank, s.tier)}</span>
                  {mine && <span className="rk-step-you">You</span>}
                  <span className="rk-step-min">{s.minPoints.toLocaleString('en-US')} RP</span>
                  {mine && (
                    <span className="rk-step-car" aria-hidden="true">
                      <RankCar />
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <h2 className="rk-ladder-h2">How to earn</h2>
          <dl className="rk-earn" data-testid="rank-earn">
            {earnLines(rules).map(l => (
              <div key={l.label}>
                <dt>{l.label}</dt>
                {l.value && <dd>{l.value}</dd>}
              </div>
            ))}
          </dl>
          <p className="rk-ladder-note">Ranks reset each season. Rank points count only scans the server confirms.</p>
        </div>
      </motion.div>
    </UiRoot>
  );
}
