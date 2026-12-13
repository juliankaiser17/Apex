/**
 * Extra headers for /api/analyze (window 9 + Part 0b, D57). Never throws, never delays a scan by more than ~600 ms.
 *
 * - X-Apex-App-Build: the Android versionCode (native only). The server uses CarNET only for builds that can show
 *   its credit (CARNET_MIN_APP_BUILD, 33).
 * - X-Apex-Integrity: a Play Integrity token bound to this photo. requestHash = SHA-256 of {"photoHash": <SHA-256 of
 *   the photo bytes sent>}, as verifyIntegrity's computeServerRequestHash. Android only, needs the PlayIntegrity
 *   plugin, monitor mode only on the server (nothing is ever blocked).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { computeImageSha256 } from '../ai-engine/crypto/sha256';
import { computeRequestHash } from './playIntegrityService';

interface PlayIntegrityPlugin {
  requestIntegrityToken(o: { requestHash: string }): Promise<{ token?: string }>;
}
const PlayIntegrity = registerPlugin<PlayIntegrityPlugin>('PlayIntegrity');

let buildPromise: Promise<string | null> | null = null;

export function appBuild(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(null);
  buildPromise ??= import('@capacitor/app')
    .then(({ App }) => App.getInfo())
    .then(info => (/^\d{1,9}$/.test(String(info?.build ?? '').trim()) ? String(info.build).trim() : null))
    .catch(() => null);
  return buildPromise;
}

export async function integrityToken(photoDataUrl: string, timeoutMs = 600): Promise<string | null> {
  try {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return null;
    if (!Capacitor.isPluginAvailable('PlayIntegrity')) return null;
    const requestHash = await computeRequestHash({ photoHash: computeImageSha256(photoDataUrl) });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const res = await Promise.race([
      PlayIntegrity.requestIntegrityToken({ requestHash }).catch(() => null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    if (timer) clearTimeout(timer);
    const token = res && typeof res.token === 'string' ? res.token : null;
    return token && token.length <= 16000 ? token : null;
  } catch {
    return null;
  }
}

/** Headers to add to the /api/analyze request; empty on the web. */
export async function scanRequestHeaders(photoDataUrl: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const [build, token] = await Promise.all([appBuild(), integrityToken(photoDataUrl)]);
    if (build) out['X-Apex-App-Build'] = build;
    if (token) out['X-Apex-Integrity'] = token;
  } catch { /* never block a scan */ }
  return out;
}
