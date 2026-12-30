import * as THREE from 'three';

const SKID_POOL_SIZE = 280;
const PARTICLE_POOL_SIZE = 180;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _col = new THREE.Color();
const _fwd = new THREE.Vector3();

const SURFACE_VFX = {
  asphalt: { skidColor: 0x16181c, particleColor: 0xe6ecf2, size: 1.85, rise: 1.15, opacity: 0.34 },
  wet_asphalt: { skidColor: 0x1c222b, particleColor: 0xd4e0eb, size: 1.65, rise: 0.9, opacity: 0.28 },
  sand: { skidColor: 0x9c7f4e, particleColor: 0xd9be8a, size: 2.35, rise: 1.75, opacity: 0.38 },
  grass: { skidColor: 0x3a4d28, particleColor: 0x6b7d42, size: 1.75, rise: 1.45, opacity: 0.32 },
  gravel: { skidColor: 0x585a5e, particleColor: 0xb2b6bc, size: 2.15, rise: 1.65, opacity: 0.34 },
  dirt: { skidColor: 0x4f3a27, particleColor: 0x9e7852, size: 2.25, rise: 1.85, opacity: 0.38 },
  snow: { skidColor: 0xc2d0de, particleColor: 0xf1f5f9, size: 2.30, rise: 1.55, opacity: 0.42 },
};

function createSoftSmokeTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Overlapping soft radial wisps so smoke never reads as flat circles or polygons
  const lobes = [
    [64, 64, 58, 0.48],
    [48, 56, 38, 0.34],
    [80, 58, 40, 0.32],
    [62, 46, 36, 0.28],
    [66, 78, 38, 0.26],
  ];
  for (const [cx, cy, r, a] of lobes) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.45, `rgba(255, 255, 255, ${a * 0.48})`);
    g.addColorStop(0.80, `rgba(255, 255, 255, ${a * 0.12})`);
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pooled, zero-allocation GPU-friendly VFX system for:
 * - Tire skid marks / sand & dirt tracks
 * - Soft feathered alpha-blended tire smoke, sand dust, and grass spray billboards
 */
