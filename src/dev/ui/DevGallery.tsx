/**
 * Dev-only UI gallery (/dev/ui, brief §9 and 4A.8): every P1 primitive and every button/control motion from 4A.3,
 * each with Replay. A 390 px column like the mockups. The header shows the NEW_UI flag, a reduced-motion switch
 * (the app-setting path, data-reduce-motion) and a live count of running infinite animations (the 4A.2 budget).
 */
import { Suspense, lazy, useEffect, useState, type JSX } from 'react';
import { Toggle, ToastHost, UiRoot, tokens } from '../../ui';
import { isNewUiEnabled } from '../../ui/flags';
import { ButtonStatesDemo, ControlsDemo, LikeDemo, PressDemo, ScanDemo, SheetDemo, SkeletonDemo } from './MotionDemos';
import { FeedPostDemo, OverlaysDemo, ProgressDemo, QuestsDemo, SettingsDemo } from './ScreenDemos';

function useInfiniteCount(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      const running = document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity);
      setN(running.length);
    }, 500);
    return () => clearInterval(id);
  }, []);
  return n;
}

function TokensDemo() {
  const swatches: Array<[string, string]> = [
    ['bg', 'var(--bg)'],
    ['surface', 'var(--surface)'],
    ['raised', 'var(--surface-raised)'],
    ['text', 'var(--text)'],
    ['muted', 'var(--text-muted)'],
    ['accent', 'var(--accent)'],
    ['danger', 'var(--danger)'],
    ['success', 'var(--success)'],
    ['warn', 'var(--warn)'],
    ['streak', 'var(--streak)'],
  ];
  const tiers = Object.keys(tokens.rarity) as Array<keyof typeof tokens.rarity>;
  return (
    <section id="demo-tokens" style={{ padding: '28px 20px', borderTop: '1px solid var(--hairline)' }}>
      <h2 style={{ margin: 0, fontSize: 10, fontWeight: 400, letterSpacing: '.2em', textTransform: 'uppercase' }}>Tokens · type</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, marginTop: 14 }}>
        {swatches.map(([name, v]) => (
          <div key={name}>
            <div style={{ height: 32, borderRadius: 6, background: v, border: '1px solid var(--hairline)' }} />
            <div className="ui-caps" style={{ fontSize: 9, marginTop: 4 }}>{name}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
        {tiers.map(t => (
          <span key={t} className="ui-caps" style={{ color: `var(--rarity-${t})` }}>
            {t}
          </span>
        ))}
      </div>
      <div className="ui-display" style={{ fontSize: 30, marginTop: 18 }}>Garage</div>
      <div style={{ fontSize: 14, marginTop: 4 }}>Manrope body 14 · the UI system outside cards.</div>
      <div className="card-display" style={{ fontSize: 26, marginTop: 12 }}>Jesko Absolut</div>
      <div className="card-text" style={{ fontSize: 12, marginTop: 2, color: 'var(--text-muted)' }}>Manrope · the card system (D49).</div>
    </section>
  );
}

/** /dev/ui?screen=<name>: a new screen on its own, over the store's default (guest) state, for screenshots and tests. */
const SettingsScreen = lazy(() => import('../../features/settings/SettingsScreen'));
const LooksDemo = lazy(() => import('./LooksDemo').then(m => ({ default: m.LooksDemo })));
const SCREENS: Record<string, () => JSX.Element> = {
  settings: () => (
    <Suspense fallback={null}>
      <SettingsScreen open onClose={() => {}} />
    </Suspense>
  ),
  looks: () => (
    <Suspense fallback={null}>
      <LooksDemo />
    </Suspense>
  ),
};

export function DevGallery() {
  const screen = new URLSearchParams(window.location.search).get('screen');
  if (screen && SCREENS[screen]) return SCREENS[screen]();
  return <Gallery />;
}

function Gallery() {
  const [reduce, setReduce] = useState(false);
  const infinite = useInfiniteCount();
  return (
    <UiRoot reduceMotion={reduce} style={{ minHeight: '100vh' }}>
      <main style={{ maxWidth: 390, margin: '0 auto', paddingBottom: 80 }}>
        <header style={{ padding: '24px 20px 12px' }}>
          <div className="ui-caps">Dev only · not in production builds</div>
          <h1 className="ui-display" style={{ margin: '6px 0 0', fontSize: 30 }}>
            UI gallery
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
            <span style={{ fontSize: 13 }}>Reduce motion (app setting)</span>
            <Toggle checked={reduce} onChange={setReduce} aria-label="Reduce motion" data-testid="reduce-motion" />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }} data-testid="gallery-status">
            NEW_UI flag: {isNewUiEnabled() ? 'on' : 'off'} · infinite animations running: <span data-testid="infinite-count">{infinite}</span>
          </div>
        </header>
        <TokensDemo />
        <ButtonStatesDemo />
        <PressDemo />
        <LikeDemo />
        <ScanDemo />
        <ControlsDemo />
        <SheetDemo />
        <SkeletonDemo />
        <QuestsDemo />
        <SettingsDemo />
        <FeedPostDemo />
        <OverlaysDemo />
        <ProgressDemo />
      </main>
      <ToastHost />
    </UiRoot>
  );
}
