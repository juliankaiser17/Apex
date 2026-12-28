/**
 * Sections of the new Settings screen, ported from png/Settings_full_length.png / source_dc/Settings.dc.html.
 * Bound to the existing store actions only (the store is protected; OQ-1). DECISIONS D2.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { isHapticsEnabled } from '../../utils/haptics';
import { Button, Modal, RadioGroup, Segmented, Sheet, Toggle, toast, useAsyncButton, tokens } from '../../ui';
import { featureFlags, isMonetizationEnabled } from '../../ui/flags';
import { restoreExistingSubscription } from '../pro/proStatus';
import { sharingCopy, useLocationSharing } from '../privacy/locationSharing';
import { loadProfilePrivacy, privacyCopy, saveProfilePrivacy, useProfilePrivacy } from '../privacy/profilePrivacy';
import { DRIVER_TITLES, USERNAME_RE, settingsCopy as t } from './settingsData';
import { requestAccountDeletion } from './accountDeletion';
import { moderationCopy, unblockUserSaved, useBlockedProfiles } from '../moderation/moderationData';
import { isStockAvatar } from '../../utils/avatar';
import './settings.css';

export const rowBtn = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', padding: 'var(--set-pad, 0px) 0', background: 'none', border: 0, borderTop: 'var(--set-rule, 1px) solid var(--hairline)', color: 'var(--text)', textAlign: 'left', cursor: 'pointer' } as const;

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="set-label">{children}</div>;
}

export function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 'var(--set-min, 60px)', padding: 'var(--set-pad, 0px) 0', boxSizing: 'border-box',borderTop: 'var(--set-rule, 1px) solid var(--hairline)' }}>
      <div>
        <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>{title}</div>
        {desc && <div style={{ fontSize: 'var(--set-desc, 11px)', color: 'var(--text-muted)', marginTop: 3 }}>{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export function ProfileSection({ editing = false }: { editing?: boolean } = {}) {
  const user = useApexStore(s => s.user);
  const updateUserProfile = useApexStore(s => s.updateUserProfile);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const [name, setName] = useState(user.username ?? '');
  const [open, setOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false); // offline or broken URL: show the initial instead
  useEffect(() => setName(user.username ?? ''), [user.username]);

  const saveName = () => {
    const next = name.trim().replace(/^@/, '');
    if (next === (user.username ?? '')) return;
    if (!USERNAME_RE.test(next)) {
      toast(t.usernameInvalid, 'error');
      setName(user.username ?? '');
      return;
    }
    updateUserProfile({ username: next });
    toast(t.usernameSaved, 'success');
  };
  const title = user.driverTitle || DRIVER_TITLES[0];
  const initial = (user.displayName || user.username || '?').charAt(0);

  return (
    <>
      {!editing && <SectionLabel>{t.profile}</SectionLabel>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 6 }}>
        {/* D3: the profile card opens your own Profile (the app's `profile` tab); Settings closes first. */}
        <button
          type="button"
          aria-label={t.viewProfile}
          data-testid="settings-avatar"
          className="ui-display ui-press"
          disabled={editing}
          onClick={() => {
            setSettingsModalOpen(false);
            setActiveTab('profile');
          }}
          style={{ width: 68, height: 68, padding: 0, cursor: 'pointer', borderRadius: '50%', border: '1.5px solid var(--accent)', background: 'var(--surface-raised)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, color: 'var(--accent)', boxShadow: 'var(--profile-glow)', flex: 'none', overflow: 'hidden' }}
        >
          {user.avatarUrl && !isStockAvatar(user.avatarUrl) && !avatarFailed ? (
            <img src={user.avatarUrl} alt="" onError={() => setAvatarFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            initial
          )}
        </button>
        <div style={{ flex: 1 }}>
          <label htmlFor="settings-username" className="ui-caps" style={{ fontSize: 9 }}>
            {t.username}
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, height: 44, padding: '0 14px', background: 'var(--surface)', border: 'var(--set-rule, 1px) solid var(--hairline)', borderRadius: 'var(--r-panel)' }}>
            <span style={{ color: 'var(--text-muted)' }}>@</span>
            <input
              id="settings-username"
              value={name}
              onChange={e => setName(e.target.value)}
              onBlur={saveName}
              onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              style={{ flex: 1, minWidth: 0, height: 40, background: 'none', border: 0, color: 'var(--text)', font: '500 14px var(--font-body)' }}
            />
          </div>
        </div>
      </div>
      <button type="button" className="ui-press" aria-expanded={open} aria-controls="settings-titles" onClick={() => setOpen(o => !o)} style={{ ...rowBtn, minHeight: 'var(--set-min, 60px)', marginTop: 14 }}>
        <div>
          <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>{t.driverTitle}</div>
          <div className="ui-display" style={{ fontSize: 18, color: 'var(--accent)', marginTop: 3 }}>{title}</div>
        </div>
        {/* chevron 0 → 90° over 200 ms (4B Settings, proposed) */}
        <ChevronRight size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" style={{ transform: `rotate(${open ? 90 : 0}deg)`, transition: `transform 200ms ${tokens.motion.ease.out}` }} />
      </button>
      {open && (
        <motion.div id="settings-titles" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: tokens.motion.bezier.out as [number, number, number, number] }} style={{ marginBottom: 6 }}>
          {DRIVER_TITLES.map(name => (
            <button
              key={name}
              type="button"
              aria-pressed={name === title}
              onClick={() => {
                updateUserProfile({ driverTitle: name });
                setOpen(false);
                toast(t.saved, 'success');
              }}
              className="ui-press set-title-row" style={{ ...rowBtn, minHeight: 52, paddingLeft: 16 }}
            >
              <span style={{ fontSize: 'var(--set-desc, 13px)' }}>{name}</span>
              <span aria-hidden="true" style={{ color: 'var(--accent)', fontSize: 'var(--set-desc, 13px)', marginRight: 4, opacity: name === title ? 1 : 0 }}>✓</span>
            </button>
          ))}
        </motion.div>
      )}
    </>
  );
}

