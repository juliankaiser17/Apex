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

// Cosmetic part-geometry callouts shown while scanning each pipeline stage.
// Purely illustrative (not real per-part detection) — positions are fixed
// percentages over the frozen photo so they read as plausible AR tags.
const STAGE_PART_LABELS: Record<number, { label: string; top: string; left: string }[]> = {
  0: [{ label: 'FRAMING', top: '22%', left: '12%' }],
  1: [
    { label: 'HEADLIGHTS', top: '46%', left: '14%' },
    { label: 'FRONT INTAKE', top: '68%', left: '38%' },
  ],
  2: [
    { label: 'BADGE', top: '40%', left: '50%' },
    { label: 'REAR WING', top: '28%', left: '82%' },
  ],
  3: [
    { label: 'TRIM DETAIL', top: '58%', left: '78%' },
    { label: 'PROPORTIONS', top: '34%', left: '20%' },
  ],
  4: [{ label: 'FINAL CHECK', top: '50%', left: '50%' }],
};

const PartLabelTag: React.FC<{ label: string; top: string; left: string }> = ({ label, top, left }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.9 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.9 }}
    transition={{ duration: 0.35 }}
    className="absolute flex items-center gap-1.5"
    style={{ top, left }}
  >
    <span className="w-1.5 h-1.5 rounded-full bg-[#E8B84B] shadow-[0_0_6px_#E8B84B]" />
    <span className="h-px w-4 bg-[#E8B84B]/60" />
    <span className="text-[9px] font-label text-[#E8B84B] bg-black/70 backdrop-blur-sm px-1.5 py-0.5 rounded border border-[#E8B84B]/30 whitespace-nowrap">
      {label}
    </span>
  </motion.div>
);

export const ProgressiveAnalysisOverlay: React.FC<ProgressiveAnalysisOverlayProps> = React.memo(({
  photoUrl,
  stages,
  currentStageIndex = 0,
  previewCard,
}) => {
  const hasResolvedCar = Boolean(previewCard && previewCard.make && previewCard.model);
  const currentStage = stages?.[currentStageIndex];
  const totalStages = stages?.length || 5;
  const partLabels = STAGE_PART_LABELS[currentStageIndex] || [];

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-between pt-[calc(var(--sat,28px)+16px)] pb-[calc(var(--sab,16px)+24px)] px-6 select-none overflow-hidden font-sans">

      {/* 1. FROZEN CAPTURED PHOTO BACKDROP (Zero live camera movement during analysis) */}
      {photoUrl && (
        <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden bg-black">
          <img
            src={photoUrl}
            alt="Captured vehicle frame"
            className="w-full h-full object-cover"
          />
          {/* Subtle dark vignette overlay for scanning contrast */}
          <div className="absolute inset-0 bg-black/40" />
        </div>
      )}

      {/* 2. TOP STATUS PILL (TARGET LOCKED once the pipeline is running) */}
      <div className="relative z-30 pt-4 flex justify-center pointer-events-none">
        <div className="flex items-center gap-2 bg-black/75 backdrop-blur-md px-4 py-1.5 rounded-full border border-[#E8B84B]/30 shadow-xl">
          <span className="w-2 h-2 rounded-full bg-[#E8B84B] animate-pulse" />
          <span className="text-xs font-label font-semibold text-white tracking-widest">
            TARGET LOCKED
          </span>
        </div>
      </div>

      {/* 2.5 COSMETIC PART-GEOMETRY CALLOUTS */}
      <div className="absolute inset-0 z-20 pointer-events-none">
        <AnimatePresence mode="wait">
          <React.Fragment key={currentStageIndex}>
            {!hasResolvedCar && partLabels.map((tag) => (
              <PartLabelTag key={tag.label} {...tag} />
            ))}
          </React.Fragment>
        </AnimatePresence>
      </div>

      {/* 3. UNIFIED SCANNING RETICLE + LASER SCAN LINE */}
      <div className="relative z-20 pointer-events-none my-auto">
        <ScanningReticle isScanning={true} />
      </div>

      {/* 4. BOTTOM TELEMETRY CARD */}
      <div className="relative z-30 pb-12 max-w-xs mx-auto w-full pointer-events-none space-y-3">
        <AnimatePresence mode="wait">
          {hasResolvedCar ? (
            <motion.div
              key="resolved"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-black/85 backdrop-blur-xl border border-white/15 rounded-2xl p-4 space-y-2 text-center shadow-2xl"
            >
              <div>
                <span className="text-[11px] font-medium text-white/50 uppercase tracking-wider block">
                  {previewCard?.make}
                </span>
                <h2 className="text-xl font-display italic text-white tracking-tight">
                  {previewCard?.model}
                </h2>
              </div>

              <div className="flex items-center justify-center gap-3 text-xs font-medium text-white/80 pt-1 border-t border-white/10">
                {previewCard?.horsepower && <span>{previewCard.horsepower} hp</span>}
                {previewCard?.topSpeedKmH && (
                  <>
                    <div className="w-1 h-1 rounded-full bg-white/30" />
                    <span>{previewCard.topSpeedKmH} km/h</span>
                  </>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`analyzing-${currentStageIndex}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-black/80 backdrop-blur-xl border border-white/10 rounded-2xl p-3.5 space-y-2 text-center shadow-xl"
            >
              <div className="flex items-center justify-center gap-1">
                {Array.from({ length: totalStages }).map((_, i) => (
                  <span
                    key={i}
                    className="h-0.5 w-5 rounded-full transition-colors"
                    style={{ backgroundColor: i <= currentStageIndex ? '#E8B84B' : 'rgba(255,255,255,0.15)' }}
                  />
                ))}
              </div>
              <span className="text-[10px] font-label text-[#E8B84B] tracking-widest block">
                ANALYSING {currentStageIndex + 1} / {totalStages}
              </span>
              <p className="text-[13px] font-display italic text-white/90 leading-snug">
                {currentStage?.detail || 'Extracting body curves, wheels, and badge geometry'}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
});

ProgressiveAnalysisOverlay.displayName = 'ProgressiveAnalysisOverlay';
