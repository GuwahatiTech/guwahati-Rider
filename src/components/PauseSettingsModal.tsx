import React, { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  GRAPHICS_PRESET_DEFAULTS,
  type AmbientOcclusionLevel,
  type GameSettings,
  type GraphicsOptions,
  type GraphicsQuality,
  type ReflectionQuality,
  type ShadowQuality,
  type TextureQuality,
  type TimeOfDay,
  type TrafficDensity,
  type TransmissionMode,
  type VegetationDensityLevel,
  type ViewDistanceLevel,
  type WeatherMode,
} from '../game/types';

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
  compact = false,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (val: T) => void;
  compact?: boolean;
}) => (
  <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
    <div className={compact ? 'text-[11px] text-[#f3efe6]/62' : 'text-xs text-[#f3efe6]/68'}>{label}</div>
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`${compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'} font-medium rounded border cursor-pointer transition-colors ${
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
  const [showAdvanced, setShowAdvanced] = useState(false);

  const resolvedOpts: GraphicsOptions =
    settings.graphics ??
    (settings.graphicsQuality === 'auto'
      ? GRAPHICS_PRESET_DEFAULTS.high
      : GRAPHICS_PRESET_DEFAULTS[settings.graphicsQuality]);

  const handlePreset = (graphicsQuality: GraphicsQuality) => {
    const graphics =
      graphicsQuality === 'auto'
        ? undefined
        : { ...GRAPHICS_PRESET_DEFAULTS[graphicsQuality] };
    onUpdateSettings({ ...settings, graphicsQuality, graphics });
  };

  const updateGraphicOpt = <K extends keyof GraphicsOptions>(key: K, val: GraphicsOptions[K]) => {
    const nextGraphics: GraphicsOptions = { ...resolvedOpts, [key]: val };
    onUpdateSettings({ ...settings, graphics: nextGraphics });
  };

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

          <div className="space-y-2">
            <OptionGroup<GraphicsQuality>
              label="Graphics Preset"
              value={settings.graphicsQuality}
              options={[
                { id: 'auto', label: 'Auto' },
                { id: 'low', label: 'LOW' },
                { id: 'medium', label: 'MEDIUM' },
                { id: 'high', label: 'HIGH' },
                { id: 'ultra', label: 'ULTRA' },
              ]}
              onChange={handlePreset}
            />
            {settings.graphicsQuality === 'auto' && (
              <div className="text-[11px] text-[#f3efe6]/52">
                Adapts resolution, shadows, reflections, and foliage density for your device.
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center justify-between w-full px-3 py-1.5 rounded bg-black/25 border border-white/10 hover:border-white/25 text-xs text-[#f3efe6]/82 cursor-pointer"
            >
              <span>Advanced Graphics Controls</span>
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showAdvanced && (
              <div className="p-3 rounded-md bg-black/30 border border-white/10 space-y-2.5">
                <OptionGroup<ShadowQuality>
                  compact
                  label="Shadow Quality"
                  value={resolvedOpts.shadowQuality}
                  options={[
                    { id: 'off', label: 'Off' },
                    { id: 'low', label: 'Low' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'high', label: 'High' },
                  ]}
                  onChange={(v) => updateGraphicOpt('shadowQuality', v)}
                />
                <OptionGroup<TextureQuality>
                  compact
                  label="Texture Quality"
                  value={resolvedOpts.textureQuality}
                  options={[
                    { id: 'low', label: 'Low' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'high', label: 'High' },
                  ]}
                  onChange={(v) => updateGraphicOpt('textureQuality', v)}
                />
                <OptionGroup<ReflectionQuality>
                  compact
                  label="Reflection Quality"
                  value={resolvedOpts.reflectionQuality}
                  options={[
                    { id: 'low', label: 'Low' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'high', label: 'High' },
                  ]}
                  onChange={(v) => updateGraphicOpt('reflectionQuality', v)}
                />
                <OptionGroup<ViewDistanceLevel>
                  compact
                  label="View Distance"
                  value={resolvedOpts.viewDistance}
                  options={[
                    { id: 'near', label: 'Near' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'far', label: 'Far' },
                    { id: 'ultra', label: 'Ultra' },
                  ]}
                  onChange={(v) => updateGraphicOpt('viewDistance', v)}
                />
                <OptionGroup<VegetationDensityLevel>
                  compact
                  label="Vegetation Density"
                  value={resolvedOpts.vegetationDensity}
                  options={[
                    { id: 'low', label: 'Low' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'high', label: 'High' },
                    { id: 'ultra', label: 'Ultra' },
                  ]}
                  onChange={(v) => updateGraphicOpt('vegetationDensity', v)}
                />
                <OptionGroup<AmbientOcclusionLevel>
                  compact
                  label="Ambient Occlusion"
                  value={resolvedOpts.ambientOcclusion}
                  options={[
                    { id: 'off', label: 'Off' },
                    { id: 'low', label: 'Low' },
                    { id: 'high', label: 'High' },
                  ]}
                  onChange={(v) => updateGraphicOpt('ambientOcclusion', v)}
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#f3efe6]/68">Anti-Aliasing</span>
                  <button
                    type="button"
                    onClick={() => updateGraphicOpt('antiAliasing', !resolvedOpts.antiAliasing)}
                    className={`px-3 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                      resolvedOpts.antiAliasing
                        ? 'bg-[#e8a33d] border-[#e8a33d] text-[#0e1215]'
                        : 'bg-black/30 border-white/15 text-[#f3efe6]/80'
                    }`}
                  >
                    {resolvedOpts.antiAliasing ? 'On' : 'Off'}
                  </button>
                </div>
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