export class TireEffectsSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.skidCap = isMobile ? 160 : SKID_POOL_SIZE;
    this.particleCap = isMobile ? 100 : PARTICLE_POOL_SIZE;

    this._skidIdx = 0;
    this._skidCooldowns = [0, 0, 0, 0];

    // 1. Pooled Instanced Skid Marks / Tire Tracks
    const skidGeo = new THREE.PlaneGeometry(0.32, 0.95).rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCap);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    _scale.set(0, 0, 0);
    _mat4.compose(_pos, _quat, _scale);
    for (let i = 0; i < this.skidCap; i++) {
      this.skidMesh.setMatrixAt(i, _mat4);
      this.skidMesh.setColorAt(i, _col.setHex(0x16181c));
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;
    scene.add(this.skidMesh);

    // 2. Soft Feathered Alpha-Blended Smoke / Dust / Grass Puff Points
    const pGeo = new THREE.BufferGeometry();
    this._pPositions = new Float32Array(this.particleCap * 3);
    this._pColors = new Float32Array(this.particleCap * 3);
    this._pSizes = new Float32Array(this.particleCap);
    this._pAlphas = new Float32Array(this.particleCap);

    for (let i = 0; i < this.particleCap; i++) {
      this._pPositions[i * 3 + 1] = -200;
      this._pSizes[i] = 0;
      this._pAlphas[i] = 0;
    }

    pGeo.setAttribute('position', new THREE.BufferAttribute(this._pPositions, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aColor', new THREE.BufferAttribute(this._pColors, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(this._pSizes, 1).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this._pAlphas, 1).setUsage(THREE.DynamicDrawUsage));

    const smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: createSoftSmokeTexture() },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * 460.0 * uPixelRatio / dist, 0.0, 220.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * vAlpha;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(vColor * tex.rgb, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.particleGeo = pGeo;
    this.particlePoints = new THREE.Points(pGeo, smokeMat);
    this.particlePoints.frustumCulled = false;
    scene.add(this.particlePoints);

    this.particles = [];
    for (let i = 0; i < this.particleCap; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.9,
        x: 0,
        y: -200,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseSize: 1.4,
        baseOpacity: 0.34,
      });
    }
    this._pIdx = 0;
  }

  emitSkid(wheelIdx, x, y, z, yaw, pitch, surfaceType, intensity) {
    const vfx = SURFACE_VFX[surfaceType] || SURFACE_VFX.asphalt;
    const idx = this._skidIdx;
    this._skidIdx = (this._skidIdx + 1) % this.skidCap;

    _pos.set(x, y + 0.04, z);
    _euler.set(pitch, yaw, 0, 'YXZ');
    _quat.setFromEuler(_euler);
    const widthScale = THREE.MathUtils.lerp(0.85, 1.25, intensity);
    _scale.set(widthScale, 1, 1.15);
    _mat4.compose(_pos, _quat, _scale);

    this.skidMesh.setMatrixAt(idx, _mat4);
    this.skidMesh.setColorAt(idx, _col.setHex(vfx.skidColor));
    this.skidMesh.instanceMatrix.needsUpdate = true;
    if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;

    if (this._skidCooldowns[wheelIdx] <= 0) {
      this._skidCooldowns[wheelIdx] = 0.045;
      this._spawnParticle(x, y + 0.18, z, vfx, intensity);
    }
  }

  emitSurfaceSpray(wheelIdx, x, y, z, surfaceType, intensity) {
    if (this._skidCooldowns[wheelIdx] > 0) return;
    this._skidCooldowns[wheelIdx] = 0.06;
    const vfx = SURFACE_VFX[surfaceType] || SURFACE_VFX.sand;
    this._spawnParticle(x, y + 0.15, z, vfx, intensity);
  }

  _spawnParticle(x, y, z, vfx, intensity) {
    const idx = this._pIdx;
    this._pIdx = (this._pIdx + 1) % this.particleCap;

    const p = this.particles[idx];
    p.active = true;
    p.life = 0;
    p.maxLife = 0.72 + Math.random() * 0.55;
    p.x = x + (Math.random() - 0.5) * 0.24;
    p.y = y;
    p.z = z + (Math.random() - 0.5) * 0.24;
    p.vx = (Math.random() - 0.5) * 1.1;
    p.vy = vfx.rise * (0.45 + intensity * 0.55);
    p.vz = (Math.random() - 0.5) * 1.1;
    p.baseSize = vfx.size * (0.65 + intensity * 0.65);
    p.baseOpacity = vfx.opacity * (0.55 + intensity * 0.45);

    _col.setHex(vfx.particleColor);
    const c3 = idx * 3;
    this._pColors[c3] = _col.r;
    this._pColors[c3 + 1] = _col.g;
    this._pColors[c3 + 2] = _col.b;
    this.particleGeo.attributes.aColor.needsUpdate = true;
  }

  update(dt, vehicle) {
    for (let i = 0; i < 4; i++) {
      this._skidCooldowns[i] = Math.max(0, this._skidCooldowns[i] - dt);
    }

    if (vehicle && vehicle.groundedWheels > 0) {
      _fwd.set(0, 0, -1).applyQuaternion(vehicle.quaternion);
      const yaw = Math.atan2(-_fwd.x, -_fwd.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(_fwd.y, -0.65, 0.65));

      for (let i = 0; i < vehicle.wheelStates.length; i++) {
        const ws = vehicle.wheelStates[i];
        if (!ws.grounded) continue;
        const cp = ws.contactPoint;

        if (ws.skidIntensity > 0.16) {
          this.emitSkid(i, cp.x, cp.y, cp.z, yaw, pitch, ws.surfaceType || 'asphalt', ws.skidIntensity);
        } else if (
          (ws.surfaceType === 'sand' || ws.surfaceType === 'dirt' || ws.surfaceType === 'grass' || ws.surfaceType === 'gravel' || ws.surfaceType === 'snow') &&
          vehicle.speedKmh > 14
        ) {
          const spray = THREE.MathUtils.clamp(vehicle.speedKmh / 90, 0.2, 0.9);
          this.emitSurfaceSpray(i, cp.x, cp.y, cp.z, ws.surfaceType, spray);
          // Leave subtle surface ruts on soft dirt, sand, grass & snow even without locking wheels
          if (
            vehicle.speedKmh > 20 &&
            (ws.surfaceType === 'snow' || ws.surfaceType === 'sand' || ws.surfaceType === 'dirt' || ws.surfaceType === 'grass')
          ) {
            this.emitSkid(i, cp.x, cp.y, cp.z, yaw, pitch, ws.surfaceType, 0.28);
          }
        }
      }
    }

    let dirty = false;
    for (let i = 0; i < this.particleCap; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this._pPositions[i * 3 + 1] = -200;
        this._pSizes[i] = 0;
        this._pAlphas[i] = 0;
        continue;
      }

      const t = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy *= Math.max(0, 1 - 1.5 * dt);

      const p3 = i * 3;
      this._pPositions[p3] = p.x;
      this._pPositions[p3 + 1] = p.y;
      this._pPositions[p3 + 2] = p.z;
      this._pSizes[i] = p.baseSize * (0.55 + t * 1.9);
      // Smooth fade-in then long wispy dissipation
      const fadeIn = Math.min(1, t / 0.12);
      const fadeOut = Math.pow(1 - t, 1.55);
      this._pAlphas[i] = p.baseOpacity * fadeIn * fadeOut;
    }

    if (dirty) {
      this.particleGeo.attributes.position.needsUpdate = true;
      this.particleGeo.attributes.aSize.needsUpdate = true;
      this.particleGeo.attributes.aAlpha.needsUpdate = true;
    }
  }
}
