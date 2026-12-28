/**
 * The rank bar as a small road (D68): one stretch per tier of the current rank, white lines where the next tier
 * starts, and a car parked at your place. When you earned rank points since you last looked (`from`), the car drives
 * from there to here once. The car is part of "Moving cars" (ui/motionPref.ts): off, on a weak phone on Auto, or with
 * less motion on the phone, it is simply parked.
 */
import { useEffect, useRef, useState } from 'react';
import { motionOn } from '../../ui/motionPref';
import { useRank } from './rankClient';
import { rankView, type RankView } from './rankMath';
import car from '../home/art/street-car.webp';
import wheel from './art/wheel.webp';

const seenKey = (uid: string) => `apex.rankroad.v1.${uid}`;

/** Your rank when you last saw the road on this phone, if you have earned points since. Only from the server's numbers. */
export function useRankGain(uid: string | undefined): RankView | null {
  const points = useRank(s => (uid && s.fresh && s.userId === uid ? (s.mine?.points ?? null) : null));
  const [from, setFrom] = useState<RankView | null>(null);
  useEffect(() => {
    if (!uid || points === null) return;
    try {
      const raw = localStorage.getItem(seenKey(uid));
      localStorage.setItem(seenKey(uid), String(points));
      const seen = raw === null ? NaN : Number(raw);
      if (seen < points) setFrom(rankView(seen, useRank.getState().ladder));
      else if (seen > points) setFrom(null); // a new season
    } catch {
      /* storage unavailable: the car stays parked */
    }
  }, [uid, points]);
  return from;
}

/** 0 to 1 along the whole road. */
export const roadPlace = (view: RankView): number =>
  view.segments.length ? view.segments.reduce((sum, s) => sum + s.fill, 0) / view.segments.length : 1;

const EDGE = 66; // half the car: it never leaves the road's ends
const DRIVE = { duration: 2200, delay: 450, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'backwards' } as const;

/** Our own model car, drawn around the point it stands on (also parked on your row of the ladder). */
export function RankCar() {
  return (
    <span className="rk-car-body">
      <span className="rk-car-flat">
        <img src={car} alt="" draggable={false} />
        <i className="rk-hub" style={{ left: -36.8, top: -6.4 }}>
          <img className="rk-rim" src={wheel} alt="" />
        </i>
        <i className="rk-hub" style={{ left: 13, top: 9.3 }}>
          <img className="rk-rim" src={wheel} alt="" />
        </i>
      </span>
    </span>
  );
}

export function RankRoad({ view, from }: { view: RankView; from?: RankView | null }) {
  const road = useRef<HTMLSpanElement>(null);
  const { points, rank } = view;
  const place = roadPlace(view);
  const n= view.segments.length;

  useEffect(() => {
    const el = road.current;
    if (!from || from.points >= points || !el || !motionOn('cars')) return;
    const x = (p: number) => Math.min(el.clientWidth - EDGE, Math.max(EDGE, p * el.clientWidth));
    // a new rank is a new road: the car comes in from the left
    const dx = (from.rank === rank ? x(roadPlace(from)) : -EDGE) - x(place);
    if (Math.abs(dx) < 2) return;
    const runs: Animation[] = [];
    const run = (node: Element | null, frames: Keyframe[], opts: KeyframeAnimationOptions = DRIVE) => {
      if (node && 'animate' in node) runs.push(node.animate(frames, opts));
    };
    run(el.querySelector('.rk-car'), [{ transform: `translateX(${dx}px)` }, { transform: 'none' }]);
    el.querySelectorAll('.rk-rim').forEach(r => run(r, [{ transform: `rotate(${dx * 9}deg)` }, { transform: 'none' }]));
    // it leans back as it pulls away and nods once as it stops
    run(
      el.querySelector('.rk-car-body'),
      [{ transform: 'rotate(-1.5deg)' }, { transform: 'none', offset: 0.6 }, { transform: 'rotate(1.8deg)', offset: 0.86 }, { transform: 'none' }],
      { ...DRIVE, easing: 'ease-in-out' },
    );
    return () => runs.forEach(a => a.cancel());
  }, [from, points, rank, place]);

  return (
    <span className="rk-road" ref={road} aria-hidden="true" data-testid="rk-road" data-place={place.toFixed(3)}>
      <span className="rk-lane">
        {view.segments.slice(1).map((s, i) => (
          <i key={s.tier} className="rk-line" style={{ left: `${((i + 1) / n) * 100}%` }} />
        ))}
      </span>
      <span className="rk-car" style={{ left: `clamp(${EDGE}px, ${(place * 100).toFixed(2)}%, calc(100% - ${EDGE}px))` }}>
        <RankCar />
      </span>
    </span>
  );
}
