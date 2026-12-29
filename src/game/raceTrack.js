import * as THREE from 'three';
import { ROAD_PATHS } from './worldData.js';
import { getTerrainHeight } from './terrain.js';
import { applyWorldMacroVariation, createRoadPBRMaps } from './pbrTextures.js';

function createCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  const sq = 32;
  for (let y = 0; y < c.height; y += sq) {
    for (let x = 0; x < c.width; x += sq) {
      const dark = ((x / sq + y / sq) % 2) === 0;
      ctx.fillStyle = dark ? '#111827' : '#f8fafc';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurbStripTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, y, 64, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBannerTexture(title, sub) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = '#f43f5e';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 178, 1024, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 74px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 102);
  ctx.fillStyle = '#fda4af';
  ctx.font = '600 32px sans-serif';
  ctx.fillText(sub, 512, 152);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the dedicated closed-loop Horizon Circuit GP race track:
 * - Wide 18m silky GP tarmac with painted red/white racing curbs
 * - Checkered start/finish line, starting grid boxes & overhead gantry arch
 * - Grandstand bleachers, pit canopy, and glowing corner beacons
 * - Live sector checkpoint & lap-timing controller
 */
export class RaceTrackSystem {
  constructor(scene, RAPIER, world, maxAnisotropy = 4) {
    this.scene = scene;
    this.road = ROAD_PATHS.find((r) => r.id === 'horizon_circuit');
    this.pts = this.road?.points || [];
    this.startPos = { x: -345, y: 2.35, z: 505, yaw: 0 }; // Facing North (-Z) down main straight

    // Lap timer state
    this.onTrack = false;
    this.lapActive = false;
    this.lapCount = 0;
    this.lapTime = 0;
    this.bestLap = null;
    this.nextCheckpoint = 1;
    this.checkpoints = [];
    this._lastLapCompletedEvent = null;

    if (!this.road || this.pts.length < 10) return;

    const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this._buildTrackMesh(maxAnisotropy, RAPIER, world, staticBody);
    this._buildPitAndGantry(RAPIER, world, staticBody);
    this._buildCheckpoints();
    this._buildBarriers(RAPIER, world, staticBody);
  }

  _buildTrackMesh(maxAnisotropy, RAPIER, world, staticBody) {
    const pts = this.pts;
    const halfW = this.road.width * 0.5;
    const yOff = 0.175;
    const vertCount = pts.length * 2;
    const pos = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    const curbPos = [];
    const curbUvs = [];
    const curbIdx = [];

    let accumLen = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) accumLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const nx = -p.tz;
      const nz = p.tx;
      const lx = p.x - nx * halfW;
      const lz = p.z - nz * halfW;
      const rx = p.x + nx * halfW;
      const rz = p.z + nz * halfW;
      const ly = (p.y ?? getTerrainHeight(lx, lz)) + yOff;
      const ry = (p.y ?? getTerrainHeight(rx, rz)) + yOff;

      const vi = i * 6;
      pos[vi] = lx;
      pos[vi + 1] = ly;
      pos[vi + 2] = lz;
      pos[vi + 3] = rx;
      pos[vi + 4] = ry;
      pos[vi + 5] = rz;

      const ui = i * 4;
      const vCoord = accumLen / 16;
      uvs[ui] = 0;
      uvs[ui + 1] = vCoord;
      uvs[ui + 2] = 1;
      uvs[ui + 3] = vCoord;

      if (i < pts.length - 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const pbr = createRoadPBRMaps('highway', 16, maxAnisotropy);
    const trackMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: pbr.roughnessMap,
      aoMap: pbr.aoMap,
      aoMapIntensity: 0.4,
      color: 0xcbd5e1,
      roughness: 0.86,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    applyWorldMacroVariation(trackMat, 0.02, 0.08);
    this.trackMaterial = trackMat;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, trackMat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Exact 1:1 Rapier trimesh roadbed collider so cars sit flush on Horizon Circuit tarmac!
    if (RAPIER && world && staticBody && indices.length >= 3) {
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(pos, new Uint32Array(indices))
          .setFriction(0.98)
          .setRestitution(0.04),
        staticBody
      );
    }

    // Continuous painted Red/White Racing Curbs along both track edges
    const curbMat = new THREE.MeshStandardMaterial({
      map: createCurbStripTexture(),
      roughness: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const curbW = 1.25;
    for (const side of [-1, 1]) {
      const baseV = curbPos.length / 3;
      let cLen = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i > 0) cLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        const nx = -p.tz;
        const nz = p.tx;
        const inner = halfW;
        const outer = halfW + curbW;
        const ix = p.x + nx * side * inner;
        const iz = p.z + nz * side * inner;
        const ox = p.x + nx * side * outer;
        const oz = p.z + nz * side * outer;
        const y = (p.y ?? getTerrainHeight(p.x, p.z)) + yOff + 0.025;
        curbPos.push(ix, y, iz, ox, y, oz);
        curbUvs.push(0, cLen / 8, 1, cLen / 8);
        if (i < pts.length - 1) {
          const a = baseV + i * 2;
          if (side === 1) curbIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          else curbIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    const curbGeo = new THREE.BufferGeometry();
    const curbPosArr = new Float32Array(curbPos);
    curbGeo.setAttribute('position', new THREE.BufferAttribute(curbPosArr, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIdx);
    curbGeo.computeVertexNormals();
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    this.scene.add(curbMesh);

    if (RAPIER && world && staticBody && curbIdx.length >= 3) {
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(curbPosArr, new Uint32Array(curbIdx))
          .setFriction(0.92)
          .setRestitution(0.06),
        staticBody
      );
    }
  }

  _buildPitAndGantry(RAPIER, world, staticBody) {
    const sx = -345;
    const sz = 492;
    const sy = getTerrainHeight(sx, sz);

    // Checkered Start / Finish Line
    const finishLine = new THREE.Mesh(
      new THREE.PlaneGeometry(18.0, 3.6).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        map: createCheckeredTexture(),
        roughness: 0.8,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    finishLine.position.set(sx, sy + 0.21, sz);
    this.scene.add(finishLine);

    // Starting Grid Boxes behind the Start Line
    const boxMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.72 });
    for (let g = 0; g < 6; g++) {
      const gx = sx + (g % 2 === 0 ? -3.8 : 3.8);
      const gz = sz + 8 + Math.floor(g / 2) * 9.5;
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.3).rotateX(-Math.PI / 2), boxMat);
      bar.position.set(gx, sy + 0.21, gz);
      this.scene.add(bar);
    }

    // Overhead Start/Finish Gantry Arch + Race Lights
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.8,
    });
    const greenLightMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 2.0,
    });

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.6, 1.4), steelMat);
      pillar.position.set(sx + side * 11.4, sy + 4.8, sz);
      pillar.castShadow = true;
      this.scene.add(pillar);

      if (RAPIER && world && staticBody) {
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.75, 4.8, 0.75)
            .setTranslation(sx + side * 11.4, sy + 4.8, sz)
            .setFriction(0.25)
            .setRestitution(0.15),
          staticBody
        );
      }

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 1.5), glowMat);
      trim.position.set(sx + side * 11.4, sy + 9.4, sz);
      this.scene.add(trim);
    }

    const truss = new THREE.Mesh(new THREE.BoxGeometry(24.2, 2.8, 1.6), steelMat);
    truss.position.set(sx, sy + 9.0, sz);
    truss.castShadow = true;
    this.scene.add(truss);

    const bannerTex = createBannerTexture('HORIZON CIRCUIT', 'GRAND PRIX TIME ATTACK');
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.45 });
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(21.5, 2.4), bannerMat);
    frontFace.position.set(sx, sy + 9.0, sz + 0.84);
    this.scene.add(frontFace);
    const backFace = frontFace.clone();
    backFace.rotation.y = Math.PI;
    backFace.position.set(sx, sy + 9.0, sz - 0.84);
    this.scene.add(backFace);

    // 5 overhead start signal lights
    for (let i = -2; i <= 2; i++) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.45), greenLightMat);
      light.position.set(sx + i * 2.4, sy + 7.1, sz + 0.72);
      this.scene.add(light);
    }

    // Covered Grandstand Bleachers along East edge of pit straight
    const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const gx = sx - 28;
    const gz = 420;
    const gy = getTerrainHeight(gx, gz);
    for (let t = 0; t < 4; t++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4 + t * 1.1, 68), standMat);
      tier.position.set(gx - t * 2.8, gy + (1.4 + t * 1.1) * 0.5, gz);
      tier.castShadow = true;
      tier.receiveShadow = true;
      this.scene.add(tier);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 72), roofMat);
    roof.position.set(gx - 3.6, gy + 8.6, gz);
    roof.rotation.z = -0.14;
    roof.castShadow = true;
    this.scene.add(roof);

    // Steel structural pillars supporting the grandstand roof
    for (let pz = gz - 30; pz <= gz + 30; pz += 15) {
      const rearCol = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.6, 0.65), steelMat);
      rearCol.position.set(gx - 9.2, gy + 4.8, pz);
      rearCol.castShadow = true;
      this.scene.add(rearCol);
      const midCol = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.0, 0.55), steelMat);
      midCol.position.set(gx - 1.2, gy + 4.0, pz);
      this.scene.add(midCol);
    }
    if (RAPIER && world && staticBody) {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(6.4, 4.5, 34.5)
          .setTranslation(gx - 4.2, gy + 4.5, gz)
          .setFriction(0.28)
          .setRestitution(0.12),
        staticBody
      );
    }
  }

  _buildBarriers(RAPIER, world, staticBody) {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const pts = this.pts;
    const halfW = this.road.width * 0.5 + 3.2;

    const geo = new THREE.BoxGeometry(0.45, 0.78, 1);
    const inst = new THREE.InstancedMesh(geo, wallMat, pts.length * 2);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let idx = 0;

    for (const side of [-1, 1]) {
      for (let i = 0; i < pts.length - 1; i += 2) {
        const a = pts[i];
        const b = pts[Math.min(pts.length - 1, i + 2)];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.25) continue;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const nx = -a.tz;
        const nz = a.tx;
        const bx = (a.x + b.x) * 0.5 + nx * side * halfW;
        const bz = (a.z + b.z) * 0.5 + nz * side * halfW;

        // Leave wide clean opening for City access road & paddock entrance (east side only!)
        if (bx > -342 && Math.hypot(bx - (-333), bz - 460) < 16) continue;

        const by = ((a.y ?? getTerrainHeight(bx, bz)) + (b.y ?? getTerrainHeight(bx, bz))) * 0.5;
        dummy.position.set(bx, by + 0.46, bz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, segLen + 0.3);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        inst.setColorAt(idx, c.setHex(i % 4 === 0 ? 0xdc2626 : 0xf1f5f9));
        idx++;

        // Solid rotated barrier collider matching visual height (zero ghost wall!)
        e.set(0, yaw, 0, 'YXZ');
        q.setFromEuler(e);
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.28, 0.44, (segLen + 0.4) * 0.5)
            .setTranslation(bx, by + 0.46, bz)
            .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
            .setFriction(0.16)
            .setRestitution(0.14),
          staticBody
        );
      }
    }
    inst.count = idx;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.scene.add(inst);
  }

  _buildCheckpoints() {
    // 6 evenly spaced checkpoints around the closed GP circuit
    const total = this.pts.length - 1;
    const count = 6;
    for (let k = 0; k < count; k++) {
      const p = this.pts[Math.floor((k / count) * total)];
      this.checkpoints.push({ index: k, x: p.x, z: p.z, radius: 22 });
    }
    // Make checkpoint 0 match exact Start/Finish line
    this.checkpoints[0].x = -345;
    this.checkpoints[0].z = 492;
  }

  update(dt, playerPos) {
    this._lastLapCompletedEvent = null;
    if (this.checkpoints.length === 0) return this.getHudState();

    // Detect if player is inside Horizon Circuit grounds
    this.onTrack =
      playerPos.x < -290 && playerPos.x > -690 && playerPos.z > 275 && playerPos.z < 625;

    if (!this.onTrack) {
      return this.getHudState();
    }

    if (this.lapActive) {
      this.lapTime += dt;
    }

    const cp = this.checkpoints[this.nextCheckpoint];
    const distSq = (playerPos.x - cp.x) ** 2 + (playerPos.z - cp.z) ** 2;
    if (distSq <= cp.radius * cp.radius) {
      if (this.nextCheckpoint === 0) {
        if (this.lapActive && this.lapTime > 8.0) {
          this.lapCount += 1;
          const isBest = this.bestLap === null || this.lapTime < this.bestLap;
          if (isBest) this.bestLap = this.lapTime;
          this._lastLapCompletedEvent = {
            lap: this.lapCount,
            time: this.lapTime,
            isBest,
          };
        }
        this.lapActive = true;
        this.lapTime = 0;
        this.nextCheckpoint = 1;
      } else {
        this.nextCheckpoint = (this.nextCheckpoint + 1) % this.checkpoints.length;
      }
    }

    // Allow starting timer immediately on first drive across Start/Finish line
    if (!this.lapActive) {
      const startCp = this.checkpoints[0];
      const sd = (playerPos.x - startCp.x) ** 2 + (playerPos.z - startCp.z) ** 2;
      if (sd <= startCp.radius * startCp.radius) {
        this.lapActive = true;
        this.lapTime = 0;
        this.nextCheckpoint = 1;
      }
    }

    return this.getHudState();
  }

  resetTimer() {
    this.lapActive = false;
    this.lapTime = 0;
    this.nextCheckpoint = 1;
  }

  getHudState() {
    return {
      onTrack: this.onTrack,
      lapActive: this.lapActive,
      lapCount: this.lapCount,
      lapTime: this.lapTime,
      bestLap: this.bestLap,
      nextCheckpoint: this.nextCheckpoint,
      totalCheckpoints: this.checkpoints.length,
      completedEvent: this._lastLapCompletedEvent,
    };
  }
}
