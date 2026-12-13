package org.juliankaiser.apex.playintegrity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.StandardIntegrityManager;
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest;

/**
 * Play Integrity Standard API (Part 0b, D57). Monitor mode only: the app never waits long for it and the server never
 * blocks on it.
 *
 * - The token provider is prepared once, when the plugin loads at app start, with Apex's Cloud project number
 *   (DEFAULT_CLOUD_PROJECT_NUMBER, the project linked in Play Console; not a secret). capacitor.config
 *   plugins.PlayIntegrity.cloudProjectNumber overrides it if set; "0" turns the plugin off.
 * - requestIntegrityToken({ requestHash }) resolves { token }. It rejects "not_ready" while the provider is being
 *   prepared, and "request_failed" on any error, after which the provider is prepared again.
 */
@CapacitorPlugin(name = "PlayIntegrity")
public class PlayIntegrityPlugin extends Plugin {
    private StandardIntegrityTokenProvider provider;
    private boolean preparing = false;
    /** Google Cloud project number linked to org.juliankaiser.apex in Play Console (owner, 2026-12-14; the project
     *  that also holds the Google sign-in client). */
    static final long DEFAULT_CLOUD_PROJECT_NUMBER = 911926116096L;
    private long cloudProjectNumber = 0;

    @Override
    public void load() {
        String n = getConfig().getString("cloudProjectNumber", "");
        String v = n == null ? "" : n.trim();
        if (v.isEmpty()) {
            cloudProjectNumber = DEFAULT_CLOUD_PROJECT_NUMBER;
        } else {
            try {
                cloudProjectNumber = Long.parseLong(v);
            } catch (NumberFormatException e) {
                cloudProjectNumber = 0;
            }
        }
        prepare();
    }

    private synchronized void prepare() {
        if (cloudProjectNumber <= 0 || preparing || provider != null) return;
        preparing = true;
        try {
            StandardIntegrityManager manager = IntegrityManagerFactory.createStandard(getContext().getApplicationContext());
            manager.prepareIntegrityToken(
                PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(cloudProjectNumber).build()
            )
                .addOnSuccessListener(p -> {
                    synchronized (PlayIntegrityPlugin.this) {
                        provider = p;
                        preparing = false;
                    }
                })
                .addOnFailureListener(e -> {
                    synchronized (PlayIntegrityPlugin.this) {
                        preparing = false;
                    }
                });
        } catch (Exception e) {
            preparing = false;
        }
    }

    @PluginMethod
    public void requestIntegrityToken(PluginCall call) {
        String requestHash = call.getString("requestHash", "");
        if (requestHash == null || requestHash.isEmpty() || requestHash.length() > 500) {
            call.reject("bad_request_hash", "BAD_REQUEST_HASH");
            return;
        }
        StandardIntegrityTokenProvider p;
        synchronized (this) {
            p = provider;
        }
        if (p == null) {
            prepare();
            call.reject("not_ready", "NOT_READY");
            return;
        }
        try {
            p.request(StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
                .addOnSuccessListener(response -> {
                    JSObject out = new JSObject();
                    out.put("token", response.token());
                    call.resolve(out);
                })
                .addOnFailureListener(e -> {
                    synchronized (PlayIntegrityPlugin.this) {
                        provider = null;
                    }
                    prepare();
                    call.reject("request_failed", "REQUEST_FAILED");
                });
        } catch (Exception e) {
            synchronized (this) {
                provider = null;
            }
            prepare();
            call.reject("request_failed", "REQUEST_FAILED");
        }
    }
}
