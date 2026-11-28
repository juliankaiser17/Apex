/**
 * "Wrong car?" in the app: on with VITE_CARD_CORRECTIONS=on at build time. The server has its own switch
 * (CARD_CORRECTIONS on Vercel); when the app is on and the server is off, the sheet says "Not available right now".
 * Dev server only: localStorage "apex.devCorrections" = "1" turns it on for local review and the e2e tests.
 */
export function correctionsEnabled(): boolean {
  if (import.meta.env.VITE_CARD_CORRECTIONS === 'on') return true;
  if (import.meta.env.DEV) {
    try {
      return localStorage.getItem('apex.devCorrections') === '1';
    } catch {
      return false;
    }
  }
  return false;
}
