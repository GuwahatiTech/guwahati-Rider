import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { VehicleSpec } from '../game/types';
import { createPbrTextures, type PbrTextureSet } from '../world/pbrTextures';
import { buildPlayableVehicleRig, disposeVehicleRig, type VehicleRig } from '../world/vehicleModels';

interface VehiclePreviewProps {
  spec: VehicleSpec;
  paintHex: string;
}

export const VehiclePreview: React.FC<VehiclePreviewProps> = ({ spec, paintHex }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigGroupRef = useRef<THREE.Group | null>(null);
  const activeRigRef = useRef<VehicleRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const pbrRef = useRef<PbrTextureSet | null>(null);
  const rotYRef = useRef<number>(-0.62);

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

    // Showroom turntable platform (sized to hold up to a 10.6m intercity AC coach)
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(6.0, 6.2, 0.14, 56),
      new THREE.MeshStandardMaterial({ color: 0x1e262d, roughness: 0.42, metalness: 0.35 }),
    );
    pad.position.y = -0.07;
    scene.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(5.72, 5.82, 64),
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
      rotYRef.current += dt * 0.45;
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
    const dist =
      spec.category === 'motorcycle'
        ? 3.9
        : spec.category === 'auto'
          ? 4.6
          : spec.bodyStyle === 'intercity_coach'
            ? 12.6
            : spec.category === 'bus'
              ? 11.4
              : spec.bodyStyle === 'heavy_truck'
                ? 10.6
                : spec.category === 'truck'
                  ? 7.8
                  : spec.bodyStyle === 'large_suv' || spec.bodyStyle === 'offroad_4x4'
                    ? 6.3
                    : 5.5;
    const yCam =
      spec.category === 'motorcycle'
        ? 1.5
        : spec.category === 'auto'
          ? 1.95
          : spec.bodyStyle === 'intercity_coach'
            ? 3.85
            : spec.category === 'bus'
              ? 3.45
              : spec.bodyStyle === 'heavy_truck'
                ? 3.55
                : spec.category === 'truck'
                  ? 2.55
                  : spec.bodyStyle === 'large_suv' || spec.bodyStyle === 'offroad_4x4'
                    ? 2.35
                    : 2.08;
    const lookY =
      spec.category === 'motorcycle'
        ? 0.65
        : spec.category === 'auto'
          ? 0.85
          : spec.bodyStyle === 'intercity_coach'
            ? 1.65
            : spec.category === 'bus'
              ? 1.45
              : spec.bodyStyle === 'heavy_truck'
                ? 1.5
                : spec.category === 'truck'
                  ? 1.05
                  : spec.bodyStyle === 'large_suv' || spec.bodyStyle === 'offroad_4x4'
                    ? 0.94
                    : 0.78;
    camera.position.set(0, yCam, dist);
    camera.lookAt(0, lookY, 0);
  }, [spec, paintHex]);

  return (
    <div
      ref={mountRef}
      className="w-full h-[260px] sm:h-[320px] rounded-md overflow-hidden border border-white/12 bg-[#13191e]"
      aria-label={`3D preview of ${spec.name}`}
    />
  );
};
