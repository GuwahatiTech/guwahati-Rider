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
    nightFactor?: number,
  ) => void;
  dispose: () => void;
}

export function createSkyDome(): SkySystem {
  const geo = new THREE.SphereGeometry(2400, 32, 20);
  const uniforms = {
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(0x4b7ea8) },
    uHorizonColor: { value: new THREE.Color(0xc8dce8) },
    uSunColor: { value: new THREE.Color(0xfff0cc) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.4).normalize() },
    uCloudCover: { value: 0.35 },
    uCloudDarkness: { value: 0.0 },
    uNightFactor: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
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
      uniform float uNightFactor;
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

        // Subtle warm golden-hour atmospheric belt along lower horizon
        float horizonGlow = exp(-h * 6.5) * (1.0 - uCloudDarkness * 0.65);
        col += uSunColor * horizonGlow * (0.14 * (1.0 - uNightFactor * 0.8));

        // Warm Mie scatter halo around sun/moon + crisp solar/lunar disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 10.0) * mix(0.28, 0.14, uNightFactor) * (1.0 - uCloudDarkness * 0.72);
        float discSharpness = mix(260.0, 520.0, uNightFactor);
        col += uSunColor * pow(sunDot, discSharpness) * mix(1.25, 0.95, uNightFactor) * (1.0 - uCloudDarkness * 0.85);

        // Crisp subtle night starfield fading out near horizon & under clouds
        if (uNightFactor > 0.05 && dir.y > 0.08) {
          vec2 starUv = floor(dir.xz / (dir.y + 0.35) * 140.0);
          float s = hash(starUv);
          if (s > 0.9965) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 1.8 + s * 200.0);
            float vis = smoothstep(0.08, 0.32, dir.y) * (1.0 - uCloudDarkness * 0.85) * uNightFactor;
            col += vec3(0.86, 0.92, 1.0) * twinkle * vis * 0.9;
          }
        }

        // Procedural drifting tropical clouds on upper hemisphere (multi-layer depth)
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(uv);
          float detail = fbm(uv * 2.1 - vec2(uTime * 0.004, 0.0));
          float density = c * 0.72 + detail * 0.28;
          float cloudMask = smoothstep(0.60 - uCloudCover * 0.34, 0.86 - uCloudCover * 0.22, density);
          float horizonFade = smoothstep(0.02, 0.22, dir.y);
          vec3 cloudBright = mix(vec3(0.96, 0.96, 0.94), uSunColor * 1.08, 0.24);
          vec3 cloudDark = mix(vec3(0.36, 0.41, 0.48), uHorizonColor * 0.48, 0.35);
          if (uNightFactor > 0.5) {
            cloudBright = vec3(0.18, 0.22, 0.30);
            cloudDark = vec3(0.06, 0.09, 0.14);
          }
          float selfShade = smoothstep(0.32, 0.78, detail);
          vec3 cloudCol = mix(cloudBright, cloudDark, uCloudDarkness * 0.72 + (1.0 - selfShade) * 0.22 + (1.0 - h) * 0.14);
          col = mix(col, cloudCol, cloudMask * horizonFade * 0.82);
        }

        // Below horizon smoothly matches fog color
        if (dir.y < 0.0) {
          col = uHorizonColor * 0.94;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  return {
    mesh,
    update: (timeSec, playerX, playerZ, zenithHex, horizonHex, sunDir, sunColorHex, cloudCover, cloudDarkness, nightFactor = 0) => {
      mesh.position.set(playerX, 0, playerZ);
      uniforms.uTime.value = timeSec;
      uniforms.uZenithColor.value.setHex(zenithHex);
      uniforms.uHorizonColor.value.setHex(horizonHex);
      uniforms.uSunColor.value.setHex(sunColorHex);
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uCloudCover.value = cloudCover;
      uniforms.uCloudDarkness.value = cloudDarkness;
      uniforms.uNightFactor.value = nightFactor;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
