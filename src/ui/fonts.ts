/**
 * Preloads the critical font weights (brief §4.2) and lets callers wait for them, e.g. before a card-to-image export.
 * The URLs are Vite-hashed bundle assets: offline-safe inside the Capacitor shell, never a CDN.
 */
import barlow500 from './fonts/barlow-latin-500-normal.woff2?url';
import barlow600 from './fonts/barlow-latin-600-normal.woff2?url';
import barlowCond600 from './fonts/barlow-condensed-latin-600-normal.woff2?url';
import cormorant500i from './fonts/cormorant-garamond-latin-500-italic.woff2?url';
import manrope500 from './fonts/manrope-latin-500-normal.woff2?url';

const CRITICAL = [barlow500, barlow600, barlowCond600, cormorant500i, manrope500];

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
export const CARD_FONT_FACES = ["italic 500 16px 'Apex Cormorant Garamond'", "500 16px 'Apex Manrope'", "600 16px 'Apex Manrope'"];

export async function fontsReady(faces: string[] = CARD_FONT_FACES): Promise<{ ok: boolean; missing: string[] }> {
  if (typeof document === 'undefined' || !document.fonts) return { ok: false, missing: faces };
  await Promise.all(faces.map(f => document.fonts.load(f).catch(() => [])));
  const missing = faces.filter(f => !document.fonts.check(f));
  return { ok: missing.length === 0, missing };
}
