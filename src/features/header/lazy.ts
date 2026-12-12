/**
 * Lazy entry points for the new headers, so the new UI kit stays out of the main bundle while NEW_UI is off.
 * When NEW_UI is on, the chunk starts loading as soon as this module is evaluated (app boot), well before the
 * splash and auth finish, so the header does not pop in.
 */
import { lazy } from 'react';
import { isNewUiEnabled } from '../../ui/flags';

const loadBar = () => import('./NewHeaderBar');

if (isNewUiEnabled()) {
  void loadBar();
}

export const LazyNewHeaderBar = lazy(loadBar);
