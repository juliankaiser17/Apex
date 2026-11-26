/**
 * Tap-and-drag blur for number plates and faces (legal sprint A5, owner choice "manual blur + confirmation").
 * Drag a box over each plate or face; Apply bakes the boxes into the photo before it is uploaded again
 * (prepareImage → redactCanvas), so the posted photo and its thumbnail never contain them. Boxes are stored as
 * fractions of the photo, so they do not depend on the screen size. No mockup exists for this screen; it uses the
 * composer's own vocabulary and the shared Button.
 */
import { useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../ui';
import type { BlurRect } from '../media/prepareImage';

const copy = {
  title: 'Blur plates and faces',
  hint: 'Drag a box over each number plate, face or house number.',
  undo: 'Undo',
  clear: 'Clear',
  cancel: 'Cancel',
  apply: 'Apply blur',
  remove: (n: number) => `Remove box ${n}`,
  count: (n: number) => (n === 1 ? '1 area' : `${n} areas`),
};

const MIN_SIZE = 0.02; // a box smaller than 2 % of the photo is a tap, not a box

export default function BlurEditor({ src, initial, onApply, onCancel }: { src: string; initial: BlurRect[]; onApply: (rects: BlurRect[]) => void; onCancel: () => void }) {
  const [rects, setRects] = useState<BlurRect[]>(initial);
  const [draft, setDraft] = useState<BlurRect | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const point = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = point(e);
    setDraft({ ...start.current, w: 0, h: 0 });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const p = point(e);
    const s = start.current;
    setDraft({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    if (draft && draft.w >= MIN_SIZE && draft.h >= MIN_SIZE) setRects(list => [...list, draft]);
    start.current = null;
    setDraft(null);
  };

  const pct = (r: BlurRect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

  // rendered inside the composer's own layer (cp-root, z 120), above its sheets and scrims
  return (
      <div className="cp-blur" role="dialog" aria-modal="true" aria-label={copy.title} data-testid="cp-blur-editor">
        <div className="cp-blur-top">
          <strong>{copy.title}</strong>
          <span className="cp-sub">{copy.hint}</span>
        </div>
        <div className="cp-blur-stage">
          <div
            ref={box}
            className="cp-blur-box"
            data-testid="cp-blur-canvas"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <img src={src} alt="" draggable={false} />
            {rects.map((r, i) => (
              <div key={i} className="cp-blur-rect" style={pct(r)} data-testid="cp-blur-rect">
                <button type="button" className="cp-blur-x" aria-label={copy.remove(i + 1)} onClick={() => setRects(list => list.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
            ))}
            {draft && <div className="cp-blur-rect cp-blur-rect--draft" style={pct(draft)} />}
          </div>
        </div>
        <div className="cp-blur-foot">
          <span className="cp-sub" data-testid="cp-blur-count">{copy.count(rects.length)}</span>
          <Button variant="outline" disabled={rects.length === 0} onClick={() => setRects(list => list.slice(0, -1))}>{copy.undo}</Button>
          <Button variant="outline" disabled={rects.length === 0} onClick={() => setRects([])}>{copy.clear}</Button>
          <Button variant="outline" onClick={onCancel} data-testid="cp-blur-cancel">{copy.cancel}</Button>
          <Button variant="primary" onClick={() => onApply(rects)} data-testid="cp-blur-apply">{copy.apply}</Button>
        </div>
      </div>
  );
}
