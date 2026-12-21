import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { User, AtSign, ChevronLeft, MapPin, AlertCircle, Calendar } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { isUsernameTaken } from '../../services/userService';
import { triggerGoogleSignIn, type AuthDiagnosticInfo } from '../../services/googleAuthService';
import { markAuth, startAuthTimeline } from '../../features/auth/authTimeline';
import { sounds } from '../../utils/audio';
import { SPRING_HEAVY, SPRING_POP, SPRING_SETTLE, GLOW_ORANGE } from '../../utils/animationConfig';
import confetti from 'canvas-confetti';
import { requestRealLocationPermission, geocodeCity } from '../../utils/geolocation';
import { Camera as CapCamera } from '@capacitor/camera';
import { supabase, isValidUuid } from '../../lib/supabase';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { normalizeEmail, isValidEmail } from '../../utils/emailUtils';
import { THEME } from '../../utils/designTokens';
import { useThemeMode } from '../../ui/themeMode';
import { DiscoveryScreen } from '../../features/onboarding/DiscoveryScreen';
import { sanitizeAgeInput, validateUserAge } from '../../features/onboarding/ageVerification';
import {
  clearOnboardingCheckpoint,
  hasHandledDiscovery,
  hasRemoteDiscoverySource,
  loadOnboardingCheckpointData,
  saveOnboardingCheckpoint,
} from '../../features/onboarding/discoveryAttribution';
import { isMonetizationEnabled } from '../../ui/flags';
import { UiRoot } from '../../ui';
import { useProStatus } from '../../features/pro/proStatus';
import { nextStep, notifVariant, sellStep, type FlowCtx, type OnboardingStep } from '../../features/onboarding/flow';
import { usePurchaseFlow, type PurchaseDone } from '../../features/onboarding/usePurchaseFlow';
import { PlansScreen, TrialScreen } from '../../features/onboarding/ProScreens';
import { QuestionScreen } from '../../features/onboarding/QuestionScreen';
import { markTrialOfferSeen } from '../../features/pro/trialOffer';
import { WelcomeTick, welcomeCopy } from '../../features/pro/ProWelcome';
import {
  FREQUENCY_OPTIONS,
  INTEREST_OPTIONS,
  normalizeAnswers,
  pendingKey,
  retryPendingAnswers,
  type RpcFn,
} from '../../features/onboarding/onboardingAnswers';
import { sessionAlreadyLoaded } from '../../features/auth/sessionRules';
import { logFunnel } from '../../features/funnel/funnelLog';

/** Load the session unless sign-in already did: the app's auth listener loads it before sign-in returns (D60). */
async function loadSessionOnce(uid: string, email: string, provider: string, meta?: Record<string, any>): Promise<void> {
  const store = useApexStore.getState();
  if (sessionAlreadyLoaded(store, uid)) return;
  await store.initializeSession(uid, email, provider, meta);
}

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Update 1 steps (trial, plans, interests, frequency) only appear with VITE_MONETIZATION_ENABLED on (flow.ts). */
const NEW_STEPS = new Set<OnboardingStep>(['trial', 'plans', 'interests', 'frequency']);
const answersRpc: RpcFn = (name, args) => supabase.rpc(name, args);

// ─── SVG ICONS ───

const AppleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className || 'w-4 h-4'} viewBox="0 0 170 170" fill="currentColor">
    <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.69-3.04-7.69-7.85-12-14.43-6.19-9.45-11.03-20.19-14.52-32.22-3.48-12.03-5.23-23.47-5.23-34.33 0-14.45 3.63-26.65 10.89-36.59 7.26-9.94 16.48-15.02 27.66-15.24 5.34 0 11.21 1.41 17.62 4.23 6.4 2.82 10.45 4.3 12.14 4.44 1.45-.14 5.69-1.68 12.72-4.63 7.03-2.95 13.06-4.22 18.09-3.8 13.38 1.09 23.95 6.09 31.7 15.02-11.75 7.17-17.51 16.9-17.29 29.2.22 9.68 3.98 17.75 11.29 24.23 7.31 6.47 16.14 10.14 26.5 11-2.18 6.53-4.9 13.1-8.17 19.71zm-32.99-106.6c0-6.74 2.45-13.1 7.35-19.07 4.9-5.97 11.08-9.84 18.54-11.61 1.09 4.35 1.09 8.91 0 13.68-1.09 4.77-3.32 9.4-6.69 13.9-3.48 4.67-7.66 8.15-12.54 10.43-4.88 2.28-9.33 3.35-13.35 3.2-1.31-3.48-1.31-6.96 0-10.53z" />
  </svg>
);

const GoogleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className || 'w-4 h-4'} viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
  </svg>
);

const ApertureIris: React.FC = () => {
  const blades = 8;
  return (
    <svg width="64" height="64" viewBox="0 0 72 72" fill="none">
      {Array.from({ length: blades }).map((_, i) => {
        const angle = (360 / blades) * i;
        const rad = (angle * Math.PI) / 180;
        const x1 = 36 + 14 * Math.cos(rad);
        const y1 = 36 + 14 * Math.sin(rad);
        const x2 = 36 + 32 * Math.cos(rad);
        const y2 = 36 + 32 * Math.sin(rad);
        return (
          <motion.line
            key={i}
            x1={36} y1={36} x2={x2} y2={y2}
            stroke="#F0EBE3" strokeWidth="3" strokeLinecap="round"
            initial={{ x1: 36, y1: 36, x2: 36, y2: 36, opacity: 0 }}
            animate={{ x1, y1, x2, y2, opacity: 1 }}
            transition={{ delay: i * 0.06, duration: 1, ease: 'easeInOut' }}
          />
        );
      })}
      <motion.circle
        cx="36" cy="36" r="6" fill="#E8B84B"
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.15, 0.15] }}
        transition={{ delay: 0.8, duration: 1 }}
      />
    </svg>
  );
};

