import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigation, Search, X, MapPin } from 'lucide-react';
import type { Landmark, RouteResult } from '../game/types';
import { getRoadNetwork } from '../world/roadNetwork';
import { AIRPORT_RUNWAY_ANGLE, AIRPORT_RUNWAY_CENTER, AIRPORT_RUNWAY_LENGTH, AIRPORT_RUNWAY_WIDTH, STATION_POS } from '../world/landmarkExtension';
import {
  BRAHMAPUTRA_NORTH_BANK,
  BRAHMAPUTRA_SANDBARS,
  BRAHMAPUTRA_SOUTH_BANK,
  DEEPOR_BEEL_POLY,
  FERRY_CROSSINGS,
  MINOR_RIVER_CHANNELS,
  UMANANDA_POS,
} from '../world/geographyData';

interface MapModalProps {
  playerX: number;
  playerZ: number;
  activeRoute: RouteResult | null;
  onNavigate: (landmarkId: string) => void;
  onFastTravel: (landmarkId: string) => void;
  onClearRoute: () => void;
  onClose: () => void;
}

export const MapModal: React.FC<MapModalProps> = ({
  playerX,
  playerZ,
  activeRoute,
  onNavigate,
  onFastTravel,
  onClearRoute,
  onClose,
}) => {
  const net = useMemo(() => getRoadNetwork(), []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(activeRoute?.destinationId || 'last-gate');
  const [zoom, setZoom] = useState(0.056);
  const [panX, setPanX] = useState(-1100);
  const [panZ, setPanZ] = useState(-1850);
  const draggingRef = useRef<{ active: boolean; lx: number; ly: number }>({ active: false, lx: 0, ly: 0 });

  const filteredLandmarks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return net.landmarks;
    return net.landmarks.filter(
      (l) => l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q) || l.desc.toLowerCase().includes(q),
    );
  }, [net, query]);

  const selectedLandmark: Landmark =
    net.landmarks.find((l) => l.id === selectedId) ?? net.landmarks[0];

  const previewRoute = useMemo(() => {
    const startNode = net.findNearestNode(playerX, playerZ);
    return net.computeRoute(startNode, selectedLandmark);
  }, [net, playerX, playerZ, selectedLandmark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = '#0e1418';
    ctx.fillRect(0, 0, w, h);

    // Subtle lat/lon grid
    ctx.strokeStyle = 'rgba(243,239,230,0.05)';
    ctx.lineWidth = 1;
    for (let gx = -23000; gx <= 7000; gx += 1000) {
      const sx = cx + (gx - panX) * zoom;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let gz = -13000; gz <= 7000; gz += 1000) {
      const sy = cy + (gz - panZ) * zoom;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    // Real Brahmaputra River dual-bank polygon (south & north banks)
    ctx.fillStyle = 'rgba(38, 98, 128, 0.62)';
    ctx.beginPath();
    BRAHMAPUTRA_SOUTH_BANK.forEach(([rx, rz], idx) => {
      const sx = cx + (rx - panX) * zoom;
      const sy = cy + (rz - panZ) * zoom;
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    for (let i = BRAHMAPUTRA_NORTH_BANK.length - 1; i >= 0; i--) {
      const [rx, rz] = BRAHMAPUTRA_NORTH_BANK[i];
      ctx.lineTo(cx + (rx - panX) * zoom, cy + (rz - panZ) * zoom);
    }
    ctx.closePath();
    ctx.fill();

    // Alluvial Brahmaputra sandbars (chars) & Umananda (Peacock) Island
    ctx.fillStyle = 'rgba(196, 174, 134, 0.45)';
    for (const s of BRAHMAPUTRA_SANDBARS) {
      ctx.save();
      ctx.translate(cx + (s.cx - panX) * zoom, cy + (s.cz - panZ) * zoom);
      ctx.rotate(-s.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(2, s.rx * zoom), Math.max(1.2, s.rz * zoom), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#4c7548';
    ctx.beginPath();
    ctx.ellipse(cx + (UMANANDA_POS[0] - panX) * zoom, cy + (UMANANDA_POS[1] - panZ) * zoom, Math.max(3, 185 * zoom), Math.max(2, 115 * zoom), 0, 0, Math.PI * 2);
    ctx.fill();

    // Deepor Beel Ramsar wetland polygon
    ctx.fillStyle = 'rgba(42, 92, 86, 0.62)';
    ctx.beginPath();
    DEEPOR_BEEL_POLY.forEach(([bx, bz], idx) => {
      const sx = cx + (bx - panX) * zoom;
      const sy = cy + (bz - panZ) * zoom;
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();

    // Bharalu + Bahini & Basistha -> Mora Bharalu channels
    for (const ch of MINOR_RIVER_CHANNELS) {
      ctx.strokeStyle = ch.id === 'bharalu-river' || ch.id === 'bahini-river' ? 'rgba(66, 142, 160, 0.72)' : 'rgba(54, 152, 164, 0.72)';
      ctx.lineWidth = Math.max(1.4, (ch.widths[0] * zoom) + 0.9);
      ctx.beginPath();
      ch.points.forEach(([px, pz], idx) => {
        const sx = cx + (px - panX) * zoom;
        const sy = cy + (pz - panZ) * zoom;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Fancy Bazaar <-> North Guwahati Ferry dashed line (NO road bridge!)
    for (const fc of FERRY_CROSSINGS) {
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 212, 240, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(cx + (fc.southGhat[0] - panX) * zoom, cy + (-5810 - panZ) * zoom);
      ctx.lineTo(cx + (fc.northGhat[0] - panX) * zoom, cy + (-7520 - panZ) * zoom);
      ctx.stroke();
      ctx.restore();
    }

    // Real OSM building footprints
    ctx.fillStyle = 'rgba(130, 148, 156, 0.22)';
    for (const b of net.data.buildings) {
      if (b.pts.length < 3) continue;
      ctx.beginPath();
      b.pts.forEach(([px, pz], idx) => {
        const sx = cx + (px - panX) * zoom;
        const sy = cy + (pz - panZ) * zoom;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Real OSM road network
    for (const r of net.roads) {
      const isPrimary = r.hw === 'primary' || r.hw === 'trunk';
      const isSec = r.hw === 'secondary' || r.hw === 'tertiary';
      ctx.strokeStyle = r.br
        ? '#f2be6b'
        : isPrimary
          ? '#d8a64e'
          : isSec
            ? '#9aa8b0'
            : 'rgba(128,140,148,0.45)';
      ctx.lineWidth = isPrimary ? 3.2 : isSec ? 2.1 : 1.1;
      ctx.beginPath();
      r.n.forEach((ni, idx) => {
        const [nx, nz] = net.nodes[ni];
        const sx = cx + (nx - panX) * zoom;
        const sy = cy + (nz - panZ) * zoom;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Guwahati Railway Station tracks overlay (Paltan Bazaar)
    ctx.save();
    ctx.translate(cx + (STATION_POS[0] + 42 - panX) * zoom, cy + (STATION_POS[1] + 34 - panZ) * zoom);
    ctx.rotate(-0.08);
    ctx.strokeStyle = 'rgba(218, 92, 82, 0.8)';
    ctx.lineWidth = Math.max(1.5, 4 * zoom * 10);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(-140 * zoom, 0);
    ctx.lineTo(140 * zoom, 0);
    ctx.stroke();
    ctx.restore();

    // LGBI International Airport Runway 02/20 overlay (Borjhar, Azara)
    ctx.save();
    ctx.translate(cx + (AIRPORT_RUNWAY_CENTER[0] - panX) * zoom, cy + (AIRPORT_RUNWAY_CENTER[1] - panZ) * zoom);
    ctx.rotate(-AIRPORT_RUNWAY_ANGLE);
    ctx.fillStyle = '#536270';
    ctx.fillRect(-AIRPORT_RUNWAY_WIDTH * zoom * 0.5, -AIRPORT_RUNWAY_LENGTH * zoom * 0.5, Math.max(3, AIRPORT_RUNWAY_WIDTH * zoom), Math.max(12, AIRPORT_RUNWAY_LENGTH * zoom));
    ctx.restore();

    // Preview route line
    if (previewRoute && previewRoute.points.length >= 2) {
      ctx.strokeStyle = '#38d39f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      previewRoute.points.forEach(([px, pz], idx) => {
        const sx = cx + (px - panX) * zoom;
        const sy = cy + (pz - panZ) * zoom;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Landmarks with clean decluttered labels (selected landmark always wins priority)
    ctx.font = '600 11px "DM Sans", sans-serif';
    const drawnLabels: { x: number; y: number }[] = [];
    const orderedLandmarks = [...net.landmarks].sort((a, b) =>
      a.id === selectedLandmark.id ? -1 : b.id === selectedLandmark.id ? 1 : 0,
    );
    for (const lm of orderedLandmarks) {
      const sx = cx + (lm.x - panX) * zoom;
      const sy = cy + (lm.z - panZ) * zoom;
      const isSel = lm.id === selectedLandmark.id;
      const isMajorIcon =
        lm.id === 'kamakhya-temple' ||
        lm.id === 'guwahati-railway-station' ||
        lm.id === 'lgbi-airport' ||
        lm.id === 'saraighat-bridge' ||
        lm.id === 'fancy-bazaar-ghat' ||
        lm.id === 'north-guwahati';
      const iconColor =
        lm.id === 'kamakhya-temple'
          ? '#ff7a3c'
          : lm.id === 'guwahati-railway-station'
            ? '#e35b5b'
            : lm.id === 'lgbi-airport'
              ? '#4db8ff'
              : lm.id === 'saraighat-bridge'
                ? '#f2be6b'
                : lm.id === 'fancy-bazaar-ghat' || lm.id === 'umananda-island'
                  ? '#5fd4e8'
              : '#f3efe6';
      ctx.fillStyle = isSel ? '#e8a33d' : iconColor;
      ctx.beginPath();
      ctx.arc(sx, sy, isSel ? 7.5 : isMajorIcon ? 5.8 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0e1418';
      ctx.lineWidth = 2;
      ctx.stroke();

      const tooClose =
        !isSel &&
        zoom < 0.14 &&
        drawnLabels.some((pt) => Math.abs(pt.x - sx) < 72 && Math.abs(pt.y - sy) < 16);
      if (!tooClose) {
        ctx.fillStyle = isSel ? '#e8a33d' : 'rgba(243,239,230,0.88)';
        ctx.fillText(lm.name, sx + 9, sy + 4);
        drawnLabels.push({ x: sx, y: sy });
      }
    }

    // Player live marker
    const px = cx + (playerX - panX) * zoom;
    const py = cy + (playerZ - panZ) * zoom;
    ctx.fillStyle = '#3aa0ff';
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [net, panX, panZ, zoom, playerX, playerZ, selectedLandmark, previewRoute]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
    const sy = ((e.clientY - rect.top) / rect.height) * e.currentTarget.height;
    const wx = (sx - e.currentTarget.width / 2) / zoom + panX;
    const wz = (sy - e.currentTarget.height / 2) / zoom + panZ;
    let best = net.landmarks[0];
    let bestD = Infinity;
    for (const lm of net.landmarks) {
      const d = Math.hypot(lm.x - wx, lm.z - wz);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    if (bestD < 360) setSelectedId(best.id);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-black/80">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Interactive Guwahati Map"
        className="w-full max-w-6xl h-[88vh] hud-panel rounded-lg flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/12">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#f3efe6]">
              Guwahati City Map
            </h2>
            <p className="text-xs text-[#f3efe6]/60">
              Hills, Brahmaputra, Bharalu, Basistha, Deepor Beel, Saraighat Bridge & North Guwahati Ferry © OpenStreetMap (ODbL)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="p-2 text-[#f3efe6]/75 hover:text-[#f3efe6] hover:bg-white/10 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Search & Landmark Sidebar */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/12 flex flex-col min-h-0 max-h-[260px] lg:max-h-none">
            <div className="p-3 border-b border-white/10">
              <div className="relative">
                <Search className="w-4 h-4 text-[#f3efe6]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Saraighat, North Guwahati, Kamakhya, Station, Airport..."
                  aria-label="Search Guwahati locations"
                  className="w-full pl-9 pr-3 py-2 bg-black/35 border border-white/15 rounded-md text-sm text-[#f3efe6] placeholder:text-[#f3efe6]/40 focus:outline-none focus:border-[#e8a33d]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredLandmarks.map((lm) => {
                const isSel = lm.id === selectedLandmark.id;
                return (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(lm.id);
                      setPanX(lm.x);
                      setPanZ(lm.z);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-md transition-colors cursor-pointer ${
                      isSel ? 'bg-white/12 border border-[#e8a33d]' : 'hover:bg-white/6 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#f3efe6]">{lm.name}</span>
                      <span className="text-[11px] text-[#f3efe6]/55">{lm.area}</span>
                    </div>
                    <div className="text-[11px] text-[#f3efe6]/58 mt-0.5 truncate">{lm.desc}</div>
                  </button>
                );
              })}
              {filteredLandmarks.length === 0 && (
                <div className="text-xs text-[#f3efe6]/55 px-3 py-4">
                  No Guwahati landmark matches "{query}".
                </div>
              )}
            </div>

            {/* Selected Landmark Actions */}
            <div className="p-3.5 border-t border-white/12 bg-black/25 space-y-2.5">
              <div>
                <div className="text-sm font-semibold text-[#e8a33d]">{selectedLandmark.name}</div>
                <div className="text-xs text-[#f3efe6]/68 mt-0.5">
                  {previewRoute
                    ? `Real road route: ${(previewRoute.distanceMeters / 1000).toFixed(2)} km${
                        previewRoute.roadNames.length ? ` via ${previewRoute.roadNames.slice(0, 2).join(', ')}` : ''
                      }`
                    : 'Route unavailable'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate(selectedLandmark.id);
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#e8a33d] hover:bg-[#f0b354] text-[#0e1215] text-xs font-semibold rounded-md cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Set GPS Route</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFastTravel(selectedLandmark.id);
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/18 border border-white/20 text-[#f3efe6] text-xs font-medium rounded-md cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Drive Here</span>
                </button>
              </div>
              {activeRoute && (
                <button
                  type="button"
                  onClick={onClearRoute}
                  className="w-full py-1.5 text-xs text-[#f3efe6]/65 hover:text-[#f3efe6] cursor-pointer"
                >
                  Clear active GPS route
                </button>
              )}
            </div>
          </div>

          {/* Interactive Vector OSM Map Canvas */}
          <div className="lg:col-span-8 relative bg-[#0e1418] min-h-[280px]">
            <canvas
              ref={canvasRef}
              width={920}
              height={680}
              onClick={handleCanvasClick}
              onPointerDown={(e) => {
                draggingRef.current = { active: true, lx: e.clientX, ly: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current.active) return;
                const dx = e.clientX - draggingRef.current.lx;
                const dy = e.clientY - draggingRef.current.ly;
                draggingRef.current.lx = e.clientX;
                draggingRef.current.ly = e.clientY;
                setPanX((p) => p - dx / zoom);
                setPanZ((p) => p - dy / zoom);
              }}
              onPointerUp={() => {
                draggingRef.current.active = false;
              }}
              onPointerLeave={() => {
                draggingRef.current.active = false;
              }}
              onWheel={(e) => {
                const factor = e.deltaY < 0 ? 1.16 : 0.86;
                setZoom((z) => Math.max(0.08, Math.min(0.65, z * factor)));
              }}
              className="w-full h-full object-contain cursor-grab active:cursor-grabbing block"
            />
            <div className="absolute bottom-3 left-3 flex items-center gap-3 text-[11px] text-[#f3efe6]/75 bg-black/70 px-3 py-1.5 rounded-md border border-white/10">
              <span>Blue: You</span>
              <span>·</span>
              <span>Amber: Primary / Flyovers</span>
              <span>·</span>
              <span>Green: A* Route</span>
            </div>
            <div className="absolute top-3 right-3 flex flex-col gap-1">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(0.65, z * 1.25))}
                className="w-8 h-8 hud-panel rounded text-sm font-semibold cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.08, z * 0.8))}
                className="w-8 h-8 hud-panel rounded text-sm font-semibold cursor-pointer"
              >
                −
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
