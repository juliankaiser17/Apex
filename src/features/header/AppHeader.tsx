/**
 * Home header (navigation map, D54; street look, D67):
 * - left: the Apex logo and one parked car, which drives in once per app start;
 * - right: share a spot (+), search (spotters by @handle), notifications (bell, unread count), messages (unread dot).
 * The streak is in the Today strip, Settings is the gear on Profile. It scrolls away with the page; the feed tabs are
 * what stays on top. 44 px targets. Rendered inside Home's UiRoot, styled by features/home/street.css.
 */
import { useEffect } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { inboxCopy, refreshInboxUnread, useInboxUnread } from '../inbox/inboxData';
import { openInbox, openSearch } from '../social/socialLayers';
import { preloadComposer } from '../composer/composerLoader';
import { feedCopy } from '../feed/feedPages';
import streetCar from '../home/art/street-car.webp';
import { requestFeedUpload } from './feedUpload';

export const headerCopy = {
  notifications: (n: number) => (n > 0 ? `Notifications, ${n} unread` : 'Notifications'),
  search: 'Search spotters',
} as const;

const svg = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

function Logo() {
  return (
    <svg className="st-logo" width="44" height="44" viewBox="0 0 512 512" role="img" aria-label="Apex" data-testid="header-logo">
      <rect width="512" height="512" rx="115" fill="#111316" />
      <g transform="translate(256 256) scale(1.45) translate(-256 -256)">
        <path d="M256 138.9 L388.5 373.3 H329.8 L256 240.8 L182.2 373.3 H123.5 Z" fill="#eeeeec" />
        <path d="M223 353.3 Q239 287 256 287 Q273 287 289 353.3" fill="none" stroke="#ffd23f" strokeWidth="15.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function AppHeader({ arrive = false }: { arrive?: boolean }) {
  const unread = useApexStore(s => s.notifications.filter(n => !n.read).length);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const meId = useApexStore(s => s.user.id);
  const dms = useInboxUnread(s => s.unread);
  useEffect(() => {
    void refreshInboxUnread(meId).catch(() => {});
  }, [meId]);

  return (
    <header className="st-header" data-testid="app-header">
      <div className="st-park" aria-hidden="true">
        <div className={arrive ? 'st-car is-arriving' : 'st-car'} data-testid="street-car">
          <span className="st-beam" />
          <img src={streetCar} alt="" draggable={false} />
          <span className="st-lamp" />
          <span className="st-lamp" />
        </div>
      </div>
      <Logo />
      <div className="st-header-actions">
        <button type="button" className="st-icon ui-press" data-testid="feed-share-spot" aria-label={feedCopy.shareLabel} onClick={requestFeedUpload} onPointerDown={preloadComposer}>
          <svg {...svg}>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button type="button" className="st-icon ui-press" data-testid="header-search" aria-label={headerCopy.search} onClick={openSearch}>
          <svg {...svg}>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
        </button>
        <button type="button" className="st-icon ui-press" data-testid="header-bell" aria-label={headerCopy.notifications(unread)} onClick={() => setNotificationModalOpen(true)}>
          <svg {...svg}>
            <path d="M6 16v-5a6 6 0 1112 0v5l1.5 2h-15L6 16zM10 21h4" />
          </svg>
          {unread > 0 && (
            <i className="st-badge" aria-hidden="true">
              {unread > 9 ? '9+' : unread}
            </i>
          )}
        </button>
        <button type="button" className="st-icon ui-press" data-testid="header-inbox" aria-label={inboxCopy.unreadLabel(dms)} onClick={openInbox}>
          <svg {...svg}>
            <path d="M21 3L10.5 13.5M21 3l-6.5 18-4-7.5-7.5-4L21 3z" />
          </svg>
          {dms > 0 && <i className="st-dot" aria-hidden="true" data-testid="header-inbox-dot" />}
        </button>
      </div>
    </header>
  );
}
