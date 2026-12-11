import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowLeft,
  Shield, 
  LogOut, 
  RefreshCcw, 
  Check, 
  Gauge, 
  Volume2, 
  VolumeX, 
  Compass, 
  Trash2, 
  ExternalLink, 
  AlertTriangle,
  Vibrate,
  VibrateOff,
  Activity,
  Coins,
  Crown
} from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { sounds, setSoundEnabled } from '../../utils/audio';
import { isHapticsEnabled, setHapticsEnabled, hapticTap } from '../../utils/haptics';
import { computeAuthoritativeStats } from '../../utils/userStats';
import { useLocalRarity } from '../../hooks/useLocalRarity';
import { isMonetizationEnabled } from '../../ui/flags';
import { manageSubscriptionUrl } from '../../features/pro/billing';
import { restoreExistingSubscription } from '../../features/pro/proStatus';
import { useAppConfig } from '../../features/update/appConfigClient';
import { scanCopy } from '../../features/scans/scanQuota';

interface ProfileSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProfileSettingsModal: React.FC<ProfileSettingsModalProps> = ({ isOpen, onClose }) => {
  const appConfig = useAppConfig(s => s.config);
  // Store subscriptions & selectors
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const updateUserProfile = useApexStore(s => s.updateUserProfile);
  const logoutUser = useApexStore(s => s.logoutUser);
  const deleteAccount = useApexStore(s => s.deleteAccount);
  const clearStorageCache = useApexStore(s => s.clearStorageCache);
  const locationDisplayMode = useApexStore(s => s.locationDisplayMode);
  const setLocationDisplayMode = useApexStore(s => s.setLocationDisplayMode);
  const localRarityEnabled = useApexStore(s => s.localRarityEnabled);
  const setLocalRarityEnabled = useApexStore(s => s.setLocalRarityEnabled);
  const localRarityXpEnabled = useApexStore(s => s.localRarityXpEnabled);
  const setLocalRarityXpEnabled = useApexStore(s => s.setLocalRarityXpEnabled);
  const { permissionState } = useLocalRarity();
  const authStatus = useApexStore(s => s.authStatus);
  const authUser = useApexStore(s => s.authUser);
  const toggleCoinShop = useApexStore(s => s.toggleCoinShop);
  const toggleEnthusiastModal = useApexStore(s => s.toggleEnthusiastModal);

  // Authoritative Single Source of Truth Statistics
  const authoritativeStats = useMemo(() => {
    return computeAuthoritativeStats(garage, badges, user);
  }, [garage, badges, user]);

  // Preferences state
  const [speedUnits, setSpeedUnits] = useState<'kmh' | 'mph'>(user.speedUnits || 'kmh');
  const [soundEffectsEnabled, setSoundEffectsEnabled] = useState<boolean>(user.soundEffectsEnabled !== false);
  const [vibrationActive, setVibrationActive] = useState<boolean>(
    user.hapticsEnabled !== undefined ? user.hapticsEnabled : isHapticsEnabled()
  );
  
  // UI states
  const [savedNotice, setSavedNotice] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const monetization = isMonetizationEnabled();

  const handleRestorePurchases = async () => {
    if (isRestoring) return;
    setIsRestoring(true);
    setRestoreStatus(null);
    try {
      const r = await restoreExistingSubscription();
      if (r.kind === 'sign_in') setRestoreStatus('Sign in to restore an existing subscription.');
      else if (r.kind === 'restored') setRestoreStatus(r.confirmed ? 'Apex Pro subscription restored.' : 'Purchase found. It can take a minute to confirm.');
      else if (r.kind === 'none') setRestoreStatus('No active Apex Pro plan was found for this Google account.');
      else if (r.kind === 'offline') setRestoreStatus('You’re offline. Try again when connected.');
      else setRestoreStatus(r.message);
    } finally {
      setIsRestoring(false);
    }
  };

  // Sync state with store on open
  useEffect(() => {
    if (isOpen) {
      setSpeedUnits(user.speedUnits || 'kmh');
      setSoundEffectsEnabled(user.soundEffectsEnabled !== false);
      setVibrationActive(user.hapticsEnabled !== undefined ? user.hapticsEnabled : isHapticsEnabled());
      setShowDeleteConfirm(false);
    }
  }, [isOpen, user]);

