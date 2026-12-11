/**
 * The rank plate (D52 Direction A): badge, rank name, season line, the big rank-points number, the ladder bar with the
 * yellow "you are here" tick, and the way to the next tier. Used on your own Profile (a button: opens the ladder) and
 * on other users' profiles (read only). D49: black and white; the accent only for the tick.
 */
import type { RankView } from './rankMath';
import { ROMAN, rankText } from './rankMath';
import { RankBadge } from './RankBadge';

export interface RankPlateProps {
  view: RankView;
  seasonLine: string | null;
  /** Opens the ladder. Without it the plate is not interactive. */
  onOpen?: () => void;
  testId?: string;
}

export function RankPlate({ view, seasonLine, onOpen, testId = 'rank-plate' }: RankPlateProps) {
  const tiers = view.rank === 'Apex' ? 'Top rank' : view.segments.map(s => ROMAN[s.tier]).join(' · ');
  const body = (
    <>
      <div className="rk-plate-head">
        <RankBadge rank={view.rank} tier={view.tier} size={58} />
        <div style={{ minWidth: 0 }}>
          <div className="rk-plate-name" data-testid={`${testId}-name`}>{view.label}</div>
          {seasonLine && <div className="rk-plate-season" data-testid={`${testId}-season`}>{seasonLine}</div>}
        </div>
      </div>
      <div className="rk-plate-points">
        <span className="rk-plate-rp" data-testid={`${testId}-points`}>{rankText.points(view.points)}</span>
        <span className="rk-plate-rpu">rank points</span>
      </div>
      <div className="rk-seg" aria-hidden="true">
        {/* one segment per tier of the current rank; the tick sits in your tier, at your place in its range */}
        {view.segments.map(s => (
          <i key={s.tier} data-fill={s.fill.toFixed(3)} style={{ ['--w' as string]: `${(s.fill * 100).toFixed(1)}%` }} className={s.current && !view.isTop ? 'here' : s.fill >= 1 ? 'full' : undefined} />
        ))}
      </div>
      <div className="rk-next">
        <span>{view.rank === 'Apex' ? 'Apex' : `${view.rank} ${tiers}`}</span>
        <span data-testid={`${testId}-next`}>
          {view.next ? (
            <>
              <b>{view.next.pointsToGo.toLocaleString('en-US')} RP</b> to {view.next.label}
            </>
          ) : (
            tiers
          )}
        </span>
      </div>
    </>
  );
  const label = `${view.label}, ${rankText.points(view.points)} rank points. ${rankText.toNext(view)}`;
  return onOpen ? (
    <button type="button" className="rk-plate ui-press" data-testid={testId} aria-label={`${label}. Open the rank ladder`} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="rk-plate" data-testid={testId} role="group" aria-label={label}>
      {body}
    </div>
  );
}
