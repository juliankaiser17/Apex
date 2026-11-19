/**
 * Rank board (work queue item 5; fix brief F10; png/Rank.png, html/Rank.html): segmented Global / Country / City /
 * Friends, a caption, your row pinned in a glass card, then 64 px rows (rank numeral, avatar, @handle, sub line,
 * score). With NEW_UI on it is the Feed's "Ranks" sub-tab (SocialScreen); the Profile's Rank button opens it there.
 * Real data only (rankData.ts, DECISIONS D14).
 */
import { useEffect, useMemo, useState } from 'react';
import { isValidUuid } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { Avatar, Button, Segmented, Skeleton, UiRoot } from '../../ui';
import { DRIVER_TITLES } from '../settings/settingsData';
import { fetchFriendIds } from '../friends/friendsData';
import { fetchBoard, fetchMyRank, isUnranked, rankCopy as t, scopeBlocked, totalXp, type RankRow, type RankScope } from './rankData';
import './rank.css';

const SCOPES: RankScope[] = ['global', 'country', 'city', 'friends'];
const PODIUM = ['var(--rarity-mythic)', 'var(--rarity-legendary)', 'var(--rarity-rare)'];

export interface RankBoardProps {
  /** Opens another user's profile (the Feed's public profile layer). */
  onOpenProfile: (target: { userId: string; username: string }) => void;
}

type BoardState = { status: 'loading' } | { status: 'error' } | { status: 'blocked' } | { status: 'ready'; rows: RankRow[] };
type Loaded = BoardState & { for?: unknown };

export default function RankBoard({ onOpenProfile }: RankBoardProps) {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const [scope, setScope] = useState<RankScope>('global');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setBoard] = useState<Loaded>({ status: 'loading' });
  const [myRank, setMyRank] = useState<number | null | 'loading'>('loading');

  const spots = Math.max(user.totalSpots || 0, garage.length);
  const unranked = isUnranked({ level: user.level, xp: user.xp, totalSpots: spots });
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
      void fetchMyRank({ ...scoped, level: user.level, xp: user.xp, unranked }).then(n => alive && setMyRank(n));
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
  }, [input, attempt, user.level, user.xp, unranked]);

  // a result for another scope (the frame before the new read starts) is not shown under this scope's tab
  const board: BoardState = loaded.status !== 'loading' && loaded.for !== input ? { status: 'loading' } : loaded;
  const handle = (user.username || '').replace(/^@/, '');
  const place = scope === 'city' ? user.city || null : scope === 'country' ? user.country || null : null;
  const ownSub = unranked ? t.unrankedSub : !signedIn ? t.guestSub : t.ownSub(user.driverTitle || DRIVER_TITLES[0], user.level || 1);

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
          {board.status === 'blocked' ? t.noPlace(scope as 'city' | 'country') : t.caption(scope, place)}
        </div>

        <div className="rk-me" data-testid="rk-me" data-unranked={unranked || undefined}>
          <div className="rk-l">
            <div className="rk-n rk-n--me" data-testid="rk-me-rank">
              {unranked ? '—' : myRank === 'loading' ? <Skeleton width={26} height={18} /> : myRank === null ? '—' : myRank.toLocaleString('en-US')}
            </div>
            <Avatar name={handle || '?'} src={user.avatarUrl || null} size={40} className="rk-av rk-av--me" decorative />
            <div className="rk-who">
              <div className="rk-h">@{handle}</div>
              <div className="rk-sub" data-testid="rk-me-sub">{unranked ? `${t.unranked} · ${ownSub}` : ownSub}</div>
            </div>
          </div>
          <div className="rk-score" data-testid="rk-me-score">{unranked ? t.unranked : totalXp(user.level || 1, user.xp || 0).toLocaleString('en-US')}</div>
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
          <ol className="rk-list" data-testid="rk-list" aria-label={t.list}>
            {board.rows.map((r, i) => {
              const me = r.id === user.id;
              return (
                <li key={r.id || i}>
                  <button
                    type="button"
                    className="rk-row ui-press"
                    data-testid="rk-row"
                    aria-current={me || undefined}
                    aria-label={t.openProfile(r.handle, i + 1)}
                    onClick={() => (me ? setActiveTab('profile') : onOpenProfile({ userId: r.id, username: r.handle }))}
                  >
                    <span className="rk-l">
                      <span className="rk-n" style={i < 3 ? { color: PODIUM[i] } : undefined}>{i + 1}</span>
                      <Avatar name={r.handle || '?'} src={r.avatarUrl} size={40} className="rk-av" decorative />
                      <span className="rk-who">
                        <span className="rk-h">@{r.handle}{me ? ` ${t.you}` : ''}</span>
                        <span className="rk-sub">{t.sub(r.level, r.spots)}</span>
                      </span>
                    </span>
                    <span className="rk-score">{r.totalXp.toLocaleString('en-US')}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </UiRoot>
  );
}
