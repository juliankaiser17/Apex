/**
 * NEW_UI replacement for the old global HeaderBar (App.tsx). Feed gets the designed Feed header (no profile icon,
 * F04); the Profile tab gets the shared header with the gear. Garage keeps the old bar (search and filter) until the
 * Garage is rebuilt (item 12). Home renders AppHeader itself (HomeScreen); Map has no header.
 */
import { useApexStore } from '../../store/useApexStore';
import { HeaderBar } from '../../components/common/HeaderBar';
import { AppHeader, FeedHeader } from './AppHeader';

export default function NewHeaderBar() {
  const tab = useApexStore(s => s.activeTab);
  if (tab === 'social') return <FeedHeader />;
  if (tab === 'profile') return <AppHeader />;
  return <HeaderBar />;
}
