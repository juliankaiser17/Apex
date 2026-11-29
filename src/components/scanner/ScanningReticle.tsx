import React from 'react';
import { motion } from 'framer-motion';

interface ScanningReticleProps {
  isScanning?: boolean;
}

/** Four thin white corner marks and, while analysing, one thin moving line. Plain (DECISIONS D49): no glow or trail. */
export const ScanningReticle: React.FC<ScanningReticleProps> = React.memo(({ isScanning = false }) => {
  const corner = 'w-7 h-7 border-white/90';
  return (
    <div className="relative my-auto w-[320px] max-w-[85vw] h-[240px] mx-auto pointer-events-none flex flex-col justify-between select-none">
      <div className="flex justify-between items-start">
        <div className={`${corner} border-t-2 border-l-2 rounded-tl-md`} />
        <div className={`${corner} border-t-2 border-r-2 rounded-tr-md`} />
      </div>

      {isScanning && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <motion.div
            animate={{ top: ['6%', '92%', '6%'] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-3 right-3 h-px bg-white/80"
          />
        </div>
      )}

      <div className="flex justify-between items-end">
        <div className={`${corner} border-b-2 border-l-2 rounded-bl-md`} />
        <div className={`${corner} border-b-2 border-r-2 rounded-br-md`} />
      </div>
    </div>
  );
});

ScanningReticle.displayName = 'ScanningReticle';
