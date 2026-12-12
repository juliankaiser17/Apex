/**
 * Home header for the new UI (navigation map, D54; replaces F04's Home / Feed headers):
 * - left: the APEX lockup;
 * - right: search (spotters by @handle), notifications (bell, unread count), messages (paper-plane, unread dot).
 * The streak, gear, city and profile shortcuts left the header: streak is in the Today strip, Settings is the gear on
 * Profile. Sticky, the theme background, a hairline once the page scrolls (D49). 44 px targets.
 * Shown only when NEW_UI is on; with it off, HomeHeader renders unchanged.
 */
import { useEffect, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { UiRoot } from '../../ui';
import { inboxCopy, refreshInboxUnread, useInboxUnread } from '../inbox/inboxData';
import { openInbox, openSearch } from '../social/socialLayers';

const iconBtn = { width: 44, height: 44, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)' } as const;

export const headerCopy = {
  notifications: (n: number) => (n > 0 ? `Notifications, ${n} unread` : 'Notifications'),
  search: 'Search spotters',
} as const;

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M6 16v-5a6 6 0 1112 0v5l1.5 2h-15L6 16z" />
      <path d="M10 21a2 2 0 004 0" />
    </svg>
  );
}

function PlaneIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M21 3L10.5 13.5" />
      <path d="M21 3l-6.5 18-4-7.5-7.5-4L21 3z" />
    </svg>
  );
}

/** 0 at the top of the page → 1 after 60 px of scroll. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return scrolled;
}

export function AppHeader() {
  const unread = useApexStore(s => s.notifications.filter(n => !n.read).length);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const meId = useApexStore(s => s.user.id);
  const dms = useInboxUnread(s => s.unread);
  const scrolled = useScrolled();
  useEffect(() => {
    void refreshInboxUnread(meId).catch(() => {});
  }, [meId]);

  return (
    <UiRoot style={{ position: 'sticky', top: 0, zIndex: 30 }}>
      <header
        data-testid="app-header"
        style={{ boxSizing: 'border-box', padding: '48px 8px 6px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg)', borderBottom: `1px solid ${scrolled ? 'var(--hairline)' : 'transparent'}`, transition: 'border-color 200ms' }}
      >
        <span data-testid="header-logo" style={{ fontSize: 14, fontWeight: 700, letterSpacing: '.42em' }}>APEX</span>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button type="button" className="ui-press" data-testid="header-search" aria-label={headerCopy.search} onClick={openSearch} style={iconBtn}>
            <SearchIcon />
          </button>
          <button type="button" className="ui-press" data-testid="header-bell" aria-label={headerCopy.notifications(unread)} onClick={() => setNotificationModalOpen(true)} style={iconBtn}>
            <BellIcon />
            {unread > 0 && (
              <i aria-hidden="true" style={{ position: 'absolute', top: 8, right: 7, minWidth: 14, height: 14, padding: '0 3px', boxSizing: 'border-box', borderRadius: 7, background: 'var(--accent)', color: 'var(--on-accent)', font: '700 9px/14px var(--font-body)', textAlign: 'center', fontStyle: 'normal' }}>
                {unread > 9 ? '9+' : unread}
              </i>
            )}
          </button>
          <button type="button" className="ui-press" data-testid="header-inbox" aria-label={inboxCopy.unreadLabel(dms)} onClick={openInbox} style={iconBtn}>
            <PlaneIcon />
            {dms > 0 && <i aria-hidden="true" data-testid="header-inbox-dot" style={{ position: 'absolute', top: 11, right: 10, width: 8, height: 8, borderRadius: 4, background: 'var(--highlight)', boxShadow: '0 0 0 2px var(--bg)' }} />}
          </button>
        </div>
      </header>
    </UiRoot>
  );
}
