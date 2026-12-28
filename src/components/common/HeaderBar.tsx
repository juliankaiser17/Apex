import React, { useMemo } from 'react';
import { Flame, User, Bell, Search, SlidersHorizontal } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { hapticTap } from '../../utils/haptics';
import { THEME } from '../../utils/designTokens';
import apexLogo from '../../assets/apex-logo.png';
import { isNewUiEnabled } from '../../ui/flags';
import { openGarageSheet } from '../../features/garage/garagePrefs';

export const HeaderBar: React.FC = React.memo(() => {
  const userStreakDays = useApexStore(s => s.user.streakDays);
  const notifications = useApexStore(s => s.notifications);
  const activeTab = useApexStore(s => s.activeTab);
  const garageSearchOpen = useApexStore(s => s.garageSearchOpen);
  const garageViewMode = useApexStore(s => s.garageViewMode);

  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const setGarageSearchOpen = useApexStore(s => s.setGarageSearchOpen);
  const setGarageViewMode = useApexStore(s => s.setGarageViewMode);

  const unreadNotifs = useMemo(() => notifications.filter(n => !n.read).length, [notifications]);

  // Map has no header — it's full-bleed, with its own floating search bar.
  // Home renders its own bespoke header (HomeHeader) with location + scroll pinning.
  if (activeTab === 'map' || activeTab === 'home') return null;

  return (
    // D68: over the Garage the bar wears the street skin (ui/street.css)
    <header className={`sticky top-0 z-30 w-full pt-safe select-none font-apex-ui ${activeTab === 'garage' ? 'street' : ''}`} style={{ background: THEME.bg }}>
      <div className="px-5 pt-3 pb-2.5 flex items-center justify-between">
        {/* Left: logo + APEX wordmark */}
        <div
          onClick={() => {
            hapticTap();
            sounds.playTargetLock();
            setActiveTab('home');
          }}
          className="cursor-pointer flex items-center gap-2.5"
        >
          <img src={apexLogo} alt="APEX" className="w-[30px] h-[30px] rounded-lg object-cover" />
          <span className="font-apex-heading text-[18px]" style={{ letterSpacing: '0.06em', color: THEME.text }}>
            APEX
          </span>
        </div>

        {/* Right: per-screen controls */}
        <div className="flex items-center gap-2">
          {activeTab === 'garage' ? (
            <>
              <button
                onClick={() => { hapticTap(); sounds.playTargetLock(); setGarageSearchOpen(!garageSearchOpen); }}
                aria-label="Search garage"
                aria-pressed={garageSearchOpen}
                className="w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                style={{ border: `1px solid ${THEME.line}`, background: THEME.surface, color: garageSearchOpen ? THEME.text : THEME.muted }}
              >
                <Search className="w-[18px] h-[18px]" strokeWidth={1.8} />
              </button>
              <button
                // D54: the new UI opens the sort / view / restore-bin sheet; the old UI flips grid and list
                onClick={() => { hapticTap(); sounds.playTargetLock(); if (isNewUiEnabled()) openGarageSheet(); else setGarageViewMode(garageViewMode === 'grid' ? 'list' : 'grid'); }}
                data-testid="garage-sliders"
                aria-label="Sort and filter"
                className="w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                style={{ border: `1px solid ${THEME.line}`, background: THEME.surface, color: THEME.text }}
              >
                <SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={1.8} />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  setStreakModalOpen(true);
                }}
                aria-label={`${userStreakDays || 1} day streak`}
                className="h-11 px-3.5 rounded-full flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
                style={{ border: `1px solid ${THEME.line}`, background: THEME.surface }}
              >
                <Flame className="w-4 h-4" style={{ color: '#F2A33A' }} fill="#F2A33A" fillOpacity={0.15} />
                <span className="font-apex-mono text-[14px]" style={{ color: THEME.text }}>{userStreakDays || 1}</span>
              </button>

              <button
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  setNotificationModalOpen(true);
                }}
                aria-label={unreadNotifs > 0 ? `Notifications, ${unreadNotifs} new` : 'Notifications'}
                className="relative w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                style={{ border: `1px solid ${THEME.line}`, background: THEME.surface }}
              >
                <Bell className="w-[18px] h-[18px]" style={{ color: THEME.text }} strokeWidth={1.8} />
                {unreadNotifs > 0 && (
                  <span
                    className="absolute rounded-full"
                    style={{ top: 10, right: 11, width: 8, height: 8, background: '#6FA8FF', boxShadow: `0 0 0 2px ${THEME.surface}` }}
                  />
                )}
              </button>

              <button
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  setSettingsModalOpen(true);
                }}
                aria-label="Your profile"
                className="w-11 h-11 rounded-full p-[1.5px] active:scale-95 transition-transform cursor-pointer"
                style={{ background: THEME.line }}
              >
                <span className="w-full h-full rounded-full flex items-center justify-center" style={{ background: THEME.surface }}>
                  <User className="w-[18px] h-[18px]" style={{ color: THEME.text }} strokeWidth={1.8} />
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
});

HeaderBar.displayName = 'HeaderBar';
