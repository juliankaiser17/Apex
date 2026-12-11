/**
 * Opens the out-of-scans screen from outside the scanner (the Home line at 0). The scanner opens its own copy through
 * ScanLimitPaywall. Mounted once in App.tsx; the layer itself is a lazy chunk.
 */
import { Suspense, lazy } from 'react';
import { create } from 'zustand';

const OutOfScansLayer = lazy(() => import('./OutOfScansLayer'));

export const useOutOfScans = create<{ open: boolean }>(() => ({ open: false }));
export const openOutOfScans = () => useOutOfScans.setState({ open: true });
const close = () => useOutOfScans.setState({ open: false });

export default function OutOfScansHost() {
  const open = useOutOfScans(s => s.open);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <OutOfScansLayer onClose={close} />
    </Suspense>
  );
}
