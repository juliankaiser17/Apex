import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { FREE_DAILY_SCAN_LIMIT } from '../../utils/scanLimit';
import { isProBillingEnabled } from '../../features/pro/billing';
import { openProPaywall } from '../../features/pro/paywall';
import { useProStatus } from '../../features/pro/proStatus';
import { useAppConfig } from '../../features/update/appConfigClient';
import { scanCopy } from '../../features/scans/scanQuota';
import { logFunnel } from '../../features/funnel/funnelLog';

// Scans left (plan 2026-12-11): with scan_tiers_live on, the server's numbers and the plans screen (lazy chunk).
const OutOfScansLayer = lazy(() => import('../../features/scans/OutOfScansLayer'));

interface ScanLimitPaywallProps {
  onClose: () => void;
  /**
   * Still passed by the (protected) scanner. Not used any more: there is nothing to upgrade to yet (review fix 4,
   * DECISIONS D26); the old button opened a free "Enthusiast" trial that was never charged.
   */
  onUpgrade?: () => void;
}

function msUntilMidnight(): number {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return midnight.getTime() - now.getTime();
}

function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export const ScanLimitPaywall: React.FC<ScanLimitPaywallProps> = ({ onClose }) => {
  const config = useAppConfig(s => s.config);
  if (config.scanTiersLive) {
    return (
      <Suspense fallback={null}>
        <OutOfScansLayer onClose={onClose} />
      </Suspense>
    );
  }
  return <LegacyScanLimitPaywall onClose={onClose} />;
};

/** Today's screen, unchanged, while scan_tiers_live is off (local 10 a day; Pro 30). */
const LegacyScanLimitPaywall: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const config = useAppConfig(s => s.config);
  const [remaining, setRemaining] = useState(msUntilMidnight());
  // Part C (D28): offer Pro only while billing is on and the server does not already say Pro.
  const isPro = useProStatus(s => s.isPro);
  const showPro = isProBillingEnabled() && !isPro;

  useEffect(() => {
    const t = setInterval(() => setRemaining(msUntilMidnight()), 30000);
    return () => clearInterval(t);
  }, []);
  // funnel (D65): a free user at the limit who is offered Pro (scan_tiers_live on: OutOfScansLayer logs it)
  useEffect(() => {
    if (showPro) logFunnel('out_of_scans_seen', 'out_of_scans');
  }, [showPro]);

  return (
    <div className="absolute inset-0 z-50 bg-[var(--apex-surface)]/97 flex flex-col items-center justify-center p-6 select-none text-center" style={{ fontFamily: "'Apex Manrope', sans-serif" }}>
      <button
        onClick={onClose}
        className="absolute top-[calc(var(--sat,28px)+12px)] right-5 w-10 h-10 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-text)] hover:bg-[var(--apex-surface)] transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="w-16 h-16 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center mb-5">
        <Camera className="w-7 h-7 text-[var(--apex-text)]" />
      </div>

      <h2 className="font-display text-3xl text-[var(--apex-text)] tracking-wide leading-tight mb-2">
        OUT OF FREE SCANS
      </h2>
      <p className="text-sm text-[var(--apex-muted)] max-w-xs mb-1">
        You've used today's {FREE_DAILY_SCAN_LIMIT} free scans.
      </p>
      <p className="text-xs text-[var(--apex-muted)] font-data mb-7">
        Resets in {formatCountdown(remaining)}
      </p>

      {showPro && (
        <button
          data-testid="scan-cap-pro"
          onClick={() => {
            onClose();
            openProPaywall('scan_cap');
          }}
          className="w-full max-w-xs py-3.5 mb-3 rounded-xl bg-[#ffd23f] text-[#080808] font-display text-lg tracking-wider"
        >
          {scanCopy(config).scanLimitButton}
        </button>
      )}
      <button
        onClick={onClose}
        className="w-full max-w-xs py-3.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] font-display text-lg tracking-wider"
      >
        OK
      </button>
    </div>
  );
};
