import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { VehicleSpec } from '../game/types';
import { createPbrTextures, type PbrTextureSet } from '../world/pbrTextures';
import { buildPlayableVehicleRig, disposeVehicleRig, type VehicleRig } from '../world/vehicleModels';

export type PreviewAngle = 'orbit' | 'front' | 'side' | 'rear';

interface VehiclePreviewProps {
  spec: VehicleSpec;
  paintHex: string;
}

const ANGLE_BUTTONS: { id: PreviewAngle; label: string }[] = [
  { id: 'orbit', label: '360°' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
];

export const VehiclePreview: React.FC<VehiclePreviewProps> = ({ spec, paintHex }) => {
  const [angle, setAngle] = useState<PreviewAngle>('orbit');
  const angleRef = useRef<PreviewAngle>('orbit');
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigGroupRef = useRef<THREE.Group | null>(null);
  const activeRigRef = useRef<VehicleRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const pbrRef = useRef<PbrTextureSet | null>(null);
  const rotYRef = useRef<number>(-0.62);

  useEffect(() => {
    angleRef.current = angle;
    const holder = rigGroupRef.current;
    if (!holder) return;
    // Remember: vehicle model faces -Z, so rotate holder around Y to align face with camera at +Z
    if (angle === 'front') {
      rotYRef.current = Math.PI;
      holder.rotation.y = Math.PI;
    } else if (angle === 'rear') {
      rotYRef.current = 0;
      holder.rotation.y = 0;
    } else if (angle === 'side') {
      rotYRef.current = Math.PI / 2;
      holder.rotation.y = Math.PI / 2;
    }
  }, [angle]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const isSw = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const p = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const g = String(gl.getParameter(p));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(g);
      } catch {
        return true;
      }
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x13191e);
    sceneRef.current = scene;

    const w = el.clientWidth || 480;
    const h = el.clientHeight || 320;
    const camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 100);
    camera.position.set(0, 2.05, 5.6);
    camera.lookAt(0, 0.72, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: !isSw, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    pbrRef.current = createPbrTextures(renderer.capabilities.getMaxAnisotropy());

    scene.add(new THREE.HemisphereLight(0xe4effa, 0x2b3136, 1.0));
    const key = new THREE.DirectionalLight(0xfff4de, 2.5);
    key.position.set(5, 7, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9ac8f0, 1.15);
    rim.position.set(-5, 3.5, -4);
    scene.add(rim);

    // Showroom turntable platform (sized to hold up to a 12m intercity coach)
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(6.5, 6.7, 0.14, 56),
      new THREE.MeshStandardMaterial({ color: 0x1e262d, roughness: 0.42, metalness: 0.35 }),
    );
    pad.position.y = -0.07;
    scene.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6.22, 6.32, 64),
      new THREE.MeshBasicMaterial({ color: 0xe8a33d, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);

    const rigHolder = new THREE.Group();
    scene.add(rigHolder);
    rigGroupRef.current = rigHolder;

    let frameId = 0;
    let alive = true;
    let last = performance.now();

    const animate = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (angleRef.current === 'orbit') {
        rotYRef.current += dt * 0.45;
      }
      rigHolder.rotation.y = rotYRef.current;
      renderer.render(scene, camera);
      if (isSw) {
        frameId = window.setTimeout(animate, 180);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };
    animate();

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 480;
      const nh = el.clientHeight || 320;
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      if (activeRigRef.current) {
        disposeVehicleRig(activeRigRef.current);
        activeRigRef.current = null;
      }
      if (pbrRef.current) {
        pbrRef.current.dispose();
        pbrRef.current = null;
      }
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const holder = rigGroupRef.current;
    const camera = cameraRef.current;
    if (!holder || !camera) return;
    if (activeRigRef.current) {
      holder.remove(activeRigRef.current.root);
      disposeVehicleRig(activeRigRef.current);
      activeRigRef.current = null;
    }
    while (holder.children.length > 0) {
      holder.remove(holder.children[0]);
    }
    const rig = buildPlayableVehicleRig(spec, paintHex, pbrRef.current?.contactShadow ?? null, false, pbrRef.current);
    activeRigRef.current = rig;
    holder.add(rig.root);

    // Dynamic dimension-aware camera framing for everything from 1.77m scooters to 11.4m coaches
    const span = Math.max(spec.length, spec.width * 1.6, spec.height * 1.8);
    const dist =
      angle === 'side'
        ? Math.max(3.1, spec.length * 1.32)
        : angle === 'front' || angle === 'rear'
          ? Math.max(2.9, Math.max(spec.width * 2.1, spec.height * 2.05))
          : Math.max(3.5, span * 1.18);
    const lookY = spec.category === 'motorcycle' ? spec.height * 0.60 : spec.height * 0.48;
    const yCam =
      angle === 'side'
        ? lookY + 0.18
        : angle === 'front' || angle === 'rear'
          ? lookY + 0.25
          : lookY + dist * 0.22;

    camera.position.set(0, yCam, dist);
    camera.lookAt(0, lookY, 0);
  }, [spec, paintHex, angle]);

  return (
    <div className="relative">
      <div
        ref={mountRef}
        className="w-full h-[215px] sm:h-[248px] rounded-md overflow-hidden border border-white/12 bg-[#13191e]"
        aria-label={`3D preview of ${spec.name}`}
      />
      <div
        className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1 p-1 rounded-md bg-black/70 border border-white/15"
        role="group"
        aria-label="Vehicle camera angles"
      >
        {ANGLE_BUTTONS.map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => setAngle(btn.id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
              angle === btn.id
                ? 'bg-[#e8a33d] text-[#0e1215]'
                : 'text-[#f3efe6]/80 hover:text-[#f3efe6] hover:bg-white/10'
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
};
