/**
 * Launch card discounts on the screens that sell Pro (PLAN_launch_discount.md): the line that says the discount is on,
 * missing or could not be checked; the crossed-out price; and the launch code field (Pro screens and Settings).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui';
import { redeemLaunchCode } from './launchClaim';
import { normalizeLaunchCode, type LaunchNoteState, type RedeemStatus } from './launchOffer';
import type { ProPackage } from './billing';
import './launchDiscount.css';

export const launchCopy = {
  ready: (pct: number | null) => `Your ${pct}% launch discount is on Annual.`,
  unavailable: (pct: number | null) => `Your ${pct}% launch discount can’t be loaded from Google Play right now. The Annual price shown is the full price.`,
  checkFailed: 'We couldn’t check for a launch discount. If you claimed a launch card, try again before you buy.',
  retry: 'Try again',
  fullPrice: 'Buy at full price',
  firstYear: 'first year',
  toggle: 'Have a launch code?',
  label: 'Launch code',
  placeholder: 'APX-XXXX-XXXX',
  apply: 'Apply',
  status: {
    redeemed: (pct: number | null) => `Your ${pct}% launch discount is on this account. You’ll see it on Annual.`,
    not_signed_in: 'Sign in first, then enter your code.',
    code_not_found: 'We couldn’t find that code. Check it, or sign in with the email you claimed with.',
    claim_taken: 'This launch card is already linked to another Apex account.',
    account_has_claim: 'This account already has a launch discount. Each account can hold one.',
    too_many_attempts: 'Too many tries. Try again tomorrow.',
    error: 'Couldn’t check the code. Try again.',
  },
};
const t = launchCopy;

export function LaunchNote({ launch, accepted, busy, onRetry, onFullPrice }: {
  launch: LaunchNoteState | undefined;
  accepted: boolean;
  busy: boolean;
  onRetry: () => void;
  onFullPrice: () => void;
}) {
  if (!launch) return null;
  if (launch.state === 'ready') return <p className="lc-note is-ready" role="status" data-testid="launch-note">{t.ready(launch.pct)}</p>;
  const missing = launch.state === 'unavailable';
  return (
    <div className="lc-note" role="status" data-testid="launch-note">
      <p>{missing ? t.unavailable(launch.pct) : t.checkFailed}</p>
      <div className="lc-note-row">
        <button type="button" className="lc-link" data-testid="launch-retry" disabled={busy} onClick={onRetry}>{t.retry}</button>
        {missing && !accepted && (
          <button type="button" className="lc-link" data-testid="launch-full-price" disabled={busy} onClick={onFullPrice}>{t.fullPrice}</button>
        )}
      </div>
    </div>
  );
}

/** "£29.99 £17.99 first year" (the full price crossed out), or the plan's normal price. */
export function AnnualPrice({ pkg, per }: { pkg: ProPackage; per: ReactNode }) {
  if (!pkg.launch) return <>{pkg.priceString}{per}</>;
  return (
    <>
      <s className="lc-was"><span className="lc-sr">Normal price </span>{pkg.priceString}</s>{' '}
      {pkg.launch.priceString} <small className="lc-first">{t.firstYear}</small>
    </>
  );
}

/** `toggle` draws the button that opens the field, so each screen keeps its own row style. */
export function LaunchCode({ toggle, onApplied }: { toggle: (open: () => void) => ReactNode; onApplied?: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // the field sits low in the sheet: bring the answer into view
  const answer = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (msg) answer.current?.scrollIntoView({ block: 'nearest' }); }, [msg]);
  if (!open) return <>{toggle(() => setOpen(true))}</>;
  const submit = async () => {
    if (!code.trim() || busy) return;
    const clean = normalizeLaunchCode(code);
    if (!clean) return setMsg({ ok: false, text: t.status.code_not_found });
    setBusy(true);
    setMsg(null);
    const r = await redeemLaunchCode(clean);
    setBusy(false);
    if (r.status === 'redeemed') {
      setMsg({ ok: true, text: t.status.redeemed(r.pct) });
      onApplied?.();
    } else setMsg({ ok: false, text: t.status[r.status as Exclude<RedeemStatus, 'redeemed'>] });
  };
  return (
    <form
      className="lc-code"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        className="lc-input"
        data-testid="launch-code-input"
        aria-label={t.label}
        placeholder={t.placeholder}
        maxLength={24}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={code}
        onChange={e => setCode(e.target.value)}
        disabled={busy || msg?.ok}
      />
      <Button variant="outline" type="submit" data-testid="launch-code-apply" status={busy ? 'loading' : 'idle'} disabled={!code.trim() || msg?.ok}>
        {t.apply}
      </Button>
      {msg && <p ref={answer} className={msg.ok ? 'lc-ok' : 'lc-error'} role={msg.ok ? 'status' : 'alert'} data-testid="launch-code-msg">{msg.text}</p>}
    </form>
  );
}
