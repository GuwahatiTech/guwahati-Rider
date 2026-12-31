import React, { useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { GarageModal } from './components/GarageModal';
import { MapModal } from './components/MapModal';
import { PauseSettingsModal } from './components/PauseSettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/GameEngine';
import type { GameMode, GameSettings, HudSnapshot, RouteResult, VehicleCategory } from './game/types';
import { getVehicleById } from './game/vehicles';

const STORAGE_KEY = 'guwahati_rider_save_v1';

const DEFAULT_SETTINGS: GameSettings = {
  transmission: 'auto',
  timeOfDay: 'morning',
  weather: 'clear',
  trafficDensity: 'medium',
  graphicsQuality: 'auto',
  muted: false,
};

interface SaveState {
  vehicleId: string;
  paintHex: string;
  settings: GameSettings;
  exploredKm: number;
}

function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        vehicleId: 'kamrup-hatch',
        paintHex: getVehicleById('kamrup-hatch').defaultPaint,
        settings: DEFAULT_SETTINGS,
        exploredKm: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const spec = getVehicleById(parsed.vehicleId || 'kamrup-hatch');
    const rawSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
    if ((rawSettings.graphicsQuality as string) === 'performance') {
      rawSettings.graphicsQuality = 'low';
    }
    return {
      vehicleId: spec.id,
      paintHex: parsed.paintHex || spec.defaultPaint,
      settings: rawSettings,
      exploredKm: typeof parsed.exploredKm === 'number' ? parsed.exploredKm : 0,
    };
  } catch {
    return {
      vehicleId: 'kamrup-hatch',
      paintHex: getVehicleById('kamrup-hatch').defaultPaint,
      settings: DEFAULT_SETTINGS,
      exploredKm: 0,
    };
  }
}

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpmRatio: 0.14,
  gear: 0,
  fuelRatio: 1,
  damageRatio: 0,
  headingDeg: 40,
  x: -45.8,
  z: 2185.4,
  lat: 26.1153,
  lon: 91.7931,
  currentRoad: 'Beltola College Road',
  currentArea: 'Beltola',
  nearestLandmark: 'Beltola Chariali',
  headlightsOn: false,
  braking: false,
  indicators: 'off',
  cameraMode: 'chase',
  timeOfDay: 'morning',
  weather: 'clear',
  distanceTraveledKm: 0,
  activeRoute: null,
  minimapTraffic: [],
  signalAlert: null,
};

