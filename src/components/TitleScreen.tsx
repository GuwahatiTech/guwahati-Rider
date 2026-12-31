import React from 'react';
import { Bike, Bus, Car, Compass, Map as MapIcon, Play, Settings, Truck } from 'lucide-react';
import type { VehicleCategory, VehicleSpec } from '../game/types';

interface TitleScreenProps {
  selectedVehicle: VehicleSpec;
  totalExploredKm: number;
  onPlay: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenSettings: () => void;
  onQuickSelectCategory: (cat: VehicleCategory) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedVehicle,
  totalExploredKm,
  onPlay,
  onOpenGarage,
  onOpenMap,
  onOpenSettings,
  onQuickSelectCategory,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Measured calm left gradient scrim so the live 3D Beltola road tour remains vivid on the right */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(96deg, rgba(11,15,19,0.92) 0%, rgba(11,15,19,0.72) 38%, rgba(11,15,19,0.18) 72%, rgba(11,15,19,0.08) 100%)',
        }}
      />

      {/* Top minimal attribution corner */}
      <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
        <div className="text-xs tracking-wide text-[#f3efe6]/65 hud-text-shadow flex items-center gap-2">
          <Compass className="w-3.5 h-3.5 text-[#e8a33d]" />
          <span>26.1153° N · 91.7931° E · Beltola Chariali, Assam</span>
        </div>
        {totalExploredKm > 0.05 && (
          <div className="text-xs font-mono-num text-[#f3efe6]/75 hud-text-shadow">
            {totalExploredKm.toFixed(1)} km driven
          </div>
        )}
      </div>

      {/* Main focal lockup anchored in left negative space */}
      <div className="relative z-10 px-6 sm:px-10 max-w-xl pointer-events-auto my-auto py-6">
        {/* Custom inline SVG emblem inspired by Indian highway signage & Brahmaputra bridge arcs */}
        <div className="mb-5">
          <svg
            viewBox="0 0 460 112"
            className="w-full max-w-[420px] h-auto"
            role="img"
            aria-label="Guwahati Rider"
          >
            <g fill="none" stroke="#e8a33d" strokeWidth="3">
              <path d="M4 22 L42 22" strokeLinecap="round" />
              <path d="M4 90 L388 90" strokeOpacity="0.45" strokeWidth="1.5" />
            </g>
            {/* Subtle bridge arch / road emblem */}
            <path
              d="M52 24 C66 8, 86 8, 100 24"
              fill="none"
              stroke="#e8a33d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line x1="60" y1="22" x2="92" y2="22" stroke="#f3efe6" strokeWidth="1.8" strokeOpacity="0.7" />
            <text
              x="2"
              y="72"
              fill="#f3efe6"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontSize="60"
              letterSpacing="1.5"
            >
              GUWAHATI
            </text>
            <text
              x="248"
              y="72"
              fill="#e8a33d"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="600"
              fontSize="60"
              letterSpacing="2"
            >
              RIDER
            </text>
          </svg>
          <p className="text-base sm:text-lg text-[#f3efe6]/85 tracking-wide mt-1 hud-text-shadow">
            Explore. Drive. Experience Guwahati.
          </p>
        </div>

        {/* Quick Vehicle Category Selector */}
        <div className="mb-6">
          <div className="text-xs text-[#f3efe6]/60 mb-2">
            Selected vehicle · <span className="text-[#f3efe6] font-medium">{selectedVehicle.name}</span>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#12181d]/90 border border-white/15 rounded-md max-w-full">
            <button
              type="button"
              onClick={() => onQuickSelectCategory('car')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedVehicle.category === 'car'
                  ? 'bg-[#e8a33d] text-[#101417]'
                  : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Car className="w-4 h-4" />
              <span>Car</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelectCategory('motorcycle')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedVehicle.category === 'motorcycle'
                  ? 'bg-[#e8a33d] text-[#101417]'
                  : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Bike className="w-4 h-4" />
              <span>Bike</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelectCategory('auto')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedVehicle.category === 'auto'
                  ? 'bg-[#e8a33d] text-[#101417]'
                  : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <span>Auto</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelectCategory('bus')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedVehicle.category === 'bus'
                  ? 'bg-[#e8a33d] text-[#101417]'
                  : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Bus className="w-4 h-4" />
              <span>Bus</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelectCategory('truck')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedVehicle.category === 'truck'
                  ? 'bg-[#e8a33d] text-[#101417]'
                  : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Truck</span>
            </button>
          </div>
        </div>

        {/* Primary Play CTA + Compact Secondary Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-5">
          <button
            type="button"
            data-start="true"
            onClick={onPlay}
            className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#e8a33d] hover:bg-[#f0b354] text-[#0e1215] font-semibold text-base rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-lg"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play Free Roam</span>
          </button>
          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-[#12181d]/90 hover:bg-[#1a232a] text-[#f3efe6] border border-white/18 font-medium text-sm rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Select Vehicle</span>
          </button>
        </div>

        <div className="flex items-center gap-6 text-sm text-[#f3efe6]/80">
          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex items-center gap-1.5 hover:text-[#e8a33d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <MapIcon className="w-4 h-4" />
            <span>Explore Map</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 hover:text-[#e8a33d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Bottom clean flat control hint & OSM attribution */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-6 sm:px-10 pb-5 text-xs text-[#f3efe6]/62 hud-text-shadow">
        <div>
          WASD / Arrows Drive · Space Handbrake · C Camera · L Lights · Q/E Indicators · H Horn · M Map · Esc Pause
        </div>
        <div className="text-[#f3efe6]/50">
          Road data © OpenStreetMap contributors (ODbL) · Phase 2 · Guwahati City
        </div>
      </div>
    </div>
  );
};
