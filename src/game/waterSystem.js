import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { SEA_LEVEL } from './worldData.js';

function createAnimatedWaterNormalMap() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const dx = Math.cos(u * 3 + Math.sin(v * 2)) * 0.45 + Math.cos(u * 7 - v * 5) * 0.22;
      const dy = Math.sin(v * 4 + Math.cos(u * 3)) * 0.45 + Math.sin(v * 6 + u * 4) * 0.22;
      const inv = 1 / Math.hypot(dx, dy, 1.0);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  return tex;
}

/**
 * Water & Planar Reflection system for the Eastern/Southern Bay and Valley Lake.
 * - Uses Three.js Reflector selectively for real-time planar reflections on HIGH/MEDIUM
 * - Dual-scrolling animated normal map shader for realistic waves without texture swimming
 */
export class WaterSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.time = 0;
    this.reflector = null;

    const waterNormal = createAnimatedWaterNormalMap();

    // Planar Reflector covering the scenic coastal bay & harbor waterfront
    const refSize = isMobile ? 256 : 512;
    try {
      const refGeo = new THREE.PlaneGeometry(1400, 1400);
      this.reflector = new Reflector(refGeo, {
        clipBias: 0.003,
        textureWidth: refSize,
        textureHeight: refSize,
        color: 0x3b7a94,
      });
      this.reflector.rotation.x = -Math.PI / 2;
      this.reflector.position.set(340, SEA_LEVEL - 0.06, 260);
      scene.add(this.reflector);
    } catch {
      this.reflector = null;
    }

    // Translucent water surface with dual-scrolling animated normals
    const surfaceGeo = new THREE.PlaneGeometry(2500, 2400, 24, 24).rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x16697a,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.14,
      metalness: 0.72,
      transparent: true,
      opacity: this.reflector ? 0.62 : 0.90,
      envMapIntensity: 1.4,
    });

    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = { value: 0 };
      this.waterMat.userData.shader = shader;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 uvA = vNormalMapUv + vec2(uWaterTime * 0.025, uWaterTime * 0.018);
           vec2 uvB = vNormalMapUv * 1.45 - vec2(uWaterTime * 0.019, -uWaterTime * 0.022);
           vec3 mapN1 = texture2D(normalMap, uvA).xyz * 2.0 - 1.0;
           vec3 mapN2 = texture2D(normalMap, uvB).xyz * 2.0 - 1.0;
           vec3 mapN = normalize(mapN1 + mapN2);
           mapN.xy *= normalScale;
           normal = normalize(tbn * mapN);`
        );
    };
    this.waterMat.customProgramCacheKey = () => 'animated_dual_water_v1';

    this.surfaceMesh = new THREE.Mesh(surfaceGeo, this.waterMat);
    this.surfaceMesh.position.set(160, SEA_LEVEL, 0);
    this.surfaceMesh.receiveShadow = true;
    scene.add(this.surfaceMesh);
  }

  setQuality(profile) {
    if (!this.reflector) return;
    const enableRef = profile !== 'LOW';
    this.reflector.visible = enableRef;
    this.waterMat.opacity = enableRef ? 0.62 : 0.90;
  }

  update(dt, isNight) {
    this.time += dt;
    if (this.waterMat.userData.shader) {
      this.waterMat.userData.shader.uniforms.uWaterTime.value = this.time;
    }
    this.waterMat.color.setHex(isNight ? 0x0b2536 : 0x16697a);
  }
}
