import * as THREE from 'three';

/**
 * Shared atmospheric scattering & height-fog uniform registry.
 * Replaces Three.js uniform FogExp2 with cinematic aerial perspective:
 * - Exponential height-based valley/bay mist (denser low, clearer on peaks)
 * - Directional Mie sun in-scattering (warm golden-peach haze toward sun,
 *   cool periwinkle-lavender aerial haze away from sun)
 * Inspired by Forza Horizon 6's coastal golden-hour atmosphere.
 */
export const ATMOSPHERE_UNIFORMS = {
  uAtmoFogColor: { value: new THREE.Color(0x9ca4c0) },
  uAtmoSunFogColor: { value: new THREE.Color(0xffc994) },
  uAtmoSunDir: { value: new THREE.Vector3(-0.72, 0.22, -0.66).normalize() },
  uAtmoDensity: { value: 0.00145 },
  uAtmoHeightFalloff: { value: 0.018 },
  uAtmoBaseY: { value: 0.0 },
  uAtmoSunScatter: { value: 0.68 },
  uAtmoMistDensity: { value: 0.00055 },
  uAtmoMistHeight: { value: 26.0 },
  uAtmoQuality: { value: 1.0 },
  uAtmoTime: { value: 0.0 },
};

const _patchedMaterials = new WeakSet();

const ATMO_FOG_GLSL_COMMON = `
uniform vec3 uAtmoFogColor;
uniform vec3 uAtmoSunFogColor;
uniform vec3 uAtmoSunDir;
uniform float uAtmoDensity;
uniform float uAtmoHeightFalloff;
uniform float uAtmoBaseY;
uniform float uAtmoSunScatter;
uniform float uAtmoMistDensity;
uniform float uAtmoMistHeight;
uniform float uAtmoQuality;
varying vec3 vAtmoWorldPos;
`;

const ATMO_FOG_GLSL_FRAG = `
#ifdef USE_FOG
  vec3 atmoToFrag = vAtmoWorldPos - cameraPosition;
  float atmoDist = length(atmoToFrag);
  vec3 atmoDir = atmoToFrag / max(atmoDist, 0.0001);

  float atmoFactor;
  if (uAtmoQuality < 0.2) {
    // Lightweight LOW-tier fallback distance fog for entry-level Android
    float dLow = atmoDist * uAtmoDensity * 0.9;
    atmoFactor = clamp(1.0 - exp(-dLow * dLow), 0.0, 0.92);
  } else {
    // Height-based aerial perspective optical depth (clearer on high alpine peaks)
    float avgH = max(0.0, (cameraPosition.y + vAtmoWorldPos.y) * 0.5 - uAtmoBaseY);
    float heightWeight = exp(-avgH * uAtmoHeightFalloff);
    float dEff = atmoDist * uAtmoDensity * (0.40 + 0.80 * heightWeight);
    atmoFactor = 1.0 - exp(-dEff * dEff * 0.92 - dEff * 0.52);

    // Pooling valley/coastal mist ribbon nestled below uAtmoMistHeight so mountain ridges separate!
    float mistLayer = exp(-max(0.0, vAtmoWorldPos.y - uAtmoBaseY) / max(8.0, uAtmoMistHeight));
    float mistDepth = (1.0 - exp(-atmoDist * uAtmoMistDensity * (0.35 + 1.65 * mistLayer)));
    atmoFactor = clamp(max(atmoFactor, mistDepth * 0.76 * uAtmoQuality), 0.0, 0.94);
  }

  // Directional Mie sun in-scattering into the horizon mist
  float sunAlign = clamp(dot(atmoDir, normalize(uAtmoSunDir)), 0.0, 1.0);
  float scatterAmt = pow(sunAlign, 3.0) * uAtmoSunScatter;
  vec3 scatterCol = mix(uAtmoFogColor, uAtmoSunFogColor, scatterAmt);

  gl_FragColor.rgb = mix(gl_FragColor.rgb, scatterCol, atmoFactor);
#endif
`;

/**
 * Safely patches a MeshStandardMaterial / MeshPhysicalMaterial to use
 * height-based directional aerial perspective fog while preserving any
 * existing onBeforeCompile hook (macro variation, foliage wind/SSS, etc.).
 */
