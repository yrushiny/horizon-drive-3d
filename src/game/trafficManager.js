import * as THREE from 'three';
import { TRAFFIC_ADJ, TRAFFIC_NODES, TrafficLightController } from './trafficGraph.js';
import { createTrafficVehicleMesh } from './trafficMeshes.js';
import { getTerrainHeight } from './terrain.js';

const _q = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const VEHICLE_TYPES = ['car', 'car', 'suv', 'car', 'motorcycle', 'truck', 'bus', 'suv'];

function getLaneOffset(roadType, lanes, laneSlot) {
  if (roadType === 'highway') {
    return laneSlot === 1 ? 7.4 : 3.2;
  }
  if (roadType === 'city') {
    if (lanes >= 4) return laneSlot === 1 ? 6.2 : 2.6;
    return 3.4;
  }
  return 2.1; // narrow village 2-lane road
}

function getRoadSpeedLimitMs(roadType, vehicleMaxKmh) {
  const baseKmh =
    roadType === 'highway'
      ? 92
      : roadType === 'village'
        ? 36
        : 46;
  return Math.min(baseKmh, vehicleMaxKmh * (roadType === 'highway' ? 1.85 : 1.0)) / 3.6;
}

function computeEdgeGeom(fromId, toId, laneSlot) {
  const a = TRAFFIC_NODES[fromId];
  const b = TRAFFIC_NODES[toId];
  const edge = TRAFFIC_ADJ.get(fromId)?.find((e) => e.to === toId);
  if (!a || !b || !edge) {
    throw new Error(`Invalid traffic edge: ${fromId} -> ${toId}`);
  }
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const fx = dx / len;
  const fz = dz / len;
  // Right-hand driving normal
  const rx = -fz;
  const rz = fx;
  const offset = getLaneOffset(edge.roadType, edge.lanes, laneSlot);
  return {
    a,
    b,
    edge,
    len,
    fx,
    fz,
    rx,
    rz,
    offset,
    axis: Math.abs(fz) >= Math.abs(fx) ? 'NS' : 'EW',
  };
}

/**
 * Manages ambient AI traffic across City, Highway, and Village:
 * - Lane following with right-hand offset
 * - Smooth Bezier cornering at intersections
 * - Red/amber traffic-light compliance
 * - Forward headway & obstacle avoidance (including player vehicle)
 * - Real Rapier kinematic collision bodies
 * - Distance-based visual optimization for Android
 */
export class TrafficManager {
  constructor(scene, RAPIER, world, trafficLightMeshes, isMobile = false) {
    this.scene = scene;
    this.RAPIER = RAPIER;
    this.world = world;
    this.lightController = new TrafficLightController(trafficLightMeshes);
    this.agents = [];

    const count = isMobile ? 14 : 22;
    this._spawnTraffic(count);
  }

