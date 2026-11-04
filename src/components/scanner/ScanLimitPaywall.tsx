import React, { useEffect, useState } from 'react';
import { Camera, Crown, X } from 'lucide-react';
import { sounds } from '../../utils/audio';

interface ScanLimitPaywallProps {
  onClose: () => void;
  onUpgrade: () => void;
}

function msUntilMidnight(): number {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return midnight.getTime() - now.getTime();
}

function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export const ScanLimitPaywall: React.FC<ScanLimitPaywallProps> = ({ onClose, onUpgrade }) => {
  const [remaining, setRemaining] = useState(msUntilMidnight());

  useEffect(() => {
    const t = setInterval(() => setRemaining(msUntilMidnight()), 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="absolute inset-0 z-50 bg-[#080808]/97 flex flex-col items-center justify-center p-6 select-none text-center" style={{ fontFamily: 'DM Sans' }}>
      <button
        onClick={onClose}
        className="absolute top-[calc(var(--sat,28px)+12px)] right-5 w-10 h-10 rounded-full bg-[#1A1A1A] border border-[#2C2C2C] flex items-center justify-center text-[#F0EBE3] hover:bg-[#2C2C2C] transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="w-16 h-16 rounded-2xl bg-[#111111] border border-[#E8B84B]/40 flex items-center justify-center mb-5">
        <Camera className="w-7 h-7 text-[#E8B84B]" />
      </div>

      <h2 className="font-display text-3xl text-[#F0EBE3] tracking-wide leading-tight mb-2">
        OUT OF FREE SCANS
      </h2>
      <p className="text-sm text-[#9A9088] max-w-xs mb-1">
        You've used today's 3 free scans.
      </p>
      <p className="text-xs text-[#6A6560] font-data mb-7">
        Resets in {formatCountdown(remaining)}
      </p>

      <button
        onClick={() => {
          sounds.playTargetLock();
          onUpgrade();
        }}
        className="w-full max-w-xs py-3.5 rounded-xl bg-[#E8B84B] text-black font-display text-lg tracking-wider flex items-center justify-center gap-2 glow-accent"
      >
        <Crown className="w-5 h-5" /> UPGRADE TO ENTHUSIAST
      </button>
      <p className="text-xs text-[#9A9088] mt-3">Unlimited scans, bonus XP, and exclusive card skins.</p>
    </div>
  );
};