export function applyAtmosphericFog(material, cacheTag = '') {
  if (!material || _patchedMaterials.has(material)) return material;
  _patchedMaterials.add(material);

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(material, shader, renderer);
    }
    Object.assign(shader.uniforms, ATMOSPHERE_UNIFORMS);

    if (!shader.vertexShader.includes('vAtmoWorldPos')) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vAtmoWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 atmoWp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             atmoWp = instanceMatrix * atmoWp;
           #endif
           vAtmoWorldPos = (modelMatrix * atmoWp).xyz;`
        );
    }

    if (!shader.fragmentShader.includes('uAtmoFogColor')) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${ATMO_FOG_GLSL_COMMON}`
        )
        .replace('#include <fog_fragment>', ATMO_FOG_GLSL_FRAG);
    }
  };

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : material.type;
    return `${base}_atmo_v1_${cacheTag}`;
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Traverses a scene or group and upgrades all standard/physical fogged materials
 * to height-based directional aerial fog automatically.
 */
export function applyAtmosphericFogToScene(root) {
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      if ((mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) && mat.fog !== false) {
        applyAtmosphericFog(mat);
      }
    }
  });
}

/**
 * Procedural Forza Horizon 6 Golden-Hour Sky Dome ShaderMaterial
 * with layered wispy cirrus & sunlit cumulus clouds, Rayleigh/Mie horizon glow,
 * glowing solar disc + corona, and night moonlight.
 */
