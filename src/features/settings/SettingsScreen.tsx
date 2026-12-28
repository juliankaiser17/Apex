/**
 * New Settings screen (fix brief F04; png/Settings.png, png/Settings_full_length.png, source_dc/Settings.dc.html).
 * A full-screen layer in the street look (D68, settings.css): header with Back + "SETTINGS", then the rows. Back, Escape and Android back close it (overlayStack). Content cross-fades in over 150 ms
 * (4B "screen and tab changes"). Shown instead of the old ProfileSettingsModal only when NEW_UI is on (App.tsx).
 */
import { useEffect, useRef, useState } from 'react';
import { readAuthTimeline } from '../auth/authTimeline';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { IconButton, ToastHost, UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { AccountSection, PrivacySection } from './SettingsSections';
import { AdminSection, MembershipSection } from './SettingsExtras';
import { AppSection, HelpSection, NotificationsSection } from './SettingsGroups';
import { takeSettingsSection, useSettingsNav } from './settingsNav';
import { requestMotionTip } from './motionTipState';
import { settingsCopy as t } from './settingsData';

export interface SettingsScreenProps {
  open: boolean;
  onClose: () => void;
}

export default function SettingsScreen({ open, onClose }: SettingsScreenProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(<AnimatePresence>{open && <SettingsLayer key="settings" onClose={onClose} />}</AnimatePresence>, document.body);
}

function SettingsLayer({ onClose }: { onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => pushLayer(() => close.current()), []);
  // D67: people who already had the app get the one-time "smoother app" tip here
  useEffect(() => requestMotionTip('settings'), []);
  // openSettings(section): bring that section to the top once the layer is open
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // read now, forget only after scrolling (a dev StrictMode re-run cancels the first frame)
    if (!useSettingsNav.getState().section) return;
    const r = requestAnimationFrame(() => {
      const id = takeSettingsSection();
      const el = id ? body.current?.querySelector<HTMLElement>(`[data-settings-section="${id}"]`) : null;
      if (el && body.current) body.current.scrollTop = Math.max(0, el.offsetTop - 96);
    });
    return () => cancelAnimationFrame(r);
  }, []);
  // 1.1.1 item 2: 5 taps on the footer show the last sign-in timeline (hidden diagnostics, nothing leaves the phone)
  const taps = useRef<number[]>([]);
  const [timeline, setTimeline] = useState<string | null>(null);
  const tapFooter = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter(x => now - x < 3000), now];
    if (taps.current.length >= 5) {
      taps.current = [];
      setTimeline(v => (v === null ? readAuthTimeline() : null));
    }
  };

  return (
    <UiRoot className="street" style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        data-testid="new-settings"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.15 } }}
        exit={{ opacity: 0, transition: { duration: 0.15 } }}
        style={{ position: 'absolute', inset: 0, background: 'var(--bg)' }}
      >
        <header
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 100, zIndex: 10, padding: '50px 12px 0 8px', display: 'flex', alignItems: 'center', gap: 4, background: 'var(--header-fade)' }}
        >
          <IconButton aria-label={t.back} onClick={() => close.current()}>
            <ChevronLeft size={26} strokeWidth={2.2}aria-hidden="true" />
          </IconButton>
          <h1 id="settings-title" className="ui-display" style={{ margin: 0, fontSize: 44, lineHeight: 0.9 }}>
            {t.title}
          </h1>
        </header>
        <div ref={body} data-testid="settings-body" style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'none' }}>
          <div style={{ position: 'relative', padding: '90px 20px 60px', maxWidth: 520, margin: '0 auto' }}>
            {/* D54 order: Apex Pro · Privacy · Notifications · App · Help & legal · Account · Admin (admins only, last).
                Your profile (handle, title, photo) is edited from Profile › Edit profile; stats are Profile › All stats. */}
            <section data-settings-section="pro">
              <MembershipSection onClose={() => close.current()} />
            </section>
            <section data-settings-section="privacy">
              <PrivacySection />
            </section>
            <section data-settings-section="notifications">
              <NotificationsSection />
            </section>
            <section data-settings-section="app">
              <AppSection />
            </section>
            <section data-settings-section="help">
              <HelpSection />
            </section>
            <section data-settings-section="account">
              <AccountSection onClose={() => close.current()} />
            </section>
            <section data-settings-section="admin">
              <AdminSection />
            </section>
            <div className="ui-caps set-foot" data-testid="settings-footer" onClick={tapFooter} style={{ textAlign: 'center', fontSize: 9, marginTop: 28 }}>
              {t.footer}
            </div>
            {timeline !== null && (
              <div data-testid="auth-timeline" style={{ marginTop: 16 }}>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 11, lineHeight: 1.45, userSelect: 'text' }}>
                  {timeline}
                </pre>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(timeline).catch(() => {})}
                  style={{ marginTop: 10, fontSize: 12, padding: '8px 12px', border: '1px solid var(--line, #ddd)', borderRadius: 8, background: 'transparent', color: 'inherit' }}
                >
                  Copy
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
      <ToastHost />
    </UiRoot>
  );
}
