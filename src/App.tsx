import React, { useEffect, useState } from 'react';
import apexLogo from './assets/apex-logo.png';
import { supabase, getAuthoritativeUser, isValidUuid } from './lib/supabase';
import { useApexStore } from './store/useApexStore';
import { HeaderBar } from './components/common/HeaderBar';
import { TabBar } from './components/common/TabBar';
import { AmbientBackground } from './components/common/AmbientBackground';
import { HomeScreen } from './components/home/HomeScreen';
import { MapScreen } from './components/map/MapScreen';
import { GarageScreen } from './components/garage/GarageScreen';
import { SocialScreen } from './components/social/SocialScreen';
import { ScannerModal } from './components/scanner/ScannerModal';
import { OnboardingModal } from './components/onboarding/OnboardingModal';
import { ActiveHuntNotification } from './components/hunts/ActiveHuntNotification';
import { EnthusiastModal } from './components/premium/EnthusiastModal';
import { CoinShopModal } from './components/premium/CoinShopModal';
import { SkinShopModal } from './components/premium/SkinShopModal';
import { HuntScreen } from './components/hunts/HuntScreen';
import { Card3DDetail } from './components/garage/Card3DDetail';
import { ProfileSettingsModal } from './components/profile/ProfileSettingsModal';
import { isNewUiEnabled, isMonetizationEnabled } from './ui/flags';
import { LazyNewHeaderBar } from './features/header/lazy';
import './features/settings/motionTipState'; // D67: sees onboarding finish, for the one-time animations tip
// New UI (docs/ui-migration item 1): loaded only when NEW_UI is on
const NewSettingsScreen = React.lazy(() => import('./features/settings/SettingsScreen'));
// Item 2 (F03): mounted (closed) at startup when NEW_UI is on, so the chunk is loaded before the first bell tap
const NewNotificationsDrawer = React.lazy(() => import('./features/notifications/NotificationsDrawer'));

function NewNotificationsDrawerHost() {
  const open = useApexStore(s => s.notificationModalOpen);
  const setOpen = useApexStore(s => s.setNotificationModalOpen);
  return (
    <React.Suspense fallback={null}>
      <NewNotificationsDrawer open={open} onClose={() => setOpen(false)} />
    </React.Suspense>
  );
}
// Item 3 (F05): mounted (closed) at startup when NEW_UI is on, so the chunk is loaded before the first tap on the streak pill
const NewStreakSheet = React.lazy(() => import('./features/streak/StreakSheet'));

function NewStreakSheetHost() {
  const open = useApexStore(s => s.streakModalOpen);
  const setOpen = useApexStore(s => s.setStreakModalOpen);
  return (
    <React.Suspense fallback={null}>
      <NewStreakSheet open={open} onClose={() => setOpen(false)} />
    </React.Suspense>
  );
}
// Item 4 (F10): the `profile` tab's screen when NEW_UI is on
const NewProfileScreen = React.lazy(() => import('./features/profile/ProfileScreen'));
// D10 (a): the Settings "Profile appearance" row opens this (mounted closed when NEW_UI is on)
const NewProfileAppearanceHost = React.lazy(() => import('./features/profile/ProfileAppearanceHost'));
// D54: another user's profile, chat, the leaderboard and Friends open as layers from anywhere
const SocialLayerHost = React.lazy(() => import('./features/social/SocialLayerHost'));
// D55: "Your free trial has started" after the trial offer / out-of-scans plans bought something
const ProWelcomeHost = React.lazy(() => import('./features/pro/ProWelcome'));
import { LevelUpModal } from './components/common/LevelUpModal';
import { DailyStreakModal } from './components/common/DailyStreakModal';
import { NotificationCenterModal } from './components/common/NotificationCenterModal';
import { ModuleErrorBoundary } from './components/common/ModuleErrorBoundary';

import { requestRealLocationPermission } from './utils/geolocation';
import { applyAppTheme } from './utils/theme';

