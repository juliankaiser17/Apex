/**
 * Dev-only entry for the UI gallery at /dev/ui. Loaded by src/main.tsx through a dynamic import guarded by
 * import.meta.env.DEV, so production builds never include it. The app itself (store, Supabase session) is not
 * started on this page.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import { color } from '../../ui/tokens';
import { DevGallery } from './DevGallery';

export function mountDevGallery(el: HTMLElement): void {
  document.title = 'Apex · UI gallery (dev)';
  document.body.style.background = color.bg;
  ReactDOM.createRoot(el).render(
    <React.StrictMode>
      <DevGallery />
    </React.StrictMode>,
  );
}
