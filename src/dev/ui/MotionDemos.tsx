/**
 * Gallery demos that mirror the Motion board (design-source/source_dc/Motion.dc.html), with its sample content.
 * Card demos (flip, sheen + glow pulse, reveal pop, grid entrance) come with the card system in P2.
 */
import { useState } from 'react';
import { Settings as SettingsIcon } from 'lucide-react';
import { Button, Chip, IconButton, LikeButton, ScanButton, Segmented, Sheet, SkeletonCardRow, Toggle, useAsyncButton } from '../../ui';
import { Demo } from './Demo';

const wait = (ms: number, fail = false) => new Promise<void>((resolve, reject) => setTimeout(() => (fail ? reject(new Error('demo')) : resolve()), ms));

export function ButtonStatesDemo() {
  const [status, run] = useAsyncButton(() => wait(1200));
  const [errStatus, runErr] = useAsyncButton(() => wait(1200, true));
  const [outStatus, runOut] = useAsyncButton(() => wait(1200));
  return (
    <Demo id="demo-button" label="Button · press, load, success" note="Press: scale .97, 60–90 ms. Hover: +7% brightness, lift 1px. Loading keeps the width; success flashes green for 1.4 s, then resets. Focus ring: 2 px accent, 2 px offset. Tap it.">
      <Button size="lg" style={{ width: 220 }} status={status} onClick={run} data-testid="btn-success">
        Open AI scanner
      </Button>
      <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
        <Button status={errStatus} onClick={runErr} data-testid="btn-error">
          Claim (fails)
        </Button>
        <Button disabled data-testid="btn-disabled">
          Disabled
        </Button>
        <Button variant="outline" status={outStatus} data-testid="btn-outline" onClick={runOut}>
          Share
        </Button>
      </div>
    </Demo>
  );
}

export function PressDemo() {
  return (
    <Demo id="demo-press" label="Press feedback · primary, outline, icon" note="Hover or press each one. Outline buttons brighten the border; icon buttons use the same scale.">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Button>Claim</Button>
        <Button variant="outline">Share</Button>
        <IconButton variant="outline" aria-label="Settings">
          <SettingsIcon size={18} strokeWidth={1.6} aria-hidden="true" />
        </IconButton>
      </div>
    </Demo>
  );
}

export function LikeDemo() {
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(1248);
  return (
    <Demo id="demo-like" label="Like · pop + burst" note="Heart scales 1 → 1.34 → 1 in 380 ms; six accent particles travel 26 px and fade in 500 ms. Unlike has no burst.">
      <LikeButton
        liked={liked}
        count={count}
        subject="this post"
        onToggle={next => {
          setLiked(next);
          setCount(c => c + (next ? 1 : -1));
        }}
      />
    </Demo>
  );
}

export function ScanDemo() {
  const [paused, setPaused] = useState(false);
  return (
    <Demo id="demo-scan" label="Scan button · idle breathing" note="Glow breathes 2.4 s forever; two rings expand and fade (staggered). Pressing shrinks to .97. Paused for reduced motion.">
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <ScanButton paused={paused} data-testid="scan-button" />
        <Chip selected={paused} onChange={setPaused} data-testid="scan-pause">
          Scanner open
        </Chip>
      </div>
    </Demo>
  );
}

export function ControlsDemo() {
  const [on, setOn] = useState(false);
  const [units, setUnits] = useState<'kmh' | 'mph'>('kmh');
  const [chip, setChip] = useState(0);
  return (
    <Demo id="demo-controls" label="Switch · segmented · chips" note="Switch knob slides 240 ms with a small overshoot. Segmented thumb slides 220 ms. Chips cross-fade fill, border and text in 180 ms.">
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 14 }}>
        <Toggle checked={on} onChange={setOn} aria-label="Sound effects" data-testid="toggle" />
        <Segmented
          aria-label="Speed units"
          value={units}
          onChange={setUnits}
          options={[
            { value: 'kmh', label: 'KMH' },
            { value: 'mph', label: 'MPH' },
          ]}
        />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {['All', 'Legendary', 'Epic'].map((label, i) => (
          <Chip key={label} selected={chip === i} onChange={() => setChip(i)}>
            {label}
          </Chip>
        ))}
      </div>
    </Demo>
  );
}

export function SheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <Demo id="demo-sheet" label="Bottom sheet · slide + scrim" note="Sheet slides up in 250 ms (ease-out), scrim fades in 200 ms. Close reverses. Android back closes the top layer." replay={false}>
      <Button variant="outline" onClick={() => setOpen(o => !o)} data-testid="sheet-open">
        {open ? 'Close sheet' : 'Open sheet'}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Card actions">
        <button type="button" className="ui-press" data-testid="sheet-inspect" style={sheetRow}>
          Inspect card
        </button>
        <button type="button" className="ui-press" style={{ ...sheetRow, color: 'var(--danger)' }}>
          Delete card
        </button>
      </Sheet>
    </Demo>
  );
}
const sheetRow = { display: 'block', width: '100%', minHeight: 44, padding: 0, textAlign: 'left', fontSize: 13, background: 'none', border: 0, color: 'var(--text)', cursor: 'pointer' } as const;

export function SkeletonDemo() {
  return (
    <Demo id="demo-skeleton" label="Loading · skeleton shimmer" note="A light band sweeps every 1.4 s. Shapes match the final layout so nothing jumps when data arrives.">
      <SkeletonCardRow />
    </Demo>
  );
}
