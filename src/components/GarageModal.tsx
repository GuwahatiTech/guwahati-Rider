import React, { useMemo, useState } from 'react';
import { Check, Fuel, Lock, Users, X, Zap } from 'lucide-react';
import { isVehicleUnlocked, PLAYABLE_VEHICLES, SHOWROOM_CATEGORIES } from '../game/vehicles';
import type { FuelType, ShowroomCategory, VehicleSpec } from '../game/types';
import { VehiclePreview } from './VehiclePreview';

interface GarageModalProps {
  selectedVehicleId: string;
  selectedPaintHex: string;
  exploredKm: number;
  onSelect: (vehicleId: string, paintHex: string) => void;
  onDrive: (vehicleId: string, paintHex: string) => void;
  onClose: () => void;
}

const FUEL_META: Record<FuelType, { label: string; color: string }> = {
  petrol: { label: 'Petrol', color: 'text-[#f0c078]' },
  diesel: { label: 'Diesel', color: 'text-[#d9a66c]' },
  cng: { label: 'CNG', color: 'text-[#6bd98c]' },
  electric: { label: 'Electric EV', color: 'text-[#5cdaf0]' },
};

const StatBar: React.FC<{ label: string; value: number; max?: number; unit?: string }> = ({
  label,
  value,
  max = 10,
  unit,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#f3efe6]/70">{label}</span>
      <span className="font-mono-num text-[#f3efe6]">
        {unit ? `${value} ${unit}` : `${value}/${max}`}
      </span>
    </div>
    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
      <div
        className="h-full bg-[#e8a33d] rounded-full transition-all duration-200"
        style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
      />
    </div>
  </div>
);

export const GarageModal: React.FC<GarageModalProps> = ({
  selectedVehicleId,
  selectedPaintHex,
  exploredKm,
  onSelect,
  onDrive,
  onClose,
}) => {
  const initialSpec = PLAYABLE_VEHICLES.find((v) => v.id === selectedVehicleId) ?? PLAYABLE_VEHICLES[0];
  const [category, setCategory] = useState<ShowroomCategory | 'all'>('all');
  const [activeId, setActiveId] = useState<string>(initialSpec.id);
  const [paintHex, setPaintHex] = useState<string>(selectedPaintHex || initialSpec.defaultPaint);

  const filtered = useMemo(
    () =>
      category === 'all'
        ? PLAYABLE_VEHICLES
        : PLAYABLE_VEHICLES.filter((v) => v.showroomCategory === category),
    [category],
  );

  const unlockedCount = useMemo(
    () => PLAYABLE_VEHICLES.filter((v) => isVehicleUnlocked(v, exploredKm)).length,
    [exploredKm],
  );

  const activeSpec: VehicleSpec =
    filtered.find((v) => v.id === activeId) ?? PLAYABLE_VEHICLES.find((v) => v.id === activeId) ?? filtered[0];
  const activeUnlocked = isVehicleUnlocked(activeSpec, exploredKm);
  const fuelInfo = FUEL_META[activeSpec.fuelType];

  const handleCategoryChange = (cat: ShowroomCategory | 'all') => {
    setCategory(cat);
    const nextList =
      cat === 'all'
        ? PLAYABLE_VEHICLES
        : PLAYABLE_VEHICLES.filter((v) => v.showroomCategory === cat);
    if (nextList.length > 0 && !nextList.some((v) => v.id === activeId)) {
      setActiveId(nextList[0].id);
      setPaintHex(nextList[0].id === selectedVehicleId ? selectedPaintHex : nextList[0].defaultPaint);
    }
  };

  const handlePickVehicle = (v: VehicleSpec) => {
    setActiveId(v.id);
    setPaintHex(v.id === selectedVehicleId ? selectedPaintHex : v.defaultPaint);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/75">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Indian Vehicle Showroom"
        className="w-full max-w-5xl max-h-[94vh] overflow-y-auto hud-panel rounded-lg p-4 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/12">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide text-[#f3efe6]">
              Indian Vehicle Showroom
            </h2>
            <p className="text-xs text-[#f3efe6]/65 mt-0.5">
              Stage 1 Collection · {unlockedCount}/{PLAYABLE_VEHICLES.length} unlocked · {exploredKm.toFixed(1)} km driven
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close showroom"
            className="p-2 text-[#f3efe6]/70 hover:text-[#f3efe6] hover:bg-white/10 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organized Showroom Category Tabs (wrap cleanly on desktop, horizontal scroll on mobile) */}
        <div className="mt-3 mb-4 overflow-x-auto md:overflow-visible pb-1">
          <div className="inline-flex md:flex md:flex-wrap items-center gap-1 p-1 bg-black/35 border border-white/12 rounded-md whitespace-nowrap w-max md:w-full">
            {SHOWROOM_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  category === cat.id
                    ? 'bg-[#e8a33d] text-[#0e1215]'
                    : 'text-[#f3efe6]/72 hover:text-[#f3efe6]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: 3D Rotating Preview + Paint Swatches + Vehicle Metadata */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <VehiclePreview spec={activeSpec} paintHex={paintHex} />

            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#e8a33d] font-medium">
                  {activeSpec.manufacturer}
                </div>
                <div className="font-display text-xl sm:text-2xl font-semibold text-[#f3efe6] leading-tight">
                  {activeSpec.name}
                </div>
                <div className="text-xs text-[#f3efe6]/62 mt-0.5">
                  {activeSpec.modelLabel}
                  {activeSpec.inspiredBy ? ` · ${activeSpec.inspiredBy}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-[#f3efe6]/85 pt-1">
                <span className={`inline-flex items-center gap-1.5 font-medium ${fuelInfo.color}`}>
                  {activeSpec.fuelType === 'electric' ? (
                    <Zap className="w-3.5 h-3.5" />
                  ) : (
                    <Fuel className="w-3.5 h-3.5" />
                  )}
                  <span>{fuelInfo.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[#f3efe6]/78">
                  <Users className="w-3.5 h-3.5" />
                  <span>{activeSpec.seats} seats</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-white/10">
              <div className="text-xs text-[#f3efe6]/65">Exterior finish</div>
              <div className="flex items-center gap-2">
                {activeSpec.paints.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Paint ${p.name}`}
                    title={p.name}
                    onClick={() => setPaintHex(p.hex)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      paintHex === p.hex ? 'border-[#e8a33d] scale-110' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Right: Scrollable Vehicle List + Specs + Action Buttons */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-1.5 max-h-[240px] overflow-y-auto pr-1">
                {filtered.map((v) => {
                  const isActive = v.id === activeSpec.id;
                  const unlocked = isVehicleUnlocked(v, exploredKm);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handlePickVehicle(v)}
                      className={`text-left px-3 py-2 rounded-md border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-white/12 border-[#e8a33d]'
                          : 'bg-black/25 border-white/12 hover:border-white/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#f3efe6] truncate flex items-center gap-1.5">
                          <span>{v.name}</span>
                        </div>
                        <div className="text-[11px] text-[#f3efe6]/60 truncate">
                          {v.manufacturer} · {v.modelLabel} · {v.topSpeedKmh} km/h
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 text-[11px]">
                        {!unlocked ? (
                          <span className="inline-flex items-center gap-1 text-[#f3efe6]/55">
                            <Lock className="w-3.5 h-3.5" />
                            <span className="font-mono-num">{v.unlockKm.toFixed(1)} km</span>
                          </span>
                        ) : v.id === selectedVehicleId ? (
                          <Check className="w-4 h-4 text-[#e8a33d]" />
                        ) : (
                          <span className="text-[#6bd98c]/85 font-medium">{v.unlockKm > 0 ? 'Unlocked' : 'Free'}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/12">
                <p className="text-xs text-[#f3efe6]/75 leading-relaxed">{activeSpec.description}</p>
                <StatBar label="Top Speed" value={activeSpec.topSpeedKmh} max={200} unit="km/h" />
                <StatBar label="Acceleration" value={activeSpec.accelRating} />
                <StatBar label="Handling" value={activeSpec.handling} />
                <StatBar label="Braking" value={activeSpec.brakingRating} />
              </div>
            </div>

            {activeUnlocked ? (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelect(activeSpec.id, paintHex);
                    onClose();
                  }}
                  className="flex-1 px-4 py-2.5 bg-white/10 hover:bg-white/16 border border-white/20 text-[#f3efe6] text-sm font-medium rounded-md cursor-pointer transition-colors"
                >
                  Select
                </button>
                <button
                  type="button"
                  onClick={() => onDrive(activeSpec.id, paintHex)}
                  className="flex-1 px-4 py-2.5 bg-[#e8a33d] hover:bg-[#f0b354] text-[#0e1215] text-sm font-semibold rounded-md cursor-pointer transition-colors"
                >
                  Drive
                </button>
              </div>
            ) : (
              <div className="pt-1 space-y-1.5">
                <button
                  type="button"
                  disabled
                  className="w-full px-4 py-2.5 bg-white/8 border border-white/15 text-[#f3efe6]/55 text-sm font-medium rounded-md inline-flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    Drive {(activeSpec.unlockKm - exploredKm).toFixed(1)} more km to unlock ({activeSpec.unlockKm.toFixed(1)} km total)
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
