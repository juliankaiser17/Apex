import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Check, Car, ChevronRight } from 'lucide-react';
import type { CarCard, RarityTier } from '../../types/apex';
import { sounds } from '../../utils/audio';

interface VehicleSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentCard: CarCard;
  onConfirm: (updatedCard: CarCard) => void;
}

export const POPULAR_VEHICLES = [
  { key: 'supra', make: 'Toyota', model: 'GR Supra 3.0 (A90)', country: 'Japan', rarity: 'epic' as RarityTier },
  { key: 'porsche997', make: 'Porsche', model: '911 Carrera S (997)', country: 'Germany', rarity: 'rare' as RarityTier },
  { key: 'porsche996', make: 'Porsche', model: '911 Carrera Cabriolet (996)', country: 'Germany', rarity: 'rare' as RarityTier },
  { key: 'mclaren650s', make: 'McLaren', model: '650S', country: 'United Kingdom', rarity: 'legendary' as RarityTier },
  { key: 'ferrari458', make: 'Ferrari', model: '458 Spider', country: 'Italy', rarity: 'legendary' as RarityTier },
  { key: 'lamborghini_huracan', make: 'Lamborghini', model: 'Huracán LP610-4', country: 'Italy', rarity: 'legendary' as RarityTier },
  { key: 'bmw_m3', make: 'BMW', model: 'M3 Competition (G80)', country: 'Germany', rarity: 'epic' as RarityTier },
  { key: 'gtr', make: 'Nissan', model: 'GT-R Nismo (R35)', country: 'Japan', rarity: 'legendary' as RarityTier },
  { key: 'dc_avanti', make: 'DC', model: 'Avanti', country: 'India', rarity: 'rare' as RarityTier },
];

export const VehicleSelectorModal: React.FC<VehicleSelectorModalProps> = ({
  isOpen,
  onClose,
  currentCard,
  onConfirm,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [customMake, setCustomMake] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);

  if (!isOpen) return null;

  const filteredPresets = POPULAR_VEHICLES.filter(v =>
    `${v.make} ${v.model}`.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelectPreset = (key: string) => {
    sounds.playTargetLock();
    const vehicle = POPULAR_VEHICLES.find(v => v.key === key);
    if (vehicle) {
      const updatedCard: CarCard = {
        ...currentCard,
        make: vehicle.make,
        model: vehicle.model,
        rarity: vehicle.rarity,
        originCountry: vehicle.country,
      };
      onConfirm(updatedCard);
      onClose();
    }
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customMake.trim() || !customModel.trim()) return;
    sounds.playTargetLock();

    const updatedCard: CarCard = {
      ...currentCard,
      make: customMake.trim(),
      model: customModel.trim(),
      trim: 'Custom Spec',
      yearEstimate: '2023',
    };
    onConfirm(updatedCard);
    onClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 bg-[var(--apex-bg)] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="w-full max-w-md bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-3xl p-5 space-y-4 text-[var(--apex-text)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--apex-line)] pb-3">
            <div className="flex items-center gap-2">
              <Car className="w-5 h-5 text-[var(--apex-text)]" />
              <h3 className="font-display text-2xl tracking-wide">CONFIRM YOUR CAR MODEL</h3>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[var(--apex-surface)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[var(--apex-muted)] font-data">
            Select your exact vehicle from the verified database or enter a custom model to guarantee 100% accuracy.
          </p>

          {/* Mode Toggle */}
          <div className="flex bg-[var(--apex-surface)] p-1 rounded-xl border border-[var(--apex-line)] text-xs font-data">
            <button
              onClick={() => setIsCustomMode(false)}
              className={`flex-1 py-2 rounded-lg transition-all ${
                !isCustomMode ? 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-semibold' : 'text-[var(--apex-muted)]'
              }`}
            >
              VERIFIED DATABASE
            </button>
            <button
              onClick={() => setIsCustomMode(true)}
              className={`flex-1 py-2 rounded-lg transition-all ${
                isCustomMode ? 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-semibold' : 'text-[var(--apex-muted)]'
              }`}
            >
              TYPE CUSTOM MODEL
            </button>
          </div>

          {!isCustomMode ? (
            <div className="space-y-3">
              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--apex-muted)]" />
                <input
                  type="text"
                  placeholder="Search make or model (e.g. Porsche 911, Supra, BMW)..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl pl-9 pr-4 py-2.5 text-xs text-[var(--apex-text)] placeholder-[#5A5550] focus:outline-none focus:border-[var(--apex-line)]"
                />
              </div>

              {/* Vehicle List */}
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1 no-scrollbar">
                {filteredPresets.map(v => (
                  <div
                    key={v.key}
                    onClick={() => handleSelectPreset(v.key)}
                    className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] hover:border-[var(--apex-line)] hover:bg-[var(--apex-primary)]/10 transition-all cursor-pointer flex items-center justify-between group"
                  >
                    <div>
                      <h4 className="font-display text-lg text-[var(--apex-text)] group-hover:text-[var(--apex-text)] transition-colors leading-tight">
                        {v.make} {v.model}
                      </h4>
                      <p className="text-[10px] text-[var(--apex-muted)] font-data">
                        {v.country} · {v.rarity.toUpperCase()} TIER
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--apex-muted)] group-hover:text-[var(--apex-text)] group-hover:translate-x-1 transition-all" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Custom Make / Model Input Form */
            <form onSubmit={handleCustomSubmit} className="space-y-3">
              <div>
                <label className="text-[10px] font-data text-[var(--apex-muted)] uppercase block mb-1">Make / Manufacturer</label>
                <input
                  type="text"
                  placeholder="e.g. Porsche, Toyota, BMW, Ferrari"
                  value={customMake}
                  onChange={e => setCustomMake(e.target.value)}
                  required
                  className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl px-3 py-2.5 text-xs text-[var(--apex-text)] focus:outline-none focus:border-[var(--apex-line)]"
                />
              </div>

              <div>
                <label className="text-[10px] font-data text-[var(--apex-muted)] uppercase block mb-1">Model & Generation</label>
                <input
                  type="text"
                  placeholder="e.g. 911 Carrera S (997), GR Supra 3.0"
                  value={customModel}
                  onChange={e => setCustomModel(e.target.value)}
                  required
                  className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl px-3 py-2.5 text-xs text-[var(--apex-text)] focus:outline-none focus:border-[var(--apex-line)]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-lg tracking-wider glow-accent mt-2 flex items-center justify-center gap-2"
              >
                <Check className="w-5 h-5" /> CONFIRM VEHICLE DETAILS
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