export function PreferencesSection({ bare = false }: { bare?: boolean } = {}) {
  const user = useApexStore(s => s.user);
  const updateUserProfile = useApexStore(s => s.updateUserProfile);
  const sound = user.soundEffectsEnabled !== false;
  const haptics = user.hapticsEnabled !== undefined ? user.hapticsEnabled : isHapticsEnabled();
  return (
    <>
      {!bare && <SectionLabel>{t.preferences}</SectionLabel>}
      <Row title={t.speedUnits}>
        <Segmented
          aria-label={t.speedUnits}
          value={user.speedUnits || 'kmh'}
          onChange={units => updateUserProfile({ speedUnits: units })}
          options={[{ value: 'kmh', label: 'KMH' }, { value: 'mph', label: 'MPH' }]}
        />
      </Row>
      <Row title={t.sound} desc={t.soundDesc}>
        <Toggle
          checked={sound}
          aria-label={t.sound}
          onChange={next => {
            updateUserProfile({ soundEffectsEnabled: next }); // also calls setSoundEnabled
            if (next) sounds.playTargetLock();
          }}
        />
      </Row>
      <Row title={t.haptics} desc={t.hapticsDesc}>
        <Toggle checked={haptics} aria-label={t.haptics} onChange={next => updateUserProfile({ hapticsEnabled: next })} />
      </Row>
    </>
  );
}

/** D53: who can see your profile, and hiding your collection's value (save_profile_settings). */
function ProfilePrivacyRows({ signedIn }: { signedIn: boolean }) {
  const { visibility, hideValue, saving, error } = useProfilePrivacy();
  useEffect(() => {
    void loadProfilePrivacy();
  }, []);
  return (
    <div data-testid="profile-privacy">
      <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, 600)' as unknown as number,margin: '6px 0 2px' }}>{privacyCopy.who}</div>
      <div style={{ fontSize: 'var(--set-desc, 12px)', color: 'var(--text-muted)', marginBottom: 6 }}>{privacyCopy.whoDesc}</div>
      <RadioGroup
        aria-label={privacyCopy.who}
        value={visibility}
        onChange={v => {
          if (signedIn && !saving) void saveProfilePrivacy({ visibility: v });
        }}
        options={privacyCopy.options}
      />
      <Row title={privacyCopy.hideValue} desc={privacyCopy.hideValueDesc}>
        <Toggle checked={hideValue} disabled={!signedIn || saving} aria-label={privacyCopy.hideValue} onChange={next => void saveProfilePrivacy({ hideValue: next })} />
      </Row>
      {(error || !signedIn) && (
        <div data-testid="profile-privacy-note" role={error ? 'alert' : undefined} style={{ fontSize: 'var(--set-desc, 11px)', color: error ? 'var(--danger)' : 'var(--text-muted)', margin: '6px 0 4px' }}>
          {error ?? privacyCopy.guest}
        </div>
      )}
    </div>
  );
}

