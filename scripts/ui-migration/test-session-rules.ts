/**
 * D60 sign-in session rules: offline checks.
 * Run: tsx scripts/ui-migration/test-session-rules.ts (part of npm run test:onboarding)
 */
import { readFileSync } from 'node:fs';
import {
  ESTABLISHED_NAME_MIN_AGE_MS,
  isPlaceholderUsername,
  profileAnswered,
  profileLooksEstablished,
  sessionAlreadyLoaded,
} from '../../src/features/auth/sessionRules';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

const NOW = Date.parse('2026-12-15T14:03:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

// ── Placeholder names ──
check('hunter_ name is a placeholder', isPlaceholderUsername('hunter_d168e77d'));
check('spotter_ name is a placeholder', isPlaceholderUsername('spotter_ab12'));
check('missing name is a placeholder', isPlaceholderUsername(null) && isPlaceholderUsername(''));
check('chosen name is not a placeholder', !isPlaceholderUsername('in_spotter'));

// ── Established profile ──
// The 2026-12-15 case: account one minute old, name taken from the email, no progress.
check('new account with an email-derived name is NOT established',
  !profileLooksEstablished({ username: 'inxxxxxxxxxxxxx', xp: 0, level: 1, total_spots: 0, created_at: ago(1 * MIN) }, NOW));
check('new account with the server placeholder is not established',
  !profileLooksEstablished({ username: 'hunter_d168e77d', xp: 0, level: 1, total_spots: 0, created_at: ago(1 * MIN) }, NOW));
check('older account with a chosen name is established',
  profileLooksEstablished({ username: 'carfan', xp: 0, level: 1, total_spots: 0, created_at: ago(30 * DAY) }, NOW));
check('name alone just under a day old is not established',
  !profileLooksEstablished({ username: 'carfan', created_at: ago(ESTABLISHED_NAME_MIN_AGE_MS - MIN) }, NOW));
check('name alone just over a day old is established',
  profileLooksEstablished({ username: 'carfan', created_at: ago(ESTABLISHED_NAME_MIN_AGE_MS + MIN) }, NOW));
check('chosen name with no creation time is not established',
  !profileLooksEstablished({ username: 'carfan', xp: 0 }, NOW));
check('progress counts even on a new account (XP)', profileLooksEstablished({ username: 'hunter_x', xp: 50, created_at: ago(MIN) }, NOW));
check('progress counts even on a new account (level)', profileLooksEstablished({ level: 2, created_at: ago(MIN) }, NOW));
check('progress counts even on a new account (spots)', profileLooksEstablished({ total_spots: 1, created_at: ago(MIN) }, NOW));
check('no profile is not established', !profileLooksEstablished(null, NOW) && !profileLooksEstablished(undefined, NOW));

// ── Profile answered ──
check('a row is an answer', profileAnswered({ data: { id: 'x' }, error: null } as any));
check('"no row" is an answer', profileAnswered({ data: null, error: null } as any));
check('a timeout is not an answer', !profileAnswered({ data: null, error: new Error('TIMEOUT') } as any));
check('a server error is not an answer', !profileAnswered({ data: null, error: { code: '500' } } as any));
check('nothing is not an answer', !profileAnswered(null) && !profileAnswered(undefined));

// ── Session already loaded ──
const uid = 'd168e77d-fae0-4eb4-85e7-466a65cac6e8';
check('loaded for the same user', sessionAlreadyLoaded({ authStatus: 'AUTHENTICATED', user: { id: uid } }, uid));
check('still loading is not loaded', !sessionAlreadyLoaded({ authStatus: 'AUTHENTICATED_PROFILE_LOADING', user: { id: uid } }, uid));
check('another user is not loaded', !sessionAlreadyLoaded({ authStatus: 'AUTHENTICATED', user: { id: 'other' } }, uid));
check('guest is not loaded', !sessionAlreadyLoaded({ authStatus: 'GUEST', user: { id: uid } }, uid));

// ── Wiring (source checks) ──
const modal = readFileSync('src/components/onboarding/OnboardingModal.tsx', 'utf8');
check('onboarding loads the session only through loadSessionOnce',
  (modal.match(/initializeSession\(/g) ?? []).length === 1 && (modal.match(/await loadSessionOnce\(/g) ?? []).length === 4,
  { initializeSession: (modal.match(/initializeSession\(/g) ?? []).length, loadSessionOnce: (modal.match(/await loadSessionOnce\(/g) ?? []).length });
check('loadSessionOnce checks sessionAlreadyLoaded first', /if \(sessionAlreadyLoaded\(store, uid\)\) return;\s*await store\.initializeSession/.test(modal));

const store = readFileSync('src/store/useApexStore.ts', 'utf8');
check('store imports the session rules', store.includes("from '../features/auth/sessionRules'"));
check('store waits longer for a slow profile before giving up', /PROFILE_EXTRA_WAIT_MS/.test(store) && /Promise\.resolve\(\s*supabase\s*\.rpc\('get_my_profile'\)/.test(store));
check('store creates a profile only when the server said there is none', store.includes('if (!profile && profileWasAnswered && isValidUuid(userId))'));
check('store decides "existing user" from profileLooksEstablished', store.includes('profileLooksEstablished(profile)'));
check('store keeps the profile write on the phone when the profile is unknown', store.includes('await registerOrUpdateUser(mergedUser, { syncServer: profileWasAnswered });'));
const users = readFileSync('src/services/userService.ts', 'utf8');
check('registerOrUpdateUser skips the server write only when told to', users.includes('if (opts.syncServer !== false && isValidUuid(updatedProfile.id))'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
