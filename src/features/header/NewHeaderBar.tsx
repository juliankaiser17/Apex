/**
 * NEW_UI replacement for the old global HeaderBar (App.tsx). Feed gets the designed Feed header (no profile icon,
 * F04); the Profile tab has no bar here, because the new Profile screen draws its own icon row (png/Profile.png).
 * Garage keeps the old bar (search and filter) until the Garage is rebuilt (item 12). Home renders AppHeader itself
 * (HomeScreen); Map has no header.
 */
import { useApexStore } from '../../store/useApexStore';
import { HeaderBar } from '../../components/common/HeaderBar';

export default function NewHeaderBar() {
  const tab = useApexStore(s => s.activeTab);
  if (tab === 'social' || tab === 'home') return null; // D54: Home (and the old Feed tab) draw their own header
  if (tab === 'profile') return null;
  return <HeaderBar />;
}
