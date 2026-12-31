import * as THREE from 'three';

export interface SkySystem {
  mesh: THREE.Mesh;
  update: (
    timeSec: number,
    playerX: number,
    playerZ: number,
    zenithHex: number,
    horizonHex: number,
    sunDir: THREE.Vector3,
    sunColorHex: number,
    cloudCover: number,
    cloudDarkness: number,
  ) => void;
  dispose: () => void;
}

export function createSkyDome(): SkySystem {
  const geo = new THREE.SphereGeometry(3200, 32, 20);
  const uniforms = {
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(0x4b7ea8) },
    uHorizonColor: { value: new THREE.Color(0xc8dce8) },
    uSunColor: { value: new THREE.Color(0xfff0cc) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.4).normalize() },
    uCloudCover: { value: 0.35 },
    uCloudDarkness: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Smooth Rayleigh-inspired zenith -> horizon atmospheric gradient
        float grad = pow(h, 0.52);
        vec3 col = mix(uHorizonColor, uZenithColor, grad);

        // Warm Mie scatter halo around sun + crisp solar disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 12.0) * 0.24 * (1.0 - uCloudDarkness * 0.7);
        col += uSunColor * pow(sunDot, 260.0) * 1.15 * (1.0 - uCloudDarkness * 0.85);

        // Procedural drifting tropical clouds on upper hemisphere
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(uv);
          float cloudMask = smoothstep(0.62 - uCloudCover * 0.34, 0.88 - uCloudCover * 0.22, c);
          float horizonFade = smoothstep(0.02, 0.22, dir.y);
          vec3 cloudBright = mix(vec3(0.96, 0.96, 0.94), uSunColor * 1.08, 0.22);
          vec3 cloudDark = mix(vec3(0.42, 0.47, 0.53), uHorizonColor * 0.52, 0.35);
          vec3 cloudCol = mix(cloudBright, cloudDark, uCloudDarkness * 0.78 + (1.0 - h) * 0.18);
          col = mix(col, cloudCol, cloudMask * horizonFade * 0.78);
        }

        // Below horizon smoothly matches fog color
        if (dir.y < 0.0) {
          col = uHorizonColor * 0.96;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    update: (timeSec, playerX, playerZ, zenithHex, horizonHex, sunDir, sunColorHex, cloudCover, cloudDarkness) => {
      mesh.position.set(playerX, 0, playerZ);
      uniforms.uTime.value = timeSec;
      uniforms.uZenithColor.value.setHex(zenithHex);
      uniforms.uHorizonColor.value.setHex(horizonHex);
      uniforms.uSunColor.value.setHex(sunColorHex);
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uCloudCover.value = cloudCover;
      uniforms.uCloudDarkness.value = cloudDarkness;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
