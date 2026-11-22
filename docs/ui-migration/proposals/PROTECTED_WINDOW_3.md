# Protected-change window 3: Pro must not buy XP + own profile through get_my_profile (L6) — PROPOSAL, NOT APPLIED

Status: written 2026-11-22. Owner chose this route (AskUserQuestion, 2026-11-22: "Window 3: remove XP"). Nothing below
is edited until the owner lifts the guard and says "guard lifted". DECISIONS D27 (found), D28 (Part C).

## 1. Why
In the protected store, `user.isPremium` gives **+10 % XP on every discovery** (the old "Enthusiast perk"). Apex Pro
must set `isPremium` from the server (it is what lifts the phone's own 10-scan gate, so a Pro user can reach the
server's 30), but then Pro would sell XP, against the ground rule "never sell winning" (C0). So the bonus goes first.
`isPremium` keeps its two other effects: no phone scan gate (the server still caps Pro at 30) and the Enthusiast-only
card skins (looks; allowed by C0).

## 2. The protected diff — `src/store/useApexStore.ts` (one block, 4 lines out)
Search for the comment `// Enthusiast perk: +10% XP on every discovery.` (inside `addCardToGarage`, after the
`record_car_scan` fallback `catch`):
```diff
-    // Enthusiast perk: +10% XP on every discovery.
-    if (get().user.isPremium) {
-      authoritativeXp = Math.round(authoritativeXp * 1.1);
-    }
-
     const authoritativeCard: CarCard = {
```
Nothing else in the store changes. `git diff --stat src/store/useApexStore.ts` must show 5 deletions, 0 insertions.
Note: the server's `record_car_scan` never applied this bonus, so server XP is unchanged; only the phone's number for a
Pro user drops back to the server's.

## 2b. L6 in the same file and window — the store reads its own profile through `get_my_profile()`
(SECURITY_AUDIT L6, DECISIONS D30; needs `db/migrations/2026-11-22_get_my_profile.sql` applied first.) In
`initializeSession`, the two own-profile reads (search for `.select(fullColumns)` and `.select(coreColumns)`):
```diff
           const profilePromise = supabase
-            .from('profiles')
-            .select(fullColumns)
-            .eq('id', userId)
+            .rpc('get_my_profile')
+            .select(fullColumns)
             .maybeSingle();
```
```diff
             res = await supabase
-              .from('profiles')
-              .select(coreColumns)
-              .eq('id', userId)
+              .rpc('get_my_profile')
+              .select(coreColumns)
               .maybeSingle();
```
`get_my_profile()` returns only the caller's row (`auth.uid()`, the same id as `userId` on this path), with the same
columns, so nothing else in the store changes. The profile writes (update, the create-if-missing upsert of id /
username / display name) keep working after step 2 (PGlite: `test-profile-columns-sql.mjs`). With both diffs,
`git diff --stat src/store/useApexStore.ts` shows 9 deletions, 4 insertions.

## 3. Not protected, in the same window (after the store edit)
- `src/features/pro/proStatus.ts`: after each refresh, `useApexStore.setState({ user: { ...user, isPremium: isPro,
  premiumUntil: undefined } })` when the value differs (server Pro on → true; off, expired, signed out → false).
- `src/features/pro/mockPremiumReset.ts`: removed, and its call in `App.tsx`; `proStatus` now owns `isPremium` (a value
  set by hand on a phone is put back to the server's at the next refresh, and the server caps scans anyway).
- e2e: the Part C test expects `isPremium` true for server Pro, false for expired / guest; the review-fix-4 test still
  passes (a saved mock value is cleared because the server says not Pro).
- Scanner suite must stay 12/15.

## 4. Lifting the guard for exactly this file (owner) — by text
1. `.claude/settings.json`, `permissions.deny`: delete the line `"Edit(/src/store/useApexStore.ts)",`.
2. `docs/ui-migration/PROTECTED_FILES.md`: put `# ` at the **start** of the line that begins with
   `src/store/useApexStore.ts`.
3. Restart Claude Code, say "guard lifted". I check the hook allows only this file, apply section 2, put the guard back
   (`git checkout -- .claude/settings.json docs/ui-migration/PROTECTED_FILES.md`), then section 3, gate, commits A / B / C
   as in windows 1 and 2.

## 5. Until window 3 is applied
Pro works on the server (30 scans a day through `/api/analyze`), but the phone's own gate still stops a Pro user at 10.
So **do not switch `PRO_BILLING` on in a release before window 3** (release checklist line).
