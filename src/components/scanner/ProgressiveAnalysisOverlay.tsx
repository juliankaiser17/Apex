import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { PipelineStageInfo } from '../../hooks/useScannerStateMachine';
import type { CarCard } from '../../types/apex';
import { ScanningReticle } from './ScanningReticle';

interface ProgressiveAnalysisOverlayProps {
  photoUrl: string | null;
  stages: PipelineStageInfo[];
  currentStageIndex: number;
  previewCard?: Partial<CarCard> | null;
}

/**
 * Shown over the frozen photo while the scanner analyses it. Plain (DECISIONS D49): the photo, four corner marks,
 * one thin progress line and one status line. No "Target locked" pill, no step counter, no part tags or arrows,
 * no blur or glow. Same props as before; the protected ScannerModal is unchanged.
 */
export const ProgressiveAnalysisOverlay: React.FC<ProgressiveAnalysisOverlayProps> = React.memo(({
  photoUrl,
  stages,
  currentStageIndex = 0,
  previewCard,
}) => {
  const hasResolvedCar = Boolean(previewCard && previewCard.make && previewCard.model);
  const currentStage = stages?.[currentStageIndex];
  const totalStages = stages?.length || 5;
  const progress = Math.min(100, Math.round(((currentStageIndex + 1) / totalStages) * 100));

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-between pt-[calc(var(--sat,28px)+16px)] pb-[calc(var(--sab,16px)+24px)] px-6 select-none overflow-hidden font-apex-ui">
      {photoUrl && (
        <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden bg-black">
          <img src={photoUrl} alt="Captured vehicle frame" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/35" />
        </div>
      )}

      <div className="relative z-20 pointer-events-none my-auto">
        <ScanningReticle isScanning={true} />
      </div>

      <div className="relative z-30 pb-12 max-w-xs mx-auto w-full pointer-events-none">
        <AnimatePresence mode="wait">
          {hasResolvedCar ? (
            <motion.div
              key="resolved"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl px-4 py-3.5 text-center text-white"
              style={{ background: 'rgba(0,0,0,0.78)' }}
            >
              <span className="text-[12px] font-semibold uppercase block" style={{ letterSpacing: '0.08em', color: 'rgba(255,255,255,0.6)' }}>
                {previewCard?.make}
              </span>
              <h2 className="text-[22px] font-bold leading-tight">{previewCard?.model}</h2>
              {(previewCard?.horsepower || previewCard?.topSpeedKmH) && (
                <p className="text-[13px] mt-1" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  {[previewCard?.horsepower ? `${previewCard.horsepower} hp` : null, previewCard?.topSpeedKmH ? `${previewCard.topSpeedKmH} km/h` : null].filter(Boolean).join(' · ')}
                </p>
              )}
            </motion.div>
          ) : (
            <div
              data-testid="scan-analysing"
              className="rounded-2xl px-4 py-3.5 text-white"
              style={{ background: 'rgba(0,0,0,0.78)' }}
            >
              <div className="h-[3px] rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.2)' }}>
                <div className="h-full rounded-full bg-white" style={{ width: `${progress}%`, transition: 'width 400ms ease-out' }} />
              </div>
              <p className="text-[15px] font-semibold mt-3">Analysing…</p>
              <p className="text-[13px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.7)' }}>
                {currentStage?.detail || 'Reading the shape, wheels and badge'}
              </p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
});

ProgressiveAnalysisOverlay.displayName = 'ProgressiveAnalysisOverlay';
