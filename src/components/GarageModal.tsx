import React, { useMemo, useState } from 'react';
import { Check, Fuel, Search, Users, X, Zap } from 'lucide-react';
import {
  FLEET_MANUFACTURERS,
  PLAYABLE_VEHICLES,
  SHOWROOM_CATEGORIES,
} from '../game/vehicles';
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
  <div className="space-y-0.5">
    <div className="flex items-center justify-between text-[11px]">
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
  const [manufacturer, setManufacturer] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [activeId, setActiveId] = useState<string>(initialSpec.id);
  const [paintHex, setPaintHex] = useState<string>(selectedPaintHex || initialSpec.defaultPaint);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: PLAYABLE_VEHICLES.length };
    for (const v of PLAYABLE_VEHICLES) {
      map[v.showroomCategory] = (map[v.showroomCategory] ?? 0) + 1;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLAYABLE_VEHICLES.filter((v) => {
      if (category !== 'all' && v.showroomCategory !== category) return false;
      if (manufacturer !== 'all' && v.manufacturer !== manufacturer) return false;
      if (q) {
        const hay = `${v.name} ${v.manufacturer} ${v.modelLabel} ${v.showroomCategory} ${v.fuelType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [category, manufacturer, query]);

  const activeSpec: VehicleSpec =
    filtered.find((v) => v.id === activeId) ??
    PLAYABLE_VEHICLES.find((v) => v.id === activeId) ??
    filtered[0] ??
    PLAYABLE_VEHICLES[0];
  const fuelInfo = FUEL_META[activeSpec.fuelType];

  const handleCategoryChange = (cat: ShowroomCategory | 'all') => {
    setCategory(cat);
    const nextList = PLAYABLE_VEHICLES.filter((v) => {
      if (cat !== 'all' && v.showroomCategory !== cat) return false;
      if (manufacturer !== 'all' && v.manufacturer !== manufacturer) return false;
      if (query.trim()) {
        const hay = `${v.name} ${v.manufacturer} ${v.modelLabel} ${v.showroomCategory}`.toLowerCase();
        if (!hay.includes(query.trim().toLowerCase())) return false;
      }
      return true;
    });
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
        className="w-full max-w-6xl max-h-[95vh] overflow-y-auto hud-panel rounded-lg p-3.5 sm:p-4"
      >
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-white/12">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-wide text-[#f3efe6]">
              Indian Vehicle Showroom
            </h2>
            <p className="text-[11px] text-[#f3efe6]/65">
              {PLAYABLE_VEHICLES.length} playable Indian models · Showing {filtered.length} · {exploredKm.toFixed(1)} km driven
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

        {/* Category Filter Tabs */}
        <div className="mt-2 mb-2 overflow-x-auto md:overflow-visible">
          <div className="inline-flex md:flex md:flex-wrap items-center gap-1 p-1 bg-black/35 border border-white/12 rounded-md whitespace-nowrap w-max md:w-full">
            {SHOWROOM_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  category === cat.id
                    ? 'bg-[#e8a33d] text-[#0e1215]'
                    : 'text-[#f3efe6]/72 hover:text-[#f3efe6]'
                }`}
              >
                {cat.id === 'all'
                  ? `All (${categoryCounts.all})`
                  : `${cat.label} (${categoryCounts[cat.id] ?? 0})`}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Manufacturer Filter Row */}
        <div className="mb-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#f3efe6]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search model or manufacturer (e.g., Royal Enfield, Swift, Splendor, Activa)..."
              aria-label="Search vehicles"
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-md bg-black/40 border border-white/15 text-[#f3efe6] placeholder:text-[#f3efe6]/40 focus:outline-none focus:border-[#e8a33d]"
            />
          </div>
          <select
            value={manufacturer}
            onChange={(e) => setManufacturer(e.target.value)}
            aria-label="Filter by manufacturer"
            className="sm:w-52 px-3 py-1.5 text-xs rounded-md bg-[#12181e] border border-white/15 text-[#f3efe6] focus:outline-none focus:border-[#e8a33d] cursor-pointer"
          >
            <option value="all">All Manufacturers ({FLEET_MANUFACTURERS.length})</option>
            {FLEET_MANUFACTURERS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left: 3D Preview (with Front / Side / Rear / 360° angles) + Paint Swatches + Metadata */}
          <div className="lg:col-span-7 flex flex-col gap-2">
            <VehiclePreview spec={activeSpec} paintHex={paintHex} />

            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#e8a33d] font-medium">
                  {activeSpec.manufacturer} · {activeSpec.category}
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
                <span className="font-mono-num text-[#f3efe6]/68">{activeSpec.massKg} kg</span>
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-white/10">
              <div className="text-xs text-[#f3efe6]/65">
                Exterior finish ·{' '}
                <span className="font-mono-num text-[#f3efe6]/55">
                  {activeSpec.length.toFixed(2)}m × {activeSpec.width.toFixed(2)}m × {activeSpec.height.toFixed(2)}m
                </span>
              </div>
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
          <div className="lg:col-span-5 flex flex-col justify-between gap-2.5">
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1 max-h-[168px] overflow-y-auto pr-1">
                {filtered.length === 0 ? (
                  <div className="text-center py-8 text-xs text-[#f3efe6]/55 border border-dashed border-white/15 rounded-md">
                    No vehicles match your search. Clear filters to browse all {PLAYABLE_VEHICLES.length} models.
                  </div>
                ) : (
                  filtered.map((v) => {
                    const isActive = v.id === activeSpec.id;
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
                          <div className="text-sm font-semibold text-[#f3efe6] truncate">
                            {v.name}
                          </div>
                          <div className="text-[11px] text-[#f3efe6]/60 truncate">
                            {v.manufacturer} · {v.modelLabel} · {v.topSpeedKmh} km/h
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5 text-[11px]">
                          {v.id === selectedVehicleId ? (
                            <Check className="w-4 h-4 text-[#e8a33d]" />
                          ) : (
                            <span className="text-[#6bd98c]/85 font-medium">Ready</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="space-y-1.5 pt-1.5 border-t border-white/12">
                <p className="text-[11px] text-[#f3efe6]/75 leading-snug line-clamp-2">{activeSpec.description}</p>
                <StatBar label="Top Speed" value={activeSpec.topSpeedKmh} max={200} unit="km/h" />
                <StatBar label="Acceleration" value={activeSpec.accelRating} />
                <StatBar label="Handling" value={activeSpec.handling} />
                <StatBar label="Braking" value={activeSpec.brakingRating} />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onSelect(activeSpec.id, paintHex);
                  onClose();
                }}
                className="flex-1 px-4 py-2 bg-white/10 hover:bg-white/16 border border-white/20 text-[#f3efe6] text-sm font-medium rounded-md cursor-pointer transition-colors"
              >
                Select
              </button>
              <button
                type="button"
                onClick={() => onDrive(activeSpec.id, paintHex)}
                className="flex-1 px-4 py-2 bg-[#e8a33d] hover:bg-[#f0b354] text-[#0e1215] text-sm font-semibold rounded-md cursor-pointer transition-colors"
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