const GpsCrosshair: React.FC = () => (
  <div className="relative w-16 h-16 flex items-center justify-center">
    <svg width="64" height="64" viewBox="0 0 72 72" fill="none" className="overflow-visible">
      <circle cx="36" cy="36" r="28" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
      <circle cx="36" cy="36" r="16" stroke="rgba(255,255,255,0.15)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="36" y1="4" x2="36" y2="18" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="36" y1="54" x2="36" y2="68" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="4" y1="36" x2="18" y2="36" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="54" y1="36" x2="68" y2="36" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="36" cy="36" r="4.5" fill="#E8B84B" />
      <motion.circle
        cx="36" cy="36" r="12" stroke="#E8B84B" strokeWidth="1.5" fill="none"
        initial={{ scale: 0.8, opacity: 0.9 }}
        animate={{ scale: 2.2, opacity: 0 }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
      />
    </svg>
  </div>
);

const NotificationBell: React.FC = () => (
  <motion.svg
    width="64" height="64" viewBox="0 0 72 72" fill="none"
    animate={{ rotate: [-12, 12, -12] }}
    transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
  >
    <path
      d="M36 12C26.0589 12 18 20.0589 18 30V44L12 50V54H60V50L54 44V30C54 20.0589 45.9411 12 36 12Z"
      stroke="#F0EBE3" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
    />
    <path d="M30 54C30 57.3137 32.6863 60 36 60C39.3137 60 42 57.3137 42 54" stroke="#E8B84B" strokeWidth="2.5" />
    <circle cx="50" cy="18" r="5" fill="#E8B84B" />
  </motion.svg>
);

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onClose }) => {
  const { user, authStatus, updateUserProfile, completeOnboarding, setAuthStatus } = useApexStore();
  const themeMode = useThemeMode();
  const errorColor = themeMode === 'dark' ? '#e0909e' : '#b3261e';
  const [step, setStep] = useState<OnboardingStep>('auth');
  // 1.1.1 item 2: when each onboarding step (or Home, once closed) is actually on screen, for the sign-in timeline
  useEffect(() => {
    const what = isOpen ? `step ${step}` : 'closed (Home)';
    const id = requestAnimationFrame(() => markAuth(`Onboarding on screen: ${what}`));
    return () => cancelAnimationFrame(id);
  }, [step, isOpen]);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const isNewAccountRef = useRef(false);
  const celebrationDoneRef = useRef(false);

  // Form states
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [ageError, setAgeError] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authDiag, setAuthDiag] = useState<AuthDiagnosticInfo | null>(null);
  const [otpCode, setOtpCode] = useState(['', '', '', '', '', '']);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  const activeUid = authStatus === 'AUTHENTICATED' && isValidUuid(user.id) ? user.id : null;

  // ─── Update 1: trial, plans and the two questions (all behind the monetization flag) ───
  const [monetization] = useState(isMonetizationEnabled);
  const pro = useProStatus();
  const isPro = pro.checked && pro.userId === activeUid && pro.isPro;
  // The trial bought in this onboarding, kept on the phone per account so a restart before the notifications step
  // still says "we'll remind you" and still schedules the reminder. Cleared when onboarding ends.
  const trialBoughtRef = useRef<{ trial: NonNullable<PurchaseDone['pkg']>['trialPeriod']; at: Date } | null>(null);
  const trialBoughtKey = (uid: string) => `apex.onboarding.trialBought.${uid}`;
  const purchaseFlow = usePurchaseFlow(isOpen && monetization && activeUid !== null, (d: PurchaseDone) => {
    setTrialStarted(d.trialStarted);
    if (d.trialStarted && d.pkg?.trialPeriod) {
      trialBoughtRef.current = { trial: d.pkg.trialPeriod, at: new Date() };
      try {
        if (activeUid) localStorage.setItem(trialBoughtKey(activeUid), JSON.stringify({ trial: d.pkg.trialPeriod, at: Date.now() }));
      } catch {
        /* storage unavailable */
      }
    }
    advanceStep('notif_perm');
  }, 'onboarding');
  const [plansRequested, setPlansRequested] = useState(false);
  const [trialStarted, setTrialStarted] = useState(false);
  const still = useReducedMotion() === true;
  const [interests, setInterests] = useState<string[]>([]);
  const [frequency, setFrequency] = useState<string[]>([]);
  const flowCtx: FlowCtx = {
    monetization,
    signedIn: activeUid !== null,
    isPro,
    offering: purchaseFlow.state,
    trialEligible: Boolean(purchaseFlow.offering?.annual?.trialPeriod),
    plansRequested,
  };
  useEffect(() => {
    if (!monetization || !activeUid || trialBoughtRef.current) return;
    try {
      const raw = localStorage.getItem(trialBoughtKey(activeUid));
      const p = raw ? (JSON.parse(raw) as { trial?: { value?: unknown; unit?: unknown }; at?: unknown }) : null;
      const unit = p?.trial?.unit;
      if (p && typeof p.trial?.value === 'number' && (unit === 'day' || unit === 'week' || unit === 'month' || unit === 'year')) {
        trialBoughtRef.current = { trial: { value: p.trial.value, unit }, at: new Date(Number(p.at) || Date.now()) };
        setTrialStarted(true);
      }
    } catch {
      /* unreadable: general wording */
    }
  }, [monetization, activeUid]);

  const goNext = (from: OnboardingStep, extras?: { verifiedAge?: number | null }) =>
    advanceStep(nextStep(from, flowCtx), undefined, extras);

  // The trial screen can open while the offering is still loading: once it is known, move to plans (no trial for this
  // account) or past both (Pro, failed to load, not configured).
  useEffect(() => {
    if (step !== 'trial' || purchaseFlow.state === 'loading' || purchaseFlow.busy || purchaseFlow.pendingDone) return;
    const s = sellStep(flowCtx);
    // funnel (D65): no trial or plans in this onboarding because the offering failed (a fixed code, never the error)
    if (s === null && purchaseFlow.state === 'error' && purchaseFlow.failReason) logFunnel('offering_failed', 'onboarding', { reason: purchaseFlow.failReason });
    if (s === null) advanceStep('notif_perm');
    else if (s === 'plans') advanceStep('plans');
  }, [step, purchaseFlow.state, purchaseFlow.busy, purchaseFlow.pendingDone, isPro, flowCtx.trialEligible]);

  const saveAnswersLocally = () => {
    if (!activeUid) return;
    try {
      localStorage.setItem(pendingKey(activeUid), JSON.stringify(normalizeAnswers({ interests, frequency: frequency[0] ?? null })));
    } catch {
      /* storage unavailable: answers are not kept */
    }
  };

  const setNewAccountEligible = (eligible: boolean) => {
    isNewAccountRef.current = eligible;
  };

  const advanceStep = (
    next: OnboardingStep,
    uidOverride?: string | null,
    extras?: { discoveryEligible?: boolean; verifiedAge?: number | null },
  ) => {
    const uid = uidOverride !== undefined ? uidOverride : activeUid;
    const eligible = extras?.discoveryEligible !== undefined ? extras.discoveryEligible : isNewAccountRef.current;
    if (extras?.discoveryEligible !== undefined) {
      setNewAccountEligible(extras.discoveryEligible);
    }
    const parsedAge = validateUserAge(ageInput);
    const verifiedAge =
      extras?.verifiedAge !== undefined ? extras.verifiedAge : (parsedAge.ok ? parsedAge.age : undefined);
    if (next !== 'auth' && next !== 'email_otp') {
      saveOnboardingCheckpoint(next, uid, {
        discoveryEligible: eligible,
        verifiedAge: verifiedAge ?? null,
      });
    }
    if (next === 'celebration') celebrationDoneRef.current = false;
    setStep(next);
  };

  const finishOnboarding = (uidOverride?: string | null, ageOverride?: number | null) => {
    clearOnboardingCheckpoint();
    completeOnboarding();
    const uid = uidOverride !== undefined ? uidOverride : activeUid;
    if (monetization && isValidUuid(uid)) {
      try {
        localStorage.removeItem(trialBoughtKey(uid));
      } catch {
        /* storage unavailable */
      }
      // complete_onboarding(): the two answers + completion. Kept on the phone and retried at launch if it fails.
      void retryPendingAnswers(uid, answersRpc, localStorage).catch(() => {});
    }
    if (isValidUuid(uid)) {
      const parsed = ageOverride !== undefined ? null : validateUserAge(ageInput);
      const validAge = typeof ageOverride === 'number' ? ageOverride : (parsed?.ok ? parsed.age : undefined);
      supabase.auth
        .updateUser({
          data: {
            onboarding_completed: true,
            discovery_handled: true,
            ...(validAge ? { age: validAge, age_verified_13_plus: true } : {}),
          },
        })
        .catch(() => {});
    }
    onClose();
  };

  const completeExistingUserLogin = (uid: string, ageOverride?: number | null) => {
    setNewAccountEligible(false);
    finishOnboarding(uid, ageOverride);
    setIsAuthLoading(false);
  };

  // Restore interrupted post-auth onboarding progress cleanly (never repeats permissions or auth).
  useEffect(() => {
    if (!isOpen || step !== 'auth') return;
    const saved = loadOnboardingCheckpointData(activeUid);
    if (!saved) return;
    setNewAccountEligible(saved.discoveryEligible);
    if (saved.verifiedAge !== null && !ageInput) {
      setAgeInput(String(saved.verifiedAge));
    }
    if (saved.step === 'celebration' || saved.step === 'discovery') {
      if (!saved.discoveryEligible || hasHandledDiscovery(activeUid)) {
        finishOnboarding(activeUid, saved.verifiedAge);
        return;
      }
      setStep('discovery');
      return;
    }
    // A checkpoint on a new step from a build with the flag on, opened with it off: carry on with the old order.
    setStep(!monetization && NEW_STEPS.has(saved.step) ? 'cam_perm' : saved.step);
  }, [isOpen, activeUid, step]);

  // Never keep Discovery open if this account already recorded attribution remotely on another device.
  useEffect(() => {
    if (!isOpen || step !== 'discovery' || !activeUid) return;
    let cancelled = false;
    hasRemoteDiscoverySource(activeUid)
      .then(handled => {
        if (!cancelled && handled) finishOnboarding(activeUid);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, step, activeUid]);

  // Profile setup states
  const [displayNameInput, setDisplayNameInput] = useState(user.displayName || '');
  const [usernameInput, setUsernameInput] = useState(user.username || '');
  const [usernameError, setUsernameError] = useState('');
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [selectedCity, setSelectedCity] = useState(user.city || '');
  const [selectedCountry, setSelectedCountry] = useState(user.country || '');

  // Initialize form defaults only on initial modal open
  useEffect(() => {
    if (isOpen) {
      if (!emailInput && user.email) setEmailInput(user.email);
      if (!displayNameInput && user.displayName) setDisplayNameInput(user.displayName);
      if (!usernameInput && user.username && !user.username.startsWith('user_') && !user.username.startsWith('spotter_') && !user.username.startsWith('hunter_')) {
        setUsernameInput(user.username);
      }
      if (!selectedCity && user.city) setSelectedCity(user.city);
      if (!selectedCountry && user.country) setSelectedCountry(user.country);
    }
  }, [isOpen]);

  // Real-time username availability validation
  useEffect(() => {
    if (!usernameInput || usernameInput.length < 3) {
      setUsernameError('');
      return;
    }
    const timer = setTimeout(async () => {
      setIsCheckingUsername(true);
      const clean = usernameInput.toLowerCase().replace(/[^a-z0-9_]/g, '');
      const taken = await isUsernameTaken(clean, user.id);
      setIsCheckingUsername(false);
      if (taken) {
        setUsernameError('Username already taken');
      } else {
        setUsernameError('');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [usernameInput, user.id]);

  if (!isOpen) return null;

  // ─── AUTH ACTIONS (Step 1) ───

  const isReturningAccount = async (
    u: {
      id: string;
      created_at?: string;
      user_metadata?: Record<string, any>;
    },
    allowUsernameEstablishCheck = true,
  ): Promise<boolean> => {
    const storeState = useApexStore.getState();
    const currentUser = storeState.user;
    const hasRemoteDisc = await hasRemoteDiscoverySource(u.id);
    if (
      storeState.onboardingCompleted ||
      u.user_metadata?.onboarding_completed === true ||
      u.user_metadata?.discovery_handled === true ||
      hasRemoteDisc ||
      (currentUser.totalSpots ?? 0) > 0 ||
      (currentUser.xp ?? 0) > 0 ||
      (currentUser.level ?? 1) > 1 ||
      storeState.garage.length > 0
    ) {
      return true;
    }

    if (u.user_metadata?.onboarding_completed === false) {
      return false;
    }

    if (allowUsernameEstablishCheck) {
      const isProfileEstablished = Boolean(
        currentUser.username &&
          !currentUser.username.startsWith('hunter_') &&
          !currentUser.username.startsWith('spotter_') &&
          !currentUser.username.startsWith('user_'),
      );
      if (isProfileEstablished) return true;
    }

    const createdMs = u.created_at ? Date.parse(u.created_at) : NaN;
    if (Number.isFinite(createdMs) && Date.now() - createdMs > 5 * 60 * 1000) {
      return true;
    }

    return false;
  };

  const handleSignIn = async (cleanEmail: string) => {
    try {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: passwordInput,
      });

      if (signInError) {
        const msg = signInError.message || '';
        if (msg.toLowerCase().includes('email not confirmed')) {
          setAuthError('Email not confirmed. Please check your inbox for the confirmation link before signing in.');
        } else if (msg.toLowerCase().includes('invalid login credentials') || msg.toLowerCase().includes('invalid_credentials')) {
          setAuthError('Invalid email or password. Please verify your credentials or create an account.');
        } else if (signInError.status === 429 || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('too many requests')) {
          setAuthError('Too many sign-in attempts. Please wait a minute before trying again.');
        } else {
          setAuthError(msg || 'Invalid email or password. Please try again.');
        }
        setIsAuthLoading(false);
        return;
      }

      if (signInData?.user) {
        const u = signInData.user;
        const userEmail = u.email || cleanEmail;
        await loadSessionOnce(u.id, userEmail, 'email', u.user_metadata);

        if (await isReturningAccount(u, true)) {
          completeExistingUserLogin(u.id);
          return;
        }

        // Only incomplete/unconfigured brand-new accounts route to profile setup
        const currentUser = useApexStore.getState().user;
        setDisplayNameInput(currentUser.displayName || '');
        setUsernameInput(currentUser.username || '');
        setSelectedCity(currentUser.city || '');
        setSelectedCountry(currentUser.country || '');
        advanceStep('profile_setup', u.id, { discoveryEligible: true });
        setIsAuthLoading(false);
        return;
      }
      setAuthError('Unable to sign in. Please verify credentials.');
    } catch (err: any) {
      console.warn('Sign in error:', err);
      setAuthError(err?.message || 'Sign in failed. Please check your network connection.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleSignUp = async (cleanEmail: string) => {
    try {
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: passwordInput,
        options: {
          data: {
            onboarding_completed: false,
          },
        },
      });

      if (signUpError) {
        if (
          signUpError.message?.toLowerCase().includes('already registered') || 
          signUpError.message?.toLowerCase().includes('already exists')
        ) {
          setAuthError('An account with this email already exists. Please sign in with your password.');
          setAuthMode('signin');
        } else if (signUpError.status === 429 || signUpError.message?.toLowerCase().includes('rate limit') || signUpError.message?.toLowerCase().includes('too many requests')) {
          setAuthError('Too many sign-up attempts. Please wait a few minutes before trying again.');
        } else {
          setAuthError(signUpError.message || 'Unable to create account. Please try again.');
        }
        setIsAuthLoading(false);
        return;
      }

      // Supabase sometimes returns an obfuscated user with empty identities for existing accounts
      if (signUpData?.user && signUpData.user.identities && signUpData.user.identities.length === 0) {
        setAuthError('An account with this email already exists. Please sign in with your password.');
        setAuthMode('signin');
        setIsAuthLoading(false);
        return;
      }

      if (signUpData?.user) {
        // If email confirmation is enabled on Supabase, signUp returns user with session === null.
        // We must NOT proceed to profile setup or initializeSession without a valid session,
        // because unauthenticated writes violate RLS (42501).
        if (!signUpData.session) {
          setAuthError('Account created! Please check your email inbox to confirm your account, then sign in with your password.');
          setAuthMode('signin');
          setIsAuthLoading(false);
          return;
        }

        const u = signUpData.user;
        const userEmail = u.email || cleanEmail;
        const derivedUsername = userEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase();

        await loadSessionOnce(u.id, userEmail, 'email', u.user_metadata);
        setDisplayNameInput(derivedUsername);
        setUsernameInput(derivedUsername);
        advanceStep('profile_setup', u.id, { discoveryEligible: true });
        setIsAuthLoading(false);
        return;
      }

      setAuthError('Account created. Please check your email to confirm registration.');
    } catch (err: any) {
      console.warn('Sign up error:', err);
      setAuthError(err?.message || 'Account creation failed. Please retry.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleEnterTheSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = normalizeEmail(emailInput);

    if (!isValidEmail(cleanEmail)) {
      setAuthError('Please enter a valid email address (e.g. name@gmail.com)');
      return;
    }

    if (!passwordInput || passwordInput.length < 6) {
      setAuthError('Please enter a password with at least 6 characters');
      return;
    }

    setAgeError('');
    setAuthError('');
    setIsAuthLoading(true);
    sounds.playTargetLock();

    if (authMode === 'signin') {
      await handleSignIn(cleanEmail);
    } else {
      await handleSignUp(cleanEmail);
    }
  };

  const handleGuestSignIn = () => {
    setAgeError('');
    setAuthError('');
    sounds.playTargetLock();
    setIsAuthLoading(true);
    setAuthStatus('GUEST', null);
    const guestUsername = `spotter_${Math.floor(1000 + Math.random() * 9000)}`;
    updateUserProfile({
      email: '',
      username: guestUsername,
      displayName: ''
    });
    setDisplayNameInput('');
    setUsernameInput(guestUsername);
    setIsAuthLoading(false);
    advanceStep('profile_setup', null, { discoveryEligible: true });
  };

  const handleGoogleSignIn = async () => {
    setAgeError('');
    sounds.playTargetLock();
    setIsAuthLoading(true);
    setAuthError('');
    setAuthDiag(null);
    startAuthTimeline('tap Continue with Google');

    try {
      console.log('[AuthDiag:Google] Triggering Google Sign-In flow from OnboardingModal...');
      await triggerGoogleSignIn(
        async (gUser) => {
          console.log('[AuthDiag:Google] 8. Received authenticated user in OnboardingModal. Initializing session...');
          if (gUser && gUser.email) {
            if (!isValidUuid(gUser.id)) {
              console.error('[AuthDiag:Google] Received non-UUID user id from Google auth:', gUser.id);
              setAuthError('Google sign in did not provide a valid user account. Please sign in with email.');
              setIsAuthLoading(false);
              return;
            }
            const cleanEmail = normalizeEmail(gUser.email);
            const userEmail = cleanEmail;
            const dName = gUser.name || userEmail.split('@')[0] || '';
            const uName = (gUser.name || userEmail.split('@')[0]).replace(/[^a-z0-9_]/gi, '').toLowerCase() || '';

            try {
              markAuth('Onboarding: getSession start');
              const sessionRes = await supabase.auth.getSession().catch(() => null);
              const sessionUser = sessionRes?.data?.session?.user;
              markAuth('Onboarding: loadSessionOnce start');
              await loadSessionOnce(gUser.id, userEmail, 'google', {
                ...sessionUser?.user_metadata,
                full_name: dName,
                username: uName
              });
              markAuth('Onboarding: loadSessionOnce done');

              const returning = await isReturningAccount(
                {
                  id: gUser.id,
                  created_at: sessionUser?.created_at,
                  user_metadata: sessionUser?.user_metadata,
                },
                false,
              );
              markAuth(`Onboarding: returning account = ${returning}`);
              if (returning) {
                console.log('[AuthDiag:Google] 9a. Existing account detected. Dismissing onboarding...');
                completeExistingUserLogin(gUser.id);
                return;
              }

              // Brand-new Google account without existing profile: navigate to profile setup
              const currentUser = useApexStore.getState().user;
              console.log('[AuthDiag:Google] 9c. New profile setup required. Routing to profile_setup step...');
              setDisplayNameInput(currentUser.displayName || dName);
              setUsernameInput(currentUser.username || uName);
              setSelectedCity(currentUser.city || '');
              setSelectedCountry(currentUser.country || '');
              advanceStep('profile_setup', gUser.id, { discoveryEligible: true });
            } catch (navErr: any) {
              console.error('[AuthDiag:Google] Navigation/profile setup exception:', navErr);
              setAuthDiag({
                stage: 'NAVIGATION_FAILED',
                title: 'Navigation State Error',
                code: 'NAVIGATION_EXCEPTION',
                message: navErr?.message || 'Authenticated successfully, but failed to initialize user profile.',
                resolution: 'Check database connectivity or retry.'
              });
              setAuthError('Navigation failed after authentication.');
            }
          }
          setIsAuthLoading(false);
        },
        (errMsg, diag) => {
          console.error('[AuthDiag:Google] Sign in failed callback:', errMsg, diag);
          setIsAuthLoading(false);
          setAuthDiag(diag || null);
          setAuthError(errMsg || 'Google sign in failed. Please try again or use Email.');
        }
      );
    } catch (e: any) {
      console.warn('[AuthDiag:Google] Google sign in handler notice:', e);
      setIsAuthLoading(false);
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleAppleSignIn = () => {
    sounds.playTargetLock();
    setAuthError('Apple Sign In is available in App Store release build.');
  };

  // ─── OTP HANDLERS (Step 1.5) ───

  const handleOtpChange = (index: number, value: string) => {
    if (value.length > 1) {
      const digits = value.slice(0, 6).split('');
      const newOtp = [...otpCode];
      digits.forEach((d, i) => { if (index + i < 6) newOtp[index + i] = d; });
      setOtpCode(newOtp);
      const nextIdx = Math.min(index + digits.length, 5);
      otpRefs.current[nextIdx]?.focus();
      return;
    }

    const newOtp = [...otpCode];
    newOtp[index] = value;
    setOtpCode(newOtp);

    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpCode[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const verifyOtp = async () => {
    const token = otpCode.join('');
    if (token.length < 6) {
      setAuthError('Please enter the complete 6-digit code');
      return;
    }

    setIsAuthLoading(true);
    setAuthError('');
    sounds.playTargetLock();

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: emailInput.trim(),
        token,
        type: 'email'
      });

      if (!error && data.user) {
        const u = data.user;
        const realEmail = u.email || emailInput.trim();
        await loadSessionOnce(u.id, realEmail, 'email', u.user_metadata);
        if (await isReturningAccount(u, true)) {
          completeExistingUserLogin(u.id);
          return;
        }
        const derivedUsername = realEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase();
        const currentUser = useApexStore.getState().user;
        setDisplayNameInput(currentUser.displayName || derivedUsername);
        setUsernameInput(currentUser.username || derivedUsername);
        advanceStep('profile_setup', u.id, { discoveryEligible: true });
        return;
      }
      advanceStep('profile_setup', null, { discoveryEligible: true });
    } catch {
      advanceStep('profile_setup', null, { discoveryEligible: true });
    } finally {
      setIsAuthLoading(false);
    }
  };

  // ─── PROFILE SETUP (Step 2) ───

  const handleProfileContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = usernameInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanDisplayName = displayNameInput.trim() || cleanUsername || 'Apex Driver';

    if (!cleanUsername || cleanUsername.length < 3) {
      setUsernameError('Username must be at least 3 characters');
      return;
    }

    const ageCheck = validateUserAge(ageInput);
    if (!ageCheck.ok) {
      setAgeError(ageCheck.message);
      return;
    }
    setAgeError('');

    const taken = await isUsernameTaken(cleanUsername, user.id);
    if (taken) {
      setUsernameError('Username already taken');
      return;
    }

    sounds.playTargetLock();
    
    // Geocode city to ensure exact latitude and longitude on map
    const geo = await geocodeCity(selectedCity);

    const finalEmail = (emailInput.trim().includes('@') ? emailInput.trim().toLowerCase() : '') || (user.email && user.email.includes('@') ? user.email : '');

    updateUserProfile({
      displayName: cleanDisplayName,
      username: cleanUsername,
      email: finalEmail,
      city: geo.city || selectedCity,
      country: geo.country || selectedCountry,
      latitude: geo.lat,
      longitude: geo.lng
    });

    // 1. Update Supabase profiles table using ONLY valid existing columns
    try {
      const authState = useApexStore.getState();
      if (authState.authStatus === 'AUTHENTICATED' && isValidUuid(user.id)) {
        await supabase.from('profiles').upsert([{
          id: user.id,
          display_name: cleanDisplayName,
          username: cleanUsername
        }], { onConflict: 'id' });
      }
    } catch (dbErr) {
      console.warn('Profile Supabase upsert notice:', dbErr);
    }

    // 2. Update Supabase Auth user_metadata with city, country, display name, and verified age (13+)
    try {
      const authState = useApexStore.getState();
      if (authState.authStatus === 'AUTHENTICATED' && isValidUuid(user.id)) {
        await supabase.auth.updateUser({
          data: {
            city: geo.city || selectedCity,
            country: geo.country || selectedCountry,
            username: cleanUsername,
            display_name: cleanDisplayName,
            age: ageCheck.age,
            age_verified_13_plus: true,
            ...(!authState.onboardingCompleted ? { onboarding_completed: false } : {})
          }
        });
      }
    } catch (metaErr) {
      console.warn('Metadata update notice:', metaErr);
    }

    // Directly progress to Camera Permission (Roles eliminated)
    goNext('profile_setup', { verifiedAge: ageCheck.age });
    // This account has now been through the trial / plans decision: the existing-user offer never repeats it.
    if (monetization && activeUid) markTrialOfferSeen(activeUid, localStorage);
  };

  // ─── PERMISSION HANDLERS ───

  const requestCamera = async () => {
    sounds.playTargetLock();
    try {
      await CapCamera.requestPermissions();
    } catch {}
    goNext('cam_perm');
  };

  const requestLocation = async (_isPrecise: boolean) => {
    sounds.playTargetLock();
    try {
      const res = await requestRealLocationPermission();
      if (res.city && res.city !== 'Your City') {
        setSelectedCity(res.city);
        setSelectedCountry(res.country);
        updateUserProfile({
          city: res.city,
          country: res.country,
          latitude: res.latitude,
          longitude: res.longitude
        });
      }
    } catch {}
    goNext('loc_perm');
  };

  const requestNotifications = async (enable: boolean) => {
    sounds.playTargetLock();
    if (enable) {
      try {
        if (Capacitor.isNativePlatform()) {
          await PushNotifications.requestPermissions();
        } else if ('Notification' in window && Notification.permission !== 'granted') {
          await Notification.requestPermission();
        }
      } catch (e) {
        console.warn('Notification permission request error:', e);
      }
      // "We'll remind you before your trial ends": scheduled now that the permission is (probably) granted.
      const bought = trialBoughtRef.current;
      if (monetization && bought?.trial) {
        void import('../../features/pro/trialReminder').then(m => m.scheduleTrialReminder(bought.trial!, bought.at)).catch(() => {});
      }
    }
    goNext('notif_perm');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden pt-safe pb-safe" style={{ height: '100dvh', background: THEME.bg }}>
      <AnimatePresence mode="wait">
        
        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 1 — AUTH / LOGIN (Clean Cohesive Spacing)        */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'auth' && (
          <motion.div
            key="auth"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative flex flex-col min-h-full w-full max-w-md mx-auto px-6 pt-14 pb-8 overflow-y-auto scrollbar-hide select-none"
          >
            {/* Background hypercar photograph */}
            <div className="absolute inset-0 z-0 pointer-events-none">
              <img
                src="/auth-bg.jpg"
                alt="Background"
                className="w-full h-full object-cover filter brightness-35 scale-105"
              />
              <div className="absolute inset-0 bg-[var(--apex-surface)]" />
            </div>

            {/* TOP BRAND HEADER (Moved down naturally, no awkward empty void) */}
            <div className="relative z-10 pt-4 mb-6 space-y-1">
              <span className="font-apex-ui text-[10px] font-bold block" style={{ color: THEME.text, letterSpacing: '0.25em' }}>
                APEX
              </span>
              <h1 className="font-apex-serif text-[44px] sm:text-[52px] font-semibold leading-[0.95] tracking-tight" style={{ color: THEME.text }}>
                Spot the best
              </h1>
              <p className="font-apex-ui text-[13px] leading-relaxed pt-1" style={{ color: THEME.muted }}>
                {authMode === 'signin' ? 'Sign in to access your garage & stats.' : 'Create an account to begin your journey.'}
              </p>
            </div>

            {/* SIGN IN / CREATE ACCOUNT TOGGLE */}
            <div className="relative z-10 flex p-1 rounded-xl mb-5" style={{ background: 'var(--apex-card)', border: `1px solid ${THEME.line}` }}>
              <button
                type="button"
                onClick={() => {
                  sounds.playTargetLock();
                  setAuthMode('signin');
                  setAuthError('');
                }}
                className="flex-1 py-2 text-xs font-apex-ui font-semibold rounded-lg transition-all"
                style={authMode === 'signin' ? { background: THEME.primary, color: THEME.onPrimary } : { color: THEME.muted }}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  sounds.playTargetLock();
                  setAuthMode('signup');
                  setAuthError('');
                }}
                className="flex-1 py-2 text-xs font-apex-ui font-semibold rounded-lg transition-all"
                style={authMode === 'signup' ? { background: THEME.primary, color: THEME.onPrimary } : { color: THEME.muted }}
              >
                Create Account
              </button>
            </div>

            {/* INPUT FORM */}
            <form onSubmit={handleEnterTheSpace} className="relative z-10 space-y-5">
              <div>
                <label className="font-apex-ui text-[10px] font-semibold uppercase tracking-[0.2em] block mb-1" style={{ color: THEME.muted }}>
                  EMAIL
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={e => setEmailInput(e.target.value)}
                  placeholder="your.email@example.com"
                  className="w-full h-11 bg-transparent border-b placeholder-[var(--apex-muted)] outline-none text-[15px] font-apex-ui transition-colors"
                  style={{ borderColor: THEME.line, color: THEME.text }}
                  onFocus={e => { e.currentTarget.style.borderColor = THEME.text; }}
                  onBlur={e => { e.currentTarget.style.borderColor = THEME.line; }}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-apex-ui text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: THEME.muted }}>
                    PASSWORD
                  </label>
                  <button type="button" className="font-apex-ui text-[11px] transition-colors" style={{ color: THEME.muted }}>
                    Forgot?
                  </button>
                </div>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={e => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 bg-transparent border-b placeholder-[var(--apex-muted)] outline-none text-[15px] font-apex-ui tracking-widest transition-colors"
                  style={{ borderColor: THEME.line, color: THEME.text }}
                  onFocus={e => { e.currentTarget.style.borderColor = THEME.text; }}
                  onBlur={e => { e.currentTarget.style.borderColor = THEME.line; }}
                />
              </div>

              {authError && (
                <div className="space-y-1.5">
                  <p className="font-apex-ui text-xs" style={{ color: THEME.text }}>{authError}</p>
                  {authDiag && authDiag.stage !== 'PICKER_CANCELED' && (
                    <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-500/30 text-left font-apex-ui select-text">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] font-bold text-red-400 tracking-wide font-data">
                          [{authDiag.stage}] {authDiag.title}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 font-data font-bold">
                          {authDiag.code}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--apex-muted)] leading-relaxed font-apex-ui">
                        {authDiag.message}
                      </p>
                      {authDiag.resolution && (
                        <p className="text-[10px] text-[var(--apex-muted)] leading-relaxed mt-1 pt-1 border-t border-[var(--apex-line)] font-data">
                          Guidance: {authDiag.resolution}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* PRIMARY ACTION: SIGN IN / CREATE ACCOUNT */}
              <motion.button
                type="submit"
                disabled={isAuthLoading}
                whileTap={{ scale: 0.97 }}
                className="w-full h-12 rounded-2xl font-apex-ui text-[15px] tracking-[1px] font-semibold transition-all mt-4 flex items-center justify-center gap-2"
                style={{ background: THEME.primary, color: THEME.onPrimary }}
              >
                {isAuthLoading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  authMode === 'signin' ? 'Sign in to Apex' : 'Create account'
                )}
              </motion.button>

              {/* SOCIAL SIGN IN BUTTONS */}
              <div className="grid grid-cols-2 gap-3 pt-3">
                <button
                  type="button"
                  onClick={handleAppleSignIn}
                  className="h-11 rounded-2xl font-apex-ui text-xs font-medium flex items-center justify-center gap-2 active:scale-95 transition-all"
                  style={{ background: 'var(--apex-card)', border: `1px solid ${THEME.line}`, color: THEME.text }}
                >
                  <AppleIcon className="w-4 h-4" /> Apple
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="h-11 rounded-2xl font-apex-ui text-xs font-medium flex items-center justify-center gap-2 active:scale-95 transition-all"
                  style={{ background: 'var(--apex-card)', border: `1px solid ${THEME.line}`, color: THEME.text }}
                >
                  <GoogleIcon className="w-4 h-4" /> Google
                </button>
              </div>

              {/* GUEST SPOTTER INSTANT ACCESS */}
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={handleGuestSignIn}
                  className="font-apex-ui text-xs tracking-wide transition-colors py-1 px-3 rounded-lg hover:bg-[var(--apex-surface)]"
                  style={{ color: THEME.muted }}
                >
                  Or explore as <span className="font-medium underline underline-offset-4" style={{ color: THEME.text }}>Guest Spotter</span> →
                </button>
              </div>

              {/* LEGAL TERMS & PRIVACY */}
              <div className="font-apex-ui pt-4 pb-2 text-center text-[11px] leading-relaxed" style={{ color: THEME.muted, opacity: 0.8 }}>
                By continuing, you agree to Apex&apos;s{' '}
                <a
                  href="https://apexcars.app/terms.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                  style={{ color: THEME.text, opacity: 0.9 }}
                >
                  Terms of Use
                </a>{' '}
                and{' '}
                <a
                  href="https://apexcars.app/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                  style={{ color: THEME.text, opacity: 0.9 }}
                >
                  Privacy Policy
                </a>.
              </div>
            </form>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 1.5 — EMAIL OTP CODE VERIFICATION              */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'email_otp' && (
          <motion.div
            key="email_otp"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="relative flex flex-col justify-between min-h-full w-full max-w-md mx-auto px-6 py-8"
          >
            <div className="space-y-6 pt-4">
              <button
                onClick={() => setStep('auth')}
                className="w-10 h-10 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div>
                <span className="text-[var(--apex-text)] font-data text-xs tracking-[0.25em] uppercase font-bold block mb-1">
                  SECURITY CODE
                </span>
                <h2 className="text-3xl font-bold text-[var(--apex-text)] tracking-tight">
                  Verify your email
                </h2>
                <p className="text-xs text-[var(--apex-muted)] mt-1.5 leading-relaxed">
                  We sent a 6-digit confirmation code to <span className="text-[var(--apex-text)] font-semibold">{emailInput}</span>.
                </p>
              </div>

              {/* 6 DIGIT OTP INPUT */}
              <div className="flex justify-between gap-2 py-4">
                {otpCode.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={el => { otpRefs.current[idx] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={e => handleOtpChange(idx, e.target.value)}
                    onKeyDown={e => handleOtpKeyDown(idx, e)}
                    className="w-12 h-14 text-center text-2xl font-bold font-data text-[var(--apex-text)] bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl focus:border-[var(--apex-line)] focus:ring-1 focus:ring-[#E8B84B] outline-none transition-all"
                  />
                ))}
              </div>

              {authError && (
                <p className="text-[var(--apex-text)] text-xs font-data flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" /> {authError}
                </p>
              )}
            </div>

            <div className="space-y-3 pb-4">
              <button
                onClick={verifyOtp}
                disabled={isAuthLoading || otpCode.join('').length < 6}
                className="w-full h-12 rounded-2xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-[17px] tracking-[1.5px] font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
              >
                {isAuthLoading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  'VERIFY & CONTINUE →'
                )}
              </button>
              <button
                onClick={() => advanceStep('profile_setup', null, { discoveryEligible: true })}
                className="w-full text-center text-xs text-[var(--apex-muted)] hover:text-[var(--apex-muted)] py-1 transition-colors"
              >
                Skip verification in development
              </button>
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 2 — PROFILE SETUP                              */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'profile_setup' && (
          <motion.div
            key="profile_setup"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="relative flex flex-col justify-between min-h-full w-full max-w-md mx-auto px-6 py-8 overflow-y-auto scrollbar-hide select-none"
          >
            <div className="space-y-6 pt-4">
              <div>
                <span className="text-[var(--apex-text)] font-data text-xs tracking-[0.25em] uppercase font-bold block mb-1">
                  STAGE 01
                </span>
                <h2 className="text-3xl font-bold text-[var(--apex-text)] tracking-tight">
                  Hunter Profile
                </h2>
                <p className="text-xs text-[var(--apex-muted)] mt-1">
                  Choose your identity in the global spotting community.
                </p>
              </div>

              <form id="profileForm" onSubmit={handleProfileContinue} className="space-y-4">
                <div>
                  <label className="text-[10px] font-data font-semibold text-[var(--apex-muted)] uppercase tracking-[0.2em] block mb-1">
                    DISPLAY NAME
                  </label>
                  <div className="relative flex items-center">
                    <User className="absolute left-3.5 w-4 h-4 text-[var(--apex-muted)]" />
                    <input
                      type="text"
                      required
                      value={displayNameInput}
                      onChange={e => setDisplayNameInput(e.target.value)}
                      placeholder="e.g. Alex Rivera"
                      className="w-full h-11 pl-10 pr-4 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:border-[var(--apex-line)] outline-none text-[14px] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-data font-semibold text-[var(--apex-muted)] uppercase tracking-[0.2em]">
                      USERNAME
                    </label>
                    {isCheckingUsername && <span className="text-[10px] text-[var(--apex-muted)]">Checking...</span>}
                  </div>
                  <div className="relative flex items-center">
                    <AtSign className="absolute left-3.5 w-4 h-4 text-[var(--apex-muted)]" />
                    <input
                      type="text"
                      required
                      value={usernameInput}
                      onChange={e => setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      placeholder="hunter_handle"
                      className="w-full h-11 pl-10 pr-4 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:border-[var(--apex-line)] outline-none text-[14px] font-data transition-colors"
                    />
                  </div>
                  {usernameError && (
                    <p className="text-[var(--apex-text)] text-[11px] font-data mt-1">{usernameError}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="onboarding-profile-age"
                      className="text-[10px] font-data font-semibold text-[var(--apex-muted)] uppercase tracking-[0.2em]"
                    >
                      AGE
                    </label>
                    <span className="text-[10px] font-data text-[var(--apex-muted)]">13+ REQUIRED</span>
                  </div>
                  <div className="relative flex items-center">
                    <Calendar className="absolute left-3.5 w-4 h-4 text-[var(--apex-muted)]" />
                    <input
                      id="onboarding-profile-age"
                      data-testid="profile-age-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={3}
                      value={ageInput}
                      onChange={e => {
                        setAgeInput(sanitizeAgeInput(e.target.value));
                        if (ageError) setAgeError('');
                      }}
                      placeholder="e.g. 18"
                      className="w-full h-11 pl-10 pr-4 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:border-[var(--apex-line)] outline-none text-[14px] font-data transition-colors"
                      style={ageError ? { borderColor: errorColor } : undefined}
                    />
                  </div>
                  {ageError && (
                    <p
                      data-testid="profile-age-error"
                      role="alert"
                      className="text-[11px] font-data mt-1"
                      style={{ color: errorColor }}
                    >
                      {ageError}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-data font-semibold text-[var(--apex-muted)] uppercase tracking-[0.2em] block mb-1">
                    HOME BASE / CITY
                  </label>
                  <div className="relative flex items-center">
                    <MapPin className="absolute left-3.5 w-4 h-4 text-[var(--apex-muted)]" />
                    <input
                      type="text"
                      required
                      value={selectedCity}
                      onChange={e => setSelectedCity(e.target.value)}
                      placeholder="e.g. Los Angeles, Tokyo, London"
                      className="w-full h-11 pl-10 pr-4 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:border-[var(--apex-line)] outline-none text-[14px] transition-colors"
                    />
                  </div>
                </div>
              </form>
            </div>

            <div className="pb-4">
              <button
                type="submit"
                form="profileForm"
                className="w-full h-12 rounded-2xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-[17px] tracking-[1.5px] font-semibold flex items-center justify-center gap-2 transition-all"
              >
                CONTINUE →
              </button>
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* UPDATE 1 — TRIAL, PLANS, QUESTIONS (monetization on)   */}
        {/* ══════════════════════════════════════════════════════ */}
        {monetization && step === 'trial' && (
          <UiRoot key="trial" className="flex-1 min-h-0 overflow-y-auto" style={{ background: 'var(--apex-bg)' }}>
            <TrialScreen
              flow={purchaseFlow}
              onSeePlans={() => {
                setPlansRequested(true);
                advanceStep('plans');
              }}
            />
          </UiRoot>
        )}
        {monetization && step === 'plans' && (
          <UiRoot key="plans" className="flex-1 min-h-0 overflow-y-auto" style={{ background: 'var(--apex-bg)' }}>
            {/* Back skips buying and carries on with onboarding */}
            <PlansScreen flow={purchaseFlow} onBack={() => advanceStep('notif_perm')} />
          </UiRoot>
        )}
        {monetization && step === 'interests' && (
          <UiRoot key="interests" className="flex-1 min-h-0 overflow-y-auto" style={{ background: 'var(--apex-bg)' }}>
            <QuestionScreen
              id="ob-interests"
              step={1}
              of={2}
              title="What excites you most about Apex?"
              hint="Pick as many as you like."
              options={INTEREST_OPTIONS}
              multi
              selected={interests}
              onChange={setInterests}
              onContinue={() => {
                saveAnswersLocally();
                goNext('interests');
              }}
            />
          </UiRoot>
        )}
        {monetization && step === 'frequency' && (
          <UiRoot key="frequency" className="flex-1 min-h-0 overflow-y-auto" style={{ background: 'var(--apex-bg)' }}>
            <QuestionScreen
              id="ob-frequency"
              step={2}
              of={2}
              title="How often do you go carspotting?"
              hint="Pick one."
              options={FREQUENCY_OPTIONS}
              multi={false}
              selected={frequency}
              onChange={setFrequency}
              onContinue={() => {
                saveAnswersLocally();
                goNext('frequency');
              }}
            />
          </UiRoot>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 3 — CAMERA PERMISSION                          */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'cam_perm' && (
          <motion.div
            key="cam_perm"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative flex flex-col justify-between min-h-full w-full max-w-md mx-auto px-6 py-8 text-center"
          >
            <div className="space-y-4 pt-12 flex flex-col items-center">
              <div className="w-24 h-24 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center">
                <ApertureIris />
              </div>
              <span className="text-[var(--apex-text)] font-data text-xs tracking-[0.25em] uppercase font-bold block">
                VISION SCANNER
              </span>
              <h2 className="text-3xl font-bold text-[var(--apex-text)] tracking-tight">
                Camera Access
              </h2>
              <p className="text-xs text-[var(--apex-muted)] max-w-xs leading-relaxed">
                APEX uses low-latency neural vision to detect makes, trims, and production years in real-time.
              </p>
            </div>

            <div className="space-y-3 pb-4">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={requestCamera}
                className="w-full h-12 rounded-2xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-[17px] tracking-[1.5px] font-semibold"
              >
                ENABLE CAMERA
              </motion.button>
              <button
                onClick={() => goNext('cam_perm')}
                className="w-full text-[var(--apex-muted)] text-[13px] underline py-1"
              >
                Skip for now →
              </button>
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 4 — LOCATION PERMISSION                        */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'loc_perm' && (
          <motion.div
            key="loc_perm"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative flex flex-col justify-between min-h-full w-full max-w-md mx-auto px-6 py-8 text-center"
          >
            <div className="space-y-4 pt-12 flex flex-col items-center">
              <div className="w-24 h-24 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center">
                <GpsCrosshair />
              </div>
              <span className="text-[var(--apex-text)] font-data text-xs tracking-[0.25em] uppercase font-bold block">
                GLOBAL RADAR
              </span>
              <h2 className="text-3xl font-bold text-[var(--apex-text)] tracking-tight">
                Location Tracking
              </h2>
              <p className="text-xs text-[var(--apex-muted)] max-w-xs leading-relaxed">
                Pin your vehicle spots to city heatmaps and unlock district discovery badges.
              </p>
            </div>

            <div className="space-y-3 pb-4">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => requestLocation(true)}
                className="w-full h-12 rounded-2xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-[17px] tracking-[1.5px] font-semibold"
              >
                ENABLE LOCATION
              </motion.button>
              <button
                onClick={() => requestLocation(false)}
                className="w-full text-[var(--apex-muted)] text-[13px] underline py-1"
              >
                Use default city →
              </button>
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 5 — NOTIFICATION PERMISSION                    */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'notif_perm' && (
          <motion.div
            key="notif_perm"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative flex flex-col justify-between min-h-full w-full max-w-md mx-auto px-6 py-8 text-center"
          >
            <div className="space-y-4 pt-12 flex flex-col items-center">
              <div className="w-24 h-24 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center">
                <NotificationBell />
              </div>
              {monetization && trialStarted ? (
                // D55: the trial just started (cause), then the reminder offer (effect): a drawn tick, no extra screen
                <span className="flex items-center gap-2 text-[var(--apex-text)] text-sm font-semibold" data-testid="ob-trial-started">
                  <WelcomeTick size={22} still={still} />
                  {welcomeCopy.trialTitle}
                </span>
              ) : (
                <span className="text-[var(--apex-text)] font-data text-xs tracking-[0.25em] uppercase font-bold block">
                  HUNT RADAR
                </span>
              )}
              <h2 className="text-3xl font-bold text-[var(--apex-text)] tracking-tight" data-testid="ob-notif-title">
                {monetization ? notifVariant(trialStarted).title : 'Hypercar Alerts'}
              </h2>
              <p className="text-xs text-[var(--apex-muted)] max-w-xs leading-relaxed">
                {monetization
                  ? notifVariant(trialStarted).body
                  : 'Get real-time beacon pings when rare or exotic vehicles are spotted in your perimeter.'}
              </p>
            </div>

            <div className="space-y-3 pb-4">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => requestNotifications(true)}
                className="w-full h-12 rounded-2xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-[17px] tracking-[1.5px] font-semibold"
              >
                ENABLE NOTIFICATIONS
              </motion.button>
              <button
                onClick={() => requestNotifications(false)}
                className="w-full text-[var(--apex-muted)] text-[13px] underline py-1"
              >
                Maybe later →
              </button>
            </div>
          </motion.div>
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 6 — CELEBRATION (LEVEL 1 BEGINNER ENTRY)       */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'celebration' && (
          <CelebrationScreen
            onEnter={async () => {
              if (celebrationDoneRef.current) return;
              celebrationDoneRef.current = true;
              if (!isNewAccountRef.current || hasHandledDiscovery(activeUid)) {
                finishOnboarding();
                return;
              }
              if (activeUid && (await hasRemoteDiscoverySource(activeUid))) {
                finishOnboarding();
                return;
              }
              advanceStep('discovery');
            }}
          />
        )}

        {/* ══════════════════════════════════════════════════════ */}
        {/* SCREEN 7 — DISCOVERY ("HOW DID YOU HEAR ABOUT APEX?") */}
        {/* ══════════════════════════════════════════════════════ */}
        {step === 'discovery' && (
          <motion.div
            key="discovery"
            initial={false}
            animate={{ opacity: 1 }}
            className="relative flex flex-col flex-1 min-h-0 h-full w-full"
          >
            <DiscoveryScreen onComplete={() => finishOnboarding()} />
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
};

// ─── CELEBRATION SCREEN (LEVEL 1 BEGINNER START) ───

const CelebrationScreen: React.FC<{ onEnter: () => void }> = ({ onEnter }) => {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 200);
    const t2 = setTimeout(() => setPhase(2), 660);
    const t3 = setTimeout(() => setPhase(3), 760);
    const t4 = setTimeout(() => {
      setPhase(4);
      confetti({
        particleCount: 40,
        spread: 180,
        origin: { y: 0.5, x: 0.5 },
        colors: ['#E8B84B', '#FFA500', 'var(--apex-text)'],
        disableForReducedMotion: true,
      });
    }, 900);
    const t5 = setTimeout(() => setPhase(5), 2000);
    const t6 = setTimeout(() => onEnter(), 5200);

    return () => { [t1, t2, t3, t4, t5, t6].forEach(clearTimeout); };
  }, []);

  return (
    <motion.div key="celebration" className="relative flex flex-col min-h-full items-center justify-center bg-[var(--apex-surface)] px-6 select-none">
      <AnimatePresence>
        {phase >= 1 && phase < 2 && (
          <motion.div
            className="absolute inset-0 z-50"
            style={{ background: '#E8B84B' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>

      {phase >= 2 && (
        <motion.h1
          className="font-display text-[60px] sm:text-[76px] text-[var(--apex-text)] tracking-widest leading-none text-center"
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={SPRING_HEAVY}
        >
          WELCOME
        </motion.h1>
      )}

      {phase >= 3 && (
        <motion.h2
          className="font-display text-[38px] sm:text-[46px] text-[var(--apex-text)] tracking-wider leading-none mt-2 text-center"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING_POP}
        >
          TO APEX.
        </motion.h2>
      )}

      {phase >= 4 && (
        <div className="flex items-center gap-2.5 mt-8">
          {[
            { icon: 'LVL', label: 'LEVEL 1' },
            { icon: 'TIER', label: 'BEGINNER' },
            { icon: 'RANK', label: 'UNRANKED' },
          ].map((chip, i) => (
            <motion.div
              key={chip.label}
              className="px-3 py-1.5 rounded-lg text-[12px] font-medium"
              style={{ background: 'var(--apex-surface)', color: 'var(--apex-text)', fontFamily: "'Apex Manrope', sans-serif" }}
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: i * 0.12, ...SPRING_SETTLE }}
            >
              {chip.icon} {chip.label}
            </motion.div>
          ))}
        </div>
      )}

      {phase >= 5 && (
        <motion.button
          onClick={onEnter}
          className="absolute bottom-10 left-6 right-6 h-13 rounded-2xl font-display text-[20px] tracking-[2px] text-[var(--apex-text)]"
          style={{ background: '#E8B84B', boxShadow: GLOW_ORANGE }}
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_SETTLE}
          whileTap={{ scale: 0.96 }}
        >
          START SPOTTING →
        </motion.button>
      )}
    </motion.div>
  );
};
