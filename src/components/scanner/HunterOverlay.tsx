import React, { useState, useEffect } from 'react';
import { Camera, X, SwitchCamera, Zap, ZapOff } from 'lucide-react';
import { ScanningReticle } from './ScanningReticle';
import { useApexStore } from '../../store/useApexStore';
import type { HunterTargetCandidate, ApproachGuidance } from '../../services/hunterSceneEngine';
import type { ScannerPhase } from '../../hooks/useScannerStateMachine';

interface HunterOverlayProps {
  phase: ScannerPhase;
  hasVehicle: boolean;
  candidates: HunterTargetCandidate[];
  primaryTarget: HunterTargetCandidate | null;
  guidance: ApproachGuidance;
  onSelectTarget: (targetId: string) => void;
  onShutterPress: () => void;
  onClose: () => void;
  onSwitchCamera?: () => void;
  onToggleTorch?: () => void;
  hasTorch?: boolean;
  torchOn?: boolean;
  isRearCamera?: boolean;
  zoomLevel?: number;
  onSelectZoom?: (z: number) => void;
  isCameraReady?: boolean;
  isCapturing?: boolean;
}

export const HunterOverlay: React.FC<HunterOverlayProps> = ({
  onShutterPress,
  onClose,
  onSwitchCamera,
  onToggleTorch,
  hasTorch = false,
  torchOn = false,
  isRearCamera = true,
  zoomLevel = 1,
  onSelectZoom,
  isCameraReady = true,
  isCapturing = false
}) => {
  const zoomPresets = [1, 2, 3, 5];
  const activeTimedQuest = useApexStore(s => s.activeTimedQuest);
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    return activeTimedQuest ? Math.max(0, activeTimedQuest.expiresAt - Date.now()) : 0;
  });

  useEffect(() => {
    if (!activeTimedQuest) return;
    const interval = setInterval(() => {
      const rem = Math.max(0, activeTimedQuest.expiresAt - Date.now());
      setRemainingMs(rem);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTimedQuest]);

  const formatRemainingTime = (ms: number) => {
    const totalSecs = Math.floor(ms / 1000);
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex flex-col justify-between overflow-hidden select-none font-apex-ui">
      
      {/* 1. TOP HEADER (SAFE AREA COMPENSATED) */}
      <div className="relative z-20 pt-[calc(var(--sat,24px)+12px)] px-4 flex items-center justify-between pointer-events-auto w-full">
        {/* Exit Button */}
        <button
          onClick={onClose}
          className="w-10 h-10 rounded-full bg-black/60 border border-white/15 flex items-center justify-center text-white/90 hover:text-white active:scale-95 transition-all cursor-pointer"
          title="Exit Scanner"
          aria-label="Exit scanner"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Status Pill Badge */}
        <div className="flex items-center gap-2 bg-black/60 px-3.5 py-1.5 rounded-full border border-white/15">
          <span className="text-xs font-semibold text-white tracking-wide">
            {isRearCamera ? 'Live Viewfinder' : 'Front Viewfinder'}
          </span>
        </div>

        {/* Top Right Action Cluster: Torch & Camera Switch */}
        <div className="flex items-center gap-2">
          {hasTorch && onToggleTorch && (
            <button
              onClick={onToggleTorch}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                torchOn
                  ? 'bg-white text-black border-white'
                  : 'bg-black/60 text-white/80 border-white/15 hover:text-white'
              }`}
              title={torchOn ? 'Turn Flash Off' : 'Turn Flash On'}
              aria-label="Toggle Flashlight"
            >
              {torchOn ? <Zap className="w-5 h-5 fill-current" /> : <ZapOff className="w-5 h-5" />}
            </button>
          )}

          {onSwitchCamera && (
            <button
              onClick={onSwitchCamera}
              className="w-10 h-10 rounded-full bg-black/60 border border-white/15 flex items-center justify-center text-white/80 hover:text-white active:scale-95 transition-all cursor-pointer"
              title="Flip Camera (Front / Rear)"
              aria-label="Switch Camera"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* ACTIVE TIMED QUEST HUD BADGE */}
      {activeTimedQuest && remainingMs > 0 && (
        <div className="relative z-20 flex justify-center -mt-2 pointer-events-auto px-4">
          <div className="flex items-center gap-2.5 bg-black/80 border border-white/15 px-4 py-1.5 rounded-full">
            <span className="text-xs font-bold text-white tabular-nums">
              {formatRemainingTime(remainingMs)}
            </span>
            <span className="text-white/30 text-xs">|</span>
            <span className="text-[11px] font-bold text-white/90 truncate max-w-[150px]">
              {activeTimedQuest.currentCount}/{activeTimedQuest.targetCount} Spotted
            </span>
          </div>
        </div>
      )}

      {/* 2. TARGETING CORNERS (plain, D49) */}
      <ScanningReticle isScanning={false} />

      {/* 3. BOTTOM CONTROLS CLUSTER (SAFE AREA COMPENSATED) */}
      <div className="relative z-20 pb-[calc(var(--sab,16px)+16px)] px-6 flex flex-col items-center gap-4 pointer-events-auto w-full max-w-sm mx-auto">
        
        {/* Google Lens Style Zoom Pills */}
        {onSelectZoom && (
          <div className="flex items-center gap-1.5 bg-black/60 px-2.5 py-1.5 rounded-full border border-white/15">
            {zoomPresets.map((preset) => {
              const isActive = Math.abs(zoomLevel - preset) < 0.2;
              return (
                <button
                  key={preset}
                  onClick={() => onSelectZoom(preset)}
                  className={`min-w-8 h-7 px-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-black'
                      : 'text-white/60 hover:text-white bg-white/5 active:scale-95'
                  }`}
                >
                  {preset}x
                </button>
              );
            })}

            {/* Custom intermediate zoom indicator badge if pinching */}
            {!zoomPresets.some((p) => Math.abs(zoomLevel - p) < 0.2) && (
              <span className="min-w-8 h-7 px-2 rounded-full text-xs font-bold bg-white text-black flex items-center justify-center">
                {zoomLevel.toFixed(1)}x
              </span>
            )}
          </div>
        )}

        {/* Primary Action Row: Spacer | Shutter | Spacer */}
        <div className="flex items-center justify-between w-full px-4">
          <div className="w-12 h-12" />

          {/* Shutter Button (Pixel/Google Lens style double ring) */}
          <button
            onClick={onShutterPress}
            disabled={!isCameraReady || isCapturing}
            className={`group relative w-20 h-20 rounded-full border-4 border-white/80 flex items-center justify-center transition-all ${
              !isCameraReady || isCapturing
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer active:scale-90'
            }`}
            title={!isCameraReady ? 'Camera Initializing…' : isCapturing ? 'Capturing…' : 'Capture Vehicle'}
            aria-label="Capture Vehicle"
          >
            {/* Inner button: solid white, no glow (D49) */}
            <div className={`w-16 h-16 rounded-full bg-white ${!isCameraReady || isCapturing ? '' : 'group-active:scale-95'} transition-all flex items-center justify-center text-black`}>
              <Camera className="w-7 h-7" />
            </div>
          </button>

          {/* Symmetrical Spacer */}
          <div className="w-12 h-12" />
        </div>
      </div>
    </div>
  );
};
