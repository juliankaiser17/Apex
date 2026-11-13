/**
 * Root element of the new UI. Everything inside it gets the new tokens (class `apex-ui`); nothing outside changes.
 * It also hosts the layer container that sheets, drawers, modals and toasts portal into, so they keep the tokens,
 * the accent theme and the reduced-motion setting.
 */
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import './styles';

const LayerHost = createContext<HTMLElement | null>(null);

export function useLayerHost(): HTMLElement | null {
  return useContext(LayerHost);
}

export interface UiRootProps {
  children: ReactNode;
  /** The app's own "remove animations" setting (4A.7); the OS setting is honoured automatically. */
  reduceMotion?: boolean;
  /** Accent theme override (brief §4.1); the theme list itself is OQ-7. */
  accent?: { accent: string; accentSoft: string; onAccent: string };
  className?: string;
  style?: CSSProperties;
}

export function UiRoot({ children, reduceMotion, accent, className, style }: UiRootProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const accentVars = accent
    ? ({ '--theme-accent': accent.accent, '--theme-accent-soft': accent.accentSoft, '--theme-on-accent': accent.onAccent } as CSSProperties)
    : undefined;
  return (
    <div
      className={['apex-ui', className].filter(Boolean).join(' ')}
      data-reduce-motion={reduceMotion ? 'true' : undefined}
      data-accent={accent ? 'custom' : undefined}
      style={{ ...accentVars, ...style }}
    >
      <LayerHost.Provider value={host}>{children}</LayerHost.Provider>
      <div ref={setHost} className="ui-layers" />
    </div>
  );
}
