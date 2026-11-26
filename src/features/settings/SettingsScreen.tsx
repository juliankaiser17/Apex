/**
 * New Settings screen (fix brief F04; png/Settings.png, png/Settings_full_length.png, source_dc/Settings.dc.html).
 * A full-screen layer: header with Back + "SETTINGS" (Barlow Condensed 28 px) over a fade, content padded
 * 106 / 24 / 60 px. Back, Escape and Android back close it (overlayStack). Content cross-fades in over 150 ms
 * (4B "screen and tab changes"). Shown instead of the old ProfileSettingsModal only when NEW_UI is on (App.tsx).
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { IconButton, ToastHost, UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { AccountSection, PreferencesSection, PrivacySection, ProfileSection } from './SettingsSections';
import { AboutSection, AdminSection, AppearanceSection, LocalRaritySection, MembershipSection, StatsSection } from './SettingsExtras';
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

  return (
    <UiRoot style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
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
            <ChevronLeft size={18} strokeWidth={1.6} aria-hidden="true" />
          </IconButton>
          <h1 id="settings-title" className="ui-display" style={{ margin: 0, fontSize: 28 }}>
            {t.title}
          </h1>
        </header>
        <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'none' }}>
          <div style={{ padding: '106px 24px 60px', maxWidth: 520, margin: '0 auto' }}>
            <ProfileSection />
            <PreferencesSection />
            <PrivacySection />
            {/* Extra sections for the old screen's functions (D2), below the mocked ones; Account stays last as in the mockup. */}
            <AppearanceSection onClose={() => close.current()} />
            <LocalRaritySection />
            <MembershipSection onClose={() => close.current()} />
            <StatsSection />
            <AboutSection />
            <AdminSection />
            <AccountSection onClose={() => close.current()} />
            <div className="ui-caps" style={{ textAlign: 'center', fontSize: 9, marginTop: 28 }}>
              {t.footer}
            </div>
          </div>
        </div>
      </motion.div>
      <ToastHost />
    </UiRoot>
  );
}
