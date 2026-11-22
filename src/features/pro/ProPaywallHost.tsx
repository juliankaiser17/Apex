/**
 * Mounts the Apex Pro paywall (lazy chunk) the first time it is opened, and keeps it mounted afterwards so the sheet
 * can slide out. Portalled to <body>: it opens from Settings (fixed, z 60) and the scanner (fixed, z 50), and inside
 * App's tree an ancestor's stacking context would keep it below them. Renders nothing while PRO_BILLING is off.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { isProBillingEnabled } from './billing';
import { usePaywall } from './paywall';

const ProPaywallSheet = lazy(() => import('./ProPaywallSheet'));

export default function ProPaywallHost() {
  const open = usePaywall(s => s.open);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  if (!isProBillingEnabled() || !mounted || typeof document === 'undefined') return null;
  return createPortal(
    <Suspense fallback={null}>
      <ProPaywallSheet />
    </Suspense>,
    document.body,
  );
}
