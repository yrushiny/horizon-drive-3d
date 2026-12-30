import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { resolveGraphicsProfile } from './graphicsSettings.js';

/**
 * Forza Horizon 6-inspired photographic color grading pass:
 * - Subtle cool-periwinkle shadow lift / warm golden-peach highlight split tone
 * - Gentle S-curve contrast preserving shadow detail
 * - Selective vibrance (lifts muted colors without clipping neon/tail lights)
 * - Soft optical edge vignette
 */
const FH6ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.055 },
    uSaturation: { value: 1.07 },
    uVignette: { value: 0.19 },
    uShadowTint: { value: new THREE.Color(0.95, 0.96, 1.05) },
    uHighlightTint: { value: new THREE.Color(1.045, 1.01, 0.96) },
    uSunGlare: { value: 0.0 },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
    uGlareColor: { value: new THREE.Color(1.0, 0.78, 0.52) },
    uSpeedBlur: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uSunGlare;
    uniform vec2 uSunScreenPos;
    uniform vec3 uGlareColor;
    uniform float uSpeedBlur;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle peripheral radial speed blur above 135 km/h (keeps car & center crisp!)
      if (uSpeedBlur > 0.002) {
        vec2 radial = vUv - 0.5;
        float edgeMask = smoothstep(0.18, 0.65, length(radial));
        vec2 stepVec = radial * uSpeedBlur * edgeMask * 0.018;
        vec3 acc = col * 0.36;
        acc += texture2D(tDiffuse, vUv - stepVec * 1.0).rgb * 0.22;
        acc += texture2D(tDiffuse, vUv - stepVec * 2.0).rgb * 0.16;
        acc += texture2D(tDiffuse, vUv - stepVec * 3.0).rgb * 0.14;
        acc += texture2D(tDiffuse, vUv - stepVec * 4.0).rgb * 0.12;
        col = acc;
      }

      // Photographic contrast pivot around mid-grey
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));

      // Split-tone cool shadows / warm golden highlights
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.32, 0.88, lum);
      float shMask = 1.0 - smoothstep(0.06, 0.55, lum);
      col *= mix(vec3(1.0), uShadowTint, shMask * 0.45);
      col *= mix(vec3(1.0), uHighlightTint, hiMask * 0.42);

      // Gentle vibrance boost (avoids clipping saturated reds/sky)
      float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
      float vibAmt = (uSaturation - 1.0) * (1.0 - sat * 0.65);
      col = mix(vec3(lum), col, 1.0 + vibAmt);

      // Subtle directional golden-hour lens veiling glare when facing the sun
      if (uSunGlare > 0.001) {
        vec2 d = vUv - uSunScreenPos;
        d.x *= 1.45;
        float dist = length(d);
        float veil = exp(-dist * 3.1) * 0.16 * uSunGlare;
        col += uGlareColor * veil;
      }

      // Soft optical corner vignette
      vec2 vc = vUv - 0.5;
      float vig = smoothstep(0.42, 0.96, length(vc * vec2(1.08, 1.0)));
      col *= 1.0 - vig * uVignette;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

const _sunWorldPos = new THREE.Vector3();
const _sunProj = new THREE.Vector3();
const _camForward = new THREE.Vector3();

/**
 * Post-processing & quality manager supporting selective HDR bloom,
 * FH6 photographic split-tone color grading, subtle sun veiling glare,
 * and adaptive HIGH / MEDIUM / LOW profiles for PC and Android.
 */
export class GraphicsPipeline {
  constructor(renderer, scene, camera, sunLight, initialProfile = 'HIGH', isMobile = false) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sunLight = sunLight;
    this.profileId = initialProfile;
    this.isMobile = isMobile;

    this.composer = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.fxaaPass = null;

