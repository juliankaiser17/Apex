# Sign-in timing run (1.1.1 item 2): what to do on the phone

Goal: one Google sign-up that shows where the ~50 s go. The app records each step and request with its time since the
tap, plus every moment the screen was frozen. One run is enough.

## Why not adb logcat
Capacitor's default `loggingBehavior` is "debug": a release build (anything from Play, or `bundleRelease`) does not
write the app's console lines to logcat, so `[AuthDiag]` never appears there. The timeline is therefore kept inside
the app (the last run only, nothing sent anywhere) and shown on a hidden Settings screen.

## You need a build that has the timeline
The timeline is on branch `update/1.1.1` (not in 36). Either:
- **A (recommended):** the 1.1.1 / 37 build, uploaded to **Internal testing** first. Do this run there before it goes
  to production. If it shows a fix is needed, that becomes 38.
- **B:** a test build now: the usual release build, your Capacitor Android sync, and I build an AAB 37 for internal
  testing only.

## Steps (about 3 minutes)
1. Install the build from Internal testing.
2. If you're signed in: Settings → Sign out. Use a Google account that has **never** used Apex. That's the slow case;
   a returning account takes a different path.
3. Note the time on the clock (to the minute). I use it to find the same sign-up in Supabase's server logs.
4. Tap **Continue with Google**, pick the account, and go until the profile setup screen (name / username) shows. Don't
   tap anything else meanwhile. Then finish onboarding normally.
5. Open **Settings** and scroll to the bottom. Tap the small **"Apex · Beta"** line **5 times** quickly. The sign-in
   timeline appears below it.
6. Tap **Copy** and paste it to me. If Copy does nothing, send screenshots of the whole list instead.
7. Tell me the time from step 3.

Tap "Apex · Beta" 5 times again to hide it. Nothing else changes on that screen.

## What the timeline shows
Lines like `+  3.41 s  → POST auth/v1/token` / `+  9.80 s  ← 200 POST auth/v1/token (6390 ms)`:
- `Google: …`: the account picker, from opening to the account being chosen;
- `Supabase: signInWithIdToken …`: exchanging Google's token for an Apex session;
- `App listener: …` and `initializeSession …`: loading the profile, garage and progress after sign-in;
- `Onboarding: …` and `Onboarding on screen: step …`: when each screen was really on screen;
- `→` / `←` lines: every request to our servers, with its time (paths only, no ids, e-mails or tokens);
- `main thread frozen N ms`: the app was busy and could not draw or start requests. This is the suspect for the
  5–12 s gaps seen before.
- `store …` lines: when the account, the username (placeholder or chosen) and "onboarded" changed.

With the clock time I also read Supabase's auth and API logs for that minute (read-only). Those show when each request
reached the server. A request that left the phone late versus one that was slow at the server is then easy to tell
apart.

## If you prefer USB (optional, only for a debug build)
A debug APK writes the same lines to logcat:
```
adb devices
adb logcat -c
# … do steps 2–4 …
adb logcat -d | findstr "AuthDiag"
```
`adb devices` must show the phone as `device`, not `unauthorized`. If it says unauthorized, unlock the phone and accept
the "Allow USB debugging" prompt.
