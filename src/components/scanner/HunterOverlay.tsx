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

/** The round buttons over the camera: dark discs, yellow while switched on (D71). */
const roundButton = (on: boolean) =>
  `w-11 h-11 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
    on ? 'bg-[#ffd23f] text-[#07080a]' : 'bg-[#07080a]/85 text-white'
  }`;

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
  const isPremium = useApexStore(s => s.user.isPremium);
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
      <div className="relative z-20 pt-[calc(var(--sat,24px)+12px)] px-4 flex items-start justify-between pointer-events-auto w-full">
        {/* Exit Button */}
        <button
          onClick={onClose}
          className={roundButton(false)}
          title="Exit Scanner"
          aria-label="Exit scanner"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Status label: centred on the screen, whatever buttons show. Free users have the "scans left today" pill of
            ScannerModal (sat+8, about 25 px tall) in the middle, so the label sits under it (D71). */}
        <div
          data-testid="viewfinder-label"
          className="absolute left-1/2 -translate-x-1/2 h-[22px] flex items-center whitespace-nowrap bg-[#07080a]/80 px-3 rounded-full pointer-events-none"
          style={{ top: `calc(var(--sat, 24px) + ${isPremium ? 23 : 39}px)` }}
        >
          <span className="text-xs font-bold text-white">
            {isRearCamera ? 'Live Viewfinder' : 'Front Viewfinder'}
          </span>
        </div>

        {/* Top Right Action Cluster: Torch & Camera Switch, one under the other so the middle stays free */}
        <div className="flex flex-col items-center gap-2.5">
          {hasTorch && onToggleTorch && (
            <button
              onClick={onToggleTorch}
              className={roundButton(torchOn)}
              title={torchOn ? 'Turn Flash Off' : 'Turn Flash On'}
              aria-label="Toggle Flashlight"
            >
              {torchOn ? <Zap className="w-5 h-5 fill-current" /> : <ZapOff className="w-5 h-5" />}
            </button>
          )}

          {onSwitchCamera && (
            <button
              onClick={onSwitchCamera}
              className={roundButton(false)}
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
        <div className="absolute z-20 left-0 right-0 top-[calc(var(--sat,24px)+68px)] flex justify-center px-20 pointer-events-none">
          <div className="flex items-center gap-2.5 bg-[#07080a]/85 px-4 py-1.5 rounded-full">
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
          <div className="flex items-center gap-1 bg-[#07080a]/85 p-1 rounded-full">
            {zoomPresets.map((preset) => {
              const isActive = Math.abs(zoomLevel - preset) < 0.2;
              return (
                <button
                  key={preset}
                  onClick={() => onSelectZoom(preset)}
                  className={`min-w-11 h-10 px-2 rounded-full text-sm font-bold transition-all cursor-pointer ${
                    isActive ? 'bg-[#ffd23f] text-[#07080a]' : 'text-white active:scale-95'
                  }`}
                >
                  {preset}x
                </button>
              );
            })}

            {/* Custom intermediate zoom indicator badge if pinching */}
            {!zoomPresets.some((p) => Math.abs(zoomLevel - p) < 0.2) && (
              <span className="min-w-11 h-10 px-2 rounded-full text-sm font-bold bg-[#ffd23f] text-[#07080a] flex items-center justify-center">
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
            className={`group relative w-20 h-20 rounded-full border-[5px] border-[#ffd23f] flex items-center justify-center transition-all ${
              !isCameraReady || isCapturing
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer active:scale-90'
            }`}
            title={!isCameraReady ? 'Camera Initializing…' : isCapturing ? 'Capturing…' : 'Capture Vehicle'}
            aria-label="Capture Vehicle"
          >
            {/* Inner button: dark with a yellow camera, like the tab bar's scan button (D71) */}
            <div className={`w-[62px] h-[62px] rounded-full bg-[#07080a] ${!isCameraReady || isCapturing ? '' : 'group-active:scale-95'} transition-all flex items-center justify-center text-[#ffd23f]`}>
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
