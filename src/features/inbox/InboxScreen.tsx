/**
 * Messages (navigation map, D54): your one-to-one chats, newest first. Opened by the paper-plane in the Home header,
 * drawn inside LayerFrame (back top left). A row opens the chat; coming back re-reads the list (unread counts).
 */
import { useEffect, useRef } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { Avatar, Skeleton } from '../../ui';
import { avatarSrc } from '../../utils/avatar';
import { openChat, useSocialLayers } from '../social/socialLayers';
import { inboxCopy, threadTime, useInbox } from './inboxData';
import './inbox.css';

export default function InboxScreen({ layerId }: { layerId: number }) {
  const meId = useApexStore(s => s.user.id);
  const { status, threads, retry } = useInbox(meId);
  const isTop = useSocialLayers(s => s.stack[s.stack.length - 1]?.id === layerId);
  const wasTop = useRef(isTop);
  useEffect(() => {
    if (isTop && !wasTop.current) void retry();
    wasTop.current = isTop;
  }, [isTop, retry]);

  if (status === 'guest') return <p className="ib-line" data-testid="inbox-guest">{inboxCopy.guest}</p>;
  if (status === 'loading' && !threads.length)
    return (
      <div className="ib-list" data-testid="inbox" data-status="loading" aria-busy="true">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="ib-row">
            <Skeleton width={48} height={48} radius={24} />
            <span className="ib-main">
              <Skeleton width="50%" height={14} />
              <Skeleton width="80%" height={12} />
            </span>
          </div>
        ))}
      </div>
    );
  if (status === 'error')
    return (
      <div className="ib-center" data-testid="inbox" data-status="error">
        <p className="ib-line">{inboxCopy.error}</p>
        <button type="button" className="ib-btn ui-press" data-testid="inbox-retry" onClick={() => void retry()}>
          {inboxCopy.retry}
        </button>
      </div>
    );
  if (!threads.length)
    return (
      <div className="ib-center" data-testid="inbox" data-status="ready">
        <p className="ib-title">{inboxCopy.empty}</p>
        <p className="ib-line">{inboxCopy.emptySub}</p>
      </div>
    );

  return (
    <ul className="ib-list" data-testid="inbox" data-status="ready">
      {threads.map(t => (
        <li key={t.conversationId}>
          <button type="button" className="ib-row ui-press" data-testid="inbox-row" data-unread={t.unread || undefined} aria-label={inboxCopy.open(t.other.username, t.unread)} onClick={() => openChat(t.other)}>
            <Avatar name={t.other.username} src={t.other.avatarUrl ? avatarSrc(t.other.avatarUrl) : undefined} size={48} decorative />
            <span className="ib-main">
              <span className="ib-top">
                <span className="ib-handle">@{t.other.username}</span>
                <span className="ib-time">{threadTime(t.lastAt)}</span>
              </span>
              <span className="ib-bottom">
                <span className="ib-preview">{t.lastText ? `${t.lastFromMe ? inboxCopy.you : ''}${t.lastText}` : inboxCopy.noMessage}</span>
                {t.unread > 0 && <span className="ib-badge" data-testid="inbox-unread">{t.unread > 9 ? '9+' : t.unread}</span>}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
