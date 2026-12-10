/** Blocking "Please update Apex" screen (plan 2026-12-10). D49: tokens, Manrope, black and white. */
import { Capacitor } from '@capacitor/core';
import { UiRoot, Button } from '../../ui';
import apexLogo from '../../assets/apex-logo.png';
import '../onboarding/onboarding-pro.css';

const PLAY_ID = 'org.juliankaiser.apex';
export const STORE_MARKET_URL = `market://details?id=${PLAY_ID}`;
export const STORE_WEB_URL = `https://play.google.com/store/apps/details?id=${PLAY_ID}`;

function openStore() {
  // On the phone, Capacitor hands a non-web URL to Android (ACTION_VIEW): market:// opens the Play Store app.
  // Elsewhere (web, dev), the Play Store web page.
  if (Capacitor.isNativePlatform()) window.location.href = STORE_MARKET_URL;
  else window.open(STORE_WEB_URL, '_blank', 'noopener');
}

export default function UpdateRequiredScreen() {
  return (
    <UiRoot className="fixed inset-0" style={{ zIndex: 1000, background: 'var(--apex-bg)' }}>
      <section className="ob ob-update" role="alertdialog" aria-modal="true" aria-labelledby="upd-h" aria-describedby="upd-p" data-testid="update-required">
        <img src={apexLogo} alt="" width={72} height={72} style={{ borderRadius: 18, margin: '0 auto' }} />
        <h1 id="upd-h" className="ob-title">Please update Apex</h1>
        <p id="upd-p" className="ob-sub">This version is no longer supported. Update to keep spotting, collecting and competing.</p>
        <Button size="lg" block className="ob-cta" data-testid="update-store" onClick={openStore}>
          Update on Google Play
        </Button>
      </section>
    </UiRoot>
  );
}
