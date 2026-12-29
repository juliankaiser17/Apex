/** The browser / status-bar colour follows the street screens (honey or night) and goes back when they close. */
import { useEffect } from 'react';
import { applyThemeMode, getThemeMode, useThemeMode } from './themeMode';

export const STREET_GROUND = { light: '#f2c55c', dark: '#13151f' } as const;

export function useStreetGround(on = true): void {
  const theme = useThemeMode();
  useEffect(() => {
    if (!on) return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', STREET_GROUND[theme]);
    return () => applyThemeMode(getThemeMode()); // the theme in use, not the saved one: it may follow the phone
  }, [on, theme]);
}