  _spawnTraffic(count) {
    // Seed routes across all three regions so the entire map feels alive
    const seedRoutes = [
      ['c_00', 'c_n0'], ['c_n0', 'c_00'], ['c_s0', 'c_sw'], ['c_w0', 'c_00'],
      ['c_00', 'c_e0'], ['c_e0', 'c_ne'], ['c_ne', 'c_n0'], ['c_nw', 'c_w0'],
      ['c_w0', 'c_sw'], ['c_sw', 'c_s0'], ['c_se', 'c_e0'],
      ['c_n0', 'hc_1'], ['hc_1', 'hc_2'], ['hc_2', 'foothill'],
      ['c_ne', 'he_1'], ['he_1', 'he_2'], ['he_2', 'he_3'],
      ['c_nw', 'hw_1'], ['hw_1', 'hw_2'], ['hw_2', 'hw_3'],
      ['hc_1', 'v_0'], ['v_0', 'v_n'],
    ];

    for (let i = 0; i < count; i++) {
      const type = VEHICLE_TYPES[i % VEHICLE_TYPES.length];
      const meshInfo = createTrafficVehicleMesh(type, i);
      this.scene.add(meshInfo.root);

      const [fromId, toId] = seedRoutes[i % seedRoutes.length];
      const laneSlot = type === 'truck' || type === 'bus' ? 1 : i % 2;
      const geom = computeEdgeGeom(fromId, toId, laneSlot);

      // Spread along edge while avoiding player spawn (0, 540)
      let progress = ((i * 0.37) % 0.72 + 0.14) * geom.len;
      let px = geom.a.x + geom.fx * progress + geom.rx * geom.offset;
      let pz = geom.a.z + geom.fz * progress + geom.rz * geom.offset;
      if (Math.hypot(px - 0, pz - 540) < 28) {
        progress = Math.max(18, geom.len * 0.18);
        px = geom.a.x + geom.fx * progress + geom.rx * geom.offset;
        pz = geom.a.z + geom.fz * progress + geom.rz * geom.offset;
      }

      const yaw = Math.atan2(-geom.fx, -geom.fz);
      const py = getTerrainHeight(px, pz);

      // Kinematic Rapier rigid body for real collision with player car
      const bodyDesc = this.RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(px, py, pz);
      const body = this.world.createRigidBody(bodyDesc);
      const colliderDesc = this.RAPIER.ColliderDesc.cuboid(
        meshInfo.halfWidth,
        meshInfo.halfHeight,
        meshInfo.length * 0.5
      )
        .setTranslation(0, meshInfo.halfHeight + 0.08, 0)
        .setFriction(0.35)
        .setRestitution(0.2);
      this.world.createCollider(colliderDesc, body);

      _euler.set(0, yaw, 0, 'YXZ');
      _q.setFromEuler(_euler);
      body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });

      meshInfo.root.position.set(px, py, pz);
      meshInfo.root.rotation.y = yaw;

