import React from 'react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { hapticTap, hapticImpact } from '../../utils/haptics';
import { COLORS } from '../../utils/designTokens';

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
};

export const TabBar: React.FC = React.memo(() => {
  const activeTab = useApexStore(s => s.activeTab);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const activeHuntModal = useApexStore(s => s.activeHuntModal);

  if (activeHuntModal !== null) return null;

  const tabs = [
    { id: 'home' as const, label: 'Home' },
    { id: 'map' as const, label: 'Map' },
    { id: 'scan' as const, label: '', isCenter: true },
    { id: 'social' as const, label: 'Feed' },
    { id: 'garage' as const, label: 'Garage' },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-30 select-none font-apex-ui pointer-events-none"
      style={{
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)',
        paddingTop: 36,
        background: 'linear-gradient(180deg, transparent 0%, rgba(10,10,11,0.82) 45%, #0A0A0B 82%, #0A0A0B 100%)',
      }}
      aria-label="Main Navigation"
    >
      <div className="max-w-md mx-auto pointer-events-auto grid grid-cols-5 items-end px-5">
        {tabs.map((tab) => {
          const isActive = !tab.isCenter && activeTab === tab.id;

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
                  className="relative -mt-7 w-16 h-16 rounded-full active:scale-[0.92] transition-transform duration-150 cursor-pointer shrink-0 flex items-center justify-center"
                  style={{
                    backgroundColor: '#F5C542',
                    boxShadow: `0 0 0 5px #0A0A0B, 0 0 24px 4px rgba(245,197,66,0.55)`,
                  }}
                >
                  <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="#0A0A0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
                setActiveTab(tab.id as 'home' | 'map' | 'garage' | 'social');
              }}
              aria-label={tab.label}
              aria-selected={isActive}
              className="flex flex-col items-center justify-center gap-1.5 pb-1 min-h-[44px] cursor-pointer"
              style={{ color: isActive ? COLORS.text : COLORS.tabInactive }}
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ICONS[tab.id]}
              </svg>
              <span className="text-[9px] uppercase" style={{ letterSpacing: '0.1em', fontWeight: isActive ? 700 : 500 }}>
                {tab.label}
              </span>
              <span
                className="h-[2px] w-3 rounded-full"
                style={{ background: isActive ? '#F5C542' : 'transparent' }}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
});

TabBar.displayName = 'TabBar';
