import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { PipelineStageInfo } from '../../hooks/useScannerStateMachine';
import type { CarCard } from '../../types/apex';
import { ScanningReticle } from './ScanningReticle';
import '../../ui/styles';
import './scanStreet.css';

interface ProgressiveAnalysisOverlayProps {
  photoUrl: string | null;
  stages: PipelineStageInfo[];
  currentStageIndex: number;
  previewCard?: Partial<CarCard> | null;
}

/** What is being read, painted on the road one after another (D68). */
const WORDS = ['Shape.', 'Wheels.', 'Badge.'] as const;

/**
 * Shown over the frozen photo while the scanner analyses it (D68, the owner's approved scan design): the photo, corner
 * marks, the painted words and three road dashes that fill with the scanner's real stage. Same props as before; the
 * protected ScannerModal is unchanged.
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
  const done = Math.min(1, (currentStageIndex + 1) / totalStages) * WORDS.length;
  const word = Math.min(WORDS.length - 1, Math.floor((currentStageIndex / totalStages) * WORDS.length));

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-between pt-[calc(var(--sat,28px)+16px)] pb-[calc(var(--sab,16px)+24px)] px-6 select-none overflow-hidden font-apex-ui">
      {photoUrl && (
        <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden bg-black">
          <img src={photoUrl} alt="Captured vehicle frame" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/50" />
        </div>
      )}

      <div className="relative z-20 pointer-events-none my-auto">
        <ScanningReticle isScanning={true} />
      </div>

      <div className="sc-text relative z-30 pb-8 max-w-sm mx-auto w-full pointer-events-none">
        <AnimatePresence mode="wait">
          {hasResolvedCar ? (
            <motion.div key="resolved" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-center">
              <span className="rv-build-make">{previewCard?.make}</span>
              <h2 className="rv-build-model">{previewCard?.model}</h2>
              {(previewCard?.horsepower || previewCard?.topSpeedKmH) && (
                <p className="text-[17px] mt-2">
                  {[previewCard?.horsepower ? `${previewCard.horsepower} hp` : null, previewCard?.topSpeedKmH ? `${previewCard.topSpeedKmH} km/h` : null].filter(Boolean).join(' · ')}
                </p>
              )}
            </motion.div>
          ) : (
            <div data-testid="scan-analysing">
              <div className="sc-words" aria-hidden="true">
                <div className="sc-word" data-testid="scan-word">
                  <span key={word}>{WORDS[word]}</span>
                </div>
              </div>
              <div className="sc-dashes" aria-hidden="true">
                {WORDS.map((w, i) => (
                  <i key={w} style={{ '--done': Math.max(0, Math.min(1, done - i)) } as React.CSSProperties} />
                ))}
              </div>
              <p className="text-[18px] font-bold mt-3">Analysing…</p>
              <p className="text-[16px] mt-0.5 leading-snug">{currentStage?.detail || 'Reading the shape, wheels and badge'}</p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
});

ProgressiveAnalysisOverlay.displayName = 'ProgressiveAnalysisOverlay';
