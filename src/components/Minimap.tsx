import React, { useEffect, useRef } from 'react';
import type { RouteResult } from '../game/types';
import { getRoadNetwork } from '../world/roadNetwork';

interface MinimapProps {
  x: number;
  z: number;
  headingDeg: number;
  traffic: { x: number; z: number; kind: string }[];
  routePoints: [number, number][] | null;
  activeRoute: RouteResult | null;
  onClickMap: () => void;
}

export const Minimap: React.FC<MinimapProps> = ({
  x,
  z,
  headingDeg,
  traffic,
  routePoints,
  onClickMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const net = getRoadNetwork();
    const size = 152;
    const half = size / 2;
    const scale = 0.24; // ~316m radius visible

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0e1518';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.clip();

    // Subtle map grid rings
    ctx.strokeStyle = 'rgba(243,239,230,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, 38, 0, Math.PI * 2);
    ctx.arc(half, half, 66, 0, Math.PI * 2);
    ctx.stroke();

    // Draw real OSM roads around player
    for (const r of net.roads) {
      const isMain = r.hw === 'primary' || r.hw === 'trunk';
      const isSec = r.hw === 'secondary' || r.hw === 'tertiary';
      ctx.strokeStyle = isMain ? 'rgba(232,202,130,0.85)' : isSec ? 'rgba(215,212,204,0.58)' : 'rgba(145,155,160,0.3)';
      ctx.lineWidth = isMain ? 3.2 : isSec ? 2.1 : 1.1;
      ctx.beginPath();
      let started = false;
      for (const ni of r.n) {
        const [nx, nz] = net.nodes[ni];
        const mx = half + (nx - x) * scale;
        const my = half + (nz - z) * scale;
        if (!started) {
          ctx.moveTo(mx, my);
          started = true;
        } else {
          ctx.lineTo(mx, my);
        }
      }
      ctx.stroke();
    }

    // Active GPS route polyline
    if (routePoints && routePoints.length >= 2) {
      ctx.strokeStyle = '#e8a33d';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      routePoints.forEach(([px, pz], idx) => {
        const mx = half + (px - x) * scale;
        const my = half + (pz - z) * scale;
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // Nearby landmarks
    ctx.font = '600 9px "DM Sans", sans-serif';
    ctx.fillStyle = 'rgba(243,239,230,0.75)';
    for (const lm of net.landmarks) {
      const mx = half + (lm.x - x) * scale;
      const my = half + (lm.z - z) * scale;
      if (mx < -10 || mx > size + 10 || my < -10 || my > size + 10) continue;
      ctx.fillStyle = '#e8a33d';
      ctx.beginPath();
      ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nearby traffic dots
    ctx.fillStyle = '#89b4d4';
    for (const t of traffic) {
      const mx = half + (t.x - x) * scale;
      const my = half + (t.z - z) * scale;
      if (mx < 0 || mx > size || my < 0 || my > size) continue;
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // Player chevron arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#e8a33d';
    ctx.strokeStyle = '#0e1215';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [x, z, headingDeg, traffic, routePoints]);

  return (
    <button
      type="button"
      onClick={onClickMap}
      aria-label="Open full Guwahati map"
      className="relative w-[132px] h-[132px] sm:w-[152px] sm:h-[152px] rounded-lg overflow-hidden border border-white/22 shadow-xl cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#e8a33d]"
    >
      <canvas ref={canvasRef} width={152} height={152} className="w-full h-full block" />
      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[10px] font-mono-num text-[#f3efe6]/80 bg-black/55 px-1 rounded">
        N
      </span>
      <span className="absolute bottom-1 right-1.5 text-[10px] text-[#f3efe6]/70 bg-black/55 px-1 rounded">
        M
      </span>
    </button>
  );
};
