import React from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Lightbulb,
  Map as MapIcon,
  Pause,
  Car,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  CloudFog,
  Navigation,
  Megaphone,
  RotateCcw,
} from 'lucide-react';
import { computeCompassLabel, formatGearLabel } from '../game/physics';
import type { HudSnapshot, IndicatorState, TransmissionMode } from '../game/types';
import { Minimap } from './Minimap';

interface GameHUDProps {
  hud: HudSnapshot;
  transmission: TransmissionMode;
  muted: boolean;
  routePoints: [number, number][] | null;
  onOpenMap: () => void;
  onOpenGarage: () => void;
  onOpenPause: () => void;
  onToggleMute: () => void;
  onToggleHeadlights: () => void;
  onSetIndicator: (ind: IndicatorState) => void;
  onCycleCamera: () => void;
  onCycleTime: () => void;
  onCycleWeather: () => void;
  onResetVehicle: () => void;
  onShiftGear: (delta: 1 | -1) => void;
  onTouchChange: (partial: {
    throttle?: number;
    brake?: number;
    steer?: number;
    handbrake?: boolean;
    horn?: boolean;
  }) => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  transmission,
  muted,
  routePoints,
  onOpenMap,
  onOpenGarage,
  onOpenPause,
  onToggleMute,
  onToggleHeadlights,
  onSetIndicator,
  onCycleCamera,
  onCycleTime,
  onCycleWeather,
  onResetVehicle,
  onShiftGear,
  onTouchChange,
}) => {
  const touchSteerRef = React.useRef({ left: false, right: false });
  const compass = computeCompassLabel(hud.headingDeg);
  const camLabel = hud.cameraMode === 'chase' ? 'Chase' : hud.cameraMode === 'cockpit' ? 'Cockpit' : 'Free';

  const WeatherIcon = hud.weather === 'fog' ? CloudFog : hud.weather === 'rain' || hud.weather === 'monsoon' ? CloudRain : Sun;
  const TimeIcon = hud.timeOfDay === 'night' ? Moon : Sun;

  const isRaining = hud.weather === 'rain' || hud.weather === 'monsoon';
  const showCockpitRain = hud.cameraMode === 'cockpit' && isRaining;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Subtle cockpit windshield rain droplets & animated wipers (clear center view) */}
      {showCockpitRain && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 1440 900" className="w-full h-full opacity-55" preserveAspectRatio="none">
            <g fill="rgba(220, 238, 255, 0.45)">
              <ellipse cx="110" cy="140" rx="2.5" ry="9" />
              <ellipse cx="215" cy="240" rx="2" ry="7" />
              <ellipse cx="165" cy="360" rx="2.5" ry="11" />
              <ellipse cx="320" cy="120" rx="1.8" ry="8" />
              <ellipse cx="1140" cy="150" rx="2.5" ry="10" />
              <ellipse cx="1230" cy="290" rx="2" ry="8" />
              <ellipse cx="1310" cy="180" rx="2.5" ry="9" />
              <ellipse cx="1350" cy="380" rx="2.2" ry="11" />
              <ellipse cx="480" cy="95" rx="1.8" ry="6" />
              <ellipse cx="960" cy="105" rx="2" ry="7" />
              {hud.weather === 'monsoon' && (
                <>
                  <ellipse cx="260" cy="420" rx="2.2" ry="12" />
                  <ellipse cx="410" cy="210" rx="1.8" ry="9" />
                  <ellipse cx="1020" cy="260" rx="2" ry="10" />
                  <ellipse cx="1190" cy="430" rx="2.4" ry="13" />
                  <ellipse cx="80" cy="290" rx="2" ry="10" />
                </>
              )}
            </g>
          </svg>
          <div className="absolute bottom-[-6%] left-[27%] w-2 h-[42%]">
            <div className={hud.weather === 'monsoon' ? 'cockpit-wiper-fast w-full h-full flex flex-col items-center' : 'cockpit-wiper w-full h-full flex flex-col items-center'}>
              <div className="w-1 h-[68%] bg-[#12161a]/92 rounded-t-full shadow" />
              <div className="w-2.5 h-[32%] bg-[#181d22]/95 rounded-b-sm" />
            </div>
          </div>
          <div className="absolute bottom-[-6%] left-[63%] w-2 h-[40%]">
            <div className={hud.weather === 'monsoon' ? 'cockpit-wiper-fast w-full h-full flex flex-col items-center' : 'cockpit-wiper w-full h-full flex flex-col items-center'}>
              <div className="w-1 h-[68%] bg-[#12161a]/92 rounded-t-full shadow" />
              <div className="w-2.5 h-[32%] bg-[#181d22]/95 rounded-b-sm" />
            </div>
          </div>
        </div>
      )}

      {/* Top Row: Location/Compass (left) + Utility Icons (right) */}
      <div className="flex items-start justify-between gap-2 relative z-10">
        {/* Top-Left Location & Navigation Readout */}
        <div className="hud-panel rounded-md px-2.5 sm:px-3.5 py-2 sm:py-2.5 min-w-0 max-w-[180px] sm:max-w-[330px]">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[#e8a33d] font-medium">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{hud.nearestLandmark} · {hud.currentArea}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-0.5">
            <div className="text-xs sm:text-sm font-semibold text-[#f3efe6] truncate">{hud.currentRoad}</div>
            <div className="hidden sm:block text-xs font-mono-num text-[#f3efe6]/65 shrink-0">
              {compass} {Math.round(hud.headingDeg)}°
            </div>
          </div>
          {hud.activeRoute && (
            <div className="flex items-center gap-1.5 mt-1 pt-1 border-t border-white/12 text-[11px] sm:text-xs text-[#f0c064]">
              <Navigation className="w-3 h-3 shrink-0" />
              <span className="truncate">{hud.activeRoute.destinationName}</span>
              <span className="font-mono-num ml-auto shrink-0">
                {hud.activeRoute.remainingMeters >= 1000
                  ? `${(hud.activeRoute.remainingMeters / 1000).toFixed(1)} km`
                  : `${hud.activeRoute.remainingMeters} m`}
              </span>
            </div>
          )}
          {hud.signalAlert === 'red' && (
            <div className="mt-1 text-[11px] font-medium text-[#ff736a]">
              Signal · Red
            </div>
          )}
          {hud.signalAlert === 'amber' && (
            <div className="mt-1 text-[11px] font-medium text-[#f5c056]">
              Signal · Amber
            </div>
          )}
          {hud.wrongWay && (
            <div className="mt-1 text-[11px] font-semibold text-[#ff736a]">
              Wrong way · Keep left
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Toolbar */}
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleTime();
            }}
            aria-label={`Time of day: ${hud.timeOfDay}. Click to change.`}
            title={`Time: ${hud.timeOfDay}`}
            className="hud-panel h-9 px-2 sm:px-2.5 rounded-md hidden sm:flex items-center gap-1.5 text-xs text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer capitalize whitespace-nowrap shrink-0"
          >
            <TimeIcon className="w-3.5 h-3.5" />
            <span>{hud.timeOfDay}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleWeather();
            }}
            aria-label={`Weather: ${hud.weather}. Click to change.`}
            title={`Weather: ${hud.weather}`}
            className="hud-panel h-9 px-2 sm:px-2.5 rounded-md hidden sm:flex items-center gap-1.5 text-xs text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer capitalize whitespace-nowrap shrink-0"
          >
            <WeatherIcon className="w-3.5 h-3.5" />
            <span>{hud.weather}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenMap();
            }}
            aria-label="Explore Guwahati map"
            title="Map (M)"
            className="hud-panel w-9 h-9 rounded-md flex items-center justify-center text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGarage();
            }}
            aria-label="Open vehicle garage"
            title="Garage (G)"
            className="hud-panel w-9 h-9 rounded-md flex items-center justify-center text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer"
          >
            <Car className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onResetVehicle();
            }}
            aria-label="Reset vehicle on road"
            title="Reset on road (R)"
            className="hud-panel w-9 h-9 rounded-md hidden sm:flex items-center justify-center text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute"
            className="hud-panel w-9 h-9 rounded-md flex items-center justify-center text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenPause();
            }}
            aria-label="Pause game"
            title="Pause (Esc)"
            className="hud-panel w-9 h-9 rounded-md flex items-center justify-center text-[#f3efe6]/85 hover:text-[#e8a33d] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Area: Responsive stacked controls on mobile, wide perimeter corners on desktop */}
      <div className="flex flex-col gap-2">
        {/* Mobile Touch Controls strip directly above bottom HUD row */}
        <div className="lg:hidden pointer-events-auto flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Steer left"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                touchSteerRef.current.left = true;
                onTouchChange({ steer: touchSteerRef.current.right ? 0 : 1 });
              }}
              onPointerUp={() => {
                touchSteerRef.current.left = false;
                onTouchChange({ steer: touchSteerRef.current.right ? -1 : 0 });
              }}
              onPointerCancel={() => {
                touchSteerRef.current.left = false;
                onTouchChange({ steer: touchSteerRef.current.right ? -1 : 0 });
              }}
              onLostPointerCapture={() => {
                touchSteerRef.current.left = false;
                onTouchChange({ steer: touchSteerRef.current.right ? -1 : 0 });
              }}
              className="hud-panel w-12 h-12 rounded-md flex items-center justify-center text-[#f3efe6] active:bg-[#e8a33d] active:text-[#0e1215] touch-none select-none"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              aria-label="Steer right"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                touchSteerRef.current.right = true;
                onTouchChange({ steer: touchSteerRef.current.left ? 0 : -1 });
              }}
              onPointerUp={() => {
                touchSteerRef.current.right = false;
                onTouchChange({ steer: touchSteerRef.current.left ? 1 : 0 });
              }}
              onPointerCancel={() => {
                touchSteerRef.current.right = false;
                onTouchChange({ steer: touchSteerRef.current.left ? 1 : 0 });
              }}
              onLostPointerCapture={() => {
                touchSteerRef.current.right = false;
                onTouchChange({ steer: touchSteerRef.current.left ? 1 : 0 });
              }}
              className="hud-panel w-12 h-12 rounded-md flex items-center justify-center text-[#f3efe6] active:bg-[#e8a33d] active:text-[#0e1215] touch-none select-none"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Brake or reverse"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onTouchChange({ brake: 1 });
              }}
              onPointerUp={() => onTouchChange({ brake: 0 })}
              onPointerCancel={() => onTouchChange({ brake: 0 })}
              onLostPointerCapture={() => onTouchChange({ brake: 0 })}
              className="hud-panel px-4 h-12 rounded-md text-xs font-semibold text-[#ff938b] active:bg-[#dc453c] active:text-white touch-none select-none"
            >
              BRK
            </button>
            <button
              type="button"
              aria-label="Accelerate"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onTouchChange({ throttle: 1 });
              }}
              onPointerUp={() => onTouchChange({ throttle: 0 })}
              onPointerCancel={() => onTouchChange({ throttle: 0 })}
              onLostPointerCapture={() => onTouchChange({ throttle: 0 })}
              className="hud-panel px-5 h-12 rounded-md text-xs font-semibold text-[#e8a33d] active:bg-[#e8a33d] active:text-[#0e1215] touch-none select-none"
            >
              GAS
            </button>
          </div>
        </div>

        <div className="flex items-end justify-between gap-2 sm:gap-3">
        {/* Bottom-Left Minimap + Coordinates */}
        <div className="pointer-events-auto flex flex-col gap-1.5 shrink-0">
          <Minimap
            x={hud.x}
            z={hud.z}
            headingDeg={hud.headingDeg}
            traffic={hud.minimapTraffic}
            routePoints={routePoints}
            activeRoute={null}
            onClickMap={onOpenMap}
          />
          <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono-num text-[#f3efe6]/85 bg-black/65 px-2 py-0.5 rounded w-fit">
            <span>{hud.lat.toFixed(4)}° N</span>
            <span>·</span>
            <span>{hud.lon.toFixed(4)}° E</span>
          </div>
        </div>

        {/* Bottom-Right Speedometer, Gear, Fuel & Vehicle Controls */}
        <div className="hud-panel rounded-md px-2.5 sm:px-3.5 py-2 sm:py-3 min-w-[162px] sm:min-w-[235px] max-w-[224px] sm:max-w-none flex-1 sm:flex-none pointer-events-auto">
          <div className="flex items-end justify-between gap-2 sm:gap-4">
            <div>
              <div className="text-[10px] tracking-wider uppercase text-[#f3efe6]/55">Speed</div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl sm:text-5xl font-bold leading-none tabular-nums text-[#f3efe6]" data-testid="hud-speed">
                  {hud.speedKmh}
                </span>
                <span className="text-xs text-[#f3efe6]/60">km/h</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] tracking-wider uppercase text-[#f3efe6]/55">Gear</div>
              <div className="flex items-center gap-1 justify-end">
                {transmission === 'manual' && (
                  <button
                    type="button"
                    aria-label="Shift down"
                    onClick={() => onShiftGear(-1)}
                    className="w-6 h-6 bg-white/10 hover:bg-white/20 rounded text-xs cursor-pointer"
                  >
                    -
                  </button>
                )}
                <span className="font-display text-3xl sm:text-4xl font-bold leading-none text-[#e8a33d] tabular-nums" data-testid="hud-gear">
                  {formatGearLabel(hud.gear)}
                </span>
                {transmission === 'manual' && (
                  <button
                    type="button"
                    aria-label="Shift up"
                    onClick={() => onShiftGear(1)}
                    className="w-6 h-6 bg-white/10 hover:bg-white/20 rounded text-xs cursor-pointer"
                  >
                    +
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RPM strip */}
          <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden mt-2.5">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${Math.round(hud.rpmRatio * 100)}%`,
                backgroundColor: hud.rpmRatio > 0.86 ? '#dc453c' : '#e8a33d',
              }}
            />
          </div>

          {/* Fuel + Condition meters */}
          <div className="grid grid-cols-2 gap-3 mt-2.5 text-[11px]">
            <div>
              <div className="flex justify-between text-[#f3efe6]/65 mb-0.5">
                <span>Fuel</span>
                <span className="font-mono-num">{Math.round(hud.fuelRatio * 100)}%</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2da66e]"
                  style={{ width: `${Math.round(hud.fuelRatio * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[#f3efe6]/65 mb-0.5">
                <span>Body</span>
                <span className="font-mono-num">{Math.round((1 - hud.damageRatio) * 100)}%</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round((1 - hud.damageRatio) * 100)}%`,
                    backgroundColor: hud.damageRatio > 0.5 ? '#dc453c' : '#8cb4d0',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Quick Vehicle Controls */}
          <div className="flex items-center justify-between gap-1 mt-2.5 pt-2 border-t border-white/12">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onSetIndicator('left');
              }}
              aria-label="Left indicator"
              title="Left indicator (Q)"
              className={`h-7 px-2 rounded text-xs cursor-pointer transition-colors ${
                hud.indicators === 'left' || hud.indicators === 'hazard'
                  ? 'bg-[#e8a33d] text-[#0e1215]'
                  : 'bg-white/8 text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onSetIndicator('right');
              }}
              aria-label="Right indicator"
              title="Right indicator (E)"
              className={`h-7 px-2 rounded text-xs cursor-pointer transition-colors ${
                hud.indicators === 'right' || hud.indicators === 'hazard'
                  ? 'bg-[#e8a33d] text-[#0e1215]'
                  : 'bg-white/8 text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleHeadlights();
              }}
              aria-label="Toggle headlights"
              title="Headlights (L)"
              className={`h-7 px-2 rounded text-xs cursor-pointer transition-colors ${
                hud.headlightsOn
                  ? 'bg-[#e8a33d] text-[#0e1215]'
                  : 'bg-white/8 text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={() => onTouchChange({ horn: true })}
              onPointerUp={() => onTouchChange({ horn: false })}
              onPointerLeave={() => onTouchChange({ horn: false })}
              aria-label="Horn"
              title="Horn (H)"
              className="h-7 px-2 rounded bg-white/8 text-[#f3efe6]/75 hover:text-[#f3efe6] active:bg-[#e8a33d] active:text-[#0e1215] cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              aria-label={`Switch camera (${camLabel})`}
              title="Switch camera (C)"
              className="h-7 px-2 rounded bg-white/8 text-[#f3efe6]/80 hover:text-[#e8a33d] inline-flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{camLabel}</span>
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
