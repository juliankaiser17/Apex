import React, { useEffect, useState } from 'react';
import { Flame, Bell, Settings } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { hapticTap } from '../../utils/haptics';
import { COLORS } from '../../utils/designTokens';

interface HomeHeaderProps {
  /** Ref to the element whose visibility decides when we cross-fade into the pinned title. */
  pinTriggerRef: React.RefObject<HTMLElement | null>;
  /** The hero card's vehicle name, shown pinned once the hero card scrolls out of view. */
  pinnedTitle: string | null;
  /** Scrolls the page back to the top (used by the pinned title button). */
  onPinnedTitleClick: () => void;
}

/**
 * Home-only sticky header: APEX wordmark + coarse location on the left (cross-fades into a
 * pinned hero-card name once the hero card scrolls out of view), streak / notifications /
 * settings controls on the right. Mirrors the generic HeaderBar's actions so behavior stays
 * identical — HeaderBar itself is hidden on the Home tab in favor of this component.
 */
export const HomeHeader: React.FC<HomeHeaderProps> = ({ pinTriggerRef, pinnedTitle, onPinnedTitleClick }) => {
  const userStreakDays = useApexStore(s => s.user.streakDays);
  const userCity = useApexStore(s => s.user.city);
  const notifications = useApexStore(s => s.notifications);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);

  const [isPinned, setIsPinned] = useState(false);
  const unreadNotifs = notifications.filter(n => !n.read).length;

  useEffect(() => {
    const target = pinTriggerRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsPinned(!entry.isIntersecting),
      { rootMargin: '-56px 0px 0px 0px', threshold: 0 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [pinTriggerRef]);

  return (
    <header className="sticky top-0 z-30 w-full pt-safe select-none font-apex-ui" style={{ background: COLORS.background }}>
      <div className="px-5 pt-3 pb-2.5 flex items-center justify-between gap-3">
        {/* Left: brand + location, cross-fades into the pinned hero vehicle name */}
        <div className="relative flex-1 min-w-0 h-6">
          <div
            className="absolute inset-0 flex items-center gap-2 transition-opacity duration-200"
            style={{ opacity: isPinned ? 0 : 1, pointerEvents: isPinned ? 'none' : 'auto' }}
          >
            <span className="font-apex-heading text-[13px] shrink-0" style={{ letterSpacing: '0.32em', color: COLORS.text }}>
              APEX
            </span>
            <span className="w-px h-3 shrink-0" style={{ background: COLORS.borderStrong }} />
            <span className="text-[11px] uppercase truncate" style={{ letterSpacing: '0.14em', color: COLORS.textMuted }}>
              {userCity || 'Local area'}
            </span>
          </div>
          <button
            onClick={() => { hapticTap(); sounds.playTargetLock(); onPinnedTitleClick(); }}
            disabled={!isPinned}
            className="absolute inset-0 flex items-center gap-1.5 text-left transition-opacity duration-200 cursor-pointer"
            style={{ opacity: isPinned ? 1 : 0, pointerEvents: isPinned ? 'auto' : 'none' }}
            aria-hidden={!isPinned}
          >
            <span className="font-apex-heading text-[14px] truncate" style={{ color: COLORS.text }}>
              {pinnedTitle || 'APEX'}
            </span>
          </button>
        </div>

        {/* Right: streak, notifications, settings — same actions as the global HeaderBar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => { hapticTap(); sounds.playTargetLock(); setStreakModalOpen(true); }}
            aria-label={`${userStreakDays || 1} day streak`}
            className="h-11 px-3.5 rounded-full flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
            style={{ border: `1px solid rgba(245,197,66,0.4)`, background: 'rgba(245,197,66,0.1)' }}
          >
            <Flame className="w-4 h-4" style={{ color: '#F5C542' }} fill="#F5C542" fillOpacity={0.25} />
            <span className="font-apex-mono text-[14px] font-bold" style={{ color: COLORS.text }}>{userStreakDays || 1}d</span>
          </button>

          <button
            onClick={() => { hapticTap(); sounds.playTargetLock(); setNotificationModalOpen(true); }}
            aria-label={unreadNotifs > 0 ? `Notifications, ${unreadNotifs} new` : 'Notifications'}
            className="relative w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            style={{ border: `1px solid ${COLORS.border}`, background: COLORS.surface }}
          >
            <Bell className="w-[18px] h-[18px]" style={{ color: COLORS.text }} strokeWidth={1.8} />
            {unreadNotifs > 0 && (
              <span
                className="absolute flex items-center justify-center rounded-full font-apex-mono"
                style={{
                  top: 4,
                  right: 4,
                  minWidth: 15,
                  height: 15,
                  padding: '0 3px',
                  fontSize: 9,
                  fontWeight: 700,
                  color: '#000',
                  background: '#F5C542',
                  boxShadow: `0 0 0 2px ${COLORS.surface}`,
                }}
              >
                {unreadNotifs > 9 ? '9+' : unreadNotifs}
              </span>
            )}
          </button>

          <button
            onClick={() => { hapticTap(); sounds.playTargetLock(); setSettingsModalOpen(true); }}
            aria-label="Settings"
            className="w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            style={{ border: `1px solid ${COLORS.border}`, background: COLORS.surface }}
          >
            <Settings className="w-[18px] h-[18px]" style={{ color: COLORS.text }} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </header>
  );
};
