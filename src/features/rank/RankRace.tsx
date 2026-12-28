/**
 * The top 3 of the leaderboard as a night race (D68): place 1 leads. The three name tags are buttons and open the
 * profile, like the rows under them. The road and cars move only with "Moving cars" on, and only while on screen.
 * The cars are our own drawings (no real make or badge).
 */
import { usePauseOffscreen } from '../../ui/usePauseOffscreen';
import { rankCopy as t, type RankRow } from './rankData';
import { rankLabel } from './rankMath';
import first from './art/race-1.webp';
import second from '../home/art/street-car.webp';
import third from './art/race-3.webp';

const CARS = [first, second, third];

export function RankRace({ rows, meId, onOpen }: { rows: RankRow[]; meId: string | undefined; onOpen: (row: RankRow) => void }) {
  const pause = usePauseOffscreen<HTMLDivElement>();
  return (
    <div className="rk-race" ref={pause} data-testid="rk-race">
      <div className="rk-scene" aria-hidden="true">
        <div className="rk-tarmac">
          {[-180, -78, 87, 189].map(top => (
            <i key={top} style={{ top }}>
              <b className="ui-infinite" />
            </i>
          ))}
        </div>
        {rows.map((r, i) => (
          <div key={r.id || i} className="rk-racer" data-place={i + 1}>
            <i className="rk-beam" />
            <span className="rk-racer-car ui-infinite">
              <img src={CARS[i]} alt="" draggable={false} />
              <i className="rk-lamp" />
              <i className="rk-lamp" />
            </span>
          </div>
        ))}
      </div>
      <ol className="rk-tags" aria-label="Top 3">
        {rows.map((r, i) => {
          const me = r.id === meId;
          return (
            <li key={r.id || i} data-place={i + 1}>
              <button
                type="button"
                className="rk-tag ui-press"
                data-testid="rk-leader"
                aria-current={me || undefined}
                aria-label={`${t.openProfile(r.handle, i + 1)}. ${r.rank && r.tier ? `${rankLabel(r.rank, r.tier)}, ` : ''}${t.points(r.points)}`}
                onClick={() => onOpen(r)}
              >
                <span>
                  <b className="rk-n">{i + 1}</b>
                  <span className="rk-h">
                    @{r.handle}
                    {me ? ` ${t.you}` : ''}
                  </span>
                  <span className="rk-tag-points">{t.points(r.points)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
