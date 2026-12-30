import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { VehicleSpec } from '../game/types';
import { buildPlayableVehicleRig } from '../world/vehicleModels';

interface VehiclePreviewProps {
  spec: VehicleSpec;
  paintHex: string;
}

export const VehiclePreview: React.FC<VehiclePreviewProps> = ({ spec, paintHex }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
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

    scene.add(new THREE.HemisphereLight(0xd9e8f5, 0x303638, 0.9));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(5, 7, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9ac3eb, 0.9);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    // Showroom turntable platform
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.0, 3.15, 0.12, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e262d, roughness: 0.42, metalness: 0.35 }),
    );
    pad.position.y = -0.06;
    scene.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.82, 2.88, 48),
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
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const holder = rigGroupRef.current;
    const camera = cameraRef.current;
    if (!holder || !camera) return;
    while (holder.children.length > 0) {
      holder.remove(holder.children[0]);
    }
    const rig = buildPlayableVehicleRig(spec, paintHex, null, false);
    holder.add(rig.root);
    const dist = spec.category === 'motorcycle' ? 4.0 : 5.6;
    const yCam = spec.category === 'motorcycle' ? 1.55 : 2.15;
    camera.position.set(0, yCam, dist);
    camera.lookAt(0, spec.category === 'motorcycle' ? 0.65 : 0.78, 0);
  }, [spec, paintHex]);

  return (
    <div
      ref={mountRef}
      className="w-full h-[260px] sm:h-[320px] rounded-md overflow-hidden border border-white/12 bg-[#13191e]"
      aria-label={`3D preview of ${spec.name}`}
    />
  );
};
