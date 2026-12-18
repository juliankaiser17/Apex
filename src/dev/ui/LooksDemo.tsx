/**
 * Dev only (/dev/ui?screen=looks): every Look (DECISIONS D62) as the app draws it: decorations on a 72 px profile
 * avatar (animated) and a 40 px list avatar (still), banners in the 265 px profile cover. Light/dark and the app's
 * reduce-motion switch, and the running-animation count, for screenshots and the e2e checks.
 */
import { useEffect, useState } from 'react';
import { Avatar, Toggle, UiRoot } from '../../ui';
import { LOOKS } from '../../features/looks/catalog';
import { AvatarFx, LookBanner } from '../../features/looks/LookArt';

function useRunning(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN(document.getAnimations().filter(a => a.playState === 'running').length), 500);
    return () => clearInterval(id);
  }, []);
  return n;
}

export function LooksDemo() {
  const q = new URLSearchParams(window.location.search);
  const [reduce, setReduce] = useState(q.get('reduce') === '1');
  const [dark, setDark] = useState(q.get('theme') === 'dark');
  const only = q.get('only');
  const running = useRunning();
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }, [dark]);
  const shown = LOOKS.filter(l => !only || l.set === only || l.kind === only || l.id === only);
  const fx = shown.filter(l => l.kind === 'fx');
  const banners = shown.filter(l => l.kind === 'banner');
  return (
    <UiRoot reduceMotion={reduce} style={{ minHeight: '100vh' }}>
      <main style={{ maxWidth: 820, margin: '0 auto', padding: '20px 16px 80px' }}>
        <h1 className="ui-display" style={{ fontSize: 26, margin: 0 }}>Looks (dev)</h1>
        <div style={{ display: 'flex', gap: 18, alignItems: 'center', margin: '10px 0 18px', fontSize: 13 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Reduce motion <Toggle checked={reduce} onChange={setReduce} aria-label="Reduce motion" data-testid="reduce-motion" /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Dark <Toggle checked={dark} onChange={setDark} aria-label="Dark theme" data-testid="dark-theme" /></label>
          <span data-testid="running-count">running animations: {running}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
          {fx.map(l => (
            <div key={l.id} data-testid={`demo-fx-${l.id}`} style={{ border: '1px solid var(--hairline)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div style={{ height: 140, display: 'flex', alignItems: 'center' }}>
                <AvatarFx look={l} size={72}><Avatar name="kai" size={72} decorative /></AvatarFx>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'stretch', borderTop: '1px solid var(--hairline)', paddingTop: 10 }}>
                <AvatarFx look={l} size={40} still><Avatar name="kai" size={40} decorative /></AvatarFx>
                <div style={{ fontSize: 13 }}><b>{l.name}</b><div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{l.set} · {l.tier} · still</div></div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 12, marginTop: 16 }}>
          {banners.map(l => (
            <div key={l.id} data-testid={`demo-banner-${l.id}`} style={{ border: '1px solid var(--hairline)', borderRadius: 14, overflow: 'hidden' }}>
              <div style={{ position: 'relative', height: 265, background: 'var(--surface)' }}><LookBanner look={l} /></div>
              <div style={{ padding: 10, fontSize: 13 }}><b>{l.name}</b> <span style={{ color: 'var(--text-muted)' }}>{l.set} · {l.tier}</span></div>
            </div>
          ))}
        </div>
      </main>
    </UiRoot>
  );
}