export function PrivacySection() {
  const { mode, setMode, saving, error, signedIn } = useLocationSharing();
  return (
    <>
      <SectionLabel>{t.privacy}</SectionLabel>
      <ProfilePrivacyRows signedIn={signedIn} />
      <div style={{ fontSize: 'var(--set-desc, 12px)', color: 'var(--text-muted)', marginBottom: 6 }}>{t.privacyDesc}</div>
      <RadioGroup aria-label={t.privacy} value={mode} onChange={m => void setMode(m)} options={t.locationOptions} />
      <div data-testid="privacy-note" role={error ? 'alert' : undefined} style={{ fontSize: 'var(--set-desc, 11px)', color: error ? 'var(--danger)' : 'var(--text-muted)', margin: '6px 0 4px' }}>
        {error ?? (saving ? sharingCopy.saving : `${t.privacyNote}${signedIn ? '' : ` ${sharingCopy.guest}`}`)}
      </div>
      {featureFlags.commentSettings && (
        <Row title={t.allowComments} desc={t.allowCommentsDesc}>
          <Toggle checked={false} disabled aria-label={t.allowComments} onChange={() => {}} />
        </Row>
      )}
      <BlockedUsersRow />
    </>
  );
}

/** Legal sprint A2: the list comes from the server (names, not ids); Unblock is saved there before it changes here. */
function BlockedUsersRow() {
  const blocked = useApexStore(s => s.user.blockedUsers) ?? [];
  const profiles = useBlockedProfiles(s => s.list);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const name = (id: string) => profiles.find(p => p.id === id)?.username;
  const unblock = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    const r = await unblockUserSaved(id);
    setBusyId(null);
    if (!r.ok) toast(moderationCopy.failure[r.reason]);
  };
  return (
    <>
      <button type="button" className="ui-press" onClick={() => setOpen(true)} style={{ ...rowBtn, minHeight: 'var(--set-min, 60px)', borderBottom: 'var(--set-rule, 1px) solid var(--hairline)', fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>
        <span>{t.blockedUsers}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 'var(--set-desc, 13px)' }}>
          {blocked.length}
          <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={t.blockedUsers}>
        <div className="ui-caps" style={{ marginBottom: 8 }}>{t.blockedUsers}</div>
        {blocked.length === 0 && <p style={{ margin: '8px 0', fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)' }}>{t.blockedEmpty}</p>}
        {blocked.map(id => (
          <div key={id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, borderTop: 'var(--set-rule, 1px) solid var(--hairline)' }}>
            <span style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name(id) ? `@${name(id)}` : t.blockedUnknown}</span>
            <Button variant="outline" disabled={busyId === id} onClick={() => void unblock(id)} data-testid="settings-unblock">
              {t.unblock}
            </Button>
          </div>
        ))}
        <p style={{ margin: '12px 0 0', fontSize: 'var(--set-desc, 11px)', color: 'var(--text-muted)' }}>{t.blockedLocalNote}</p>
      </Sheet>
    </>
  );
}

