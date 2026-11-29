/**
 * Preloads the critical font weights and lets callers wait for them, e.g. before a card-to-image export.
 * Manrope only (DECISIONS D49). The URLs are Vite-hashed bundle assets: offline-safe inside the Capacitor shell,
 * never a CDN.
 */
import manrope400 from './fonts/manrope-latin-400-normal.woff2?url';
import manrope500 from './fonts/manrope-latin-500-normal.woff2?url';
import manrope600 from './fonts/manrope-latin-600-normal.woff2?url';

const CRITICAL = [manrope400, manrope500, manrope600];

let preloaded = false;

/** Adds <link rel="preload" as="font"> for the critical weights, once. */
export function preloadCriticalFonts(doc: Document = document): void {
  if (preloaded) return;
  preloaded = true;
  for (const href of CRITICAL) {
    const link = doc.createElement('link');
    link.rel = 'preload';
    link.as = 'font';
    link.type = 'font/woff2';
    link.crossOrigin = 'anonymous';
    link.href = href;
    doc.head.appendChild(link);
  }
}

/** The faces a card export needs; resolves when they are loaded (or reports which failed). */
export const CARD_FONT_FACES = ["500 16px 'Apex Manrope'", "600 16px 'Apex Manrope'", "700 16px 'Apex Manrope'"];

export async function fontsReady(faces: string[] = CARD_FONT_FACES): Promise<{ ok: boolean; missing: string[] }> {
  if (typeof document === 'undefined' || !document.fonts) return { ok: false, missing: faces };
  await Promise.all(faces.map(f => document.fonts.load(f).catch(() => [])));
  const missing = faces.filter(f => !document.fonts.check(f));
  return { ok: missing.length === 0, missing };
}