  // Android hardware back & browser popstate routing
  useEffect(() => {
    if (!isOpen) return;

    window.history.pushState({ apexRoute: 'settings' }, '');

    const handlePopState = () => {
      onClose();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, onClose]);

  const handleBack = () => {
    hapticTap();
    sounds.playTargetLock();
    if (window.history.state?.apexRoute === 'settings') {
      window.history.back();
    } else {
      onClose();
    }
  };

  // Toggle Vibration / Haptic Feedback
  const handleToggleVibration = () => {
    const nextState = !vibrationActive;
    setVibrationActive(nextState);
    setHapticsEnabled(nextState);
    if (nextState) {
      hapticTap();
    }
    sounds.playTargetLock();
    updateUserProfile({ hapticsEnabled: nextState });
    triggerSavedToast();
  };

  // Toggle Speed Units
  const handleSelectSpeedUnits = (units: 'kmh' | 'mph') => {
    hapticTap();
    sounds.playTargetLock();
    setSpeedUnits(units);
    updateUserProfile({ speedUnits: units });
    triggerSavedToast();
  };

  // Toggle Sound FX
  const handleToggleSound = () => {
    hapticTap();
    const nextVal = !soundEffectsEnabled;
    setSoundEffectsEnabled(nextVal);
    setSoundEnabled(nextVal);
    if (nextVal) {
      sounds.playTargetLock();
    }
    updateUserProfile({ soundEffectsEnabled: nextVal });
    triggerSavedToast();
  };

  const triggerSavedToast = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  // Canonical Identity
  const displayEmail = authUser?.email || user.email || 'Guest (Local Session)';
  const displayAuthStatus = useMemo(() => {
    if (authStatus === 'AUTH_LOADING') return 'Checking session…';
    if (authStatus === 'AUTHENTICATED' || authUser?.email) {
      return 'Authenticated (Cloud Synced)';
    }
    return 'Local Device Session';
  }, [authStatus, authUser]);

  const handleSignOut = () => {
    hapticTap();
    sounds.playTargetLock();
    logoutUser();
    onClose();
  };

  const handleDeleteAccount = async () => {
    hapticTap();
    sounds.playTargetLock();
    setIsDeleting(true);
    try {
      await deleteAccount();
      setShowDeleteConfirm(false);
      onClose();
    } catch (e) {
      console.warn('Delete account error:', e);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 bg-[var(--apex-surface)] flex flex-col font-apex-ui select-none overflow-hidden"
          style={{ willChange: 'transform, opacity' }}
        >
          {/* Header */}
          <div className="pt-[calc(var(--sat,24px)+10px)] pb-3.5 px-4 border-b border-[var(--apex-line)] bg-[var(--apex-surface)] flex items-center justify-between z-10 shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleBack}
                aria-label="Back"
                className="w-10 h-10 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2">
                <div 
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-color)' }}
                />
                <h2 className="text-base font-bold text-[var(--apex-text)] tracking-tight uppercase">
                  Settings & Preferences
                </h2>
              </div>
            </div>

            {savedNotice && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="text-[11px] font-semibold text-[#2e7d4f] bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Saved</span>
              </motion.div>
            )}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto space-y-4 py-4 px-4 max-w-xl mx-auto w-full pb-[calc(var(--sab,16px)+36px)]">

            {/* ─── 0. COINS & ENTHUSIAST ─── */}
            {monetization ? (
              <div className="flex gap-2.5">
                <button
                  onClick={() => { hapticTap(); sounds.playTargetLock(); toggleCoinShop(true); }}
                  className="flex-1 p-3.5 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center gap-2.5 cursor-pointer active:scale-[0.98] transition-all"
                >
                  <Coins className="w-5 h-5 text-[var(--apex-text)] shrink-0" />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-bold text-[var(--apex-text)]">{(user.coins || 0).toLocaleString()}</p>
                    <p className="text-[10px] text-[var(--apex-muted)]">How to earn →</p>
                  </div>
                </button>
                <button
                  onClick={() => { hapticTap(); sounds.playTargetLock(); toggleEnthusiastModal(true); }}
                  className="flex-1 p-3.5 rounded-2xl border flex items-center gap-2.5 cursor-pointer active:scale-[0.98] transition-all"
                  style={user.isPremium
                    ? { background: 'rgba(255,165,0,0.08)', borderColor: 'rgba(255,165,0,0.35)' }
                    : { background: '#141414', borderColor: 'rgba(255,255,255,0.08)' }}
                >
                  <Crown className="w-5 h-5 shrink-0" style={{ color: user.isPremium ? '#FFA500' : '#9A9088' }} />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-bold text-[var(--apex-text)]">{user.isPremium ? 'Apex Pro' : 'Free'}</p>
                    <p className="text-[10px] text-[var(--apex-muted)]">{user.isPremium ? 'Active' : 'Pro not available yet'}</p>
                  </div>
                </button>
              </div>
            ) : user.isPremium ? (
              <div
                className="p-3.5 rounded-2xl border flex items-center justify-between gap-2.5"
                style={{ background: 'rgba(255,165,0,0.08)', borderColor: 'rgba(255,165,0,0.35)' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Crown className="w-5 h-5 shrink-0" style={{ color: '#FFA500' }} />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-bold text-[var(--apex-text)]">Apex Pro</p>
                    <p className="text-[10px] text-[var(--apex-muted)]">{scanCopy(appConfig).profileActive}</p>
                  </div>
                </div>
                <a
                  href={manageSubscriptionUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[var(--apex-text)] underline shrink-0"
                >
                  Manage
                </a>
              </div>
            ) : null}

            {/* ─── 1. AUTHORITATIVE PROGRESSION & STATS SOURCE OF TRUTH ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-[var(--apex-line)]">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />
                  <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider">
                    Authoritative Progression
                  </span>
                </div>
                <span className="text-[10px] font-data text-[var(--apex-muted)] uppercase">
                  Sync Status: Verified
                </span>
              </div>

              {/* Grid of Synchronized Stats */}
              <div className="grid grid-cols-3 gap-2 font-data">
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Spotted</span>
                  <span className="text-base font-bold text-[var(--apex-text)]">{authoritativeStats.totalCarsSpotted}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Unique</span>
                  <span className="text-base font-bold" style={{ color: 'var(--accent-color)' }}>{authoritativeStats.uniqueFindsCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Badges</span>
                  <span className="text-base font-bold text-[#8a5a00]">{authoritativeStats.badgesUnlockedCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Rare</span>
                  <span className="text-base font-bold text-blue-400">{authoritativeStats.rareCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Epic</span>
                  <span className="text-base font-bold text-purple-400">{authoritativeStats.epicCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-center">
                  <span className="text-[10px] text-[var(--apex-muted)] uppercase block">Legendary</span>
                  <span className="text-base font-bold text-amber-500">{authoritativeStats.legendaryCount}</span>
                </div>
              </div>

              {/* Garage Specs Telemetry Preview */}
              <div className="pt-2 border-t border-[var(--apex-line)] grid grid-cols-3 gap-2 text-center font-data text-[10px]">
                <div>
                  <span className="text-[var(--apex-muted)] block">Highest Tier</span>
                  <span className="font-bold text-[var(--apex-text)] capitalize">{authoritativeStats.highestTier}</span>
                </div>
                <div>
                  <span className="text-[var(--apex-muted)] block">Top Speed</span>
                  <span className="font-bold text-[var(--apex-text)]">
                    {authoritativeStats.topSpeedKmH > 0 
                      ? (speedUnits === 'mph' ? `${Math.round(authoritativeStats.topSpeedKmH * 0.621371)} mph` : `${authoritativeStats.topSpeedKmH} km/h`)
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--apex-muted)] block">Total HP</span>
                  <span className="font-bold text-[var(--apex-text)]">
                    {authoritativeStats.totalHorsepower > 0 ? `${authoritativeStats.totalHorsepower.toLocaleString()} hp` : '0 hp'}
                  </span>
                </div>
              </div>
            </div>

            {/* ─── 2. VIBRATION / HAPTICS TOGGLE ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    {vibrationActive ? (
                      <Vibrate className="w-4 h-4 text-[#2e7d4f]" />
                    ) : (
                      <VibrateOff className="w-4 h-4 text-red-400" />
                    )}
                    <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider">
                      Vibration & Haptic Feedback
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--apex-muted)] leading-relaxed">
                    Controls tactile feedback across scanning, button interactions, target locks, and progression modals.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleToggleVibration}
                  className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    vibrationActive
                      ? 'bg-emerald-500/20 text-[#2e7d4f] border border-emerald-500/40'
                      : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)] hover:text-[var(--apex-muted)]'
                  }`}
                >
                  {vibrationActive ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="text-[10px] text-[var(--apex-muted)] pt-1 border-t border-[var(--apex-line)]">
                Preference persists between app sessions and reinstallation.
              </div>
            </div>

            {/* ─── 3. APP PREFERENCES (SPEED & AUDIO) ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-3.5">
              <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider block pb-1 border-b border-[var(--apex-line)]">
                App Preferences
              </span>

              {/* Speed Units */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-[var(--apex-muted)] flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-[var(--apex-muted)]" /> Speed Display Units
                  </span>
                  <span className="text-[10px] text-[var(--apex-muted)] block">Used for vehicle specs and garage telemetry</span>
                </div>
                <div className="flex bg-[var(--apex-bg)] p-1 rounded-xl border border-[var(--apex-line)]">
                  <button
                    type="button"
                    onClick={() => handleSelectSpeedUnits('kmh')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold uppercase transition-all cursor-pointer ${
                      speedUnits === 'kmh' ? 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)]' : 'text-[var(--apex-muted)] hover:text-[var(--apex-text)]'
                    }`}
                  >
                    km/h
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSpeedUnits('mph')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold uppercase transition-all cursor-pointer ${
                      speedUnits === 'mph' ? 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)]' : 'text-[var(--apex-muted)] hover:text-[var(--apex-text)]'
                    }`}
                  >
                    mph
                  </button>
                </div>
              </div>

              {/* Audio Sound FX */}
              <div className="flex items-center justify-between pt-2 border-t border-[var(--apex-line)]">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-[var(--apex-muted)] flex items-center gap-1.5">
                    {soundEffectsEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#2e7d4f]" /> : <VolumeX className="w-3.5 h-3.5 text-red-400" />} Audio Sound FX
                  </span>
                  <span className="text-[10px] text-[var(--apex-muted)] block">Shutter clicks, scan locks, and XP rewards</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer ${
                    soundEffectsEnabled
                      ? 'bg-emerald-500/20 text-[#2e7d4f] border border-emerald-500/30'
                      : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)]'
                  }`}
                >
                  {soundEffectsEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>
            </div>

            {/* ─── 4. MAP PRIVACY & LOCAL SIGHTING RARITY ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-3.5">
              <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider block pb-1 border-b border-[var(--apex-line)]">
                Location & Privacy
              </span>

              {/* Map Location Privacy */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-semibold text-[var(--apex-muted)] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[var(--apex-muted)]" /> Map Spotting Privacy
                  </label>
                  <span className="text-[10px] text-[var(--apex-muted)] font-data uppercase">
                    {locationDisplayMode}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)]">
                  {[
                    { id: 'exact' as const, label: 'Exact Pin' },
                    { id: 'radius' as const, label: '1km Zone' },
                    { id: 'hidden' as const, label: 'Hidden' }
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        hapticTap();
                        sounds.playTargetLock();
                        setLocationDisplayMode(mode.id);
                        triggerSavedToast();
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        locationDisplayMode === mode.id
                          ? 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-bold'
                          : 'text-[var(--apex-muted)] hover:text-[var(--apex-text)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Local Sighting Rarity */}
              <div className="pt-2 border-t border-[var(--apex-line)] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--apex-muted)] flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} /> Local Sighting Rarity
                      </span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                        permissionState === 'granted' 
                          ? 'bg-emerald-500/20 text-[#2e7d4f] border border-emerald-500/30'
                          : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)]'
                      }`}>
                        {permissionState === 'granted' ? 'Active' : 'Prompt'}
                      </span>
                    </div>
                    <p className="text-[10px] text-[var(--apex-muted)] leading-relaxed">
                      Evaluates rarity based on verified local sightings within your broader area (5-char Geohash, ~12–25 km²).
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      sounds.playTargetLock();
                      setLocalRarityEnabled(!localRarityEnabled);
                      triggerSavedToast();
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                      localRarityEnabled
                        ? 'text-black'
                        : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)]'
                    }`}
                    style={localRarityEnabled ? { backgroundColor: 'var(--accent-color)' } : undefined}
                  >
                    {localRarityEnabled ? 'Active' : 'Off'}
                  </button>
                </div>

                {localRarityEnabled && (
                  <div className="pt-2 border-t border-[var(--apex-line)] flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-[var(--apex-muted)] block">Local XP Modifier</span>
                      <span className="text-[9px] text-[var(--apex-muted)] block">Applies bounded local XP bonuses (up to +50%)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        sounds.playTargetLock();
                        setLocalRarityXpEnabled(!localRarityXpEnabled);
                        triggerSavedToast();
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        localRarityXpEnabled
                          ? 'bg-emerald-500/20 text-[#2e7d4f] border border-emerald-500/30'
                          : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)]'
                      }`}
                    >
                      {localRarityXpEnabled ? 'XP Active' : 'XP Pinned (1.0x)'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* ─── 5. ACCOUNT CLOUD IDENTITY ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-2 text-xs text-[var(--apex-muted)]">
              <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider block pb-1 border-b border-[var(--apex-line)]">
                Cloud Account & Security
              </span>
              <div className="flex justify-between items-center pt-1">
                <span>Account Email</span>
                <span className="text-[var(--apex-text)] font-medium truncate max-w-[200px]">
                  {displayEmail}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span>Account Provider</span>
                <span className="text-[var(--apex-text)] font-medium capitalize">
                  {authUser?.provider || (displayEmail.includes('gmail') ? 'Google Account' : 'Email Account')}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span>Cloud Sync</span>
                <span className="text-[#2e7d4f] font-medium flex items-center gap-1 font-data text-xs">
                  <Check className="w-3.5 h-3.5" /> Connected & Active
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span>Session State</span>
                <span className="font-semibold text-[#2e7d4f] font-data">
                  {displayAuthStatus}
                </span>
              </div>
              {!monetization && (
                <div className="pt-2 border-t border-[var(--apex-line)] space-y-1.5">
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={() => void handleRestorePurchases()}
                    className="w-full py-2 px-3 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] text-[var(--apex-text)] text-xs font-medium cursor-pointer disabled:opacity-60"
                  >
                    {isRestoring ? 'Restoring purchases…' : 'Restore purchases'}
                  </button>
                  {restoreStatus && <p className="text-[11px] text-[var(--apex-muted)]">{restoreStatus}</p>}
                </div>
              )}
            </div>

            {/* ─── 6. LEGAL & PRIVACY ─── */}
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-2.5">
              <span className="text-xs font-bold text-[var(--apex-text)] uppercase tracking-wider block pb-1 border-b border-[var(--apex-line)]">
                Legal & Compliance
              </span>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="https://apexcars.app/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => sounds.playTargetLock()}
                  className="py-2.5 px-3 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  Privacy Policy <ExternalLink className="w-3 h-3 text-[var(--apex-muted)]" />
                </a>
                <a
                  href="https://apexcars.app/terms.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => sounds.playTargetLock()}
                  className="py-2.5 px-3 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  Terms of Use <ExternalLink className="w-3 h-3 text-[var(--apex-muted)]" />
                </a>
              </div>
            </div>

            {/* ─── 7. SESSION & CACHE ACTIONS ─── */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  clearStorageCache();
                  triggerSavedToast();
                }}
                className="flex-1 py-3 px-3 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" /> Clear Cache
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="flex-1 py-3 px-3 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>

            {/* ─── 8. DANGER ZONE: ACCOUNT DELETION ─── */}
            {!showDeleteConfirm ? (
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  setShowDeleteConfirm(true);
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-400" /> Delete Account & Personal Data
              </button>
            ) : (
              <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-500/40 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-red-300">Permanently Delete Account?</div>
                    <p className="text-[11px] text-red-200/70 leading-relaxed mt-0.5">
                      This will permanently remove your garage collection, spotting history, XP stats, and authentication identity from Supabase.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 py-2 px-3 rounded-lg bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] text-[var(--apex-text)] text-xs font-medium transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDeleteAccount}
                    className="flex-1 py-2.5 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-[var(--apex-text)] text-xs font-bold transition-colors flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
                  >
                    {isDeleting ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      'Confirm Delete'
                    )}
                  </button>
                </div>
              </div>
            )}

          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