/** Email and sign-in status from the old screen (D2). Only what the store knows: no guessed provider or sync claim. */
function AccountInfoRows() {
  const authStatus = useApexStore(s => s.authStatus);
  const authEmail = useApexStore(s => s.authUser?.email);
  const userEmail = useApexStore(s => s.user.email);
  const email = authEmail || userEmail;
  const session = authStatus === 'AUTH_LOADING' ? t.sessionLoading : authStatus === 'AUTHENTICATED' || authEmail ? t.sessionCloud : t.sessionLocal;
  const value = { fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 210 } as const;
  return (
    <>
      <Row title={t.email}>
        <span data-testid="settings-email" style={value}>{email || t.emailGuest}</span>
      </Row>
      <Row title={t.session}>
        <span style={value}>{session}</span>
      </Row>
    </>
  );
}

export function AccountSection({ onClose }: { onClose: () => void }) {
  const logoutUser = useApexStore(s => s.logoutUser);
  const deleteAccount = useApexStore(s => s.deleteAccount);
  const [confirm, setConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // L1 (D30): the server must confirm the deletion before the phone is cleared and the user signed out.
  const [status, run] = useAsyncButton(async () => {
    setDeleteError(null);
    const r = await requestAccountDeletion();
    if (!r.ok) {
      setDeleteError(r.message);
      throw new Error(r.message);
    }
    await deleteAccount();
    setConfirm(false);
    onClose();
  });
  return (
    <>
      <SectionLabel>{t.account}</SectionLabel>
      <AccountInfoRows />
      <button
        type="button"
        className="ui-press"
        style={{ ...accountRow, color: 'var(--text)' }}
        onClick={() => {
          logoutUser();
          onClose();
        }}
      >
        {t.signOut}
      </button>
      <button type="button" className="ui-press" style={{ ...accountRow, color: 'var(--danger)', borderBottom: 'var(--set-rule, 1px) solid var(--hairline)' }} onClick={() => setConfirm(true)}>
        {t.deleteAccount}
      </button>
      <Modal open={confirm} onClose={() => status === 'idle' && setConfirm(false)} labelledBy="settings-delete-title">
        <h2 id="settings-delete-title" className="ui-display" style={{ margin: 0, fontSize: 22 }}>{t.deleteTitle}</h2>
        <p style={{ margin: '8px 0 16px', fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)' }}>{t.deleteBody}</p>
        {deleteError && (
          <p role="alert" data-testid="settings-delete-error" style={{ margin: '-6px 0 14px', fontSize: 'var(--set-desc, 13px)', color: 'var(--danger)' }}>
            {deleteError}
          </p>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="outline" onClick={() => setConfirm(false)} disabled={status !== 'idle'}>
            {t.cancel}
          </Button>
          <Button status={status} onClick={run} style={{ background: 'var(--danger)' }}>
            {t.confirmDelete}
          </Button>
        </div>
      </Modal>
    </>
  );
}

const accountRow = { display: 'block', width: '100%', minHeight: 'var(--set-min, 56px)', padding: 0, background: 'none', border: 0, borderTop: 'var(--set-rule, 1px) solid var(--hairline)', font: 'var(--set-weight, 500) var(--set-title, 14px) var(--font-body)', textAlign: 'left', cursor: 'pointer' } as const;

/** Restore purchases (D54: in the Apex Pro section; shown while monetisation hides the shop, as before). */
export function RestorePurchasesRow() {
  const [restoring, setRestoring] = useState(false);
  if (isMonetizationEnabled()) return null;
  const handleRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      const r = await restoreExistingSubscription();
      if (r.kind === 'sign_in') toast(t.restoreSignIn);
      else if (r.kind === 'restored') toast(r.confirmed ? t.restoreSuccess : t.restorePending, 'success');
      else if (r.kind === 'none') toast(t.restoreNone);
      else if (r.kind === 'offline') toast(t.restoreOffline, 'error');
      else toast(r.message);
    } finally {
      setRestoring(false);
    }
  };
  return (
    <button
      type="button"
      data-testid="settings-restore-purchases"
      className="ui-press"
      disabled={restoring}
      style={{ ...accountRow, color: 'var(--text)', opacity: restoring ? 0.6 : 1, borderBottom: 'var(--set-rule, 1px) solid var(--hairline)' }}
      onClick={() => void handleRestore()}
    >
      {restoring ? t.restoringPurchases : t.restorePurchases}
    </button>
  );
}