export default function App() {
  const initialSave = useRef<SaveState>(loadSave());
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [mode, setMode] = useState<GameMode>('title');
  const [overlay, setOverlay] = useState<'none' | 'garage' | 'map' | 'settings'>('none');
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialSave.current.vehicleId);
  const [selectedPaintHex, setSelectedPaintHex] = useState(initialSave.current.paintHex);
  const [settings, setSettings] = useState<GameSettings>(initialSave.current.settings);
  const [hud, setHud] = useState<HudSnapshot>({
    ...INITIAL_HUD,
    distanceTraveledKm: initialSave.current.exploredKm,
    timeOfDay: initialSave.current.settings.timeOfDay,
    weather: initialSave.current.settings.weather,
  });
  const [activeRoute, setActiveRoute] = useState<RouteResult | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef<GameMode>(mode);
  const overlayRef = useRef(overlay);
  modeRef.current = mode;
  overlayRef.current = overlay;

  const persistSave = (vehId: string, paint: string, setts: GameSettings, km: number) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ vehicleId: vehId, paintHex: paint, settings: setts, exploredKm: km }),
      );
    } catch {
      // Ignore quota errors
    }
  };

  // Mount Three.js WebGL GameEngine once outside React reconciliation
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(
        el,
        initialSave.current.vehicleId,
        initialSave.current.paintHex,
        initialSave.current.settings,
        (snap) => {
          setHud(snap);
        },
        initialSave.current.exploredKm,
      );
      engineRef.current = engine;

      const params = new URLSearchParams(window.location.search);
      const timeParam = params.get('time');
      const weatherParam = params.get('weather');
      const qualityParam = params.get('quality');
      const vehParam = params.get('veh');
      const nextSettings = { ...initialSave.current.settings };
      let settingsChanged = false;
      if (timeParam && ['sunrise', 'morning', 'afternoon', 'sunset', 'night'].includes(timeParam)) {
        nextSettings.timeOfDay = timeParam as GameSettings['timeOfDay'];
        settingsChanged = true;
      }
      if (weatherParam && ['clear', 'fog', 'rain', 'monsoon'].includes(weatherParam)) {
        nextSettings.weather = weatherParam as GameSettings['weather'];
        settingsChanged = true;
      }
      if (qualityParam && ['auto', 'low', 'medium', 'high', 'ultra'].includes(qualityParam)) {
        nextSettings.graphicsQuality = qualityParam as GameSettings['graphicsQuality'];
        nextSettings.graphics = undefined;
        settingsChanged = true;
      }
      if (settingsChanged) {
        engine.applySettings(nextSettings);
        setSettings(nextSettings);
      }
      if (vehParam) {
        const vSpec = getVehicleById(vehParam);
        engine.selectVehicle(vSpec.id, vSpec.defaultPaint);
        setSelectedVehicleId(vSpec.id);
        setSelectedPaintHex(vSpec.defaultPaint);
      }
      const spawnSpot = params.get('spawn');
      if (spawnSpot) {
        engine.teleportToSpot(spawnSpot);
      }
      const camParam = params.get('cam');
      if (camParam === 'chase' || camParam === 'cockpit' || camParam === 'orbit') {
        engine.cameraMode = camParam;
      }
      const oYaw = params.get('orbitYaw');
      const oPitch = params.get('orbitPitch');
      if (oYaw !== null || oPitch !== null) {
        engine.setOrbitAngles(oYaw ? parseFloat(oYaw) : 0, oPitch ? parseFloat(oPitch) : 0.22);
      }
      if (params.get('autostart') === '1') {
        engine.setMode('playing', false);
        setMode('playing');
      } else {
        document.body.dataset.state = 'title';
      }
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.');
    }

    return () => {
      if (engine) {
        engine.dispose();
        engineRef.current = null;
      }
    };
  }, []);

  // Global keyboard shortcuts (Start from Title, Pause, Map, Garage)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (modeRef.current === 'title' && overlayRef.current === 'none') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startPlaying();
        }
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (overlayRef.current !== 'none') {
          setOverlay('none');
          if (modeRef.current === 'paused') {
            engineRef.current?.setMode('playing', true);
            setMode('playing');
          }
          return;
        }
        if (modeRef.current === 'playing') {
          engineRef.current?.setMode('paused', false);
          setMode('paused');
        } else if (modeRef.current === 'paused') {
          engineRef.current?.setMode('playing', true);
          setMode('playing');
        }
      } else if (e.code === 'KeyM' && (modeRef.current === 'playing' || modeRef.current === 'paused')) {
        setOverlay((cur) => (cur === 'map' ? 'none' : 'map'));
      } else if (e.code === 'KeyG' && (modeRef.current === 'playing' || modeRef.current === 'paused')) {
        setOverlay((cur) => (cur === 'garage' ? 'none' : 'garage'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Periodically save explored distance
  useEffect(() => {
    if (mode !== 'playing') return;
    const t = window.setInterval(() => {
      persistSave(selectedVehicleId, selectedPaintHex, settings, hud.distanceTraveledKm);
    }, 5000);
    return () => window.clearInterval(t);
  }, [mode, selectedVehicleId, selectedPaintHex, settings, hud.distanceTraveledKm]);

  const startPlaying = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setOverlay('none');
    engineRef.current?.setMode('playing', true);
    setMode('playing');
  };

  const handleSelectVehicle = (vehId: string, paintHex: string) => {
    setSelectedVehicleId(vehId);
    setSelectedPaintHex(paintHex);
    engineRef.current?.selectVehicle(vehId, paintHex);
    persistSave(vehId, paintHex, settings, hud.distanceTraveledKm);
  };

  const handleDriveFromGarage = (vehId: string, paintHex: string) => {
    handleSelectVehicle(vehId, paintHex);
    startPlaying();
  };

  const handleQuickCategory = (cat: VehicleCategory) => {
    const id =
      cat === 'car'
        ? 'kamrup-hatch'
        : cat === 'motorcycle'
          ? 'brahmaputra-150'
          : cat === 'auto'
            ? 'guwahati-auto'
            : cat === 'bus'
              ? 'assam-city-bus'
              : 'kamrup-mini-truck';
    const spec = getVehicleById(id);
    handleSelectVehicle(spec.id, spec.defaultPaint);
  };

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    engineRef.current?.applySettings(next);
    persistSave(selectedVehicleId, selectedPaintHex, next, hud.distanceTraveledKm);
  };

  const handleNavigate = (landmarkId: string) => {
    const route = engineRef.current?.setRouteToLandmark(landmarkId) ?? null;
    setActiveRoute(route);
    if (mode === 'title') startPlaying();
  };

  const handleFastTravel = (landmarkId: string) => {
    engineRef.current?.respawnAtLandmark(landmarkId);
    startPlaying();
  };

  const handleClearRoute = () => {
    engineRef.current?.setRouteToLandmark(null);
    setActiveRoute(null);
  };

  const currentSpec = getVehicleById(selectedVehicleId);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0e1215]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="w-full h-full absolute inset-0" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0e1215]">
          <div className="hud-panel max-w-md rounded-lg p-6 text-center space-y-2">
            <h1 className="font-display text-2xl font-semibold text-[#e8a33d]">Guwahati Rider</h1>
            <p className="text-sm text-[#f3efe6]/80">
              WebGL 3D rendering could not start in this browser ({webglError}). Please enable hardware acceleration or use a modern browser.
            </p>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {mode === 'title' && overlay === 'none' && !webglError && (
        <TitleScreen
          selectedVehicle={currentSpec}
          totalExploredKm={hud.distanceTraveledKm}
          onPlay={startPlaying}
          onOpenGarage={() => setOverlay('garage')}
          onOpenMap={() => setOverlay('map')}
          onOpenSettings={() => setOverlay('settings')}
          onQuickSelectCategory={handleQuickCategory}
        />
      )}

      {/* Active Driving HUD */}
      {mode === 'playing' && overlay === 'none' && (
        <GameHUD
          hud={hud}
          transmission={settings.transmission}
          muted={settings.muted}
          routePoints={activeRoute?.points ?? null}
          onOpenMap={() => setOverlay('map')}
          onOpenGarage={() => setOverlay('garage')}
          onOpenPause={() => {
            engineRef.current?.setMode('paused');
            setMode('paused');
          }}
          onToggleMute={() => handleUpdateSettings({ ...settings, muted: !settings.muted })}
          onToggleHeadlights={() => engineRef.current?.toggleHeadlights()}
          onSetIndicator={(ind) => engineRef.current?.setIndicators(ind)}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
          onResetVehicle={() => engineRef.current?.resetVehicleOnRoad()}
          onShiftGear={(d) => engineRef.current?.shiftGear(d)}
          onTouchChange={(p) => engineRef.current?.setTouchInput(p)}
        />
      )}

      {/* Garage / Vehicle Showroom */}
      {overlay === 'garage' && (
        <GarageModal
          selectedVehicleId={selectedVehicleId}
          selectedPaintHex={selectedPaintHex}
          exploredKm={hud.distanceTraveledKm}
          onSelect={handleSelectVehicle}
          onDrive={handleDriveFromGarage}
          onClose={() => setOverlay('none')}
        />
      )}

      {/* Interactive Full-Screen Guwahati Map */}
      {overlay === 'map' && (
        <MapModal
          playerX={hud.x}
          playerZ={hud.z}
          activeRoute={activeRoute}
          onNavigate={handleNavigate}
          onFastTravel={handleFastTravel}
          onClearRoute={handleClearRoute}
          onClose={() => setOverlay('none')}
        />
      )}

      {/* Pause or Settings Modal */}
      {(mode === 'paused' || overlay === 'settings') && overlay !== 'garage' && overlay !== 'map' && (
        <PauseSettingsModal
          mode={mode === 'paused' ? 'paused' : 'settings'}
          settings={settings}
          exploredKm={hud.distanceTraveledKm}
          onUpdateSettings={handleUpdateSettings}
          onResume={() => {
            setOverlay('none');
            if (mode === 'paused') {
              engineRef.current?.setMode('playing');
              setMode('playing');
            }
          }}
          onResetVehicle={() => engineRef.current?.resetVehicleOnRoad()}
          onOpenGarage={() => setOverlay('garage')}
          onOpenMap={() => setOverlay('map')}
          onReturnTitle={() => {
            setOverlay('none');
            engineRef.current?.setMode('title');
            setMode('title');
          }}
        />
      )}
    </div>
  );
}
