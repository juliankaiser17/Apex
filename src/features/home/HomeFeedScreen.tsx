/**
 * Home, feed-first (navigation map, owner 2026-12-11; DECISIONS D54): the header (logo; share, search, notifications,
 * messages), the Today strip, then the feed. One page scroll, so the strip scrolls away and the feed fills the screen;
 * the tab keeps its scroll position (tabScroll.ts) and re-tapping Home goes back to the top.
 * The look is the street look of apexcars.app (owner 2026-12-28, D67): honey by day, dark blue by night, big posts.
 * It is limited to Home: street.css only styles .st-home, and the sheets opened from here stay plain.
 */
import { useEffect } from 'react';
import { UiRoot } from '../../ui';
import { applyThemeMode, useThemeMode } from '../../ui/themeMode';
import { AppHeader } from '../header/AppHeader';
import TodayStrip from './TodayStrip';
import HomeFeed from './HomeFeed';
import { useFirstHomeEntry } from './homeEntry';
import './home.css';
import './street.css';

export default function HomeFeedScreen() {
  // D55: the Today boxes and the first posts stagger in once per app session; D67: so does the parked car
  const first = useFirstHomeEntry();
  const theme = useThemeMode();
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#13151f' : '#f2c55c');
    return () => applyThemeMode();
  }, [theme]);
  return (
    <div className="relative flex-1 w-full" data-testid="home-screen">
      <UiRoot className="hm-root st-home">
        <div className="st-ground" aria-hidden="true" />
        <AppHeader arrive={first} />
        <TodayStrip enter={first} />
        <HomeFeed enter={first} />
      </UiRoot>
    </div>
  );
}
