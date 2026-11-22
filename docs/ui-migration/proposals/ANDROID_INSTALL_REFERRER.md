# Android: Play Install Referrer plugin (Part C, C4) — PROPOSAL, NOT APPLIED

Status: written 2026-11-22 (DECISIONS D29). Needs the owner's OK: it touches `android/` (brief: "Ask before touching
`android/`"). The app side is already in the code (`src/features/pro/referral.ts`): it calls the plugin
`ApexInstallReferrer.getReferrer()` once, and does nothing while the plugin is missing.

**Note:** this repo holds only part of the Android project (`android/app/build.gradle`, `ApexCameraPlugin.java`, the
Capacitor files). `MainActivity`, the root Gradle files and the Gradle wrapper are not tracked, so step 3 is done on
the machine that builds the release. Java, not Kotlin: the project has no Kotlin Gradle plugin, and the existing local
plugin (`ApexCameraPlugin.java`) is Java.

## 1. `android/app/build.gradle`, in `dependencies { … }` (one line)
```gradle
    implementation "com.android.installreferrer:installreferrer:2.2"
```

## 2. New file `android/app/src/main/java/org/juliankaiser/apex/ApexInstallReferrerPlugin.java`
```java
package org.juliankaiser.apex;

import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.android.installreferrer.api.ReferrerDetails;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Returns the raw Play Install Referrer string once (e.g. "utm_source=tiktok&utm_campaign=speedhk").
 * The app stores it and sends it to the server at sign-in; the server parses and validates it (attach_referral).
 * Resolves { referrer: null } when Play has none (organic install) or the API is not supported on the device;
 * rejects only on a temporary failure, so the app tries again on the next launch.
 */
@CapacitorPlugin(name = "ApexInstallReferrer")
public class ApexInstallReferrerPlugin extends Plugin {

    @PluginMethod
    public void getReferrer(final PluginCall call) {
        final InstallReferrerClient client = InstallReferrerClient.newBuilder(getContext()).build();
        try {
            client.startConnection(new InstallReferrerStateListener() {
                private boolean done = false;

                @Override
                public void onInstallReferrerSetupFinished(int code) {
                    if (done) return;
                    done = true;
                    try {
                        if (code == InstallReferrerClient.InstallReferrerResponse.OK) {
                            ReferrerDetails details = client.getInstallReferrer();
                            JSObject ret = new JSObject();
                            String raw = details.getInstallReferrer();
                            ret.put("referrer", raw == null ? JSObject.NULL : raw);
                            call.resolve(ret);
                        } else if (code == InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED) {
                            JSObject ret = new JSObject();
                            ret.put("referrer", JSObject.NULL);
                            call.resolve(ret);
                        } else {
                            call.reject("referrer unavailable: " + code);
                        }
                    } catch (Exception e) {
                        call.reject("referrer read failed");
                    } finally {
                        try { client.endConnection(); } catch (Exception ignored) { }
                    }
                }

                @Override
                public void onInstallReferrerServiceDisconnected() {
                    if (done) return;
                    done = true;
                    call.reject("referrer service disconnected");
                }
            });
        } catch (Exception e) {
            call.reject("referrer client failed");
        }
    }
}
```

## 3. `MainActivity` (on the build machine): register the local plugin before `super.onCreate`
```java
@Override
public void onCreate(Bundle savedInstanceState) {
    registerPlugin(ApexCameraPlugin.class);          // if it is registered here today
    registerPlugin(ApexInstallReferrerPlugin.class); // new
    super.onCreate(savedInstanceState);
}
```

## 4. Then
`npm run build`, `npx cap sync android` (owner; the guard blocks it here), build the internal-testing release.
Test (C8.5): install from a Play link with
`&referrer=utm_source%3Dtiktok%26utm_campaign%3D<creator code>` on a licence-tester phone, open the app, sign in;
`select source, utm_source, utm_campaign from public.referrals where user_id = '<your id>';` shows the row.
The creator must exist first: `insert into public.creators (code, handle, platform) values ('<code>', '@<handle>', 'tiktok');`
