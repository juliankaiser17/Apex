/**
 * Apex Pro paywall (Part C core, C2; DECISIONS D28). No mockup exists in the design pack: built from the Apex sheet
 * (Sheet primitive, Barlow Condensed title 22 px, 56 px hairline rows as the Share sheet, accent #ffd23f).
 * Prices come from RevenueCat only; the mock offering (web / tests) is labelled and cannot be bought.
 * Benefits list only what the app really does today. The scan numbers come from scanCopy() (src/features/scans):
 * free 10 / Pro 30 until scan_tiers_live, then the server's caps (apex_settings via get_app_config()).
 * States: guest, loading, load error / offline, ready, purchasing, success (confirming with the server), cancelled
 * (back to ready, no error), failed (message, sheet stays open), already Pro.
 * A purchase's success shows the welcome moment (ProWelcomeBody, D55); a restore keeps the plain title.
 */
import { useEffect, useState } from 'react';
import { isValidUuid } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { Button, Sheet, UiRoot } from '../../ui';
import { useStill } from '../../ui/motionPref';
import { LEGAL_LINKS } from '../settings/settingsData';
import {
  annualSavingPercent,
  describeBillingError,
  loadOffering,
  manageSubscriptionUrl,
  purchase,
  restore,
  type ProOffering,
  type ProPackage,
} from './billing';
import { closeProPaywall, usePaywall } from './paywall';
import { AnnualPrice, LaunchCode, LaunchNote, launchCopy } from './LaunchDiscount';
import { needsFullPriceOk } from './launchOffer';
import { ProWelcomeBody, welcomeFor, type WelcomeInfo } from './ProWelcome';
import { refreshProStatus, useProStatus, waitForServerPro } from './proStatus';
import { applyCreatorCode } from './referral';
import { useAppConfig } from '../update/appConfigClient';
import { scanCopy } from '../scans/scanQuota';
import { logFunnel, type FunnelSource } from '../funnel/funnelLog';
import './pro.css';

export const paywallCopy = {
  title: 'Apex Pro',
  sub: 'More scans, same game. Pro never buys XP, coins, rarity or rank.',
  guest: 'Sign in to get Apex Pro. Your plan is linked to your Apex account.',
  loading: 'Loading plans…',
  loadError: 'Couldn’t load the plans. Check your connection and try again.',
  retry: 'Try again',
  monthly: 'Monthly',
  annual: 'Annual',
  perMonth: '/ month',
  perYear: '/ year',
  bestValue: (pct: number | null) => (pct ? `Best value · save ${pct}%` : 'Best value'),
  continue: 'Continue',
  startTrial: 'Start free trial',
  restore: 'Restore purchases',
  manage: 'Manage subscription',
  renews: 'Renews automatically. Cancel anytime in Google Play.',
  trialRenews: (trial: string, price: string, per: string) => `${trial}, then ${price} ${per}. Cancel before the trial ends and you won’t be charged.`,
  launchRenews: (trial: string | null, first: string, price: string, per: string) =>
    `${trial ? `${trial}, then ` : ''}${first} for the first year, then ${price} ${per}. ${trial ? 'Cancel before the trial ends and you won’t be charged.' : 'Renews automatically. Cancel anytime in Google Play.'}`,
  terms: 'Terms',
  privacy: 'Privacy',
  mockNote: 'Test prices: purchases are off in this build.',
  offline: 'You’re offline. Nothing was charged.',
  pending: 'Payment pending. Pro turns on once Google Play confirms it.',
  successTitle: 'Welcome to Apex Pro',
  confirming: 'Confirming your plan…',
  restoredNone: 'No active Apex Pro plan was found for this Google account.',
  codeToggle: 'Have a Creator Code?',
  codeLabel: 'Creator code',
  codeApply: 'Apply',
  code: {
    attached: (h?: string) => `Code applied${h ? `: ${h}` : ''}.`,
    not_found: 'Code not found.',
    no_creator: 'Code not found.',
    exists: 'Your account is already linked to a creator.',
    locked: 'Codes can only be added before your first purchase.',
    self: 'You can’t use your own code.',
    too_many: 'Too many tries today. Try again tomorrow.',
    error: 'Couldn’t check the code. Try again.',
  },
  activeTitle: 'You have Apex Pro',
  activeUntil: (d: string) => `Active until ${d}`,
  close: 'Close',
};
const t = paywallCopy;