    this._setupComposer();
    this.applyProfile(initialProfile);
  }

  _setupComposer() {
    try {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      // Half-resolution bloom cuts fillrate ~75% with identical soft optical glow!
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.22,
        0.52,
        1.08
      );
      this.composer.addPass(this.bloomPass);

      // Color grading BEFORE OutputPass so luminance/contrast/split-tone run in LINEAR HDR space!
      this.gradePass = new ShaderPass(FH6ColorGradeShader);
      this.composer.addPass(this.gradePass);

      this.composer.addPass(new OutputPass());

      // Fast FXAA pass after OutputPass eliminates EffectComposer aliasing/jaggies!
      this.fxaaPass = new ShaderPass(FXAAShader);
      this.composer.addPass(this.fxaaPass);
      this._updateFxaaResolution(w, h);
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
      this.fxaaPass = null;
    }
  }

  _updateFxaaResolution(width, height) {
    if (!this.fxaaPass) return;
    const dpr = this.renderer.getPixelRatio() || 1;
    this.fxaaPass.material.uniforms.resolution.value.set(
      1 / Math.max(1, width * dpr),
      1 / Math.max(1, height * dpr)
    );
  }

  applyProfile(profileId) {
    const cfg = resolveGraphicsProfile(profileId, this.isMobile);
    this.profileId = cfg.id;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.dprCap));
    this.resize(window.innerWidth, window.innerHeight);

    if (this.sunLight?.shadow) {
      const b = cfg.shadowBounds || 68;
      this.sunLight.shadow.camera.left = -b;
      this.sunLight.shadow.camera.right = b;
      this.sunLight.shadow.camera.top = b;
      this.sunLight.shadow.camera.bottom = -b;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.sunLight.shadow.normalBias = 0.045;
      this.sunLight.shadow.bias = -0.00035;
      this.sunLight.shadow.radius = cfg.shadowRadius;
      if (this.sunLight.shadow.mapSize.x !== cfg.shadowSize) {
        this.sunLight.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = cfg.bloomEnabled;
      this.bloomPass.strength = cfg.bloomStrength;
      this.bloomPass.threshold = cfg.bloomThreshold;
      this.bloomPass.radius = cfg.bloomRadius;
    }

    if (this.gradePass) {
      this.gradePass.enabled = cfg.colorGradeEnabled;
    }

    if (this.fxaaPass) {
      this.fxaaPass.enabled = Boolean(cfg.fxaaEnabled);
    }

    return cfg;
  }

  updateAtmosphere(sunDir, isNight = false, weather = 'CLEAR', speedKmh = 0, photoModeActive = false) {
    if (!this.gradePass || !sunDir) return;
    const u = this.gradePass.uniforms;

    // Speed-sensitive peripheral radial blur (off in Photo Mode & LOW profile!)
    const blurAmt =
      photoModeActive || this.profileId === 'LOW'
        ? 0.0
        : THREE.MathUtils.clamp((speedKmh - 135) / 145, 0, 1) * 0.68;
    u.uSpeedBlur.value = blurAmt;

    // Subtle golden-hour glare only when looking toward a low clear sun
    this.camera.getWorldDirection(_camForward);
    const align = Math.max(0, _camForward.dot(sunDir));
    const lowSun = 1.0 - THREE.MathUtils.clamp((sunDir.y - 0.12) / 0.55, 0, 1);
    const clearFactor = weather === 'CLEAR' ? 1.0 : weather === 'OVERCAST' ? 0.15 : 0.0;
    const nightFade = isNight ? 0.0 : 1.0;

    _sunWorldPos.copy(this.camera.position).addScaledVector(sunDir, 500);
    _sunProj.copy(_sunWorldPos).project(this.camera);
    u.uSunScreenPos.value.set(_sunProj.x * 0.5 + 0.5, _sunProj.y * 0.5 + 0.5);
    u.uSunGlare.value = Math.pow(align, 4.0) * (0.45 + 0.55 * lowSun) * clearFactor * nightFade;
  }

  resize(width, height) {
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
    this._updateFxaaResolution(width, height);
  }

  render() {
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    const cfg = resolveGraphicsProfile(this.profileId, this.isMobile);
    if (this.composer && (cfg.bloomEnabled || cfg.colorGradeEnabled || cfg.fxaaEnabled)) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.composer?.dispose();
  }
}
