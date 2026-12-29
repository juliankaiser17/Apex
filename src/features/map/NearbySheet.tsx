/**
 * Map "Nearby cars" sheet (work queue item 8b; fix brief F08; png/MapSheet_Peek.png, MapSheet_Half.png,
 * MapSheet_Full.png): a draggable bottom sheet with three snap points: peek (112 px: handle, title, count), half (50 %)
 * and full (leaves the search field visible). Drag by the handle or header; a flick goes one step; the list scrolls
 * only at full, and pulling down at its top collapses the sheet; Escape / Android back collapse one step. Filter chips
 * at full. A car row pans the map to it and opens its spot card; a hunt row opens the hunt. Behind NEW_UI in
 * MapScreen (it replaces the old "Found nearby" panel and hunt banner). Data: nearbyData.ts; DECISIONS D18.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type TouchEvent as RTouchEvent } from 'react';
import { animate, motion, useDragControls, useMotionValue, type PanInfo } from 'framer-motion';
import type { Hunt } from '../../types/apex';
import { UiRoot, tokens } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { huntsEnabled } from '../hunts/huntsFlag';
import { NEAR_KM, applyFilter, buildRows, distanceKm, nearbyCopy as t, snapAfterDrag, snapHeights, tierLabel, type Filter, type NearbyRow, type Snap, type SpotLike } from './nearbyData';
import './nearby.css';

export interface NearbySheetProps<S extends SpotLike> {
  spots: S[];
  hunts: Hunt[];
  me: { lat: number; lng: number } | null;
  /** A searched city: distances, the count and the list are around it, and the count says so. */
  place?: string | null;
  onSelectSpot: (spot: S) => void;
  onOpenHunt: (hunt: Hunt) => void;
  /** D54 "Hunts nearby": each new value opens the sheet at full with the Hunts filter (only while Hunts are on). */
  huntsRequest?: number;
}

// the Hunts chip only while Hunts are on (A4: no Hunt screen, pin, banner or row otherwise)
const FILTERS_ALL: Filter[] = ['all', 'hunts', 'legendary', 'epic', 'rare', 'uncommon', 'common'];
const ORDER: Snap[] = ['peek', 'half', 'full'];
const tween = { duration: 0.25, ease: [0.2, 0.8, 0.2, 1] as const };

// mockup silhouette for cars without a photo
const Silhouette = ({ color }: { color: string }) => (
  <svg viewBox="0 0 300 80" width="54" aria-hidden="true">
    <path d="M8 60C8 54 18 52 36 50L70 42C90 28 118 20 150 20C184 20 210 28 230 42L268 47C282 49 292 53 292 60V64H8Z" fill="none" stroke={color} strokeWidth="6" />
  </svg>
);

