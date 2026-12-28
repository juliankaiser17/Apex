/**
 * The rank plate (D52 Direction A): badge, rank name, season line, the big rank-points number, the ladder bar as a
 * small road with your car on it (RankRoad, D68), and the way to the next tier. Used on your own Profile (a button:
 * opens the ladder) and on other users' profiles (read only).
 */
import type { RankView } from './rankMath';
import { ROMAN, rankText } from './rankMath';
import { RankBadge } from './RankBadge';
import { RankRoad } from './RankRoad';

export interface RankPlateProps {
  view: RankView;
  seasonLine: string | null;
  /** Your place when you last looked at this plate (useRankGain): the car drives from there and "+25" shows. */
  from?: RankView | null;
  /** Opens the ladder. Without it the plate is not interactive. */
  onOpen?: () => void;
  testId?: string;
}

export function RankPlate({ view, seasonLine, from = null, onOpen, testId = 'rank-plate' }: RankPlateProps) {
  const gain = from ? view.points - from.points : 0;
  const tiers = view.rank === 'Apex' ? 'Top rank' : view.segments.map(s => ROMAN[s.tier]).join(' · ');
  const body = (
    <>
      <div className="rk-plate-head">
        <RankBadge rank={view.rank} tier={view.tier} size={58} filled markColor="#ffd23f" />
        <div style={{ minWidth: 0 }}>
          <div className="rk-plate-name" data-testid={`${testId}-name`}>{view.label}</div>
          {seasonLine && <div className="rk-plate-season" data-testid={`${testId}-season`}>{seasonLine}</div>}
        </div>
      </div>
      <div className="rk-plate-points">
        <span className="rk-plate-rp" data-testid={`${testId}-points`}>{rankText.points(view.points)}</span>
        <span className="rk-plate-rpu">rank points</span>
        {gain > 0 && <span className="rk-gain" data-testid={`${testId}-gain`}>+{gain.toLocaleString('en-US')}</span>}
      </div>
      <RankRoad view={view} from={from} />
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
