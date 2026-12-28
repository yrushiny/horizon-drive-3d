import * as THREE from 'three';

const SKID_POOL_SIZE = 280;
const PARTICLE_POOL_SIZE = 160;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _col = new THREE.Color();
const _fwd = new THREE.Vector3();

const SURFACE_VFX = {
  asphalt: { skidColor: 0x16181c, particleColor: 0xdbe2ea, size: 0.65, rise: 1.6 },
  wet_asphalt: { skidColor: 0x1c222b, particleColor: 0xcbd5e1, size: 0.52, rise: 1.1 },
  sand: { skidColor: 0x9c7f4e, particleColor: 0xd9be8a, size: 0.95, rise: 2.3 },
  grass: { skidColor: 0x3a4d28, particleColor: 0x5c7a38, size: 0.72, rise: 2.0 },
  gravel: { skidColor: 0x585a5e, particleColor: 0x9ca3af, size: 0.85, rise: 2.2 },
  dirt: { skidColor: 0x4f3a27, particleColor: 0x8f6b47, size: 0.9, rise: 2.4 },
};

/**
 * Pooled, zero-allocation GPU-friendly VFX system for:
 * - Tire skid marks / sand & dirt tracks
 * - Tire smoke (dry asphalt), dust (sand/dirt/gravel), and grass spray
 */
export class TireEffectsSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.skidCap = isMobile ? 160 : SKID_POOL_SIZE;
    this.particleCap = isMobile ? 90 : PARTICLE_POOL_SIZE;

    this._skidIdx = 0;
    this._skidCooldowns = [0, 0, 0, 0];

    // 1. Pooled Instanced Skid Marks / Tire Tracks
    const skidGeo = new THREE.PlaneGeometry(0.32, 0.95).rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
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

    // 2. Pooled Smoke / Dust / Grass Particles (Soft low-poly puffs)
    const pGeo = new THREE.IcosahedronGeometry(0.42, 1);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCap);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.particles = [];
    for (let i = 0; i < this.particleCap; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.8,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseSize: 0.6,
      });
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _col.setHex(0xdbe2ea));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    scene.add(this.particleMesh);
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

    // Emit matching smoke/dust/grass puff with slight throttling
    if (this._skidCooldowns[wheelIdx] <= 0) {
      this._skidCooldowns[wheelIdx] = 0.04;
      this._spawnParticle(x, y + 0.16, z, vfx, intensity);
    }
  }

  emitSurfaceSpray(wheelIdx, x, y, z, surfaceType, intensity) {
    if (this._skidCooldowns[wheelIdx] > 0) return;
    this._skidCooldowns[wheelIdx] = 0.055;
    const vfx = SURFACE_VFX[surfaceType] || SURFACE_VFX.sand;
    this._spawnParticle(x, y + 0.14, z, vfx, intensity);
  }

  _spawnParticle(x, y, z, vfx, intensity) {
    const idx = this._pIdx;
    this._pIdx = (this._pIdx + 1) % this.particleCap;

    const p = this.particles[idx];
    p.active = true;
    p.life = 0;
    p.maxLife = 0.55 + Math.random() * 0.45;
    p.x = x + (Math.random() - 0.5) * 0.25;
    p.y = y;
    p.z = z + (Math.random() - 0.5) * 0.25;
    p.vx = (Math.random() - 0.5) * 1.4;
    p.vy = vfx.rise * (0.45 + intensity * 0.65);
    p.vz = (Math.random() - 0.5) * 1.4;
    p.baseSize = vfx.size * (0.55 + intensity * 0.7);

    this.particleMesh.setColorAt(idx, _col.setHex(vfx.particleColor));
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  update(dt, vehicle) {
    for (let i = 0; i < 4; i++) {
      this._skidCooldowns[i] = Math.max(0, this._skidCooldowns[i] - dt);
    }

    // Read wheel telemetry from vehicle & emit skids/dust
    if (vehicle && vehicle.groundedWheels > 0) {
      _fwd.set(0, 0, -1).applyQuaternion(vehicle.quaternion);
      const yaw = Math.atan2(-_fwd.x, -_fwd.z);

      for (let i = 0; i < vehicle.wheelStates.length; i++) {
        const ws = vehicle.wheelStates[i];
        if (!ws.grounded) continue;
        const cp = ws.contactPoint;

        if (ws.skidIntensity > 0.16) {
          this.emitSkid(i, cp.x, cp.y, cp.z, yaw, 0, ws.surfaceType || 'asphalt', ws.skidIntensity);
        } else if (
          (ws.surfaceType === 'sand' || ws.surfaceType === 'dirt' || ws.surfaceType === 'grass' || ws.surfaceType === 'gravel') &&
          vehicle.speedKmh > 14
        ) {
          const spray = THREE.MathUtils.clamp(vehicle.speedKmh / 90, 0.2, 0.9);
          this.emitSurfaceSpray(i, cp.x, cp.y, cp.z, ws.surfaceType, spray);
        }
      }
    }

    // Update particle pool
    let dirty = false;
    for (let i = 0; i < this.particleCap; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _scale.set(0, 0, 0);
        _pos.set(0, -100, 0);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }

      const t = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy *= Math.max(0, 1 - 1.8 * dt);

      const s = p.baseSize * (0.65 + t * 1.6) * (1 - t * 0.4);
      _pos.set(p.x, p.y, p.z);
      _scale.set(s, s * 0.75, s);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