import { logAuthTransition } from './utils/authLogger';
import { startLocationSharingSync } from './features/privacy/locationSharing';
import { startOwnSpotsSync } from './features/privacy/ownSpots';
import { startCardSourceSync } from './features/cards/cardSource';
import { startCardSpecsSync } from './features/cards/cardSpecs';
import { startProSync } from './features/pro/proStatus';
import { startScanQuotaSync } from './features/scans/scanQuotaClient';
import { startRankSync } from './features/rank/rankClient';
import RankMoment from './features/rank/RankMoment';
import { startReferralSync } from './features/pro/referral';
import { startDiscoveryAttributionSync } from './features/onboarding/discoveryAttribution';
import { startBackNavigation } from './features/nav/backNavigation';
import { startLikesSync } from './features/feed/likes';
import { startFeedSync } from './features/feed/feedSync';
import { startTabScroll } from './features/nav/tabScroll';
import { startModerationSync } from './features/moderation/moderationData';
import ProPaywallHost from './features/pro/ProPaywallHost';
import TrialOfferHost from './features/pro/TrialOfferHost';
import OutOfScansHost from './features/scans/OutOfScansHost';
import RestrictionNotice from './features/moderation/RestrictionNotice';
import TermsGateHost from './features/legal/termsGate';
import { huntsEnabled } from './features/hunts/huntsFlag';
import { startGoogleAvatarImport } from './features/profile/importGoogleAvatar';
import { markAuth } from './features/auth/authTimeline';
import EmailLinkNotice, { emailLinkOutcome, type EmailLinkOutcome } from './features/auth/EmailLinkNotice';

// The "AUTH: …" debug badge exists only in dev builds: release builds do not contain its code at all (it also
// returns null outside dev). Owner request 2026-11-20.
const AuthDiagnosticPanel = import.meta.env.DEV
  ? React.lazy(() => import('./components/admin/AuthDiagnosticPanel').then(m => ({ default: m.AuthDiagnosticPanel })))
  : null;

const StoreScreenshotFixtures = import.meta.env.DEV
  ? React.lazy(() => import('./components/dev/StoreScreenshotFixtures').then(m => ({ default: m.StoreScreenshotFixtures }))) 
  : null;

