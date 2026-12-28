/**
 * Settings groups added by the navigation map (owner 2026-12-11, DECISIONS D54):
 * - Notifications: the phone's notification permission (Allow while not asked yet; otherwise where to change it on
 *   the phone: no plugin here can open the system page), and the trial reminder line only while buying is on.
 * - App: theme, sound, haptics, speed units, local rarity, clear cache.
 * - Help & legal: help centre, terms, privacy, "Powered by CarNET".
 */
import { useEffect, useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useApexStore } from '../../store/useApexStore';
import { Button, Segmented, toast } from '../../ui';
import { setThemeMode, useThemeMode, type ThemeMode } from '../../ui/themeMode';
import { MOTION_KEYS, phoneWantsStill, useMotionPrefs } from '../../ui/motionPref';
import { isProBillingEnabled } from '../pro/billing';
import { openAnimations } from '../social/socialLayers';
import { Row, SectionLabel, rowBtn, PreferencesSection } from './SettingsSections';
import { LocalRaritySection } from './SettingsExtras';
import { LEGAL_LINKS, settingsCopy as t } from './settingsData';

export const groupCopy = {
  notifications: 'Notifications',
  notifRow: 'Notifications',
  notifDesc: 'Streak reminders, friend requests and messages',
  notifState: { granted: 'On', denied: 'Off', prompt: 'Not asked yet', unsupported: 'Android app only', loading: 'Checking…' },
  allow: 'Allow',
  deniedHelp: 'To turn them on, open your phone’s Settings › Apps › Apex › Notifications.',
  trial: 'Trial reminders',
  trialDesc: 'A reminder 2 days before a free trial ends',
  trialOn: 'On',
  trialNeedsNotif: 'Needs notifications',
  app: 'App',
  theme: 'Theme',
  themeDesc: 'Light or dark, on this device',
  themeOptions: [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ] as const,
  animations: 'Animations',
  animationsDesc: 'Turn some or all off for a smoother app',
  animationsState: { on: 'On', some: 'Some off', off: 'Off' },
  help: 'Help & legal',
  helpCentre: 'Help centre',
} as const;

type NotifState = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'loading';

const notifier = () => import('@capacitor/local-notifications').then(m => m.LocalNotifications);

async function readNotifState(): Promise<NotifState> {
  if (!Capacitor.isNativePlatform()) return 'unsupported';
  try {
    const p = (await (await notifier()).checkPermissions()).display;
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'unsupported';
  }
}

export function NotificationsSection() {
  const [state, setState] = useState<NotifState>('loading');
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    let alive = true;
    void readNotifState().then(s => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  const allow = async () => {
    if (asking) return;
    setAsking(true);
    try {
      const p = (await (await notifier()).requestPermissions()).display;
      setState(p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt');
    } catch {
      toast(groupCopy.deniedHelp);
    } finally {
      setAsking(false);
    }
  };
  return (
    <>
      <SectionLabel>{groupCopy.notifications}</SectionLabel>
      <Row title={groupCopy.notifRow} desc={groupCopy.notifDesc}>
        {state === 'prompt' ? (
          <Button variant="outline" data-testid="settings-notif-allow" disabled={asking} onClick={() => void allow()}>
            {groupCopy.allow}
          </Button>
        ) : (
          <span data-testid="settings-notif-state" style={{ fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)', flex: 'none' }}>
            {groupCopy.notifState[state]}
          </span>
        )}
      </Row>
      {state === 'denied' && (
        <p data-testid="settings-notif-help" style={{ margin: '4px 0 8px', fontSize: 'var(--set-desc, 12px)', color: 'var(--text-muted)' }}>
          {groupCopy.deniedHelp}
        </p>
      )}
      {isProBillingEnabled() && (
        <Row title={groupCopy.trial} desc={groupCopy.trialDesc}>
          <span data-testid="settings-trial-reminder" style={{ fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)', flex: 'none' }}>
            {state === 'granted' ? groupCopy.trialOn : groupCopy.trialNeedsNotif}
          </span>
        </Row>
      )}
    </>
  );
}

export function AppSection() {
  const mode = useThemeMode();
  const motion = useMotionPrefs();
  const motionState = !motion.all || phoneWantsStill() ? 'off' : motion.cars === 'off' || MOTION_KEYS.some(k => !motion[k]) ? 'some' : 'on';
  const clearStorageCache = useApexStore(s => s.clearStorageCache);
  return (
    <>
      <SectionLabel>{groupCopy.app}</SectionLabel>
      {/* Light / dark (DECISIONS D49): light is the default; saved on this device. */}
      <Row title={groupCopy.theme} desc={groupCopy.themeDesc}>
        <span data-testid="settings-theme">
          <Segmented<ThemeMode> aria-label={groupCopy.theme} options={groupCopy.themeOptions} value={mode} onChange={setThemeMode} />
        </span>
      </Row>
      {/* D67: every kind of animation has its own switch, on a page of its own */}
      <button type="button" className="ui-press" data-testid="settings-animations" style={{ ...rowBtn, minHeight: 'var(--set-min, 60px)' }} onClick={openAnimations}>
        <div>
          <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>{groupCopy.animations}</div>
          <div style={{ fontSize: 'var(--set-desc, 11px)', color: 'var(--text-muted)', marginTop: 3 }}>{groupCopy.animationsDesc}</div>
        </div>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 'var(--set-desc, 13px)' }}>
          {groupCopy.animationsState[motionState]}
          <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </span>
      </button>
      <PreferencesSection bare />
      <LocalRaritySection bare />
      <button
        type="button"
        className="ui-press"
        style={{ ...rowBtn, minHeight: 'var(--set-min, 60px)', borderBottom: 'var(--set-rule, 1px) solid var(--hairline)' }}
        onClick={() => {
          clearStorageCache();
          toast(t.cacheCleared, 'success');
        }}
      >
        <div>
          <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>{t.clearCache}</div>
          <div style={{ fontSize: 'var(--set-desc, 11px)', color: 'var(--text-muted)', marginTop: 3 }}>{t.clearCacheDesc}</div>
        </div>
      </button>
    </>
  );
}

export function HelpSection() {
  const link = { ...rowBtn, minHeight: 'var(--set-min, 56px)', fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number, textDecoration: 'none' } as const;
  const rows: { href: string; label: string; testId?: string }[] = [
    { href: LEGAL_LINKS.help, label: groupCopy.helpCentre, testId: 'settings-help' },
    { href: LEGAL_LINKS.terms, label: t.terms },
    { href: LEGAL_LINKS.privacy, label: t.privacyPolicy },
    { href: LEGAL_LINKS.carnet, label: t.poweredBy, testId: 'carnet-attribution' },
  ];
  return (
    <>
      <SectionLabel>{groupCopy.help}</SectionLabel>
      {rows.map(r => (
        <a key={r.href} className="ui-press" href={r.href} target="_blank" rel="noopener noreferrer" style={link} data-testid={r.testId}>
          {r.label}
          <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
        </a>
      ))}
    </>
  );
}
