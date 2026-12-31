import React from 'react';
import { X } from 'lucide-react';
import type { GameSettings, GraphicsQuality, TimeOfDay, TrafficDensity, TransmissionMode, WeatherMode } from '../game/types';

interface PauseSettingsModalProps {
  mode: 'paused' | 'settings';
  settings: GameSettings;
  exploredKm: number;
  onUpdateSettings: (next: GameSettings) => void;
  onResume: () => void;
  onResetVehicle: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onReturnTitle: () => void;
}

const OptionGroup = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (val: T) => void;
}) => (
  <div className="space-y-1.5">
    <div className="text-xs text-[#f3efe6]/68">{label}</div>
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors ${
            value === opt.id
              ? 'bg-[#e8a33d] border-[#e8a33d] text-[#0e1215]'
              : 'bg-black/30 border-white/15 text-[#f3efe6]/80 hover:border-white/35'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  </div>
);

export const PauseSettingsModal: React.FC<PauseSettingsModalProps> = ({
  mode,
  settings,
  exploredKm,
  onUpdateSettings,
  onResume,
  onResetVehicle,
  onOpenGarage,
  onOpenMap,
  onReturnTitle,
}) => {
  const isPause = mode === 'paused';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isPause ? 'Paused' : 'Settings'}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto hud-panel rounded-lg p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-white/12 pb-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#f3efe6]">
              {isPause ? 'Paused' : 'Simulation Settings'}
            </h2>
            {isPause && (
              <div className="text-xs font-mono-num text-[#f3efe6]/62 mt-0.5">
                {exploredKm.toFixed(2)} km explored
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onResume}
            aria-label="Close"
            className="p-1.5 text-[#f3efe6]/70 hover:text-[#f3efe6] hover:bg-white/10 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <OptionGroup<TransmissionMode>
            label="Transmission"
            value={settings.transmission}
            options={[
              { id: 'auto', label: 'Automatic' },
              { id: 'manual', label: 'Manual (Z/X)' },
            ]}
            onChange={(transmission) => onUpdateSettings({ ...settings, transmission })}
          />

          <OptionGroup<TimeOfDay>
            label="Time of Day"
            value={settings.timeOfDay}
            options={[
              { id: 'sunrise', label: 'Sunrise' },
              { id: 'morning', label: 'Morning' },
              { id: 'afternoon', label: 'Afternoon' },
              { id: 'sunset', label: 'Sunset' },
              { id: 'night', label: 'Night' },
            ]}
            onChange={(timeOfDay) => onUpdateSettings({ ...settings, timeOfDay })}
          />

          <OptionGroup<WeatherMode>
            label="Weather"
            value={settings.weather}
            options={[
              { id: 'clear', label: 'Clear' },
              { id: 'fog', label: 'Fog' },
              { id: 'rain', label: 'Rain' },
              { id: 'monsoon', label: 'Monsoon' },
            ]}
            onChange={(weather) => onUpdateSettings({ ...settings, weather })}
          />

          <OptionGroup<TrafficDensity>
            label="Traffic Density"
            value={settings.trafficDensity}
            options={[
              { id: 'low', label: 'Low' },
              { id: 'medium', label: 'Medium' },
              { id: 'high', label: 'High' },
            ]}
            onChange={(trafficDensity) => onUpdateSettings({ ...settings, trafficDensity })}
          />

          <div className="space-y-1.5">
            <OptionGroup<GraphicsQuality>
              label="Graphics Quality"
              value={settings.graphicsQuality}
              options={[
                { id: 'auto', label: 'Auto' },
                { id: 'low', label: 'Low' },
                { id: 'medium', label: 'Medium' },
                { id: 'high', label: 'High' },
                { id: 'ultra', label: 'Ultra' },
              ]}
              onChange={(graphicsQuality) => onUpdateSettings({ ...settings, graphicsQuality })}
            />
            {settings.graphicsQuality === 'auto' && (
              <div className="text-[11px] text-[#f3efe6]/52">
                Adapts resolution, shadows, and reflections for your device.
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-white/12 flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-[#e8a33d] hover:bg-[#f0b354] text-[#0e1215] text-sm font-semibold rounded-md cursor-pointer"
          >
            {isPause ? 'Resume Driving' : 'Done'}
          </button>

          {isPause && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetVehicle();
                  onResume();
                }}
                className="py-2 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-medium rounded-md cursor-pointer"
              >
                Reset Vehicle
              </button>
              <button
                type="button"
                onClick={onOpenGarage}
                className="py-2 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-medium rounded-md cursor-pointer"
              >
                Change Vehicle
              </button>
              <button
                type="button"
                onClick={onOpenMap}
                className="py-2 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-medium rounded-md cursor-pointer"
              >
                Explore Map
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="py-2 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-medium rounded-md cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
