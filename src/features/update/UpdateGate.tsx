/**
 * "Please update Apex" (plan 2026-12-10). Mounted next to <App /> in main.tsx so it covers every screen, onboarding
 * included. Android only: compares this build's versionCode (App.getInfo().build) with get_app_config()'s
 * min_supported_version_code at launch and whenever the app comes back to the front. Fails open (appConfig.ts):
 * offline, web, a missing function or a bad answer never block. Only with the monetization flag (Update 1 scope).
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { isMonetizationEnabled } from '../../ui/flags';
import { needsUpdate } from './appConfig';
import { loadAppConfig } from './appConfigClient';

const UpdateRequiredScreen = lazy(() => import('./UpdateRequiredScreen'));

async function buildCode(): Promise<number | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  try {
    const { App } = await import('@capacitor/app');
    const n = Number((await App.getInfo()).build);
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export default function UpdateGate() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!isMonetizationEnabled() || Capacitor.getPlatform() !== 'android') return;
    let alive = true;
    const check = async () => {
      const [build, cfg] = await Promise.all([buildCode(), loadAppConfig()]);
      if (alive) setBlocked(needsUpdate(build, cfg));
    };
    void check();
    let remove: (() => void) | null = null;
    void import('@capacitor/app').then(async ({ App }) => {
      const h = await App.addListener('resume', () => void check());
      if (alive) remove = () => void h.remove();
      else void h.remove();
    }).catch(() => {});
    return () => {
      alive = false;
      remove?.();
    };
  }, []);
  if (!blocked) return null;
  return (
    <Suspense fallback={null}>
      <UpdateRequiredScreen />
    </Suspense>
  );
}
