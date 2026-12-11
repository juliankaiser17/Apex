/**
 * The old Settings screen's functions that png/Settings.png doesn't show (DECISIONS D2, item 1 second half):
 * local rarity, coins and membership, stats, legal links and clear cache. They use the mockup's own vocabulary
 * (caps section label, 60 px hairline rows, Barlow Condensed values) and sit below the mocked sections, so the top of
 * the screen still matches the reference. Bound to existing store actions and read-only hooks only (OQ-1).
 */
import { useMemo, useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { useLocalRarity } from '../../hooks/useLocalRarity';
import { computeAuthoritativeStats } from '../../utils/userStats';
import { Segmented, Toggle, toast, tokens } from '../../ui';
import { setThemeMode, useThemeMode, type ThemeMode } from '../../ui/themeMode';
import { openProfileAppearance } from '../profile/appearanceStore';
import { Row, SectionLabel, rowBtn } from './SettingsSections';
import { LEGAL_LINKS, settingsCopy as t } from './settingsData';
import { isMonetizationEnabled } from '../../ui/flags';
import { isProBillingEnabled, manageSubscriptionUrl } from '../pro/billing';
import { openProPaywall } from '../pro/paywall';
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
};

const themeCopy = {
  title: 'Theme',
  desc: 'Light or dark, on this device',
  options: [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ] as const,
};

const valueStyle ={ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 13, flex: 'none' } as const;

function NavRow({ title, desc, value, onClick, testId }: { title: string; desc?: string; value?: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" className="ui-press" data-testid={testId} onClick={onClick} style={{ ...rowBtn, minHeight: 60, gap: 12 }}>
      <div>
        <div style={{ fontSize: 14 }}>{title}</div>
        {desc && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{desc}</div>}
      </div>
      <span style={valueStyle}>
        {value}
        <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
      </span>
    </button>
  );
}

/**
 * "Profile appearance" (DECISIONS D10 a): what the old Customize window edits and the mocked Profile section does
 * not (photo, display name, bio, accent colour, showcase). It opens that window; Settings closes first (D4).
 */
export function AppearanceSection({ onClose }: { onClose: () => void }) {
  const mode = useThemeMode();
  return (
    <>
      <SectionLabel>{t.appearance}</SectionLabel>
      {/* Light / dark (DECISIONS D49): light is the default; saved on this device. */}
      <Row title={themeCopy.title} desc={themeCopy.desc}>
        <span data-testid="settings-theme">
          <Segmented<ThemeMode> aria-label={themeCopy.title} options={themeCopy.options} value={mode} onChange={setThemeMode} />
        </span>
      </Row>
      <NavRow
        testId="settings-appearance"
        title={t.appearanceRow}
        desc={t.appearanceDesc}
        onClick={() => {
          onClose();
          openProfileAppearance();
        }}
      />
    </>
  );
}

