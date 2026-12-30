import * as THREE from 'three';
import { ROAD_PATHS, searchRoadSurface } from './worldData.js';
import { getTerrainHeight } from './terrain.js';

/**
 * Phase 9 — Free-Roam Navigation, Speed Traps & 30-Second Instant Replay:
 * - Click-to-waypoint GPS pin on the expanded world map + glowing 3D beacon & road chevrons
 * - 4 roadside Speed Trap arches on expressways/bridge recording personal best km/h
 * - Lightweight 30s ring-buffer replay recorder & playback controller
 */
export class GPSSystem {
  constructor(scene, onTrapTriggered) {
    this.scene = scene;
    this.onTrapTriggered = onTrapTriggered;
    this.waypoint = null; // { x, z, route: [{x,y,z}] }
    this.time = 0;

    // 3D Waypoint cyan pillar + floating ring
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 160, 16, 1, true), beamMat);
    this.beam.visible = false;
    this.scene.add(this.beam);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.4, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    this.ring.visible = false;
    this.scene.add(this.ring);

    // Floating cyan route chevron breadcrumbs rendered as a crisp glowing Line
    this.routeLine = null;
    this.routeMat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.88 });

    // --- 4 Roadside Free-Roam Speed Traps (posts strictly clear of lanes!) ---
    this.speedTraps = [
      { id: 'trap_central', name: 'Central Expressway', roadId: 'express_central', t: 0.56, cooldown: 0 },
      { id: 'trap_coast', name: 'Bayshore Expressway', roadId: 'express_coastal_east', t: 0.65, cooldown: 0 },
      { id: 'trap_bridge', name: 'Suspension Bridge', roadId: 'se_island_bridge', t: 0.52, cooldown: 0 },
      { id: 'trap_west', name: 'Horizon Expressway', roadId: 'express_west_ring', t: 0.48, cooldown: 0 },
    ];
    this._buildSpeedTraps();

    // --- 30-second Instant Replay ring buffer (sampled at 20 Hz = 600 frames!) ---
    this.replayMax = 600;
    this.replayBuffer = [];
    this._replayAccum = 0;
    this.isReplaying = false;
    this._replayIdx = 0;
    this._replayTimer = 0;
  }

  _buildSpeedTraps() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.35 });
    const camMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.8 });

    for (const tr of this.speedTraps) {
      const road = ROAD_PATHS.find((r) => r.id === tr.roadId);
      if (!road || road.points.length < 4) continue;
      const idx = Math.floor(road.points.length * tr.t);
      const p = road.points[idx];
      const prev = road.points[idx - 1];
      const next = road.points[idx + 1];
      const tl = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
      const yaw = Math.atan2((next.x - prev.x) / tl, (next.z - prev.z) / tl);
      const ry = (p.y ?? getTerrainHeight(p.x, p.z)) + 0.08;
      const off = road.width * 0.5 + 3.2;

      const g = new THREE.Group();
      g.position.set(p.x, ry, p.z);
      g.rotation.y = yaw;
      for (const s of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8), poleMat);
        pole.position.set(s * off, 3.1, 0);
        const cam = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.5), camMat);
        cam.position.set(s * (off - 0.35), 5.6, 0);
        g.add(pole, cam);
      }
      this.scene.add(g);

      tr.x = p.x;
      tr.z = p.z;
      tr.halfW = road.width * 0.5 + 2.5;
    }
  }

  setWaypoint(wx, wz, playerX, playerZ) {
    const snapped = searchRoadSurface(wx, wz);
    const tx = wx;
    const tz = wz;
    const gy = Math.max(getTerrainHeight(tx, tz), snapped.road ? snapped.roadY : -999);

    // Build clean 24-step ground-hugging road-snapped guide ribbon from player -> waypoint
    const route = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const rx = playerX + (tx - playerX) * f;
      const rz = playerZ + (tz - playerZ) * f;
      const rs = searchRoadSurface(rx, rz);
      const ry = Math.max(getTerrainHeight(rx, rz), rs.road ? rs.roadY : -999) + 1.15;
      route.push({ x: rx, y: ry, z: rz });
    }

    this.waypoint = { x: tx, z: tz, y: gy, route };
    this.beam.position.set(tx, gy + 80, tz);
    this.beam.visible = true;
    this.ring.position.set(tx, gy + 0.35, tz);
    this.ring.visible = true;

    if (this.routeLine) {
      this.routeLine.geometry.dispose();
      this.scene.remove(this.routeLine);
    }
    const pts = route.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.routeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.routeMat);
    this.scene.add(this.routeLine);
    return this.waypoint;
  }

  clearWaypoint() {
    this.waypoint = null;
    this.beam.visible = false;
    this.ring.visible = false;
    if (this.routeLine) {
      this.routeLine.geometry.dispose();
      this.scene.remove(this.routeLine);
      this.routeLine = null;
    }
  }

  startReplay() {
    if (this.replayBuffer.length < 15) return false;
    this.isReplaying = true;
    this._replayIdx = 0;
    this._replayTimer = 0;
    return true;
  }

  stopReplay() {
    this.isReplaying = false;
  }

  update(dt, vehicle, speedTrapBests = {}, onSaveBest = null) {
    this.time += dt;

    // 1. Record 20 Hz ring-buffer replay snapshots while driving
    if (!this.isReplaying && vehicle) {
      this._replayAccum += dt;
      if (this._replayAccum >= 0.05) {
        this._replayAccum = 0;
        this.replayBuffer.push({
          x: vehicle.position.x,
          y: vehicle.position.y,
          z: vehicle.position.z,
          qx: vehicle.quaternion.x,
          qy: vehicle.quaternion.y,
          qz: vehicle.quaternion.z,
          qw: vehicle.quaternion.w,
        });
        if (this.replayBuffer.length > this.replayMax) this.replayBuffer.shift();
      }
    }

    // 2. Waypoint pulse & auto-arrival clear
    if (this.waypoint && vehicle) {
      const s = 1 + Math.sin(this.time * 4.5) * 0.14;
      this.ring.scale.set(s, 1, s);
      const dist = Math.hypot(vehicle.position.x - this.waypoint.x, vehicle.position.z - this.waypoint.z);
      if (dist < 26) {
        this.clearWaypoint();
        this.onTrapTriggered?.('ARRIVED AT WAYPOINT');
      }
    }

    // 3. Check 4 highway speed traps
    if (!this.isReplaying && vehicle) {
      for (const tr of this.speedTraps) {
        if (tr.cooldown > 0) { tr.cooldown -= dt; continue; }
        if (tr.x === undefined) continue;
        const d = Math.hypot(vehicle.position.x - tr.x, vehicle.position.z - tr.z);
        if (d < tr.halfW && vehicle.speedKmh > 60) {
          tr.cooldown = 8.0;
          const kmh = Math.round(vehicle.speedKmh);
          const prevBest = speedTrapBests[tr.id] || 0;
          if (kmh > prevBest) {
            speedTrapBests[tr.id] = kmh;
            onSaveBest?.();
            this.onTrapTriggered?.(`SPEED TRAP · ${tr.name}: ${kmh} KM/H (NEW PB!)`);
          } else {
            this.onTrapTriggered?.(`SPEED TRAP · ${tr.name}: ${kmh} KM/H (Best: ${prevBest})`);
          }
        }
      }
    }
  }

  sampleReplayFrame(dt, carMesh, camera) {
    if (!this.isReplaying || this.replayBuffer.length === 0) return false;
    this._replayTimer += dt;
    while (this._replayTimer >= 0.05) {
      this._replayTimer -= 0.05;
      this._replayIdx++;
      if (this._replayIdx >= this.replayBuffer.length) {
        this.isReplaying = false;
        return false;
      }
    }
    const f = this.replayBuffer[this._replayIdx];
    if (carMesh?.root) {
      carMesh.root.position.set(f.x, f.y, f.z);
      carMesh.root.quaternion.set(f.qx, f.qy, f.qz, f.qw);
    }
    // Sweeping low cinematic trackside-orbit replay camera!
    const ang = this._replayIdx * 0.025;
    camera.position.set(f.x + Math.cos(ang) * 9.5, f.y + 2.6, f.z + Math.sin(ang) * 9.5);
    camera.lookAt(f.x, f.y + 0.9, f.z);
    return true;
  }
}
