# D60: protected edit to `src/store/useApexStore.ts` (sign-in profile load)

Needs a guard lift on `src/store/useApexStore.ts` only. Nothing else protected changes. Same commit pattern as window 9:
protected-file commit (`--no-verify`), re-protect commit (checksums + BASE_COMMIT, `--no-verify`), then GUARD_COMMIT normally.

## Why
Google sign-up of account `d168e77d` on 2026-12-15, from the Supabase request log:
- The profile request reached the server 5 s after sign-in. The store had already given up at 4 s and taken "no answer"
  as "no profile".
- It then wrote a username made from the email over the server's `hunter_…` placeholder.
- The next session load read that name as a returning user. Onboarding was skipped, onboarding was marked finished,
  Home opened ~50 s after sign-in, and the Pro trial offer opened over Home.

## The rules (new, unprotected, tested): `src/features/auth/sessionRules.ts`
- `profileAnswered(res)`: a row or a clear "no row" is an answer; a timeout or an error is not.
- `profileLooksEstablished(profile)`: progress (XP, level > 1, spots) always counts. A chosen-looking username counts
  only on an account older than a day.
- `PROFILE_EXTRA_WAIT_MS` = 10 s: extra wait for a profile request that missed the first 4 s.

## The edits (7 hunks)

1. Import, after the `scanLimit` import:
   ```ts
   import { PROFILE_EXTRA_WAIT_MS, profileAnswered, profileLooksEstablished } from '../features/auth/sessionRules';
   ```
2. Next to `let garage: any[] | null = null;`:
   ```ts
   let profileWasAnswered = false;
   ```
3. The profile request is wrapped once (a query builder re-sends on every `then`), and a timeout waits longer for the
   same request:
   ```ts
   const profilePromise = Promise.resolve(supabase
     .rpc('get_my_profile')
     .select(fullColumns)
     .maybeSingle());
   …
   let res = await Promise.race([profilePromise, profileTimeout]);
   if (res?.error?.message === 'TIMEOUT') {
     // D60: a slow answer is not "no profile". Wait a little longer for the same request.
     res = await Promise.race([profilePromise, new Promise<any>((resolve) =>
       setTimeout(() => resolve({ data: null, error: new Error('TIMEOUT') }), PROFILE_EXTRA_WAIT_MS))]);
   }
   ```
4. After `if (res?.data) profile = res.data;`:
   ```ts
   profileWasAnswered = profileAnswered(res);
   ```
5. The profile is created only when the server said there is none:
   `if (!profile && isValidUuid(userId)) {` → `if (!profile && profileWasAnswered && isValidUuid(userId)) {`
6. "Existing user" uses the rule. The `(profile && ( username… || xp… || level… || total_spots… ))` block becomes
   `profileLooksEstablished(profile)`. The garage, cached-progress and saved-onboarding checks stay as they are.
7. The profile write stays on the phone when the profile is unknown:
   `await registerOrUpdateUser(mergedUser);` → `await registerOrUpdateUser(mergedUser, { syncServer: profileWasAnswered });`
   (`registerOrUpdateUser` gained the option in `src/services/userService.ts`, unprotected.)

## Effect
- Slow network: the app waits up to 14 s for the profile instead of 4 s, so a new account keeps its placeholder name
  and goes through onboarding.
- Offline: no profile row is created and no guessed name is sent. The account still isn't treated as existing unless it
  has progress, cards on the phone, or the saved onboarding flag.
- A returning user is unchanged: their account has a server flag (`onboarding_completed`), progress, or a name older
  than a day.
- No scan code is touched: `record_car_scan`, the dedupe and `canStartScan` are unchanged.

## Tests
`npm run test:onboarding` runs `scripts/ui-migration/test-session-rules.ts`. It covers the rules, plus source checks
that each of the 7 hunks is in place.
