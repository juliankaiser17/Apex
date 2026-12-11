/**
 * Buttons for the tab bar variants (navVariant.ts, TEMPORARY until the owner's pick):
 * - ProfileAvatarButton: the 'header-avatar' variant's round avatar, top right of every screen. On Profile it shows
 *   the "you are here" ring.
 * - HeaderShortcut: the Map (or Feed) button in the Home header when Profile took that tab's place in the bar.
 * D49: black and white, no glow.
 */
import type React from 'react';
import { useApexStore } from '../../store/useApexStore';
import { Avatar, UiRoot } from '../../ui';
import { headerShortcut, showHeaderAvatar } from './navVariant';

const wrap = { background: 'transparent', display: 'inline-flex', alignItems: 'center' } as const;
const btn = { width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)' } as const;

export function ProfileAvatarButton({ size = 32 }: { size?: number }) {
  const user = useApexStore(s => s.user);
  const tab = useApexStore(s => s.activeTab);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  if (!showHeaderAvatar()) return null;
  const here = tab === 'profile';
  return (
    <UiRoot style={wrap}>
      <button
        type="button"
        className="ui-press"
        data-testid="nav-avatar"
        aria-label="Your profile"
        aria-current={here ? 'page' : undefined}
        onClick={() => setActiveTab('profile')}
        style={btn}
      >
        <span style={{ borderRadius: '50%', padding: 2, boxShadow: here ? '0 0 0 2px var(--text)' : '0 0 0 1px var(--hairline)', display: 'flex' }}>
          <Avatar name={user.displayName || user.username || '?'} src={user.avatarUrl} size={size} decorative />
        </span>
      </button>
    </UiRoot>
  );
}

const ICON: Record<'map' | 'social', React.ReactNode> = {
  map: (
    <>
      <path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  social: (
    <>
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="14" width="16" height="6" rx="1.5" />
    </>
  ),
};

export function HeaderShortcut() {
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const target = headerShortcut();
  if (!target) return null;
  return (
    <button
      type="button"
      className="ui-press"
      data-testid={`nav-shortcut-${target}`}
      aria-label={target === 'map' ? 'Map' : 'Feed'}
      onClick={() => setActiveTab(target)}
      style={btn}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICON[target]}
      </svg>
    </button>
  );
}