export function createSkyShaderMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3a548c) },
      midColor: { value: new THREE.Color(0x9b8bb2) },
      bottomColor: { value: new THREE.Color(0xf4c4a2) },
      sunGlowColor: { value: new THREE.Color(0xffe0aa) },
      sunDir: { value: new THREE.Vector3(-0.72, 0.20, -0.66).normalize() },
      cloudColorLit: { value: new THREE.Color(0xffd7b0) },
      cloudColorDark: { value: new THREE.Color(0x736c8c) },
      cloudCover: { value: 0.42 },
      cloudTime: { value: 0.0 },
      nightAmount: { value: 0.0 },
      sunsetPink: { value: 0.45 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      uniform vec3 sunGlowColor;
      uniform vec3 sunDir;
      uniform vec3 cloudColorLit;
      uniform vec3 cloudColorDark;
      uniform float cloudCover;
      uniform float cloudTime;
      uniform float nightAmount;
      uniform float sunsetPink;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.50;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          sum += vnoise(p) * amp;
          p = rot * p * 2.04 + vec2(11.3, 4.7);
          amp *= 0.49;
        }
        return sum;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sDir = normalize(sunDir);
        float h = clamp(dir.y, -0.25, 1.0);
        float hPos = max(0.0, h);

        // Smooth Rayleigh twilight sky gradient
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.20, 0.78, h));

        // Subtle warm sunset / Sakura-pink horizon belt wrapping gracefully around bay & mountains
        float horizonBand = exp(-abs(h - 0.015) * 8.5);
        vec3 duskTint = mix(bottomColor * 1.05, vec3(0.98, 0.68, 0.66), sunsetPink * 0.48);
        col = mix(col, duskTint + vec3(0.03, 0.015, 0.01), horizonBand * 0.44 * (1.0 - nightAmount * 0.72));

        // Below-horizon mirror bounce (used by PMREM & water)
        if (dir.y < 0.0) {
          col = mix(bottomColor * 0.72, topColor * 0.28, smoothstep(0.0, -0.45, dir.y));
        }

        // Directional Mie solar scattering halo + soft wide sunset glow
        float sunDot = clamp(dot(dir, sDir), 0.0, 1.0);
        float wideGlow = pow(sunDot, 3.6) * 0.48;
        float medGlow = pow(sunDot, 18.0) * 0.64;
        float tightGlow = pow(sunDot, 180.0) * 1.32;
        float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 2.8 * (1.0 - nightAmount * 0.92);
        float dayVisibility = smoothstep(-0.08, 0.06, sDir.y) * (1.0 - cloudCover * 0.55);

        col += sunGlowColor * (wideGlow + medGlow + tightGlow) * (1.0 - nightAmount * 0.78) * (1.0 - cloudCover * 0.42);
        col += vec3(1.0, 0.96, 0.88) * sunDisc * dayVisibility;

        // Subtle crisp Moon disc at night
        if (nightAmount > 0.05) {
          vec3 moonDir = normalize(vec3(-sDir.x, max(0.22, abs(sDir.y)), -sDir.z));
          float moonDot = clamp(dot(dir, moonDir), 0.0, 1.0);
          float moonHalo = pow(moonDot, 22.0) * 0.24 * nightAmount;
          float moonDisc = smoothstep(0.9990, 0.9995, moonDot) * 1.55 * nightAmount;
          col += vec3(0.75, 0.84, 1.0) * (moonHalo + moonDisc) * (1.0 - cloudCover * 0.7);
        }

        // Volumetric-style multi-layer clouds with directional self-shadowing & silver-lining scatter!
        if (hPos > 0.015) {
          vec2 skyUV = dir.xz / (hPos + 0.14);
          vec2 sunStepXZ = normalize(sDir.xz + vec2(0.0001, 0.0001)) * 0.085;

          // Layer 1: High-altitude wispy diagonal cirrus streaks
          vec2 cirrusUV = skyUV * vec2(0.50, 1.32) + vec2(cloudTime * 0.007, -cloudTime * 0.0035);
          float cirrusNoise = fbm(cirrusUV * 1.45);
          float cirrusStreak = fbm(cirrusUV * vec2(3.4, 0.82) + vec2(cirrusNoise * 0.75, 0.0));
          float cirrusMask = smoothstep(0.55 - cloudCover * 0.18, 0.87, cirrusStreak);
          float horizonFade = smoothstep(0.015, 0.15, hPos) * (1.0 - smoothstep(0.80, 1.0, hPos) * 0.22);

          vec3 cirrusLit = mix(cloudColorLit * 1.15, vec3(1.0, 0.78, 0.74), sunsetPink * 0.40);
          vec3 cirrusCol = mix(cloudColorDark, cirrusLit, 0.54 + 0.46 * pow(sunDot, 2.0));
          col = mix(col, cirrusCol, cirrusMask * 0.56 * horizonFade);

          // Layer 2: Billowing lower cumulus banks with Beer-Powder self-shadow & silver-lining rim!
          vec2 cumUV = skyUV * 0.82 + vec2(-cloudTime * 0.0045, cloudTime * 0.0028);
          float cShape = fbm(cumUV + vec2(2.7, 9.1));
          float cDetail = fbm(cumUV * 2.35 + vec2(cloudTime * 0.0035, -cloudTime * 0.0018));
          float cDensityRaw = cShape * 0.70 + cDetail * 0.34;
          float cumThresh = mix(0.66, 0.27, clamp(cloudCover, 0.0, 1.0));
          float cumDensity = smoothstep(cumThresh, cumThresh + 0.24, cDensityRaw);

          // Shifted density sample toward sun for authentic sunlit ridges & indigo undersides
          float cTowardSun = fbm(cumUV + sunStepXZ + vec2(2.7, 9.1)) * 0.72 + cDetail * 0.28;
          float selfShadow = clamp(1.0 - smoothstep(0.0, 0.22, cTowardSun - cDensityRaw + 0.05), 0.18, 1.0);
          float beerPowder = (1.0 - exp(-cumDensity * 2.2)) * mix(0.55, 1.0, selfShadow);

          // Henyey-Greenstein style forward silver-lining glow on thin edges near sun
          float silverLining = pow(sunDot, 5.5) * (1.0 - cumDensity * 0.62) * 1.25;
          vec3 cumTop = mix(cloudColorLit * 1.12, vec3(1.0, 0.86, 0.72), sunsetPink * 0.42);
          vec3 cumShade = mix(cloudColorDark * 0.88, cumTop, clamp(selfShadow * 0.78 + cDetail * 0.28, 0.0, 1.0));
          cumShade += sunGlowColor * silverLining * (1.0 - nightAmount * 0.85);

          float cumAlpha = clamp(cumDensity * mix(0.52, 0.94, clamp(cloudCover, 0.0, 1.0)) * (0.72 + 0.28 * beerPowder), 0.0, 0.96);
          cumAlpha *= smoothstep(0.02, 0.13, hPos);
          col = mix(col, cumShade, cumAlpha);
        }

        // Smooth bottom veil matching horizon fog
        float lowVeil = smoothstep(0.04, -0.02, dir.y);
        col = mix(col, bottomColor * (1.0 - nightAmount * 0.18), lowVeil * 0.35);

        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
      }
    `,
  });
}
