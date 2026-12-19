/**
 * Friends (work queue item 6; fix brief F10; png/Friends.png, html/Friends.html): spotter search (44 px), segmented
 * Friends · N / Requests with a count, the "want to be friends" banner, then 64 px rows (avatar, @handle, sub line,
 * Message and Follow / Following pills). Requests: Accept (accent) / Decline (outline); sent ones: Cancel.
 * With NEW_UI on it is the Feed's "Friends" sub-tab (SocialScreen). Server data only (friendsData.ts, DECISIONS D15).
 */
import { useEffect, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { Avatar, Button, Segmented, Skeleton, UiRoot } from '../../ui';
import type { ConversationRecipient } from '../profile/PublicProfileScreen';
import { cleanQuery, friendsCopy as t, useFriends, type PendingRequest, type Spotter } from './friendsData';
import { LookAvatar } from '../looks/LookAvatar';
import './friends.css';

type Tab = 'friends' | 'requests';

export interface FriendsBoardProps {
  onOpenProfile: (target: { userId: string; username: string }) => void;
  onOpenConversation: (recipient: ConversationRecipient) => void;
  /** Requests waiting for your answer, for the Feed's tab badge. */
  onIncomingCount?: (n: number) => void;
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const recipient = (s: Spotter): ConversationRecipient => ({ id: s.id, username: s.handle, displayName: s.handle, avatarUrl: s.avatarUrl ?? '', level: s.level });

export default function FriendsBoard({ onOpenProfile, onOpenConversation, onIncomingCount }: FriendsBoardProps) {
  const meId = useApexStore(s => s.user.id);
  const fr = useFriends(meId);
  const [tab, setTab] = useState<Tab>('friends');
  const [query, setQuery] = useState('');
  const { find } = fr;

  // search as you type (250 ms after the last key)
  useEffect(() => {
    const id = window.setTimeout(() => void find(query), 250);
    return () => window.clearTimeout(id);
  }, [query, find]);

  useEffect(() => {
    if (fr.status === 'ready') onIncomingCount?.(fr.incoming.length);
  }, [fr.status, fr.incoming.length, onIncomingCount]);

  const searching = cleanQuery(query).length >= 2;

  const pills = (s: Spotter) => {
    const on = fr.following.has(s.id);
    return (
      <span className="fr-acts">
        <button type="button" className="fr-hit ui-press" data-testid="fr-message" aria-label={`${t.message} @${s.handle}`} onClick={() => onOpenConversation(recipient(s))}>
          <span className="fr-pill">{t.message}</span>
        </button>
        <button
          type="button"
          className="fr-hit ui-press"
          data-testid="fr-follow"
          aria-pressed={on}
          aria-label={`${on ? t.following : t.follow} @${s.handle}`}
          disabled={fr.busy.has(`follow:${s.id}`)}
          onClick={() => void fr.toggleFollow(s.id)}
        >
          <span className={on ? 'fr-pill' : 'fr-pill fr-pill--a'}>{on ? t.following : t.follow}</span>
        </button>
      </span>
    );
  };

  const who = (s: Spotter, sub: string) => (
    <button type="button" className="fr-who ui-press" aria-label={t.openProfile(s.handle)} onClick={() => onOpenProfile({ userId: s.id, username: s.handle })}>
      <LookAvatar userId={s.id} name={s.handle || '?'} src={s.avatarUrl} size={40} className="fr-av" decorative />
      <span className="fr-txt">
        <span className="fr-h">@{s.handle}</span>
        <span className="fr-sub">{sub}</span>
      </span>
    </button>
  );

  const spotterRows = (rows: Spotter[], testid: string) => (
    <ul className="fr-list" data-testid={testid}>
      {rows.map(s => (
        <li key={s.id} className="fr-row" data-testid="fr-row">
          {who(s, t.sub(s))}
          {pills(s)}
        </li>
      ))}
    </ul>
  );

  const requestRows = (rows: PendingRequest[]) => (
    <ul className="fr-list">
      {rows.map(q => {
        const busy = fr.busy.has(`req:${q.id}`);
        return (
          <li key={q.id} className="fr-row" data-testid={q.direction === 'in' ? 'fr-request' : 'fr-sent'}>
            {who(q.spotter, q.direction === 'in' ? t.wantsSub : t.sentSub)}
            <span className="fr-acts">
              {q.direction === 'in' ? (
                <>
                  <button type="button" className="fr-hit ui-press" data-testid="fr-accept" disabled={busy} aria-label={`${t.accept} @${q.spotter.handle}`} onClick={() => void fr.answer(q, 'accept')}>
                    <span className="fr-pill fr-pill--a">{t.accept}</span>
                  </button>
                  <button type="button" className="fr-hit ui-press" data-testid="fr-decline" disabled={busy} aria-label={`${t.decline} @${q.spotter.handle}`} onClick={() => void fr.answer(q, 'decline')}>
                    <span className="fr-pill">{t.decline}</span>
                  </button>
                </>
              ) : (
                <button type="button" className="fr-hit ui-press" data-testid="fr-cancel" disabled={busy} aria-label={`${t.cancel} @${q.spotter.handle}`} onClick={() => void fr.answer(q, 'cancel')}>
                  <span className="fr-pill">{t.cancel}</span>
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );

  const loading = (
    <div className="fr-list" aria-busy="true">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="fr-row">
          <Skeleton width={160} height={14} />
          <Skeleton width={150} height={30} radius={15} />
        </div>
      ))}
    </div>
  );

  const first = fr.incoming[0]?.spotter;

  return (
    <UiRoot className="fr-root">
      <div data-testid="friends-board" data-status={fr.status} data-tab={searching ? 'search' : tab}>
        <label className="fr-search">
          <svg width="18" height="18" viewBox="0 0 24 24" {...stroke} stroke="var(--text-muted)">
            <path d="M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5" />
          </svg>
          <input
            type="search"
            data-testid="fr-search"
            placeholder={t.search}
            aria-label={t.search}
            value={query}
            disabled={fr.status === 'guest'}
            autoComplete="off"
            enterKeyHint="search"
            onChange={e => setQuery(e.target.value)}
          />
        </label>

        {fr.status === 'guest' && (
          <div className="fr-msg" data-testid="fr-guest">
            <p>{t.guest}</p>
          </div>
        )}

        {fr.status !== 'guest' && searching && (
          <section aria-label={t.resultsCap}>
            <div className="fr-cap">{t.resultsCap}</div>
            {fr.search.status === 'loading' && loading}
            {fr.search.status === 'error' && (
              <div className="fr-msg" data-testid="fr-search-error">
                <p>{t.searchError}</p>
                <Button variant="outline" onClick={() => void find(query)}>{t.retry}</Button>
              </div>
            )}
            {fr.search.status === 'ready' && fr.search.rows.length === 0 && (
              <div className="fr-msg" data-testid="fr-search-empty">
                <p>{t.emptySearch(fr.search.q)}</p>
              </div>
            )}
            {fr.search.status === 'ready' && fr.search.rows.length > 0 && spotterRows(fr.search.rows, 'fr-results')}
          </section>
        )}

        {fr.status !== 'guest' && !searching && (
          <>
            <Segmented
              layout="fill"
              kind="tabs"
              idPrefix="fr"
              className="fr-seg"
              aria-label={t.tabs}
              options={[
                { value: 'friends', label: fr.status === 'ready' ? t.friendsTab(fr.friends.length) : t.friendsCap },
                { value: 'requests', label: t.requestsTab, badge: fr.status === 'ready' ? fr.incoming.length : 0 },
              ]}
              value={tab}
              onChange={setTab}
            />
            <div id={`fr-panel-${tab}`} role="tabpanel" aria-labelledby={`fr-tab-${tab}`}>
              {fr.status === 'loading' && loading}
              {fr.status === 'error' && (
                <div className="fr-msg" data-testid="fr-error">
                  <p>{t.error}</p>
                  <Button variant="outline" data-testid="fr-retry" onClick={fr.retry}>{t.retry}</Button>
                </div>
              )}
              {fr.status === 'ready' && tab === 'friends' && (
                <>
                  {first && (
                    <button type="button" className="fr-banner ui-press" data-testid="fr-banner" aria-label={t.bannerLabel(fr.incoming.length)} onClick={() => setTab('requests')}>
                      <span className="fr-banner-l">
                        <span className="fr-stack" aria-hidden="true">
                          {fr.incoming.slice(0, 2).map(q => (
                            <Avatar key={q.id} name={q.spotter.handle || '?'} src={q.spotter.avatarUrl} size={30} decorative />
                          ))}
                        </span>
                        <span className="fr-banner-t">
                          <b>@{first.handle}</b>
                          {t.banner(fr.incoming.length - 1)}
                        </span>
                      </span>
                      <svg width="18" height="18" viewBox="0 0 24 24" {...stroke} stroke="var(--text-muted)">
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </button>
                  )}
                  <div className="fr-cap">{t.friendsCap}</div>
                  {fr.friends.length === 0 ? (
                    <div className="fr-msg" data-testid="fr-empty">
                      <p>{t.emptyFriends}</p>
                    </div>
                  ) : (
                    spotterRows(fr.friends, 'fr-friends')
                  )}
                </>
              )}
              {fr.status === 'ready' && tab === 'requests' && (
                <>
                  {fr.incoming.length === 0 && fr.outgoing.length === 0 && (
                    <div className="fr-msg" data-testid="fr-requests-empty">
                      <p>{t.emptyRequests}</p>
                    </div>
                  )}
                  {fr.incoming.length > 0 && (
                    <>
                      <div className="fr-cap">{t.incomingCap}</div>
                      {requestRows(fr.incoming)}
                    </>
                  )}
                  {fr.outgoing.length > 0 && (
                    <>
                      <div className="fr-cap">{t.outgoingCap}</div>
                      {requestRows(fr.outgoing)}
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </UiRoot>
  );
}
