/**
 * Host for the "Profile appearance" window opened from the new Settings (DECISIONS D10 a). Until that window is
 * rebuilt it is the old Customize window unchanged (photo, display name, bio, accent colour, favourite car / brand /
 * class, showcase card, featured badge), so every function is kept. Mounted by App.tsx only when NEW_UI is on, at the
 * app root: the old window is a z-50 overlay and would open underneath the Settings layer (D4), so Settings closes
 * first. It is mounted only while open, so it always starts from the current profile.
 */
import { ProfileCustomizationModal } from '../../components/profile/ProfileCustomizationModal';
import { useProfileAppearance } from './appearanceStore';

export default function ProfileAppearanceHost() {
  const open = useProfileAppearance(s => s.open);
  const setOpen = useProfileAppearance(s => s.setOpen);
  if (!open) return null;
  return <ProfileCustomizationModal isOpen onClose={() => setOpen(false)} />;
}
