/**
 * Shared app header for the new UI (fix brief F04). Ported from source_dc/Main.dc.html (Home) and
 * source_dc/Feed.dc.html (Feed):
 * - Home: `APEX` lockup + city tag (left, cross-fades into the pinned hero name with an up chevron), streak pill,
 *   bell with count badge, 20 px stroke gear (right). Gradient bar `rgba(10,11,13,a) 68% → transparent`, padding
 *   48 / 12 / 0 / 24, 44 px targets.
 * - Feed: "Feed" (Barlow Condensed 30 px) + accent **Upload** action. No profile icon (F04; DECISIONS D3).
 * Shown only when NEW_UI is on; with it off, HomeHeader / HeaderBar render unchanged.
 */
import { useEffect, useState, type RefObject } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { UiRoot } from '../../ui';
import { requestFeedUpload } from './feedUpload';
import { preloadComposer } from '../composer/composerLoader';
import { HeaderShortcut, ProfileAvatarButton } from '../nav/NavShortcuts';

const iconBtn = { width: 44, height: 44, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)' } as const;

export const headerCopy = {
  streak: (d: number) => `Daily streak, ${d} ${d === 1 ? 'day' : 'days'}`,
  notifications: (n: number) => (n > 0 ? `Notifications, ${n} unread` : 'Notifications'),
  settings: 'Settings',
  localArea: 'Local area',
  backToTop: (name: string) => `Back to top: ${name}`,
  feed: 'Feed',
  upload: 'Upload',
  uploadLabel: 'Upload a photo or video',
} as const;

function FlameIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ filter: 'drop-shadow(0 0 6px rgba(245,197,66,.8))' }}>
      <path d="M12 3c.5 3-2.5 4.6-2.5 8a2.5 2.5 0 005 0c0-1.2-.5-2-1-2.8 2.2.8 4.5 3 4.5 6.3A6 6 0 016 14.5C6 9 11 8 12 3z" fill="var(--streak)" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 16v-5a6 6 0 1112 0v5l1.5 2h-15L6 16z" />
      <path d="M10 21a2 2 0 004 0" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
    </svg>
  );
}

/** Streak pill, bell and gear: the same store actions as the old HomeHeader / HeaderBar. */
export function HeaderActions() {
  const streak = useApexStore(s => s.user.streakDays) || 1;
  const unread = useApexStore(s => s.notifications.filter(n => !n.read).length);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <HeaderShortcut />
      <button type="button" className="ui-press" aria-label={headerCopy.streak(streak)} onClick={() => setStreakModalOpen(true)} style={{ ...iconBtn, width: 'auto', padding: '0 6px' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, height: 32, padding: '0 11px', borderRadius: 16, background: 'var(--streak-pill-bg)', border: '1px solid var(--streak-pill-border)', fontSize: 12, fontWeight: 600, color: 'var(--streak-pill-text)' }}>
          <FlameIcon />
          {streak}d
        </span>
      </button>
      <button type="button" className="ui-press" aria-label={headerCopy.notifications(unread)} onClick={() => setNotificationModalOpen(true)} style={iconBtn}>
        <BellIcon />
        {unread > 0 && (
          <i aria-hidden="true" style={{ position: 'absolute', top: 8, right: 7, minWidth: 14, height: 14, padding: '0 3px', boxSizing: 'border-box', borderRadius: 7, background: 'var(--accent)', color: 'var(--on-accent)', font: '700 9px/14px var(--font-body)', textAlign: 'center', fontStyle: 'normal' }}>
            {unread > 9 ? '9+' : unread}
          </i>
        )}
      </button>
      <button type="button" className="ui-press" aria-label={headerCopy.settings} data-testid="header-gear" onClick={() => setSettingsModalOpen(true)} style={iconBtn}>
        <GearIcon />
      </button>
      <ProfileAvatarButton />
    </div>
  );
}

