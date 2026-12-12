/**
 * Open Settings at a section (navigation map, D54). The Settings layer scrolls the named section to the top once it
 * has opened, then forgets it. Sections in order: Apex Pro · Privacy · Notifications · App · Help & legal · Account ·
 * Admin (admins only).
 */
import { create } from 'zustand';
import { useApexStore } from '../../store/useApexStore';

export type SettingsSectionId = 'pro' | 'privacy' | 'notifications' | 'app' | 'help' | 'account' | 'admin';

export const useSettingsNav = create<{ section: SettingsSectionId | null }>(() => ({ section: null }));

export function openSettings(section?: SettingsSectionId): void {
  useSettingsNav.setState({ section: section ?? null });
  useApexStore.getState().setSettingsModalOpen(true);
}

/** The Settings layer calls this after it mounts: the section to show first, once. */
export function takeSettingsSection(): SettingsSectionId | null {
  const s = useSettingsNav.getState().section;
  if (s) useSettingsNav.setState({ section: null });
  return s;
}
