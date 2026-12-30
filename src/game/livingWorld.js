import * as THREE from 'three';
import { getTerrainHeight } from './terrain.js';

/**
 * Phase 8 — Living World & Ambient Activity:
 * - Low-poly instanced pedestrians strolling Harbor City sidewalks & Sakura Valley paths
 * - Wing-flapping coastal hawk/seagull flocks circling bay cliffs & mountain peaks
 * - Free-roam parked car meetups at Harbor Pier & Alpine Summit Overlook
 * Strictly stays off driving lanes and hides cleanly on LOW profile.
 */
export class LivingWorldSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.time = 0;
    this.group = new THREE.Group();
    scene.add(this.group);

    this._dummy = new THREE.Object3D();
    this._setupPedestrians(isMobile ? 14 : 28);
    this._setupBirds(isMobile ? 10 : 18);
    this._setupCarMeetups();
  }

  _setupPedestrians(count) {
    // Verified sidewalk-only patrol lines (clear of all roads & buildings!)
    const paths = [
      { ax: -158, az: 445, bx: -26, bz: 445 },
      { ax: 26, az: 445, bx: 158, bz: 445 },
      { ax: -158, az: 475, bx: -26, bz: 475 },
      { ax: 26, az: 475, bx: 158, bz: 475 },
      { ax: -14, az: 332, bx: -14, bz: 432 },
      { ax: 14, az: 492, bx: 14, bz: 590 },
      { ax: -150, az: 634, bx: 150, bz: 634 },
      { ax: -575, az: -460, bx: -545, bz: -460 },
      { ax: -598, az: -348, bx: -582, bz: -348 },
    ];
    this.peds = [];
    const palette = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7, 0xf472b6, 0xe2e8f0, 0x1e293b];
    const bodyGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.15, 6);
    const headGeo = new THREE.SphereGeometry(0.16, 7, 7);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 });

    this.pedBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    this.pedHeads = new THREE.InstancedMesh(headGeo, headMat, count);
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = paths[i % paths.length];
      this.peds.push({
        ...p,
        t: (i * 0.37) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 0.016 + (i % 5) * 0.004,
        phase: i * 1.7,
      });
      this.pedBodies.setColorAt(i, col.setHex(palette[i % palette.length]));
    }
    if (this.pedBodies.instanceColor) this.pedBodies.instanceColor.needsUpdate = true;
    this.group.add(this.pedBodies, this.pedHeads);
  }

  _setupBirds(count) {
    const centers = [
      { cx: 160, cz: 820, y: 68, r: 120 },
      { cx: 1200, cz: 180, y: 92, r: 180 },
      { cx: 148, cz: -1980, y: 155, r: 150 },
    ];
    this.birds = [];
    const birdGeo = new THREE.BufferGeometry();
    // Simple crisp V-wing silhouette
    birdGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([
        0, 0, 0.35, -0.95, 0.16, -0.25, 0, 0, -0.15,
        0, 0, 0.35, 0, 0, -0.15, 0.95, 0.16, -0.25,
      ], 3)
    );
    birdGeo.computeVertexNormals();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide });
    this.birdInst = new THREE.InstancedMesh(birdGeo, birdMat, count);

    for (let i = 0; i < count; i++) {
      const c = centers[i % centers.length];
      this.birds.push({
        cx: c.cx,
        cz: c.cz,
        baseY: c.y + (i % 4) * 9,
        r: c.r + (i % 3) * 28,
        speed: 0.18 + (i % 4) * 0.04,
        phase: (i / count) * Math.PI * 2,
      });
    }
    this.group.add(this.birdInst);
  }

  _setupCarMeetups() {
    // Low-cost instanced parked meetup silhouettes at scenic spots (strictly off lanes!)
    const spots = [
      // Harbor Pier scenic meetup
      [130, 818, 0.4, 0xdc2626], [138, 822, 0.35, 0x2563eb], [146, 826, 0.3, 0xfacc15],
      // Alpine Summit Overlook meetup
      [134, -2002, 0.0, 0xf8fafc], [162, -2002, -0.1, 0x10b981], [154, -2016, 1.5, 0xf97316],
    ];
    const geo = new THREE.BoxGeometry(1.9, 1.1, 4.3);
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.65, roughness: 0.25, clearcoat: 0.9 });
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    const col = new THREE.Color();
    spots.forEach(([x, z, yaw, hex], i) => {
      const gy = getTerrainHeight(x, z);
      this._dummy.position.set(x, gy + 0.65, z);
      this._dummy.rotation.set(0, yaw, 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      inst.setMatrixAt(i, this._dummy.matrix);
      inst.setColorAt(i, col.setHex(hex));
    });
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.group.add(inst);
  }

  setQuality(profile) {
    this.group.visible = profile !== 'LOW';
  }

  update(dt) {
    if (!this.group.visible) return;
    this.time += dt;

    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      p.t += p.speed * p.dir * dt;
      if (p.t >= 1) { p.t = 1; p.dir = -1; }
      else if (p.t <= 0) { p.t = 0; p.dir = 1; }
      const x = p.ax + (p.bx - p.ax) * p.t;
      const z = p.az + (p.bz - p.az) * p.t;
      const gy = getTerrainHeight(x, z);
      const bob = Math.abs(Math.sin(this.time * 6.5 + p.phase)) * 0.06;

      this._dummy.position.set(x, gy + 0.62 + bob, z);
      this._dummy.rotation.set(0, Math.atan2((p.bx - p.ax) * p.dir, (p.bz - p.az) * p.dir), 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      this.pedBodies.setMatrixAt(i, this._dummy.matrix);

      this._dummy.position.y = gy + 1.38 + bob;
      this._dummy.updateMatrix();
      this.pedHeads.setMatrixAt(i, this._dummy.matrix);
    }
    this.pedBodies.instanceMatrix.needsUpdate = true;
    this.pedHeads.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const a = b.phase + this.time * b.speed;
      const x = b.cx + Math.cos(a) * b.r;
      const z = b.cz + Math.sin(a) * b.r;
      const y = b.baseY + Math.sin(this.time * 1.4 + b.phase) * 4.2;
      const flap = 0.8 + Math.sin(this.time * 8.5 + b.phase * 3) * 0.35;
      this._dummy.position.set(x, y, z);
      this._dummy.rotation.set(0, -a, 0.14);
      this._dummy.scale.set(1.5, flap, 1.5);
      this._dummy.updateMatrix();
      this.birdInst.setMatrixAt(i, this._dummy.matrix);
    }
    this.birdInst.instanceMatrix.needsUpdate = true;
  }
}
