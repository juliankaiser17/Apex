import React from 'react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { hapticTap, hapticImpact } from '../../utils/haptics';
import { THEME } from '../../utils/designTokens';
import { isNewUiEnabled } from '../../ui/flags';
import { scrollTabToTop } from '../../features/nav/tabScroll';

type BarTab = 'home' | 'map' | 'social' | 'garage' | 'profile';

const ICONS: Record<string, React.ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" />,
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
  garage: (
    <>
      <rect x="5" y="3" width="11" height="15" rx="1.5" />
      <path d="M19 6.5v13a1.5 1.5 0 0 1-1.5 1.5H9" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
};

const LABELS: Record<BarTab, string> = { home: 'Home', map: 'Map', social: 'Feed', garage: 'Garage', profile: 'Profile' };

export const TabBar: React.FC = React.memo(() => {
  const activeTab = useApexStore(s => s.activeTab);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const activeHuntModal = useApexStore(s => s.activeHuntModal);

  if (activeHuntModal !== null) return null;

  // D54 (owner's navigation map): Home · Map · [Scan] · Garage · Profile. The feed lives in Home, so Home is lit for
  // 'social' too. The old UI keeps its bar (Feed instead of Profile).
  const newUi = isNewUiEnabled();
  const [a, b, c, d]: BarTab[] = newUi ? ['home', 'map', 'garage', 'profile'] : ['home', 'map', 'social', 'garage'];
  const litTab = newUi && activeTab === 'social' ? 'home' : activeTab;
  const side = (id: BarTab) => ({ id, label: LABELS[id], isCenter: false });
  const tabs = [side(a), side(b), { id: 'scan' as const, label: '', isCenter: true }, side(c), side(d)];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-30 select-none font-apex-ui pointer-events-none px-4"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)' }}
      aria-label="Main Navigation"
    >
      <div
        className="max-w-md mx-auto pointer-events-auto grid grid-cols-5 items-center px-3 py-1.5 rounded-full"
        style={{
          // D49: a plain bar, no shadow or glow
          background: THEME.card,
          border: `1px solid ${THEME.line}`,
        }}
      >
        {tabs.map((tab) => {
          const isActive = !tab.isCenter && litTab === tab.id;

          if (tab.isCenter) {
            return (
              <div key="scan" className="flex justify-center">
                <button
                  onClick={() => {
                    hapticImpact('medium');
                    sounds.playShutter();
                    setScannerOpen(true);
                  }}
                  aria-label="Scan a car"
                  className="relative -mt-6 w-[62px] h-[62px] rounded-full active:scale-[0.92] transition-transform duration-150 cursor-pointer shrink-0 flex items-center justify-center"
                  // D49: a solid round button, black on light / white on dark; no gradient or glow
                  style={{
                    backgroundColor: THEME.primary,
                    boxShadow: `0 0 0 5px ${THEME.card}`,
                  }}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: THEME.onPrimary }} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
                    <circle cx="12" cy="13" r="3.5" />
                  </svg>
                </button>
              </div>
            );
          }

          return (
            <button
              key={tab.id}
              onClick={() => {
                hapticTap();
                sounds.playTargetLock();
                // D54: the active tab tapped again scrolls it to the top
                if (isActive) scrollTabToTop(activeTab);
                else setActiveTab(tab.id as BarTab);
              }}
              aria-label={tab.label}
              aria-selected={isActive}
              className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] cursor-pointer"
              style={{ color: isActive ? THEME.text : THEME.muted }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ICONS[tab.id]}
              </svg>
              <span className="text-[11px]" style={{ fontWeight: isActive ? 600 : 500 }}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});

TabBar.displayName = 'TabBar';
