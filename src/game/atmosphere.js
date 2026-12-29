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
varying vec3 vAtmoWorldPos;
`;

const ATMO_FOG_GLSL_FRAG = `
#ifdef USE_FOG
  vec3 atmoToFrag = vAtmoWorldPos - cameraPosition;
  float atmoDist = length(atmoToFrag);
  vec3 atmoDir = atmoToFrag / max(atmoDist, 0.0001);

  // Height-based optical depth (stronger in coastal bay & valley floor, clearer on ridges)
  float avgH = max(0.0, (cameraPosition.y + vAtmoWorldPos.y) * 0.5 - uAtmoBaseY);
  float heightWeight = exp(-avgH * uAtmoHeightFalloff);
  float dEff = atmoDist * uAtmoDensity * (0.42 + 0.78 * heightWeight);
  float atmoFactor = 1.0 - exp(-dEff * dEff * 0.95 - dEff * 0.55);
  atmoFactor = clamp(atmoFactor, 0.0, 0.94);

  // Directional Mie sun in-scattering into the horizon mist
  float sunAlign = clamp(dot(atmoDir, normalize(uAtmoSunDir)), 0.0, 1.0);
  float scatterAmt = pow(sunAlign, 3.2) * uAtmoSunScatter;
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
        float amp = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          sum += vnoise(p) * amp;
          p = rot * p * 2.06 + vec2(11.3, 4.7);
          amp *= 0.48;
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

        // Subtle warm sunset horizon band that wraps softly around the whole horizon
        float horizonBand = exp(-abs(h - 0.01) * 9.0);
        col = mix(col, bottomColor * 1.06 + vec3(0.04, 0.02, 0.01), horizonBand * 0.42 * (1.0 - nightAmount * 0.7));

        // Below-horizon mirror bounce (used by PMREM & water)
        if (dir.y < 0.0) {
          col = mix(bottomColor * 0.72, topColor * 0.28, smoothstep(0.0, -0.45, dir.y));
        }

        // Directional Mie solar scattering halo + soft wide sunset glow
        float sunDot = clamp(dot(dir, sDir), 0.0, 1.0);
        float wideGlow = pow(sunDot, 3.8) * 0.46;
        float medGlow = pow(sunDot, 18.0) * 0.62;
        float tightGlow = pow(sunDot, 160.0) * 1.25;
        float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 2.6 * (1.0 - nightAmount * 0.92);
        float dayVisibility = smoothstep(-0.08, 0.06, sDir.y) * (1.0 - cloudCover * 0.55);

        col += sunGlowColor * (wideGlow + medGlow + tightGlow) * (1.0 - nightAmount * 0.78) * (1.0 - cloudCover * 0.45);
        col += vec3(1.0, 0.96, 0.88) * sunDisc * dayVisibility;

        // Subtle crisp Moon disc at night
        if (nightAmount > 0.05) {
          vec3 moonDir = normalize(vec3(-sDir.x, max(0.22, abs(sDir.y)), -sDir.z));
          float moonDot = clamp(dot(dir, moonDir), 0.0, 1.0);
          float moonHalo = pow(moonDot, 22.0) * 0.22 * nightAmount;
          float moonDisc = smoothstep(0.9990, 0.9995, moonDot) * 1.45 * nightAmount;
          col += vec3(0.75, 0.84, 1.0) * (moonHalo + moonDisc) * (1.0 - cloudCover * 0.7);
        }

        // Layered sweeping cirrus & soft golden-lit cumulus clouds
        if (hPos > 0.015) {
          // Project onto curved sky plane for natural perspective compression at horizon
          vec2 skyUV = dir.xz / (hPos + 0.14);

          // Layer 1: Sweeping high-altitude diagonal cirrus streaks (FH6 signature!)
          vec2 cirrusUV = skyUV * vec2(0.52, 1.35) + vec2(cloudTime * 0.008, -cloudTime * 0.004);
          float cirrusNoise = fbm(cirrusUV * 1.55);
          float cirrusStreak = fbm(cirrusUV * vec2(3.6, 0.85) + vec2(cirrusNoise * 0.8, 0.0));
          float cirrusMask = smoothstep(0.56 - cloudCover * 0.18, 0.88, cirrusStreak);
          float horizonFade = smoothstep(0.015, 0.14, hPos) * (1.0 - smoothstep(0.78, 1.0, hPos) * 0.25);

          vec3 cirrusCol = mix(cloudColorDark, cloudColorLit * 1.18, 0.52 + 0.48 * pow(sunDot, 2.0));
          col = mix(col, cirrusCol, cirrusMask * 0.58 * horizonFade);

          // Layer 2: Soft lower cumulus banks with warm backlit silver-gold edges
          vec2 cumUV = skyUV * 0.85 + vec2(-cloudTime * 0.005, cloudTime * 0.003);
          float cShape = fbm(cumUV + vec2(2.7, 9.1));
          float cDetail = fbm(cumUV * 2.4 + vec2(cloudTime * 0.003, 0.0));
          float cumThresh = mix(0.68, 0.28, clamp(cloudCover, 0.0, 1.0));
          float cumDensity = smoothstep(cumThresh, cumThresh + 0.26, cShape * 0.72 + cDetail * 0.34);

          // Backlit rim light proportional to sun proximity and cloud thinness
          float edgeRim = pow(sunDot, 3.0) * (1.0 - cumDensity * 0.55);
          vec3 cumShade = mix(cloudColorDark, cloudColorLit, clamp(0.28 + cDetail * 0.52 + edgeRim * 0.75, 0.0, 1.0));
          float cumAlpha = cumDensity * mix(0.45, 0.90, clamp(cloudCover, 0.0, 1.0)) * smoothstep(0.02, 0.12, hPos);
          col = mix(col, cumShade, cumAlpha);
        }

        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
      }
    `,
  });
}