/** C5: optional; the server validates (first attribution wins, only before a purchase, no self-referral). */
function CreatorCode() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    const r = await applyCreatorCode(code);
    setBusy(false);
    setMsg(r.status === 'attached' ? { ok: true, text: t.code.attached(r.handle) } : { ok: false, text: t.code[r.status] });
  };
  if (!open) {
    return (
      <button type="button" className="pw-row ui-press" data-testid="pw-code-toggle" onClick={() => setOpen(true)}>
        {t.codeToggle}
      </button>
    );
  }
  return (
    <form
      className="pw-code"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        className="pw-code-input"
        data-testid="pw-code-input"
        aria-label={t.codeLabel}
        placeholder={t.codeLabel}
        maxLength={32}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={code}
        onChange={e => setCode(e.target.value)}
        disabled={busy || msg?.ok}
      />
      <Button variant="outline" type="submit" data-testid="pw-code-apply" status={busy ? 'loading' : 'idle'} disabled={!code.trim() || msg?.ok}>
        {t.codeApply}
      </Button>
      {msg && (
        <p className={msg.ok ? 'pw-code-ok' : 'pw-error'} role={msg.ok ? 'status' : 'alert'} data-testid="pw-code-msg">
          {msg.text}
        </p>
      )}
    </form>
  );
}

type View =
  | { s: 'loading' }
  | { s: 'error'; detail: string }
  | { s: 'ready'; offering: ProOffering }
  // bought: the plan just bought (the welcome moment, D55); null after a restore (no moment)
  | { s: 'success'; confirmed: boolean | null; bought: WelcomeInfo | null };

