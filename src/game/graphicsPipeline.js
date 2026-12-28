import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GRAPHICS_PROFILES } from './graphicsSettings.js';

/**
 * Post-processing & quality manager supporting selective HDR bloom
 * (headlights, taillights, neon storefronts, traffic lights, streetlights)
 * and adaptive HIGH / MEDIUM / LOW profiles for PC and Android.
 */
export class GraphicsPipeline {
  constructor(renderer, scene, camera, sunLight, initialProfile = 'HIGH') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sunLight = sunLight;
    this.profileId = initialProfile;

    this.composer = null;
    this.bloomPass = null;

    this._setupComposer();
    this.applyProfile(initialProfile);
  }

  _setupComposer() {
    try {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        0.24,
        0.35,
        0.90
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }
  }

  applyProfile(profileId) {
    const cfg = GRAPHICS_PROFILES[profileId] || GRAPHICS_PROFILES.HIGH;
    this.profileId = cfg.id;

    // 1. DPR & Renderer size
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.dprCap));
    this.resize(window.innerWidth, window.innerHeight);

    // 2. Soft shadow configuration (normalBias reduces acne/peter-panning)
    if (this.sunLight?.shadow) {
      this.sunLight.shadow.normalBias = 0.045;
      this.sunLight.shadow.bias = -0.0003;
      this.sunLight.shadow.radius = cfg.shadowRadius;
      if (this.sunLight.shadow.mapSize.x !== cfg.shadowSize) {
        this.sunLight.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }

    // 3. Selective Bloom
    if (this.bloomPass) {
      this.bloomPass.enabled = cfg.bloomEnabled;
      this.bloomPass.strength = cfg.bloomStrength;
      this.bloomPass.threshold = cfg.bloomThreshold;
      this.bloomPass.radius = cfg.bloomRadius;
    }

    return cfg;
  }

  resize(width, height) {
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  }

  render() {
    const cfg = GRAPHICS_PROFILES[this.profileId] || GRAPHICS_PROFILES.HIGH;
    if (this.composer && cfg.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.composer?.dispose();
  }
}
