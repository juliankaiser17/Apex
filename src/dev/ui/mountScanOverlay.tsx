/**
 * Dev / screenshots only: renders the scan overlays (live camera view and the "Analysing" view) over a plain dark
 * backdrop or a given photo, without the camera or the scanner. Nothing imports this file, so release builds never
 * include it.
 */
import type React from 'react';
import ReactDOM from 'react-dom/client';
import type { CarCard } from '../../types/apex';
import { ProgressiveAnalysisOverlay } from '../../components/scanner/ProgressiveAnalysisOverlay';
import { HunterOverlay } from '../../components/scanner/HunterOverlay';

const liveProps = (close: () => void): Record<string, unknown> => ({
  onClose: close, onShutterPress: () => {}, isCameraReady: true, isCapturing: false, isRearCamera: true, zoomLevel: 1, onSelectZoom: () => {},
});

export function mountScanOverlay(kind: 'analysing' | 'live', photoUrl: string | null = null, previewCard: Partial<CarCard> | null = null): () => void {
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'dev-scan-overlay-root');
  el.style.cssText = `position:fixed;inset:0;z-index:100;background:#2b2f33${photoUrl && kind === 'live' ? ` url(${photoUrl}) center/cover` : ''};`;
  document.body.appendChild(el);
  const root = ReactDOM.createRoot(el);
  const close = () => { root.unmount(); el.remove(); };
  const stages = [0, 1, 2, 3, 4].map(i => ({ id: `s${i}`, label: `Stage ${i + 1}`, detail: 'Reading the shape, wheels and badge', status: i < 2 ? 'complete' : i === 2 ? 'active' : 'pending' }));
  root.render(
    kind === 'analysing'
      ? <ProgressiveAnalysisOverlay photoUrl={photoUrl} stages={stages as never} currentStageIndex={2} previewCard={previewCard} />
      : <HunterOverlay {...(liveProps(close) as unknown as React.ComponentProps<typeof HunterOverlay>)} />,
  );
  return close;
}
