/**
 * Home: "3 scans left today" (plan 2026-12-11). Only with scan_tiers_live on and a count from the server
 * (get_my_scan_quota, or this account's last copy offline). Guests and no count: nothing. At 0 the line says when it
 * resets and opens the out-of-scans screen. D49: plain muted text, tabular numbers, the accent dot only at 0.
 */
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { THEME } from '../../utils/designTokens';
import { hapticTap } from '../../utils/haptics';
import { useAppConfig } from '../update/appConfigClient';
import { quotaView, scansLeftLine } from './scanQuota';
import { useScanQuota } from './scanQuotaClient';
import { openOutOfScans } from './OutOfScansHost';

export function ScansLeftLine() {
  const quota = useScanQuota(s => s.quota);
  const cfg = useAppConfig(s => s.config);
  const [now, setNow] = useState(() => Date.now());
  const view = quotaView(quota, cfg);
  const out = view?.left === 0;

  useEffect(() => {
    if (!out) return;
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [out]);

  if (!view) return null;
  const text = scansLeftLine(view, now);
  const body = (
    <>
      {out && <span aria-hidden="true" className="w-2 h-2 rounded-full shrink-0" style={{ background: THEME.highlight }} />}
      <span className="flex-1 min-w-0 truncate tabular-nums" data-testid="scans-left-text">{text}</span>
      {out && <ChevronRight className="w-4 h-4 shrink-0" style={{ color: THEME.muted }} />}
    </>
  );
  return out ? (
    <button
      type="button"
      data-testid="scans-left"
      onClick={() => { hapticTap(); openOutOfScans(); }}
      className="w-full flex items-center gap-2 text-left text-[14px] cursor-pointer"
      style={{ color: THEME.text }}
    >
      {body}
    </button>
  ) : (
    <p data-testid="scans-left" className="flex items-center gap-2 text-[14px]" style={{ color: THEME.muted }} aria-live="polite">
      {body}
    </p>
  );
}
