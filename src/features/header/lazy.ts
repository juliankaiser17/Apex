/**
 * Lazy entry points for the new headers, so the new UI kit stays out of the main bundle while NEW_UI is off.
 * When NEW_UI is on, the chunk starts loading as soon as this module is evaluated (app boot), well before the
 * splash and auth finish, so the header does not pop in.
 */
import { lazy } from 'react';
import { isNewUiEnabled } from '../../ui/flags';

const loadHeader = () => import('./AppHeader');
const loadBar = () => import('./NewHeaderBar');

if (isNewUiEnabled()) {
  void loadHeader();
  void loadBar();
}

export const LazyAppHeader = lazy(() => loadHeader().then(m => ({ default: m.AppHeader })));
export const LazyNewHeaderBar = lazy(loadBar);
