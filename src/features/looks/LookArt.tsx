/**
 * Looks (DECISIONS D62): draws an avatar decoration around an avatar, or a profile banner. The art is static markup
 * generated from the approved designs (scripts/looks/build-looks.mjs; no user content), loaded lazily on first use.
 * - `still`: the rest pose, used in feeds and lists (only profiles animate). Reduced motion (OS or the app's setting)
 *   gives the rest pose everywhere (looks.css).
 * - Animated looks pause off-screen, in the background and while the Scanner is open (usePauseOffscreen).
 * - Ids inside one look (clip paths, gradients) get a suffix per rendered copy, so two copies never clash.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePauseOffscreen } from '../../ui/usePauseOffscreen';
import type { Look } from './catalog';
import { backdropOf } from './art/backdrop';

type Art = typeof import('./art');
let artPromise: Promise<Art> | null = null;
let artLoaded: Art | null = null;

/** Loads the art chunk once and mounts the shared SVG defs (gradients, car bodies, wheels) once. */
export function loadLookArt(): Promise<Art> {
  if (!artPromise) {
    artPromise = import('./art').then(m => {
      if (typeof document !== 'undefined' && !document.getElementById('lk-defs')) {
        const host = document.createElement('div');
        host.id = 'lk-defs';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
        host.innerHTML = m.LOOK_DEFS;
        document.body.appendChild(host);
      }
      artLoaded = m;
      return m;
    });
    artPromise.catch(() => { artPromise = null; });
  }
  return artPromise;
}

function useLookArt(enabled: boolean): Art | null {
  const [art, setArt] = useState<Art | null>(artLoaded);
  useEffect(() => {
    if (!enabled || art) return;
    let alive = true;
    loadLookArt().then(m => { if (alive) setArt(m); }, () => {});
    return () => { alive = false; };
  }, [enabled, art]);
  return art;
}

const useInstanceId = () => useId().replace(/[^a-zA-Z0-9]/g, '');
const withIds = (html: string, uid: string) => html.split('__U__').join(uid);

/** Pro decorations are drawn on a 180 px stage with the avatar as the 100 px circle in the middle: 1.8x the avatar.
 *  In rows (avatar 48 px or less) the stage is 1.5x, so the art stays inside the row's gap; the avatar is then drawn
 *  at the stage's hole (0.83x) inside its unchanged box. */
const PRO_STAGE = 1.8;
const PRO_STAGE_ROW = 1.5;
const ROW_MAX = 48;
/** Free effects are drawn on a box where the avatar fills the middle 70 %. */
const FREE_BOX = 1 / 0.7;

export interface AvatarFxProps {
  look: Look | null | undefined;
  /** the avatar's size in px */
  size: number;
  still?: boolean;
  /** the avatar itself */
  children: ReactNode;
  className?: string;
}

export function AvatarFx({ look, size, still = false, children, className }: AvatarFxProps) {
  const fx = look && look.kind === 'fx' ? look : null;
  const art = useLookArt(!!fx);
  const uid = useInstanceId();
  const pauseRef = usePauseOffscreen<HTMLSpanElement>();
  const parts = useMemo(() => {
    if (!fx || !art) return null;
    if (fx.set === 'pro') {
      const p = art.PRO_FX[fx.id];
      if (!p) return null;
      // Holo Card is a tall card: in small rows only its foil ring shows
      const back = fx.id === 'holo' && size <= 48 ? '' : p.back;
      return { pro: true, back: withIds(back, uid), front: withIds(p.front, uid) };
    }
    const f = art.FREE_FX[fx.id];
    return f ? { pro: false, back: '', front: withIds(f, uid) } : null;
  }, [fx, art, uid, size]);

  if (!fx || !parts) return <>{children}</>;
  const row = parts.pro && size <= ROW_MAX;
  const stage = parts.pro ? size * (row ? PRO_STAGE_ROW : PRO_STAGE) : size * FREE_BOX;
  const hole = parts.pro ? (stage * 100) / 180 / size : 1;
  const off = -(stage - size) / 2;
  const box = { width: stage, height: stage, left: off, top: off };
  const set = parts.pro ? 'lk-p' : 'lk-f';
  return (
    <span
      ref={still ? undefined : pauseRef}
      className={`lk-av${still ? ' lk-still' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      data-look={fx.id}
      data-testid="look-fx"
    >
      {parts.back && (
        <span className={`lk ${set} lk-stage lk-back`} style={box} aria-hidden="true">
          <span className="lk-sc" style={{ transform: `scale(${stage / 180})` }} dangerouslySetInnerHTML={{ __html: parts.back }} />
        </span>
      )}
      {hole < 0.999 ? <span className="lk-hole" style={{ transform: `scale(${hole})` }}>{children}</span> : children}
      <span className={`lk ${set} lk-stage lk-front`} style={box} aria-hidden="true">
        {parts.pro ? (
          <span className="lk-sc" style={{ transform: `scale(${stage / 180})` }} dangerouslySetInnerHTML={{ __html: parts.front }} />
        ) : (
          <span className="fx-root" dangerouslySetInnerHTML={{ __html: parts.front }} />
        )}
      </span>
    </span>
  );
}

export interface LookBannerProps {
  look: Look | null | undefined;
  still?: boolean;
  className?: string;
}


/**
 * A banner that fills its (positioned) parent. The art fits the box's width, so nothing at its sides is cut (the
 * Digital Dash readouts, the Night Drive deck). A box taller than the art keeps the art at the bottom and continues
 * its background above it (the profile cover: 390x265 over 390x220 art); a much taller box, or a shorter one, is
 * covered and centred instead.
 */
export function LookBanner({ look, still = false, className }: LookBannerProps) {
  const bn = look && look.kind === 'banner' ? look : null;
  const art = useLookArt(!!bn);
  const uid = useInstanceId();
  const pauseRef = usePauseOffscreen<HTMLDivElement>();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const read = () => setDims({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bn]);

  const html = useMemo(() => {
    if (!bn || !art) return null;
    const h = bn.set === 'pro' ? art.PRO_BANNERS[bn.id] : art.FREE_BANNERS[bn.id];
    return h ? withIds(h, uid) : null;
  }, [bn, art, uid]);

  if (!bn) return null;
  const pro = bn.set === 'pro';
  const ih = pro ? 220 : 200;
  const fitW = dims && dims.w > 0 ? dims.w / 390 : 1;
  const strip = dims ? dims.h - ih * fitW : 0;
  const fit = !!dims && strip > 0 && strip <= dims.h * 0.3;
  const k = dims && dims.w > 0 ? (fit ? fitW : Math.max(fitW, dims.h / ih)) : 1;
  const x = dims ? (dims.w - 390 * k) / 2 : 0;
  const y = dims ? (fit ? strip : (dims.h - ih * k) / 2) : 0;
  const backdrop = fit && html ? (pro ? backdropOf(html) : 'var(--cover, #f3f3f1)') : undefined;
  return (
    <div
      ref={el => { boxRef.current = el; if (!still) pauseRef(el); }}
      className={`lk ${pro ? 'lk-p' : 'lk-f'} lk-banner${still ? ' lk-still' : ''}${className ? ` ${className}` : ''}`}
      data-look={bn.id}
      data-testid="look-banner"
      data-fit={fit ? 'width' : 'cover'}
      style={backdrop ? { background: backdrop } : undefined}
      aria-hidden="true"
    >
      {html && dims && (
        <div className={`lk-bi${pro ? '' : ' bn-in'}`} style={{ transform: `translate(${x}px, ${y}px) scale(${k})` }} dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  );
}
