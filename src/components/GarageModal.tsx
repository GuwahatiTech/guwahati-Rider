import React, { useState } from 'react';
import { Bike, Car, Check, X } from 'lucide-react';
import { PLAYABLE_VEHICLES } from '../game/vehicles';
import type { VehicleCategory, VehicleSpec } from '../game/types';
import { VehiclePreview } from './VehiclePreview';

interface GarageModalProps {
  selectedVehicleId: string;
  selectedPaintHex: string;
  onSelect: (vehicleId: string, paintHex: string) => void;
  onDrive: (vehicleId: string, paintHex: string) => void;
  onClose: () => void;
}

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
  onSelect,
  onDrive,
  onClose,
}) => {
  const initialSpec = PLAYABLE_VEHICLES.find((v) => v.id === selectedVehicleId) ?? PLAYABLE_VEHICLES[0];
  const [category, setCategory] = useState<VehicleCategory>(initialSpec.category);
  const [activeId, setActiveId] = useState<string>(initialSpec.id);
  const [paintHex, setPaintHex] = useState<string>(selectedPaintHex || initialSpec.defaultPaint);

  const filtered = PLAYABLE_VEHICLES.filter((v) => v.category === category);
  const activeSpec: VehicleSpec = PLAYABLE_VEHICLES.find((v) => v.id === activeId) ?? filtered[0];

  const handleCategoryChange = (cat: VehicleCategory) => {
    setCategory(cat);
    const first = PLAYABLE_VEHICLES.find((v) => v.category === cat);
    if (first) {
      setActiveId(first.id);
      setPaintHex(first.defaultPaint);
    }
  };

  const handlePickVehicle = (v: VehicleSpec) => {
    setActiveId(v.id);
    setPaintHex(v.id === selectedVehicleId ? selectedPaintHex : v.defaultPaint);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Vehicle Garage"
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto hud-panel rounded-lg p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/12">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide text-[#f3efe6]">
              Select Vehicle
            </h2>
            <p className="text-xs text-[#f3efe6]/62 mt-0.5">
              Phase 1 fleet · Cars and Motorcycles ready to drive (Trucks and Buses scheduled for Phase 4)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close garage"
            className="p-2 text-[#f3efe6]/70 hover:text-[#f3efe6] hover:bg-white/10 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category segmented switcher */}
        <div className="flex items-center gap-2 mt-4 mb-4">
          <div className="inline-flex items-center gap-1 p-1 bg-black/35 border border-white/12 rounded-md">
            <button
              type="button"
              onClick={() => handleCategoryChange('car')}
              className={`inline-flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded cursor-pointer transition-colors ${
                category === 'car' ? 'bg-[#e8a33d] text-[#0e1215]' : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Car className="w-4 h-4" />
              <span>Cars</span>
            </button>
            <button
              type="button"
              onClick={() => handleCategoryChange('motorcycle')}
              className={`inline-flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded cursor-pointer transition-colors ${
                category === 'motorcycle' ? 'bg-[#e8a33d] text-[#0e1215]' : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Bike className="w-4 h-4" />
              <span>Motorcycles</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: 3D Preview + Paint Swatches */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <VehiclePreview spec={activeSpec} paintHex={paintHex} />
            <div className="flex items-center justify-between flex-wrap gap-2">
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

          {/* Right: Vehicle Selector List + Specs */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2">
                {filtered.map((v) => {
                  const isActive = v.id === activeSpec.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handlePickVehicle(v)}
                      className={`text-left px-3.5 py-2.5 rounded-md border transition-colors cursor-pointer flex items-center justify-between ${
                        isActive
                          ? 'bg-white/10 border-[#e8a33d]'
                          : 'bg-black/25 border-white/12 hover:border-white/30'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#f3efe6]">{v.name}</div>
                        <div className="text-xs text-[#f3efe6]/60">
                          {v.modelLabel} · {v.topSpeedKmh} km/h
                        </div>
                      </div>
                      {v.id === selectedVehicleId && (
                        <Check className="w-4 h-4 text-[#e8a33d] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/12">
                <p className="text-xs text-[#f3efe6]/75 leading-relaxed">{activeSpec.description}</p>
                <StatBar label="Top Speed" value={activeSpec.topSpeedKmh} max={200} unit="km/h" />
                <StatBar label="Acceleration" value={activeSpec.accelRating} />
                <StatBar label="Handling" value={activeSpec.handling} />
                <StatBar label="Braking" value={activeSpec.brakingRating} />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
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
          </div>
        </div>
      </div>
    </div>
  );
};