export const App: React.FC = () => {
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [emailLink, setEmailLink] = useState<EmailLinkOutcome | null>(null);
  useEffect(() => {
    // A2 / B-8: the location-sharing setting and your own spots' positions, read from the server on start and on
    // every sign-in (src/features/privacy). Both are safe to call twice (StrictMode).
    startLocationSharingSync();
    startOwnSpotsSync();
    // Window 10 (D64): a card outside the catalogue keeps its "AI guess" / "CarNET" card back after a restart (the
    // server saves the source with the card; the store drops it on reload)
    startCardSourceSync();
    // Haiku scanner: estimated specs back on the cards after a restart
    startCardSpecsSync();
    // Part C (D28, D31): Apex Pro from the server's own entitlement row; RevenueCat logIn / logOut with the account;
    // the store's isPremium follows it (this also clears a premium flag the old mock purchase saved, review fix 4).
    // Kept active even when monetisation UI is hidden so existing subscribers retain their entitlements.
    startProSync();
    // Scans left (2026-12-11): the server's own count (get_my_scan_quota), shown on Home, the scanner and the
    // out-of-scans screen. Read only: consume_scan_quota enforces.
    startScanQuotaSync();
    // Ranks (D53): sync_my_rank_points() pays missing spot keys on the server; launch, resume, account change and
    // after each scan. The app never sends points.
    startRankSync();
    // Onboarding acquisition attribution: syncs guest / offline selections once authenticated and cleans interrupted checkpoints on sign-out.
    startDiscoveryAttributionSync();
    // 1.1.1 item 4 (OQ-27): a Google account without a photo gets its Google photo copied once, after onboarding.
    startGoogleAvatarImport();
    // Part C (D29): Play install referrer read once; attached to the account at sign-in (server decides).
    if (isMonetizationEnabled()) startReferralSync();
    // D37: Android back steps back through tabs and asks for a second press on Home before leaving the app.
    startBackNavigation();
    // D41: your likes, read back from the server after every feed load
    startLikesSync();
    // D43: an empty Feed loads when the tab opens or the account changes (not only at the end of sign-in)
    startFeedSync();
    // D54: each tab keeps its scroll position
    if (isNewUiEnabled()) startTabScroll();
    // legal sprint A2: your blocks come from the server (and phone-only blocks are sent up once)
    startModerationSync();
  }, []);
  useEffect(() => {
    document.title = 'APEX — Every Street Is a Track';
    logAuthTransition('AUTH_INIT_START');

    // ─── PHASE 6: APP STARTUP & DETERMINISTIC SESSION RESOLUTION ───
    useApexStore.getState().setAuthStatus('AUTH_LOADING', null);

    const hasAuthCallback = typeof window !== 'undefined' && (
      window.location.hash.includes('access_token=') || 
      window.location.hash.includes('refresh_token=') ||
      window.location.search.includes('code=')
    );
    // Read now: the address is cleaned below, and StrictMode runs this effect twice
    const linkOutcome = emailLinkOutcome(window.location.search, window.location.hash);

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user && isValidUuid(session.user.id)) {
        // Authoritatively verify with Supabase server in background
        const authUser = (await getAuthoritativeUser()) || session.user;
        const provider = authUser.app_metadata?.provider || (authUser.email?.includes('gmail') ? 'google' : 'email');
        
        await useApexStore.getState().initializeSession(
          authUser.id, 
          authUser.email, 
          provider, 
          authUser.user_metadata
        );

        // Acquire accurate real location
        requestRealLocationPermission().then((res) => {
          if (res.latitude !== 0 && res.longitude !== 0) {
            useApexStore.getState().updateUserProfile({
              city: res.city || useApexStore.getState().user.city,
              country: res.country || useApexStore.getState().user.country,
              latitude: res.latitude,
              longitude: res.longitude
            });
          }
        }).catch(() => {});

        if (typeof window !== 'undefined' && window.location.hash && window.location.hash.includes('access_token=')) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        setIsAuthReady(true);
      } else if (hasAuthCallback) {
        // getSession() resolves only after Supabase has tried the link, so no session here means the sign-in cannot
        // finish in this browser (e.g. the account was made in the app). Say so instead of loading for good; a
        // SIGNED_IN that still arrives closes the notice.
        logAuthTransition('OAUTH_CALLBACK_PENDING');
        setEmailLink(linkOutcome);
        window.history.replaceState(null, '', window.location.pathname);
        useApexStore.getState().setAuthStatus('GUEST', null);
        setIsAuthReady(true);
      } else {
        // No valid Supabase session: set clean GUEST state. Never manufacture fake authenticated state!
        useApexStore.getState().setAuthStatus('GUEST', null);
        logAuthTransition('GUEST_SESSION_STARTED');

        // Acquire real location for guest session
        requestRealLocationPermission().then((res) => {
          if (res.latitude !== 0 && res.longitude !== 0) {
            useApexStore.getState().updateUserProfile({
              city: res.city || useApexStore.getState().user.city,
              country: res.country || useApexStore.getState().user.country,
              latitude: res.latitude,
              longitude: res.longitude
            });
          }
        }).catch(() => {});
        setIsAuthReady(true);
      }
    }).catch((err) => {
      logAuthTransition('AUTH_ERROR', null, null, { error: err });
      useApexStore.getState().setAuthStatus('GUEST', null);
      setIsAuthReady(true);
    });

    // ─── PHASE 7: SINGLE APPLICATION-LEVEL AUTH LISTENER ───
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      logAuthTransition(event as any, session?.user?.id, session?.user?.email);
      markAuth(`App listener: ${event}`);

      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        if (session?.user && isValidUuid(session.user.id)) {
          const provider = session.user.app_metadata?.provider || (session.user.email?.includes('gmail') ? 'google' : 'email');
          markAuth('App listener: initializeSession start');
          await useApexStore.getState().initializeSession(
            session.user.id,
            session.user.email,
            provider,
            session.user.user_metadata
          );
          markAuth('App listener: initializeSession done');
          setEmailLink(null);
          if (typeof window !== 'undefined' && window.location.hash && window.location.hash.includes('access_token=')) {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }
        setIsAuthReady(true);
      } else if (event === 'TOKEN_REFRESHED') {
        // Token refreshed: maintain active authenticated state without flickering
        if (session?.user && isValidUuid(session.user.id)) {
          const currentStatus = useApexStore.getState().authStatus;
          if (currentStatus !== 'AUTHENTICATED') {
            useApexStore.getState().setAuthStatus('AUTHENTICATED', { 
              id: session.user.id, 
              email: session.user.email || '' 
            });
          }
        }
        setIsAuthReady(true);
      } else if (event === 'SIGNED_OUT') {
        useApexStore.getState().setAuthStatus('GUEST', null);
        setIsAuthReady(true);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // ─── PHASE 1: FINE-GRAINED ATOMIC STORE SELECTORS ───
  // Completely shields App root, active screens, and feed from XP/coin/profile mutations
  const activeTab = useApexStore(s => s.activeTab);
  const onboardingCompleted = useApexStore(s => s.onboardingCompleted);
  const activeHuntModal = useApexStore(s => s.activeHuntModal);
  const closeHuntModal = useApexStore(s => s.closeHuntModal);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const scannerOpen = useApexStore(s => s.scannerOpen);
  const selectedCardForDetail = useApexStore(s => s.selectedCardForDetail);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const settingsModalOpen = useApexStore(s => s.settingsModalOpen);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);

  // Primitive selectors for daily streak popup (zero rerender on XP changes)
  const userId = useApexStore(s => s.user.id);
  const userUsername = useApexStore(s => s.user.username);
  const userStreakDays = useApexStore(s => s.user.streakDays);
  const userStreakLastAt = useApexStore(s => s.user.streakLastAt);
  const cardThemeColor = useApexStore(s => s.user.cardThemeColor);

  // ─── DYNAMIC APP THEME ENGINE ───
  useEffect(() => {
    applyAppTheme(cardThemeColor || '#E8B84B');
  }, [cardThemeColor]);

  // ─── DAILY STREAK AUTO POPUP (Only Once Per Calendar Day If Not Already Claimed) ───
  useEffect(() => {
    if (onboardingCompleted && userId) {
      const today = new Date().toDateString();
      const userKey = `apex_last_streak_popup_${userId || userUsername}`;
      const lastShown = localStorage.getItem(userKey);

      // Check if already claimed today (only if user has claimed before, i.e. streakDays > 0)
      const lastClaim = userStreakLastAt ? new Date(userStreakLastAt) : null;
      const now = new Date();
      const isClaimedToday = lastClaim !== null && 
        (userStreakDays || 0) > 0 &&
        now.getFullYear() === lastClaim.getFullYear() &&
        now.getMonth() === lastClaim.getMonth() &&
        now.getDate() === lastClaim.getDate();

      if (lastShown !== today && !isClaimedToday) {
        localStorage.setItem(userKey, today);
        const timer = setTimeout(() => {
          useApexStore.getState().setStreakModalOpen(true);
        }, 1200);
        return () => clearTimeout(timer);
      }
    }
  }, [onboardingCompleted, userId, userUsername, userStreakDays, userStreakLastAt]);

  // Dev-only store screenshot mode (0 network calls, local static fixtures)
  if (import.meta.env.DEV && StoreScreenshotFixtures && typeof window !== 'undefined' && window.location.search.includes('fixture=screenshot')) {
    return (
      <React.Suspense fallback={null}>
        <StoreScreenshotFixtures />
      </React.Suspense>
    );
  }

  if (!isAuthReady) {
    return (
      <div className="min-h-[100dvh] bg-[#0F1012] flex flex-col items-center justify-center select-none font-sans">
        <div className="relative flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-2xl relative">
            <img src={apexLogo} alt="" className="w-full h-full object-cover" />
            <div className="absolute inset-0 apex-skeleton opacity-20 pointer-events-none" />
          </div>
          <span className="mt-4 text-xs font-black tracking-[0.25em] text-white/70 uppercase">
            APEX
          </span>
          <span className="text-[10px] text-white/30 tracking-wider mt-1">
            EVERY STREET IS A TRACK
          </span>
        </div>
      </div>
    );
  }

  if (emailLink) return <EmailLinkNotice outcome={emailLink} onContinue={() => setEmailLink(null)} />;

  // If user has not completed onboarding, display the onboarding experience exclusively
  if (!onboardingCompleted) {
    return (
      <div className="fixed inset-0 z-50 bg-[var(--apex-bg)] overflow-hidden">
        <OnboardingModal isOpen={true} onClose={() => {}} />
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] bg-transparent text-black flex flex-col selection:bg-[#E8B84B] selection:text-black relative z-0"
      // room for the tab bar, which sits above the phone's own bottom bar; the map has a fixed height and must not scroll
      style={{ fontFamily: 'DM Sans', paddingBottom: activeTab === 'map' ? 110 : 'calc(110px + env(safe-area-inset-bottom, 0px))' }}
    >
      {/* Ambient Background (Omitted while scanner active to ensure full transparency) */}
      {!scannerOpen && <AmbientBackground />}

      {/* Top Status Header (Omitted while scanner active) */}
      {!scannerOpen &&
        (isNewUiEnabled() ? (
          <React.Suspense fallback={null}>
            <LazyNewHeaderBar />
          </React.Suspense>
        ) : (
          <HeaderBar />
        ))}

      {/* Main Tab Viewport (Omitted while scanner active to prevent rendering beneath viewfinder) */}
      {!scannerOpen && (
        <main className="flex-1 flex flex-col">
          {/* D54: the feed lives in Home; the old Feed tab ('social', old jumps) shows Home in the new UI */}
          {(activeTab === 'home' || (activeTab === 'social' && isNewUiEnabled())) && (
            <ModuleErrorBoundary moduleName="Dashboard">
              <HomeScreen />
            </ModuleErrorBoundary>
          )}
          {activeTab === 'map' && (
            <ModuleErrorBoundary moduleName="Radar Map">
              <MapScreen />
            </ModuleErrorBoundary>
          )}
          {activeTab === 'garage' && (
            <ModuleErrorBoundary moduleName="Garage Vault">
              <GarageScreen />
            </ModuleErrorBoundary>
          )}
          {activeTab === 'social' && !isNewUiEnabled() && (
            <ModuleErrorBoundary moduleName="Spotter Feed">
              <SocialScreen />
            </ModuleErrorBoundary>
          )}
          {activeTab === 'profile' && (
            <ModuleErrorBoundary moduleName="Spotter Profile">
              {isNewUiEnabled() ? (
                <React.Suspense fallback={null}>
                  <NewProfileScreen />
                </React.Suspense>
              ) : (
                <SocialScreen />
              )}
            </ModuleErrorBoundary>
          )}
        </main>
      )}

      {/* Fixed Bottom 5-Tab Bar (Omitted while scanner active) */}
      {!scannerOpen && <TabBar />}

      {/* Global 3D Card Detail Modal (accessible from Map, Home, Garage & Social) */}
      {selectedCardForDetail && (
        <ModuleErrorBoundary moduleName="3D Card Viewer">
          <Card3DDetail
            card={selectedCardForDetail}
            onClose={() => setSelectedCardForDetail(null)}
          />
        </ModuleErrorBoundary>
      )}

      {/* "+25 RP" / rank-up / level-up after a scan, once the scanner has closed (D53, D55) */}
      {isNewUiEnabled() && <RankMoment />}

      {/* Modals & Overlays */}
      <ModuleErrorBoundary moduleName="Vision Scanner">
        <ScannerModal />
      </ModuleErrorBoundary>
      {/* legal sprint A4: Hunts are simulated, hidden until a real Hunt server exists */}
      {huntsEnabled() && <ActiveHuntNotification />}

      {/* Profile & Privacy Settings Modal */}
      {isNewUiEnabled() ? (
        <React.Suspense fallback={null}>
          <NewSettingsScreen open={settingsModalOpen} onClose={() => setSettingsModalOpen(false)} />
        </React.Suspense>
      ) : (
        <ProfileSettingsModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
        />
      )}

      {isNewUiEnabled() && (
        <React.Suspense fallback={null}>
          <NewProfileAppearanceHost />
        </React.Suspense>
      )}

      {isNewUiEnabled() && (
        <React.Suspense fallback={null}>
          <SocialLayerHost />
          <ProWelcomeHost />
        </React.Suspense>
      )}

      {/* Daily Streak & Rewards Box */}
      {isNewUiEnabled() ? <NewStreakSheetHost /> : <DailyStreakModal />}

      {/* Notification Center & Active Hunts Drawer */}
      {isNewUiEnabled() ? <NewNotificationsDrawerHost /> : <NotificationCenterModal />}

      {/* Dedicated Full-Screen Hunt Experience */}
      {huntsEnabled() && (
        <HuntScreen
          hunt={activeHuntModal}
          onClose={closeHuntModal}
          onOpenScanner={() => {
            closeHuntModal();
            setScannerOpen(true);
          }}
        />
      )}
      
      {/* legacy UI only: the new UI shows level-ups as a line in the rank moment (D55) */}
      {!isNewUiEnabled() && <LevelUpModal />}
      {AuthDiagnosticPanel && (
        <React.Suspense fallback={null}>
          <AuthDiagnosticPanel />
        </React.Suspense>
      )}

      {/* Monetization modals — stacked last so they render above any other open modal (e.g. opened from Profile Settings or Card Details). */}
      {isMonetizationEnabled() && (
        <>
          <EnthusiastModal />
          <ProPaywallHost />
          <TrialOfferHost />
        </>
      )}
      {/* Scans left (2026-12-11): the out-of-scans screen opened from Home (the scanner opens its own) */}
      <OutOfScansHost />
      <RestrictionNotice />
      <TermsGateHost />
      {isMonetizationEnabled() && (
        <>
          <CoinShopModal />
          <SkinShopModal />
        </>
      )}
    </div>
  );
};

export default App;
