import React from 'react';
import ReactDOM from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import UpdateGate from './features/update/UpdateGate';
import './index.css';
import { preloadAuthStorage } from './lib/capacitorStorage';
import { useApexStore } from './store/useApexStore';

if (typeof window !== 'undefined') {
  (window as any).useApexStore = useApexStore;
}

// Dev-only UI gallery (docs/ui-migration P1). import.meta.env.DEV is false in production builds, so this
// branch and the gallery chunk are removed there; on /dev/ui the app itself is not started.
const devGallery = import.meta.env.DEV && window.location.pathname.startsWith('/dev/ui');
if (devGallery) void import('./dev/ui/mount').then(m => m.mountDevGallery(document.getElementById('root')!));

// Pre-load Supabase auth tokens from native Preferences into memory
// BEFORE React renders, so supabase.auth.getSession() finds them.
if (!devGallery) preloadAuthStorage().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
      <UpdateGate />
    </React.StrictMode>,
  );
}).catch(() => {
  // Even if preload fails, render anyway (web fallback)
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
      <UpdateGate />
    </React.StrictMode>,
  );
});