/** 0 at the top of the page → 1 after 60 px of scroll: the mockup's `barBg`. */
function useBarAlpha() {
  const [alpha, setAlpha] = useState(0);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setAlpha(Math.min(1, Math.max(0, window.scrollY / 60))));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return alpha;
}

export interface AppHeaderProps {
  /** Element whose visibility decides when the lockup cross-fades into the pinned title (same as HomeHeader). */
  pinTriggerRef?: RefObject<HTMLElement | null>;
  pinnedTitle?: string | null;
  onPinnedTitleClick?: () => void;
}

/** Home header (and every tab that had the old generic header with streak / bell). */
export function AppHeader({ pinTriggerRef, pinnedTitle, onPinnedTitleClick }: AppHeaderProps) {
  const city = useApexStore(s => s.user.city);
  const alpha = useBarAlpha();
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const target = pinTriggerRef?.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting), { rootMargin: '-56px 0px 0px 0px', threshold: 0 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [pinTriggerRef]);
  const showName = pinned && !!pinnedTitle;
  const fade = 'opacity 200ms var(--ease-out)';

  return (
    <UiRoot style={{ position: 'sticky', top: 0, zIndex: 30 }}>
      <header
        data-testid="app-header"
        // D49: solid theme background (from UiRoot), no dark gradient; a hairline appears once the page scrolls
        style={{ boxSizing: 'border-box', padding: '48px 12px 8px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', background: 'var(--bg)', borderBottom: `1px solid ${alpha > 0.5 ? 'var(--hairline)' : 'transparent'}`, transition: 'border-color 200ms' }}
      >
        <div style={{ position: 'relative', height: 44, flex: 1, minWidth: 0, maxWidth: 200 }}>
          <div aria-hidden={showName} style={{ position: 'absolute', left: 0, top: 0, height: 44, display: 'flex', alignItems: 'center', gap: 10, opacity: showName ? 0 : 1, transition: fade }}>
            <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '.42em' }}>APEX</span>
            <span style={{ fontSize: 9, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--text-muted)', borderLeft: '1px solid rgba(238,238,236,.2)', paddingLeft: 10, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {city || headerCopy.localArea}
            </span>
          </div>
          {pinnedTitle && (
            <button
              type="button"
              onClick={onPinnedTitleClick}
              tabIndex={showName ? 0 : -1}
              aria-hidden={!showName}
              aria-label={headerCopy.backToTop(pinnedTitle)}
              style={{ position: 'absolute', left: 0, top: 0, height: 44, maxWidth: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: 0, background: 'none', border: 0, color: 'var(--text)', cursor: 'pointer', opacity: showName ? 1 : 0, pointerEvents: showName ? 'auto' : 'none', transition: fade }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" style={{ flex: 'none' }}>
                <path d="M3 10l5-5 5 5" />
              </svg>
              <span className="ui-display" style={{ fontSize: 21, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pinnedTitle}</span>
            </button>
          )}
        </div>
        <HeaderActions />
      </header>
    </UiRoot>
  );
}

/** Feed header: title + Upload (opens Feed's existing create sheet). No profile icon (F04). */
export function FeedHeader() {
  return (
    <UiRoot style={{ position: 'sticky', top: 0, zIndex: 30 }}>
      <header data-testid="feed-header" style={{ boxSizing: 'border-box', padding: '50px 12px 8px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', background: 'var(--header-fade)' }}>
        <h1 className="ui-display" style={{ margin: 0, fontSize: 30, lineHeight: '44px' }}>{headerCopy.feed}</h1>
        <button
          type="button"
          className="ui-press"
          aria-label={headerCopy.uploadLabel}
          onClick={requestFeedUpload}
          onPointerDown={preloadComposer}
          style={{ height: 44, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', background: 'none', border: 0, color: 'var(--accent)', cursor: 'pointer', font: '600 11px var(--font-body)', letterSpacing: '.12em', textTransform: 'uppercase' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {headerCopy.upload}
        </button>
        <ProfileAvatarButton />
      </header>
    </UiRoot>
  );
}
