/**
 * Rank board (work queue item 5; png/Rank.png; DECISIONS D14, D53): segmented Global / Country / City / Friends, a
 * caption, your row pinned, then 64 px rows (position, avatar, @handle, rank badge + rank, rank points). Ordered by
 * the season's rank points. Real data only (rankData.ts). D68: a night street; the top 3 drive in a small race
 * (RankRace.tsx), the list goes on from place 4.
 */
import { useEffect, useMemo, useState } from 'react';
import { isValidUuid } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { Button, Segmented, Skeleton, UiRoot } from '../../ui';
import { fetchFriendIds } from '../friends/friendsData';
import { fetchBoard, fetchMyRank, isUnranked, rankCopy as t, scopeBlocked, type RankRow, type RankScope } from './rankData';
import { RankBadge } from './RankBadge';
import { rankLabel } from './rankMath';
import { useMyRankView, useRank } from './rankClient';
import { LookAvatar } from '../looks/LookAvatar';
import { RankRace } from './RankRace';
import './rank.css';
import './rankRoad.css';

/** Places 1 to 3 drive in the race (D68); the list goes on from 4. */
const TOP = 3;

// D54 map order: Friends · City · Country · Global (Global stays the first one shown)
const SCOPES: RankScope[] = ['friends', 'city', 'country', 'global'];

function RankSub({ rank, tier }: { rank: RankRow['rank']; tier: RankRow['tier'] }) {
  if (!rank || !tier) return <>{t.unranked}</>;
  return (
    <span className="rk-sub-rank">
      <RankBadge rank={rank} tier={tier} size={16} />
      {rankLabel(rank, tier)}
    </span>
  );
}

export interface RankBoardProps {
  /** Opens another user's profile (the Feed's public profile layer). */
  onOpenProfile: (target: { userId: string; username: string }) => void;
}

type BoardState = { status: 'loading' } | { status: 'error' } | { status: 'blocked' } | { status: 'ready'; rows: RankRow[] };
type Loaded = BoardState & { for?: unknown };