export function LocalRaritySection() {
  const enabled = useApexStore(s => s.localRarityEnabled);
  const setEnabled = useApexStore(s => s.setLocalRarityEnabled);
  const xpEnabled = useApexStore(s => s.localRarityXpEnabled);
  const setXpEnabled = useApexStore(s => s.setLocalRarityXpEnabled);
  const { permissionState } = useLocalRarity();
  const desc = permissionState === 'granted' ? t.localRarityDesc : `${t.localRarityDesc}. ${t.localRarityNoLocation}`;
  return (
    <>
      <SectionLabel>{t.localRarity}</SectionLabel>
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
  const premium = useApexStore(s => s.user.isPremium) === true;
  const toggleCoinShop = useApexStore(s => s.toggleCoinShop);
  const toggleEnthusiastModal = useApexStore(s => s.toggleEnthusiastModal);
  const proBilling = isProBillingEnabled();
  const isPro = useProStatus(s => s.isPro);
  const sc = scanCopy(useAppConfig(s => s.config));
  const expiresAt = useProStatus(s => s.expiresAt);

  if (!monetization) {
    if (!isPro) return null;
    const until = expiresAt
      ? new Date(expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : null;
    return (
      <>
        <SectionLabel>{t.subscription}</SectionLabel>
        <Row
          title={proCopy.title}
          desc={until ? sc.subscriptionUntil(until) : sc.subscriptionActive}
        >
          <span data-testid="settings-pro-active" style={{ fontSize: 13, color: 'var(--text-muted)', flex: 'none' }}>
            {proCopy.active}
          </span>
        </Row>
        <a
          data-testid="settings-manage-subscription"
          className="ui-press"
          href={manageSubscriptionUrl()}
          target="_blank"
          rel="noopener noreferrer"
          style={{ ...rowBtn, minHeight: 56, fontSize: 14, textDecoration: 'none' }}
        >
          {t.manageSubscription}
          <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
        </a>
      </>
    );
  }

  return (
    <>
      <SectionLabel>{t.coinsMembership}</SectionLabel>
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
    </>
  );
}

export function StatsSection() {
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const user = useApexStore(s => s.user);
  const stats = useMemo(() => computeAuthoritativeStats(garage, badges, user), [garage, badges, user]);
  const mph = user.speedUnits === 'mph';
  const L = t.statLabels;
  const topSpeed = stats.topSpeedKmH > 0 ? (mph ? `${Math.round(stats.topSpeedKmH * 0.621371)} mph` : `${stats.topSpeedKmH} km/h`) : '—';
  const cells: { label: string; value: string; color?: string; unit?: boolean }[] = [
    { label: L.spotted, value: String(stats.totalCarsSpotted) },
    { label: L.unique, value: String(stats.uniqueFindsCount), color: 'var(--accent)' },
    { label: L.badges, value: String(stats.badgesUnlockedCount) },
    { label: L.rare, value: String(stats.rareCount), color: tokens.rarity.rare },
    { label: L.epic, value: String(stats.epicCount), color: tokens.rarity.epic },
    { label: L.legendary, value: String(stats.legendaryCount), color: tokens.rarity.legendary },
    { label: L.highestTier, value: stats.highestTier === 'none' ? '—' : stats.highestTier },
    { label: L.topSpeed, value: topSpeed, unit: true },
    { label: L.totalHp, value: `${stats.totalHorsepower.toLocaleString()} hp`, unit: true },
  ];
  return (
    <>
      <SectionLabel>{t.stats}</SectionLabel>
      <dl data-testid="settings-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', margin: 0, borderBottom: '1px solid var(--hairline)' }}>
        {cells.map(c => (
          <div key={c.label} style={{ borderTop: '1px solid var(--hairline)', padding: '12px 0' }}>
            <dt className="ui-caps" style={{ fontSize: 9 }}>{c.label}</dt>
            {/* units stay lowercase ("478 hp", as in the mockup's spec rows); words keep the display caps */}
            <dd className="ui-display" style={{ margin: '4px 0 0', fontSize: 20, color: c.color ?? 'var(--text)', textTransform: c.unit ? 'none' : undefined }}>{c.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function AboutSection() {
  const clearStorageCache = useApexStore(s => s.clearStorageCache);
  const link = { ...rowBtn, minHeight: 56, fontSize: 14, textDecoration: 'none' } as const;
  return (
    <>
      <SectionLabel>{t.about}</SectionLabel>
      <a className="ui-press" href={LEGAL_LINKS.privacy} target="_blank" rel="noopener noreferrer" style={link}>
        {t.privacyPolicy}
        <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
      </a>
      <a className="ui-press" href={LEGAL_LINKS.terms} target="_blank" rel="noopener noreferrer" style={link}>
        {t.terms}
        <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
      </a>
      <a className="ui-press" href={LEGAL_LINKS.carnet} target="_blank" rel="noopener noreferrer" style={link} data-testid="carnet-attribution">
        {t.poweredBy}
        <ExternalLink size={14} strokeWidth={1.5} color="var(--text-muted)" aria-hidden="true" />
      </a>
      <button
        type="button"
        className="ui-press"
        style={{ ...rowBtn, minHeight: 60, borderBottom: '1px solid var(--hairline)' }}
        onClick={() => {
          clearStorageCache();
          toast(t.cacheCleared, 'success');
        }}
      >
        <div>
          <div style={{ fontSize: 14 }}>{t.clearCache}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{t.clearCacheDesc}</div>
        </div>
      </button>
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