export default function NearbySheet<S extends SpotLike>({ spots, hunts, me, place, onSelectSpot, onOpenHunt, huntsRequest = 0 }: NearbySheetProps<S>) {
  const FILTERS = useMemo(() => (huntsEnabled() ? FILTERS_ALL : FILTERS_ALL.filter(f => f !== 'hunts')), []);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [areaH, setAreaH] = useState(0);
  const [snap, setSnap] = useState<Snap>('peek');
  const [filter, setFilter] = useState<Filter>('all');
  const [now, setNow] = useState(() => Date.now());
  const [dragging, setDragging] = useState(false);
  const controls = useDragControls();
  const y = useMotionValue(0); // translateY of a full-height sheet: 0 = full, larger = lower

  // the sheet's area fills the Map container (nb-root and nb-area are inset: 0)
  useLayoutEffect(() => {
    const host = rootRef.current;
    if (!host) return;
    const measure = () => setAreaH(host.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const heights = useMemo(() => snapHeights(areaH || 640), [areaH]);
  const offset = (s: Snap) => heights.full - heights[s];

  // settle on the current snap (and after a resize)
  useEffect(() => {
    const a = animate(y, offset(snap), tween);
    return () => a.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, heights.full, heights.half]);

  // "Hunts nearby" (D54): open at full on the Hunts filter
  useEffect(() => {
    if (!huntsRequest || !huntsEnabled()) return;
    setFilter('hunts');
    setSnap('full');
  }, [huntsRequest]);

  // Escape / Android back collapse one step (overlay stack), only while expanded
  useEffect(() => (snap === 'peek' ? undefined : pushLayer(() => setSnap(s => ORDER[Math.max(0, ORDER.indexOf(s) - 1)]))), [snap]);

  // hunt countdowns tick only while a hunt is listed
  const hasHunt = hunts.some(h => h.status === 'active');
  useEffect(() => {
    if (!hasHunt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasHunt]);

  const rows = useMemo(() => buildRows(spots, hunts, me, now), [spots, hunts, me, now]);
  const shown = applyFilter(rows, filter);
  // counted from the spots themselves (a hunted car is one row, the hunt, but still a car nearby)
  const near = me ? spots.filter(s => (distanceKm(me, s) ?? Infinity) <= NEAR_KM).length : null;
  const huntCount = rows.filter(r => r.kind === 'hunt').length;

  // nothing to list: the sheet rests at peek (owner 2026-11-20), whatever step it was at
  const empty = rows.length === 0;
  useEffect(() => {
    if (empty) setSnap('peek');
  }, [empty]);

  const snapRef = useRef(snap);
  snapRef.current = snap;
  const settle = (velocityY: number) => {
    const prev = snapRef.current;
    const next = snapAfterDrag(heights, heights.full - y.get(), velocityY, prev);
    if (next === prev) animate(y, offset(next), tween); // same snap: back into place
    else setSnap(next);
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    setDragging(false);
    settle(info.velocity.y);
  };

  // pulling down at the top of the list (full) collapses the sheet
  const pull = useRef<{ startY: number; base: number; active: boolean; lastY: number; lastT: number; v: number } | null>(null);
  const pullStart = (clientY: number) => {
    if (snap !== 'full' || (listRef.current?.scrollTop ?? 0) > 0) return;
    pull.current = { startY: clientY, base: y.get(), active: false, lastY: clientY, lastT: performance.now(), v: 0 };
  };
  const pullMove = (clientY: number) => {
    const p = pull.current;
    if (!p) return false;
    const dy = clientY - p.startY;
    if (!p.active && (dy < 8 || (listRef.current?.scrollTop ?? 0) > 0)) return false;
    p.active = true;
    const t2 = performance.now();
    p.v = ((clientY - p.lastY) / Math.max(1, t2 - p.lastT)) * 1000;
    p.lastY = clientY;
    p.lastT = t2;
    y.set(Math.max(0, Math.min(offset('peek'), p.base + dy)));
    return true;
  };
  // a mouse pull ends with a click on the row under the pointer: that click must not open the row
  const pulled = useRef(false);
  const pullEnd = () => {
    const p = pull.current;
    pull.current = null;
    if (p?.active) {
      pulled.current = true;
      window.setTimeout(() => (pulled.current = false), 0); // only the click of this same gesture
      settle(p.v);
    }
  };
  const onListClickCapture = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!pulled.current) return;
    pulled.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const onListPointerDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse') pullStart(e.clientY);
  };
  const onListPointerMove = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && pullMove(e.clientY)) e.preventDefault();
  };
  const onListTouchStart = (e: RTouchEvent) => pullStart(e.touches[0].clientY);
  const onListTouchMove = (e: RTouchEvent) => {
    pullMove(e.touches[0].clientY);
  };

  const step = () => setSnap(s => (s === 'full' ? 'peek' : ORDER[ORDER.indexOf(s) + 1]));
  const startDrag = (e: RPointerEvent) => {
    setDragging(true);
    controls.start(e);
  };

  const open = (r: NearbyRow) => {
    if (r.kind === 'hunt' && r.hunt) onOpenHunt(r.hunt);
    else if (r.spot) {
      setSnap('peek');
      onSelectSpot(r.spot as S);
    }
  };

  return (
    <UiRoot className="nb-root street">
      <div ref={rootRef} className="nb-area">
        <motion.section
          className="nb-sheet"
          data-testid="nearby-sheet"
          data-snap={snap}
          aria-label={t.region}
          style={{ height: heights.full, y }}
          drag="y"
          dragControls={controls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: offset('peek') }}
          dragElastic={0.04}
          dragMomentum={false}
          onDragEnd={onDragEnd}
        >
          <div
            className="nb-grip"
            data-testid="nb-handle"
            onPointerDown={startDrag}
            // a tap without a drag never reaches onDragEnd
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
          >
            <div className="nb-handle" aria-hidden="true" />
            <div className="nb-head">
              <div>
                <h2 className="nb-h">{t.title}</h2>
                <div className="nb-count" data-testid="nb-count">{t.count(near, spots.length, huntCount, place)}</div>
              </div>
              <button
                type="button"
                className="nb-ib ui-press"
                data-testid="nb-toggle"
                aria-label={snap === 'full' ? t.collapse : t.expand}
                aria-expanded={snap !== 'peek'}
                onPointerDown={e => e.stopPropagation()}
                onClick={step}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: snap === 'full' ? 'rotate(180deg)' : undefined }}>
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
            </div>
          </div>
          {snap === 'full' && (
            <div className="nb-chips" role="radiogroup" aria-label={t.filters}>
              {FILTERS.map(f => (
                <button key={f} type="button" role="radio" aria-checked={filter === f} className="nb-chip ui-press" onClick={() => setFilter(f)}>
                  {t.filter[f]}
                </button>
              ))}
            </div>
          )}
          <div
            ref={listRef}
            className="nb-list"
            data-testid="nb-list"
            // at peek only the handle, title and count show (mockup); the list appears while dragging up
            style={{ overflowY: snap === 'full' ? 'auto' : 'hidden', visibility: snap === 'peek' && !dragging ? 'hidden' : undefined }}
            onPointerDown={onListPointerDown}
            onPointerMove={onListPointerMove}
            onPointerUp={pullEnd}
            onPointerCancel={pullEnd}
            onTouchStart={onListTouchStart}
            onTouchMove={onListTouchMove}
            onTouchEnd={pullEnd}
            onClickCapture={onListClickCapture}
          >
            {rows.length === 0 && <p className="nb-empty" data-testid="nb-empty">{t.empty}</p>}
            {rows.length > 0 && shown.length === 0 && <p className="nb-empty">{t.emptyFilter}</p>}
            {shown.map(r => {
              const color = tokens.rarity[r.tier];
              return (
                <button
                  key={r.key}
                  type="button"
                  className="nb-row ui-press"
                  data-testid={r.kind === 'hunt' ? 'nb-hunt' : 'nb-row'}
                  aria-label={r.kind === 'hunt' ? t.openHunt(r.title) : t.open(r.title)}
                  tabIndex={snap === 'peek' ? -1 : 0}
                  onClick={() => open(r)}
                  style={{ '--tier': color } as CSSProperties}
                >
                  <span className="nb-thumb" aria-hidden="true">
                    {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" decoding="async" /> : <Silhouette color={color} />}
                  </span>
                  <span className="nb-txt">
                    <span className="nb-name">{r.title}</span>
                    <span className="nb-meta">
                      <span className="nb-tier">{tierLabel(r.tier)}</span>
                      <span className={r.kind === 'hunt' ? 'nb-sub nb-sub--hunt' : 'nb-sub'}>{r.sub}</span>
                    </span>
                  </span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              );
            })}
          </div>
        </motion.section>
      </div>
    </UiRoot>
  );
}

