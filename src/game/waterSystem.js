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
    this.allowReflector = !isMobile;

    const waterNormal = createAnimatedWaterNormalMap();

    // Planar Reflector covering the scenic coastal bay & harbor waterfront
    const refSize = isMobile ? 256 : 512;
    try {
      const refGeo = new THREE.PlaneGeometry(3400, 3400);
      this.reflector = new Reflector(refGeo, {
        clipBias: 0.003,
        textureWidth: refSize,
        textureHeight: refSize,
        color: 0x3b7a94,
      });
      this.reflector.rotation.x = -Math.PI / 2;
      this.reflector.position.set(1100, SEA_LEVEL - 0.06, 520);
      scene.add(this.reflector);
    } catch {
      this.reflector = null;
    }

    // Translucent bay water with dual-scrolling animated normals, Fresnel sky blend & golden sun path
    const surfaceGeo = new THREE.PlaneGeometry(7600, 7600, 1, 1).rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1b4d61,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.09,
      metalness: 0.78,
      transparent: true,
      opacity: this.reflector ? 0.68 : 0.92,
      envMapIntensity: 1.65,
    });

    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = { value: 0 };
      shader.uniforms.uWaterSunDir = { value: new THREE.Vector3(-0.72, 0.22, -0.66).normalize() };
      shader.uniforms.uWaterSunColor = { value: new THREE.Color(0xffd29a) };
      this.waterMat.userData.shader = shader;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           uniform vec3 uWaterSunDir;
           uniform vec3 uWaterSunColor;
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 uvA = vNormalMapUv + vec2(uWaterTime * 0.022, uWaterTime * 0.015);
           vec2 uvB = vNormalMapUv * 1.48 - vec2(uWaterTime * 0.017, -uWaterTime * 0.019);
           vec3 mapN1 = texture2D(normalMap, uvA).xyz * 2.0 - 1.0;
           vec3 mapN2 = texture2D(normalMap, uvB).xyz * 2.0 - 1.0;
           vec3 mapN = normalize(mapN1 + mapN2);
           mapN.xy *= normalScale;
           normal = normalize(tbn * mapN);`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
           vec3 wView = normalize(cameraPosition - vWaterWorldPos);
           float fresnel = pow(1.0 - max(0.0, wView.y), 3.6);
           vec3 wRefl = reflect(-wView, normalize(vec3(normal.x * 0.35, 1.0, normal.z * 0.35)));
           float sunSpec = pow(max(0.0, dot(wRefl, normalize(uWaterSunDir))), 140.0) * 1.65;
           float sunBroad = pow(max(0.0, dot(wRefl, normalize(uWaterSunDir))), 18.0) * 0.24;
           reflectedLight.directSpecular += uWaterSunColor * (sunSpec + sunBroad);
           reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, uWaterSunColor * 0.38, fresnel * 0.45);`
        );
    };
    this.waterMat.customProgramCacheKey = () => 'animated_dual_water_fh6_v2';

    this.surfaceMesh = new THREE.Mesh(surfaceGeo, this.waterMat);
    this.surfaceMesh.position.set(420, SEA_LEVEL, 120);
    this.surfaceMesh.receiveShadow = true;
    scene.add(this.surfaceMesh);

    // --- Animated Coastal Bay Boats & Yachts gliding clear of bridge pylons ---
    this.boats = [];
    this.boatGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.12 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.45 });
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.36, depthWrite: false });
    const boatPaths = [
      { cx: 920, cz: 920, rx: 190, rz: 95, speed: 0.08, phase: 0.0 },
      { cx: 1220, cz: 580, rx: 110, rz: 140, speed: -0.06, phase: 1.8 },
      { cx: 520, cz: 1060, rx: 220, rz: 85, speed: 0.07, phase: 3.1 },
      { cx: 1420, cz: -280, rx: 155, rz: 120, speed: 0.065, phase: 4.5 },
    ];
    for (const bp of boatPaths) {
      const b = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 9.8), hullMat);
      hull.position.y = 0.5;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(2.2, 3.6, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4), hullMat);
      bow.position.set(0, 0.5, 6.2);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.35, 4.2), cabinMat);
      cabin.position.set(0, 1.65, -0.6);
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 18).rotateX(-Math.PI / 2), wakeMat);
      wake.position.set(0, 0.06, -11.5);
      b.add(hull, bow, cabin, wake);
      this.boatGroup.add(b);
      this.boats.push({ mesh: b, ...bp });
    }
    scene.add(this.boatGroup);
  }

  setQuality(profile, allowReflector = null) {
    if (this.boatGroup) this.boatGroup.visible = profile !== 'LOW';
    if (!this.reflector) return;
    const enableRef = allowReflector !== null ? allowReflector : profile !== 'LOW';
    this.allowReflector = enableRef;
    this.reflector.visible = enableRef;
    this.waterMat.opacity = enableRef ? 0.62 : 0.90;
  }

  update(dt, isNight, sunDir = null, sunColor = null) {
    this.time += dt;
    const shader = this.waterMat.userData.shader;
    if (shader) {
      shader.uniforms.uWaterTime.value = this.time;
      if (sunDir) shader.uniforms.uWaterSunDir.value.copy(sunDir);
      if (sunColor) shader.uniforms.uWaterSunColor.value.copy(sunColor);
    }
    this.waterMat.color.setHex(isNight ? 0x0b1f30 : 0x204d66);
    if (this.boats && this.boatGroup?.visible) {
      for (const b of this.boats) {
        const a = b.phase + this.time * b.speed;
        const x = b.cx + Math.cos(a) * b.rx;
        const z = b.cz + Math.sin(a) * b.rz;
        const dx = -Math.sin(a) * b.rx * b.speed;
        const dz = Math.cos(a) * b.rz * b.speed;
        b.mesh.position.set(x, SEA_LEVEL + Math.sin(this.time * 1.8 + b.phase) * 0.14, z);
        b.mesh.rotation.y = Math.atan2(dx, dz);
        b.mesh.rotation.z = Math.sin(this.time * 1.5 + b.phase) * 0.04;
      }
    }
  }

  dispose() {
    if (this.boatGroup) {
      this.scene.remove(this.boatGroup);
      this.boatGroup = null;
    }
    if (this.reflector) {
      this.reflector.getRenderTarget?.()?.dispose();
      this.reflector.geometry?.dispose();
      this.reflector.material?.dispose();
      this.scene.remove(this.reflector);
      this.reflector = null;
    }
    this.surfaceMesh?.geometry?.dispose();
    this.waterMat?.normalMap?.dispose();
    this.waterMat?.dispose();
    if (this.surfaceMesh) this.scene.remove(this.surfaceMesh);
  }
}