export default function RankBoard({ onOpenProfile }: RankBoardProps) {
  const user = useApexStore(s => s.user);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const [scope, setScope] = useState<RankScope>('global');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setBoard] = useState<Loaded>({ status: 'loading' });
  const [myRank, setMyRank] = useState<number | null | 'loading'>('loading');

  const mine = useMyRankView();
  const season = useRank(s => s.season);
  const unranked = isUnranked(mine.points);
  const signedIn = !!user.id && isValidUuid(user.id);
  const input = useMemo(() => ({ scope, city: user.city, country: user.country, meId: user.id }), [scope, user.city, user.country, user.id]);

  useEffect(() => {
    let alive = true;
    if (scopeBlocked(input)) {
      setBoard({ status: 'blocked', for: input });
      setMyRank(null);
      return;
    }
    setBoard({ status: 'loading' });
    setMyRank('loading');
    (async () => {
      // Friends: your accepted friends from the server, as on the Friends tab (DECISIONS D15)
      const scoped = input.scope === 'friends' ? { ...input, friendIds: await fetchFriendIds(input.meId || '') } : input;
      void fetchMyRank({ ...scoped, points: mine.points }).then(n => alive && setMyRank(n));
      const rows = await fetchBoard(scoped);
      if (alive) setBoard({ status: 'ready', rows, for: input });
    })().catch(() => {
      if (!alive) return;
      setBoard({ status: 'error', for: input });
      setMyRank(null);
    });
    return () => {
      alive = false;
    };
  }, [input, attempt, mine.points]);

  // a result for another scope (the frame before the new read starts) is not shown under this scope's tab
  const board: BoardState = loaded.status !== 'loading' && loaded.for !== input ? { status: 'loading' } : loaded;
  const handle = (user.username || '').replace(/^@/, '');
  const place = scope === 'city' ? user.city || null : scope === 'country' ? user.country || null : null;
  const open = (r: RankRow) => (r.id === user.id ? setActiveTab('profile') : onOpenProfile({ userId: r.id, username: r.handle }));
  const ownSub = unranked ? t.unrankedSub : !signedIn ? t.guestSub : null;

  return (
    <UiRoot className="rk-root">
      <div data-testid="rank-board" data-scope={scope} data-status={board.status}>
        <Segmented
          layout="fill"
          kind="tabs"
          idPrefix="rk"
          aria-label={t.list}
          options={SCOPES.map(s => ({ value: s, label: t.scopes[s] }))}
          value={scope}
          onChange={setScope}
        />
        <div className="rk-cap" data-testid="rk-caption" id={`rk-panel-${scope}`}>
          {board.status === 'blocked' ? t.noPlace(scope as 'city' | 'country') : t.caption(scope, place, season?.name ?? null)}
        </div>

        <div className="rk-me" data-testid="rk-me" data-unranked={unranked || undefined}>
          <div className="rk-l">
            <div className="rk-n rk-n--me" data-testid="rk-me-rank">
              {unranked ? '—' : myRank === 'loading' ? <Skeleton width={26} height={18} /> : myRank === null ? '—' : myRank.toLocaleString('en-US')}
            </div>
            <LookAvatar userId={user.id} name={handle || '?'} src={user.avatarUrl || null} size={40} className="rk-av rk-av--me" decorative />
            <div className="rk-who">
              <div className="rk-h">@{handle}</div>
              <div className="rk-sub" data-testid="rk-me-sub">{unranked ? `${t.unranked} · ${ownSub}` : ownSub ?? <RankSub rank={mine.rank} tier={mine.tier} />}</div>
            </div>
          </div>
          <div className="rk-score" data-testid="rk-me-score">{unranked ? t.unranked : t.points(mine.points)}</div>
        </div>

        {board.status === 'loading' && (
          <div className="rk-list" aria-busy="true">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="rk-row">
                <Skeleton width={180} height={14} />
                <Skeleton width={60} height={14} />
              </div>
            ))}
          </div>
        )}
        {board.status === 'error' && (
          <div className="rk-msg" data-testid="rk-error">
            <p>{t.error}</p>
            <Button variant="outline" data-testid="rk-retry" onClick={() => setAttempt(n => n + 1)}>{t.retry}</Button>
          </div>
        )}
        {board.status === 'ready' && board.rows.length === 0 && (
          <div className="rk-msg" data-testid="rk-empty">
            <p>{t.empty}</p>
            {scope === 'friends' && <p>{t.emptyFriends}</p>}
          </div>
        )}
        {board.status === 'ready' && board.rows.length > 0 && (
          <>
          <RankRace rows={board.rows.slice(0, TOP)} meId={user.id} onOpen={open} />
          {board.rows.length > TOP && (
          <ol className="rk-list" data-testid="rk-list" aria-label={t.list} start={TOP + 1}>
            {board.rows.slice(TOP).map((r, k) => {
              const i = k + TOP;
              const me = r.id === user.id;
              return (
                <li key={r.id || i}>
                  <button
                    type="button"
                    className="rk-row ui-press"
                    data-testid="rk-row"
                    aria-current={me || undefined}
                    aria-label={t.openProfile(r.handle, i + 1)}
                    onClick={() => open(r)}
                  >
                    <span className="rk-l">
                      <span className="rk-n">{i + 1}</span>
                      <LookAvatar userId={r.id} name={r.handle || '?'} src={r.avatarUrl} size={40} className="rk-av" decorative />
                      <span className="rk-who">
                        <span className="rk-h">@{r.handle}{me ? ` ${t.you}` : ''}</span>
                        <span className="rk-sub"><RankSub rank={r.rank} tier={r.tier} /></span>
                      </span>
                    </span>
                    <span className="rk-score">{t.points(r.points)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          )}
          </>
        )}
      </div>
    </UiRoot>
  );
}