export default function ProPaywallSheet() {
  const open = usePaywall(s => s.open);
  // funnel (D65): opened from the scan limit → out_of_scans; Settings, Profile, Home → settings
  const funnelSource: FunnelSource = usePaywall(s => s.source) === 'scan_cap' ? 'out_of_scans' : 'settings';
  const sc = scanCopy(useAppConfig(s => s.config));
  const meId = useApexStore(s => s.user.id);
  const signedIn = isValidUuid(meId);
  const pro = useProStatus();
  const [view, setView] = useState<View>({ s: 'loading' });
  const [selected, setSelected] = useState<'annual' | 'monthly'>('annual');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fullPriceOk, setFullPriceOk] = useState(false);
  const still = useStill();

  const load = async () => {
    setView({ s: 'loading' });
    setFullPriceOk(false);
    try {
      const offering = await loadOffering(funnelSource);
      setView({ s: 'ready', offering });
      setSelected(offering.annual ? 'annual' : 'monthly');
    } catch (err) {
      setView({ s: 'error', detail: describeBillingError(err) });
    }
  };

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setBusy(null);
    if (signedIn) {
      void refreshProStatus().catch(() => {});
      void load();
    }
  }, [open, signedIn, meId]); // another account: its own plans and launch card

  // RevenueCat's own answer is not enough to say "on": the 30-scan cap follows the server, so wait for the webhook.
  const afterSuccess = async (pkg: ProPackage | null) => {
    const bought = pkg ? welcomeFor({ trialStarted: Boolean(pkg.kind === 'annual' && pkg.trialPeriod), pending: false, pkg }) : null;
    setView({ s: 'success', confirmed: null, bought });
    const ok = await waitForServerPro();
    setView({ s: 'success', confirmed: ok, bought });
  };

  const buy = async (pkg: ProPackage) => {
    setBusy('buy');
    setMessage(null);
    const r = await purchase(pkg, funnelSource);
    setBusy(null);
    if (r.kind === 'success') return afterSuccess(pkg);
    if (r.kind === 'cancelled') return; // not an error
    if (r.kind === 'pending') return setMessage(t.pending);
    setMessage(r.kind === 'offline' ? t.offline : r.message);
  };

  const doRestore = async () => {
    setBusy('restore');
    setMessage(null);
    const r = await restore();
    setBusy(null);
    if (r.kind === 'success') {
      if (r.proNow) return afterSuccess(null);
      setMessage(t.restoredNone);
      return;
    }
    if (r.kind === 'pending') return setMessage(t.pending);
    if (r.kind !== 'cancelled') setMessage(r.kind === 'offline' ? t.offline : r.message);
  };

  const ready = view.s === 'ready' ? view.offering : null;
  const pkg = ready ? (selected === 'annual' ? ready.annual : ready.monthly) ?? ready.annual ?? ready.monthly : null;
  const saving = ready ? annualSavingPercent(ready) : null;
  const alreadyPro = pro.isPro && view.s !== 'success';
  const plansShown = open && ready !== null && !alreadyPro;
  useEffect(() => {
    if (plansShown) logFunnel('plans_seen', funnelSource);
  }, [plansShown, funnelSource]);
  const until = pro.expiresAt ? new Date(pro.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null;

  const Option = ({ p }: { p: ProPackage }) => {
    const on = pkg?.id === p.id;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        className={`pw-opt ui-press${on ? ' is-on' : ''}`}
        data-testid={`pw-opt-${p.kind}`}
        disabled={busy !== null}
        onClick={() => setSelected(p.kind)}
      >
        <span className="pw-opt-main">
          <span className="pw-opt-name">{p.kind === 'annual' ? t.annual : t.monthly}</span>
          {p.kind === 'annual' && <span className="pw-badge" data-testid="pw-best">{t.bestValue(saving)}</span>}
        </span>
        <span className="pw-opt-price">
          <AnnualPrice pkg={p} per={<> <span className="pw-per">{p.kind === 'annual' ? t.perYear : t.perMonth}</span></>} />
        </span>
      </button>
    );
  };

  return (
    <UiRoot className="pw-root">
      <Sheet open={open} onClose={closeProPaywall} labelledBy="pw-title">
        <div className="pw" data-testid="pro-paywall">
          {signedIn && !alreadyPro && view.s === 'success' && view.bought ? (
            <ProWelcomeBody info={view.bought} still={still} titleId="pw-title" />
          ) : (
            <h2 id="pw-title" className="pw-h">{alreadyPro ? t.activeTitle : view.s === 'success' ? t.successTitle : t.title}</h2>
          )}

          {!signedIn && (
            <>
              <p className="pw-note" data-testid="pw-guest">{t.guest}</p>
              <Button variant="outline" onClick={closeProPaywall}>{t.close}</Button>
            </>
          )}

          {signedIn && alreadyPro && (
            <>
              {until && <p className="pw-note" data-testid="pw-active">{t.activeUntil(until)}</p>}
              <ul className="pw-benefits"><li><span>{sc.proBenefit}</span></li></ul>
              <a className="pw-row ui-press" href={manageSubscriptionUrl()} target="_blank" rel="noreferrer" data-testid="pw-manage">{t.manage}</a>
            </>
          )}

          {signedIn && !alreadyPro && view.s === 'success' && (
            <p className="pw-note" data-testid="pw-success" aria-live="polite">
              {view.confirmed === null ? t.confirming : view.confirmed ? sc.proConfirmed : sc.proNotYet}
            </p>
          )}

          {signedIn && !alreadyPro && view.s !== 'success' && (
            <>
              <p className="pw-sub">{t.sub}</p>
              <ul className="pw-benefits">
                <li><span>{sc.proBenefit}</span><span className="pw-muted">{sc.proBenefitFree}</span></li>
              </ul>
              {view.s === 'loading' && <p className="pw-note" aria-busy="true" data-testid="pw-loading">{t.loading}</p>}
              {view.s === 'error' && (
                <>
                  <p className="pw-note" data-testid="pw-load-error">{t.loadError}</p>
                  {view.s === 'error' && <p className="pw-fine" data-testid="pw-load-detail">{view.detail}</p>}
                  <Button variant="outline" onClick={() => void load()}>{t.retry}</Button>
                </>
              )}
              {ready && (
                <>
                  {ready.mock && <p className="pw-note pw-mock" data-testid="pw-mock">{t.mockNote}</p>}
                  <LaunchNote launch={ready.launch} accepted={fullPriceOk} busy={busy !== null} onRetry={() => void load()} onFullPrice={() => setFullPriceOk(true)} />
                  <div role="radiogroup" aria-label={t.title} className="pw-opts">
                    {ready.annual && <Option p={ready.annual} />}
                    {ready.monthly && <Option p={ready.monthly} />}
                  </div>
                  {message && <p className="pw-error" role="alert" data-testid="pw-error">{message}</p>}
                  {pkg && (
                    <Button
                      size="lg"
                      data-testid="pw-buy"
                      status={busy === 'buy' ? 'loading' : 'idle'}
                      disabled={busy !== null || needsFullPriceOk(ready, pkg.kind, fullPriceOk)}
                      onClick={() => {
                        if (pkg.kind === 'annual' && pkg.trialPeriod) logFunnel('try_tapped', funnelSource, { plan: 'annual' });
                        void buy(pkg);
                      }}
                      style={{ width: '100%' }}
                    >
                      {pkg.trial ? t.startTrial : t.continue}
                    </Button>
                  )}
                  <p className="pw-fine" data-testid="pw-renews">
                    {pkg?.launch ? t.launchRenews(pkg.trial, pkg.launch.priceString, pkg.priceString, t.perYear) : pkg?.trial ? t.trialRenews(pkg.trial, pkg.priceString, pkg.kind === 'annual' ? t.perYear : t.perMonth) : t.renews}
                  </p>
                  <button type="button" className="pw-row ui-press" data-testid="pw-restore" disabled={busy !== null} onClick={() => void doRestore()}>
                    {busy === 'restore' ? '…' : t.restore}
                  </button>
                  <a className="pw-row ui-press" href={manageSubscriptionUrl()} target="_blank" rel="noreferrer" data-testid="pw-manage">{t.manage}</a>
                  {(!ready.launch || ready.launch.state === 'check_failed') && (
                    <LaunchCode
                      onApplied={() => void load()}
                      toggle={open => <button type="button" className="pw-row ui-press" data-testid="launch-code-toggle" onClick={open}>{launchCopy.toggle}</button>}
                    />
                  )}
                  <CreatorCode />
                </>
              )}
            </>
          )}

          <p className="pw-legal">
            <a href={LEGAL_LINKS.terms} target="_blank" rel="noreferrer">{t.terms}</a>
            <span aria-hidden="true"> · </span>
            <a href={LEGAL_LINKS.privacy} target="_blank" rel="noreferrer">{t.privacy}</a>
          </p>
        </div>
      </Sheet>
    </UiRoot>
  );
}
