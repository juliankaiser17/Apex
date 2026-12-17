/**
 * Item 2 (1.1.1): the sign-in timeline keeps request paths only. Offline. Part of npm run test:onboarding.
 */
import { readFileSync } from 'node:fs';
import { requestLabel } from '../../src/features/auth/authTimelineLabel';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const SB = 'https://nxrtnexhyieiszgglhbn.supabase.co';
const U = 'd168e77d-fae0-4eb4-85e7-466a65cac6e8';

check('rpc path', requestLabel('POST', `${SB}/rest/v1/rpc/get_my_profile?select=id,username`) === 'POST rest/v1/rpc/get_my_profile');
check('token exchange: no query string', requestLabel('POST', `${SB}/auth/v1/token?grant_type=id_token`) === 'POST auth/v1/token');
const filtered = requestLabel('GET', `${SB}/rest/v1/profiles?id=eq.${U}&email=eq.someone%40gmail.com`);
check('filters with ids and e-mails dropped', filtered === 'GET rest/v1/profiles' && !String(filtered).includes(U), filtered);
const storage = requestLabel('GET', `${SB}/storage/v1/object/public/social-media/${U}/avatar_1.jpg`);
check('storage path: cut to 4 segments, no user id', storage === 'GET storage/v1/object/public' && !String(storage).includes(U), storage);
check('id in a path segment replaced', requestLabel('GET', `${SB}/rest/v1/${U}`) === 'GET rest/v1/:id');
check('our API on Vercel', requestLabel('post', 'https://apex-spotter.vercel.app/api/account/import-avatar') === 'POST vercel/api/account/import-avatar');
check('other hosts not recorded', requestLabel('GET', 'https://lh3.googleusercontent.com/a/x') === null && requestLabel('GET', 'https://evil.supabase.co.example.com/x') === null);
check('garbage url', requestLabel('GET', 'http://[') === null);

// wiring
const tl = readFileSync('src/features/auth/authTimeline.ts', 'utf8');
const google = readFileSync('src/services/googleAuthService.ts', 'utf8');
const onb = readFileSync('src/components/onboarding/OnboardingModal.tsx', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');
const settings = readFileSync('src/features/settings/SettingsScreen.tsx', 'utf8');
check('records only for 3 minutes after the tap', /WINDOW_MS = 180_000/.test(tl) && tl.includes('if (!active()) return inner(input, init);'));
check('Google steps marked', ['plugin init start', 'account picker opened', 'account picker returned', 'signInWithIdToken start', 'signInWithIdToken returned'].every(s => google.includes(s)));
check('tap starts the timeline; session load and steps marked',
  onb.includes("startAuthTimeline('tap Continue with Google')") && onb.includes('loadSessionOnce done') && onb.includes('Onboarding on screen:'));
check('App listener and its session load marked', app.includes('App listener: ${event}') && app.includes('App listener: initializeSession done'));
check('App still mounts the scanner', app.includes('<ScannerModal'));
check('Settings: hidden behind 5 footer taps', settings.includes('taps.current.length >= 5') && settings.includes('readAuthTimeline()'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