      this.agents.push({
        id: i,
        type,
        meshInfo,
        body,
        fromId,
        toId,
        laneSlot,
        geom,
        s: progress,
        turning: false,
        turnT: 0,
        turnDurationDist: 14,
        p0: { x: 0, z: 0 },
        p1: { x: 0, z: 0 },
        p2: { x: 0, z: 0 },
        nextFromId: '',
        nextToId: '',
        nextGeom: null,
        x: px,
        y: py,
        z: pz,
        yaw,
        pitch: 0,
        fx: geom.fx,
        fz: geom.fz,
        speed: getRoadSpeedLimitMs(geom.edge.roadType, meshInfo.maxSpeedKmh) * 0.75,
        wheelSpin: 0,
        braking: false,
      });
    }
  }

  _pickNextEdge(currId, prevId, laneSlot) {
    const options = TRAFFIC_ADJ.get(currId) || [];
    const forwardOpts = options.filter((o) => o.to !== prevId);
    const pool = forwardOpts.length > 0 ? forwardOpts : options;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return {
      fromId: currId,
      toId: chosen.to,
      geom: computeEdgeGeom(currId, chosen.to, laneSlot),
    };
  }

  stepPhysics(dt, playerVehicle) {
    this.lightController.update(dt);

    const playerX = playerVehicle.position.x;
    const playerZ = playerVehicle.position.z;

    for (const agent of this.agents) {
      const cornerMargin = agent.geom.edge.roadType === 'village' ? 7.5 : 10.5;
      const stopLineS = Math.max(8, agent.geom.len - 13.5);

      // Desired cruising speed for current road
      let targetSpeed = getRoadSpeedLimitMs(
        agent.geom.edge.roadType,
        agent.meshInfo.maxSpeedKmh
      );

      // Slow slightly for turns
      if (agent.turning) {
        targetSpeed = Math.min(targetSpeed, 8.5);
      }

      // 1. Traffic light check when approaching signalized intersection
      const destNode = TRAFFIC_NODES[agent.toId];
      if (!agent.turning && destNode?.lightId) {
        const signal = this.lightController.getSignalForIntersection(
          destNode.lightId,
          agent.geom.axis
        );
        if (signal !== 'green') {
          const distToStop = stopLineS - agent.s;
          if (distToStop > -1.5 && distToStop < 28) {
            const slowFactor = Math.max(0, (distToStop - 1.5) / 26.5);
            targetSpeed = Math.min(targetSpeed, targetSpeed * slowFactor * slowFactor);
            if (distToStop <= 2.2) targetSpeed = 0;
          }
        }
      }

      // 2. Forward collision / headway avoidance (other traffic + player car)
      let minGap = Infinity;
      let leadSpeed = targetSpeed;

      const checkObstacle = (ox, oz, oHalfW, oHalfL, oSpeed) => {
        const dx = ox - agent.x;
        const dz = oz - agent.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 1150) return; // > 34m skip

        const proj = dx * agent.fx + dz * agent.fz;
        if (proj <= 0) return;

        const lat = Math.abs(dx * -agent.fz + dz * agent.fx);
        if (lat < agent.meshInfo.halfWidth + oHalfW + 0.85) {
          const gap = proj - (agent.meshInfo.length * 0.5 + oHalfL);
          if (gap < minGap) {
            minGap = gap;
            leadSpeed = oSpeed;
          }
        }
      };

      // Player car obstacle check
      checkObstacle(playerX, playerZ, 0.98, 2.2, Math.max(0, playerVehicle.forwardSpeed));

      // Other AI vehicles
      for (const other of this.agents) {
        if (other.id === agent.id) continue;
        checkObstacle(
          other.x,
          other.z,
          other.meshInfo.halfWidth,
          other.meshInfo.length * 0.5,
          other.speed
        );
      }

      if (minGap < 24) {
        if (minGap <= 3.8) {
          targetSpeed = 0;
        } else {
          const gapFactor = THREE.MathUtils.clamp((minGap - 3.8) / 20.2, 0, 1);
          const safeFollow = leadSpeed + (targetSpeed - leadSpeed) * gapFactor;
          targetSpeed = Math.min(targetSpeed, Math.max(0, safeFollow * gapFactor));
        }
      }

      // 3. Smooth acceleration / braking
      const prevSpeed = agent.speed;
      if (agent.speed < targetSpeed) {
        const accel = agent.type === 'truck' || agent.type === 'bus' ? 2.6 : 4.2;
        agent.speed = Math.min(targetSpeed, agent.speed + accel * dt);
        agent.braking = false;
      } else {
        const decel = targetSpeed === 0 ? 10.5 : 7.5;
        agent.speed = Math.max(targetSpeed, agent.speed - decel * dt);
        agent.braking = prevSpeed - agent.speed > 0.02 || agent.speed < 0.35;
      }

      // 4. Advance position along lane or Bezier intersection turn
      const moveDist = agent.speed * dt;
      if (!agent.turning) {
        agent.s += moveDist;
        const turnStartS = agent.geom.len - cornerMargin;

        if (agent.s >= turnStartS) {
          // Prepare smooth quadratic Bezier turn onto next edge
          const next = this._pickNextEdge(agent.toId, agent.fromId, agent.laneSlot);
          const p0x = agent.geom.a.x + agent.geom.fx * turnStartS + agent.geom.rx * agent.geom.offset;
          const p0z = agent.geom.a.z + agent.geom.fz * turnStartS + agent.geom.rz * agent.geom.offset;

          const nextStartS = next.geom.edge.roadType === 'village' ? 7.5 : 10.5;
          const p2x = next.geom.a.x + next.geom.fx * nextStartS + next.geom.rx * next.geom.offset;
          const p2z = next.geom.a.z + next.geom.fz * nextStartS + next.geom.rz * next.geom.offset;

          // Control point near intersection center offset slightly
          const p1x = agent.geom.b.x + (agent.geom.rx * agent.geom.offset + next.geom.rx * next.geom.offset) * 0.35;
          const p1z = agent.geom.b.z + (agent.geom.rz * agent.geom.offset + next.geom.rz * next.geom.offset) * 0.35;

          const chord = Math.hypot(p2x - p0x, p2z - p0z);
          agent.turning = true;
          agent.turnT = 0;
          agent.turnDurationDist = Math.max(6, chord * 1.15);
          agent.p0 = { x: p0x, z: p0z };
          agent.p1 = { x: p1x, z: p1z };
          agent.p2 = { x: p2x, z: p2z };
          agent.nextFromId = next.fromId;
          agent.nextToId = next.toId;
          agent.nextGeom = next.geom;
        } else {
          agent.x = agent.geom.a.x + agent.geom.fx * agent.s + agent.geom.rx * agent.geom.offset;
          agent.z = agent.geom.a.z + agent.geom.fz * agent.s + agent.geom.rz * agent.geom.offset;
          agent.fx = agent.geom.fx;
          agent.fz = agent.geom.fz;
          agent.yaw = Math.atan2(-agent.fx, -agent.fz);
        }
      }

      if (agent.turning) {
        agent.turnT += moveDist / agent.turnDurationDist;
        if (agent.turnT >= 1) {
          agent.turning = false;
          agent.fromId = agent.nextFromId;
          agent.toId = agent.nextToId;
          agent.geom = agent.nextGeom;
          agent.s = agent.geom.edge.roadType === 'village' ? 7.5 : 10.5;
          agent.x = agent.geom.a.x + agent.geom.fx * agent.s + agent.geom.rx * agent.geom.offset;
          agent.z = agent.geom.a.z + agent.geom.fz * agent.s + agent.geom.rz * agent.geom.offset;
          agent.fx = agent.geom.fx;
          agent.fz = agent.geom.fz;
          agent.yaw = Math.atan2(-agent.fx, -agent.fz);
        } else {
          const u = 1 - agent.turnT;
          const t = agent.turnT;
          agent.x = u * u * agent.p0.x + 2 * u * t * agent.p1.x + t * t * agent.p2.x;
          agent.z = u * u * agent.p0.z + 2 * u * t * agent.p1.z + t * t * agent.p2.z;

          // Tangent derivative of quadratic Bezier
          const tx = 2 * u * (agent.p1.x - agent.p0.x) + 2 * t * (agent.p2.x - agent.p1.x);
          const tz = 2 * u * (agent.p1.z - agent.p0.z) + 2 * t * (agent.p2.z - agent.p1.z);
          const tLen = Math.hypot(tx, tz) || 1;
          agent.fx = tx / tLen;
          agent.fz = tz / tLen;
          agent.yaw = Math.atan2(-agent.fx, -agent.fz);
        }
      }

      // Conforming terrain height & slope pitch
      const yNow = getTerrainHeight(agent.x, agent.z);
      const yAhead = getTerrainHeight(agent.x + agent.fx * 2.0, agent.z + agent.fz * 2.0);
      const yBehind = getTerrainHeight(agent.x - agent.fx * 2.0, agent.z - agent.fz * 2.0);
      agent.y = yNow;
      agent.pitch = Math.atan2(yAhead - yBehind, 4.0);

      // Sync kinematic Rapier body
      agent.body.setNextKinematicTranslation({ x: agent.x, y: agent.y, z: agent.z });
      _euler.set(agent.pitch, agent.yaw, 0, 'YXZ');
      _q.setFromEuler(_euler);
      agent.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    }
  }

  syncVisuals(frameDt, playerPos) {
    for (const agent of this.agents) {
      const m = agent.meshInfo;

      // Distance culling optimization for Android & smooth frame pacing
      const distSq =
        (agent.x - playerPos.x) * (agent.x - playerPos.x) +
        (agent.z - playerPos.z) * (agent.z - playerPos.z);
      if (distSq > 122500) { // > 350m hide distant traffic meshes
        m.root.visible = false;
        continue;
      }

      m.root.visible = true;
      m.root.position.set(agent.x, agent.y, agent.z);
      m.root.rotation.order = 'YXZ';
      m.root.rotation.y = agent.yaw;
      m.root.rotation.x = agent.pitch;

      agent.wheelSpin += agent.speed * 2.4 * frameDt;
      for (const w of m.wheels) {
        w.rotation.x = -agent.wheelSpin;
      }
      m.brakeMat.emissiveIntensity = agent.braking ? 3.5 : 0.6;
    }
  }
}
