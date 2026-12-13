/**
 * Home, feed-first (navigation map, owner 2026-12-11; DECISIONS D54): the header (logo; search, notifications,
 * messages), the Today strip, then the feed. One page scroll, so the strip scrolls away and the feed fills the screen;
 * the tab keeps its scroll position (tabScroll.ts) and re-tapping Home goes back to the top.
 * The old Home sections moved: level → Profile; your cards → Garage and Profile; spotlight, quests, scans, Pro → the
 * Today strip's cards and sheets.
 */
import { UiRoot } from '../../ui';
import { AppHeader } from '../header/AppHeader';
import TodayStrip from './TodayStrip';
import HomeFeed from './HomeFeed';
import { useFirstHomeEntry } from './homeEntry';
import './home.css';

export default function HomeFeedScreen() {
  // D55: the Today cards and the first posts stagger in once per app session
  const first = useFirstHomeEntry();
  return (
    <div className="relative flex-1 w-full" data-testid="home-screen">
      <AppHeader />
      <UiRoot className="hm-root">
        <TodayStrip enter={first} />
        <HomeFeed enter={first} />
      </UiRoot>
    </div>
  );
}
