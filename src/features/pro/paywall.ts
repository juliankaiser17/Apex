/**
 * Opens the Apex Pro paywall from anywhere (Settings row, the scan-limit screen). The sheet itself is a lazy chunk
 * hosted by App.tsx (`ProPaywallHost`). Nothing opens it while PRO_BILLING is off.
 */
import { create } from 'zustand';
import { isProBillingEnabled } from './billing';

export type PaywallSource = 'settings' | 'scan_cap' | 'profile' | 'home';
export const usePaywall = create<{ open: boolean; source: PaywallSource | null }>(() => ({ open: false, source: null }));

export function openProPaywall(source: PaywallSource): boolean {
  if (!isProBillingEnabled()) return false;
  usePaywall.setState({ open: true, source });
  return true;
}

export function closeProPaywall(): void {
  usePaywall.setState({ open: false });
}
