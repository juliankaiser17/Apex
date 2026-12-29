/**
 * Settings parts kept from the old screen (DECISIONS D2), regrouped by the navigation map (D54): local rarity rows (shown
 * inside App), the Apex Pro section (coins while monetisation shows them, Pro, manage, restore) and Admin.
 * Bound to existing store actions and read-only hooks only (OQ-1).
 */
import { useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { useLocalRarity } from '../../hooks/useLocalRarity';
import { Toggle } from '../../ui';
import { RestorePurchasesRow, Row, SectionLabel, rowBtn } from './SettingsSections';
import { settingsCopy as t } from './settingsData';
import { isMonetizationEnabled } from '../../ui/flags';
import { isProBillingEnabled, manageSubscriptionUrl } from '../pro/billing';
import { openProPaywall } from '../pro/paywall';
import { LaunchCode } from '../pro/LaunchDiscount';
import { useProStatus } from '../pro/proStatus';
import { useAppConfig } from '../update/appConfigClient';
import { scanCopy } from '../scans/scanQuota';
import { useIsAdmin } from '../admin/adminData';
import { ModerationQueue } from '../admin/ModerationQueue';

/** "Apex Pro" row (Part C, D28), shown instead of the old Membership row while PRO_BILLING is on. */
const proCopy = {
  title: 'Apex Pro',
  active: 'Active',
  free: 'Free',
  launchTitle: 'Redeem launch code',
  launchDesc: 'From your launch card on apexcars.app',
};

const valueStyle ={ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 'var(--set-desc, 13px)', flex: 'none' } as const;

function NavRow({ title, desc, value, onClick, testId }: { title: string; desc?: string; value?: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" className="ui-press" data-testid={testId} onClick={onClick} style={{ ...rowBtn, minHeight: 'var(--set-min, 60px)', gap: 12 }}>
      <div>
        <div style={{ fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number }}>{title}</div>
        {desc && <div style={{ fontSize: 'var(--set-desc, 11px)', color: 'var(--text-muted)', marginTop: 3 }}>{desc}</div>}
      </div>
      <span style={valueStyle}>
        {value}
        <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
      </span>
    </button>
  );
}

export function LocalRaritySection({ bare = false }: { bare?: boolean } = {}) {
  const enabled = useApexStore(s => s.localRarityEnabled);
  const setEnabled = useApexStore(s => s.setLocalRarityEnabled);
  const xpEnabled = useApexStore(s => s.localRarityXpEnabled);
  const setXpEnabled = useApexStore(s => s.setLocalRarityXpEnabled);
  const { permissionState } = useLocalRarity();
  const desc = permissionState === 'granted' ? t.localRarityDesc : `${t.localRarityDesc}. ${t.localRarityNoLocation}`;
  return (
    <>
      {!bare && <SectionLabel>{t.localRarity}</SectionLabel>}
      <Row title={t.localRarityRow} desc={desc}>
        <Toggle checked={enabled} aria-label={t.localRarityRow} onChange={next => setEnabled(next)} />
      </Row>
      {enabled && (
        <Row title={t.localXp} desc={t.localXpDesc}>
          <Toggle checked={xpEnabled} aria-label={t.localXp} onChange={next => setXpEnabled(next)} />
        </Row>
      )}
    </>
  );
}

/**
 * The coin shop and Enthusiast modals are old-UI overlays (z-50 inside #root); this screen is a z-60 layer portaled to
 * body, so they would open underneath it. Close Settings first, then open them (DECISIONS D4).
 */
export function MembershipSection({ onClose }: { onClose: () => void }) {
  const monetization = isMonetizationEnabled();
  const coins = useApexStore(s => s.user.coins) || 0;
  const userId = useApexStore(s => s.user.id);
  const premium = useApexStore(s => s.user.isPremium) === true;
  const toggleCoinShop = useApexStore(s => s.toggleCoinShop);
  const toggleEnthusiastModal = useApexStore(s => s.toggleEnthusiastModal);
  const proBilling = isProBillingEnabled();
  const isPro = useProStatus(s => s.isPro);
  const sc = scanCopy(useAppConfig(s => s.config));
  const expiresAt = useProStatus(s => s.expiresAt);

  if (!monetization) {
    if (!isPro)
      return (
        <>
          <SectionLabel>{t.proSection}</SectionLabel>
          <RestorePurchasesRow />
        </>
      );
    const until = expiresAt
      ? new Date(expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : null;
    return (
      <>
        <SectionLabel>{t.proSection}</SectionLabel>
        <Row
          title={proCopy.title}
          desc={until ? sc.subscriptionUntil(until) : sc.subscriptionActive}
        >
          <span data-testid="settings-pro-active" style={{ fontSize: 'var(--set-desc, 13px)', color: 'var(--text-muted)', flex: 'none' }}>
            {proCopy.active}
          </span>
        </Row>
        <a
          data-testid="settings-manage-subscription"
          className="ui-press"
          href={manageSubscriptionUrl()}
          target="_blank"
          rel="noopener noreferrer"
          style={{ ...rowBtn, minHeight: 56, fontSize: 'var(--set-title, 14px)', fontWeight: 'var(--set-weight, inherit)' as unknown as number, textDecoration: 'none' }}
        >
          {t.manageSubscription}
          <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
        </a>
        <RestorePurchasesRow />
      </>
    );
  }

  return (
    <>
      <SectionLabel>{t.proSection}</SectionLabel>
      <NavRow
        testId="settings-coins"
        title={t.coins}
        desc={t.coinsDesc}
        value={coins.toLocaleString()}
        onClick={() => {
          onClose();
          toggleCoinShop(true);
        }}
      />
      {proBilling ? (
        <NavRow
          testId="settings-pro"
          title={proCopy.title}
          desc={sc.settingsProRow(isPro)}
          value={isPro ? proCopy.active : proCopy.free}
          onClick={() => openProPaywall('settings')}
        />
      ) : (
        <NavRow
          testId="settings-membership"
          title={t.membership}
          desc={premium ? t.membershipActiveDesc : t.membershipFreeDesc}
          value={premium ? t.membershipActive : t.membershipFree}
          onClick={() => {
            onClose();
            toggleEnthusiastModal(true);
          }}
        />
      )}
      {proBilling && !isPro && (
        <LaunchCode
          key={userId}
          toggle={open => <NavRow testId="settings-launch-code" title={proCopy.launchTitle} desc={proCopy.launchDesc} onClick={open} />}
        />
      )}
    </>
  );
}

/** Legal sprint A3: the moderation queue, shown only to admins (the server checks again on every call). */
export function AdminSection() {
  const userId = useApexStore(s => s.user?.id);
  const isAdmin = useIsAdmin(userId);
  const [open, setOpen] = useState(false);
  if (!isAdmin) return null;
  return (
    <>
      <SectionLabel>Admin</SectionLabel>
      <NavRow testId="settings-moderation" title="Moderation queue" desc="Reports, hiding, warnings, suspensions" onClick={() => setOpen(true)} />
      <ModerationQueue open={open} onClose={() => setOpen(false)} />
    </>
  );
}
