/**
 * Open state of the "Profile appearance" window (DECISIONS D10 a). New UI state lives in its own small store,
 * because the app store is protected (OQ-1). Settings opens it; the host in App.tsx renders the window.
 */
import { create } from 'zustand';

interface AppearanceState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useProfileAppearance = create<AppearanceState>(set => ({
  open: false,
  setOpen: open => set({ open }),
}));

export const openProfileAppearance = () => useProfileAppearance.getState().setOpen(true);
