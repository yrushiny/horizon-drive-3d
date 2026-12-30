import * as THREE from 'three';
import { TrafficLightController, buildTrafficRoutes, sampleRouteAt } from './trafficGraph.js';
import { createTrafficVehicleMesh, setTrafficHeadlightPoolIntensity } from './trafficMeshes.js';
import { INTERSECTIONS, searchRoadSurface } from './worldData.js';
import { getTerrainHeight } from './terrain.js';

const VEHICLE_TYPES = ['car', 'car', 'suv', 'car', 'motorcycle', 'truck', 'bus', 'suv'];
const AI_MASS = {
  motorcycle: 220,
  car: 1380,
  suv: 2150,
  truck: 5500,
  bus: 9200,
};

const SIGNALIZED = INTERSECTIONS.filter((it) => it.hasLights);

function getLaneOffset(route, laneSlot) {
  if (route.isRoundabout) {
    return laneSlot === 1 ? 2.4 : -1.8;
  }
  const halfW = route.width * 0.5;
  if (route.roadType === 'highway') {
    if (route.design === 'bridge') return laneSlot === 1 ? 7.6 : 3.2;
    const inner = 4.8;
    const outer = Math.min(halfW - 3.2, 10.6);
    return laneSlot === 1 ? outer : inner;
  }
  if (route.roadType === 'city') {
    if (route.lanes >= 4) return laneSlot === 1 ? Math.min(halfW - 2.6, 6.2) : 2.6;
    return Math.min(halfW - 2.4, 3.2);
  }
  // Rural / village / touge roads: keep vehicles comfortably inside right lane
  return Math.max(1.8, route.width * 0.23);
}

function getRoadSpeedLimitMs(roadType, vehicleMaxKmh) {
  const baseKmh =
    roadType === 'highway'
      ? 86
      : roadType === 'village'
        ? 40
        : 44;
  return Math.min(baseKmh, vehicleMaxKmh * (roadType === 'highway' ? 1.85 : 1.0)) / 3.6;
}

/**
 * Exact 2D Oriented Bounding Box (SAT) overlap test!
 * Zero side gaps on long buses/trucks, exact MTV normal (from B toward A),
 * and approximate contact point for angular momentum transfer.
 */
function checkOBBOverlap(ax, az, afx, afz, ahw, ahl, bx, bz, bfx, bfz, bhw, bhl) {
  const arx = -afz;
  const arz = afx;
  const brx = -bfz;
  const brz = bfx;
  const dx = ax - bx;
  const dz = az - bz;

  const axes = [
    [afx, afz],
    [arx, arz],
    [bfx, bfz],
    [brx, brz],
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];
    const projA =
      ahl * Math.abs(afx * ux + afz * uz) + ahw * Math.abs(arx * ux + arz * uz);
    const projB =
      bhl * Math.abs(bfx * ux + bfz * uz) + bhw * Math.abs(brx * ux + brz * uz);
    const dist = Math.abs(dx * ux + dz * uz);
    const overlap = projA + projB - dist;
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
      bestNx = ux * sign;
      bestNz = uz * sign;
    }
  }

  // Approximate contact point halfway into overlap along MTV normal from box centers
  const cpX = (ax + bx) * 0.5;
  const cpZ = (az + bz) * 0.5;
  return { overlap: minOverlap, nx: bestNx, nz: bestNz, cpX, cpZ };
}

function getRoadSurfaceHeight(x, z) {
  const s = searchRoadSurface(x, z);
  if (s.road && s.dist <= s.halfW + 3.0) {
    const layer = s.road.layer ?? (s.road.design === 'roundabout' ? 3 : 2);
    const off = layer === 4 ? 0.05 : layer === 3 ? 0.04 : layer === 2 ? 0.035 : layer === 1 ? 0.03 : 0.02;
    return s.roadY + off;
  }
  return getTerrainHeight(x, z);
}

const _fwd = new THREE.Vector3();

/**
 * Ambient AI traffic following exact ROAD_PATHS splines & circular roundabout rings:
 * - Zero cutting across grass/forest or driving through roundabout islands
 * - AI wheels grounded flush on rendered asphalt (roadY + layerOffset)
 * - Exact 2D OBB (SAT) collision solver with per-pair broadphase (no bus/truck clipping!)
 * - Newton's 3rd law symmetric momentum exchange + applyImpulseAtPoint for real corner spin
 * - Pairwise AI-vs-AI collision separation during knockback
 */
export class TrafficManager {
  constructor(scene, RAPIER, world, trafficLightMeshes, isMobile = false) {
    this.scene = scene;
    this.lightController = new TrafficLightController(trafficLightMeshes);
    this.network = buildTrafficRoutes();
    this.agents = [];

    const count = isMobile ? 12 : 20;
    this._spawnTraffic(count);
  }

  _spawnTraffic(count) {
    const { routes, routeById } = this.network;
    const preferredIds = [
      'city_sakura_ave',
      'city_center_ave',
      'city_harbor_blvd',
      'city_north_ring',
      'city_downtown_south',
      'city_west_blvd',
      'city_west_ave',
      'city_east_ave',
      'city_east_blvd',
      'city_far_east_ave',
      'express_central',
      'express_coastal_east',
      'express_coastal_north',
      'express_west_ring',
      'se_island_bridge',
      'coastal_south_link',
      'valley_sakura_east',
      'valley_emerald_lake',
      'rural_east_highlands',
    ].filter((id) => routeById.has(id));

    for (let i = 0; i < count; i++) {
      const type = VEHICLE_TYPES[i % VEHICLE_TYPES.length];
      const meshInfo = createTrafficVehicleMesh(type, i);
      this.scene.add(meshInfo.root);

      const routeId = preferredIds[i % preferredIds.length];
      let routeIdx = routeById.get(routeId) ?? 0;
      let route = routes[routeIdx];

      // Keep heavy trucks & buses off narrow village lanes
      if ((type === 'bus' || type === 'truck') && route.roadType === 'village') {
        routeIdx = routeById.get('express_central') ?? routeIdx;
        route = routes[routeIdx];
      }

      const dir = i % 2 === 0 ? 1 : -1;
      const laneSlot = type === 'truck' || type === 'bus' ? 1 : i % 2;
      const offset = getLaneOffset(route, laneSlot);
      let s = ((i * 0.37) % 0.7 + 0.15) * route.totalLen;
      let sample = sampleRouteAt(route, s, dir);
      let px = sample.x + sample.rx * offset;
      let pz = sample.z + sample.rz * offset;

      // Keep spawn area (0, 540) clear
      if (Math.hypot(px, pz - 540) < 38) {
        s = Math.min(route.totalLen - 12, s + 65);
        sample = sampleRouteAt(route, s, dir);
        px = sample.x + sample.rx * offset;
        pz = sample.z + sample.rz * offset;
      }

      const yaw = Math.atan2(-sample.fx, -sample.fz);
      meshInfo.root.position.set(px, sample.y, pz);
      meshInfo.root.rotation.y = yaw;

      this.agents.push({
        id: i,
        type,
        mass: AI_MASS[type] || 1400,
        meshInfo,
        routeIdx,
        dir,
        s,
        laneSlot,
        offset,
        x: px,
        y: sample.y,
        z: pz,
        yaw,
        pitch: 0,
        fx: sample.fx,
        fz: sample.fz,
        speed: getRoadSpeedLimitMs(route.roadType, meshInfo.maxSpeedKmh) * 0.78,
        wheelSpin: 0,
        braking: false,
        knockVx: 0,
        knockVz: 0,
        knockYawVel: 0,
        knockYaw: 0,
        stunTimer: 0,
        hitCooldown: 0,
        rbAge: 0,
      });
    }
  }

  _advanceToConnectedRoute(agent, atEnd) {
    const { routes, connects } = this.network;
    const currRoute = routes[agent.routeIdx];
    const pool = (atEnd ? connects[agent.routeIdx].atEnd : connects[agent.routeIdx].atStart).filter(
      (c) => {
        const nr = routes[c.routeIdx];
        if ((agent.type === 'bus' || agent.type === 'truck') && nr.roadType === 'village') return false;
        return true;
      }
    );

    if (currRoute.isRoundabout) {
      // Loop smoothly around roundabout until we take an exit after circling briefly
      if (agent.rbAge > 0.32 && pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        agent.routeIdx = pick.routeIdx;
        agent.dir = pick.dir;
        agent.s = pick.s;
        agent.rbAge = 0;
      } else {
        agent.s = 0;
      }
      agent.offset = getLaneOffset(routes[agent.routeIdx], agent.laneSlot);
      return;
    }

    if (pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      agent.routeIdx = pick.routeIdx;
      agent.dir = pick.dir;
      agent.s = pick.s;
      agent.rbAge = 0;
    } else {
      // Smoothly reverse direction only on true outer stub dead-ends
      agent.dir = -agent.dir;
      agent.s = Math.max(2, Math.min(currRoute.totalLen - 2, agent.s));
    }
    agent.offset = getLaneOffset(routes[agent.routeIdx], agent.laneSlot);
  }

  stepPhysics(dt, playerVehicle) {
    this.lightController.update(dt);

    const pTrans = playerVehicle.body.translation();
    const pLinVel = playerVehicle.body.linvel();
    _fwd.set(0, 0, -1).applyQuaternion(playerVehicle.quaternion);
    const pFx = _fwd.x;
    const pFz = _fwd.z;
    const pMass = playerVehicle.spec.mass || 1420;
    const isSuv = playerVehicle.spec.id === 'suv' || playerVehicle.spec.id === 'coupe_suv';
    const pHalfW = isSuv ? 1.02 : 0.96;
    const pHalfL = isSuv ? 2.38 : 2.25;

    const { routes } = this.network;

    for (const agent of this.agents) {
      agent.hitCooldown = Math.max(0, agent.hitCooldown - dt);
      const route = routes[agent.routeIdx];

      if (agent.stunTimer > 0) {
        agent.stunTimer = Math.max(0, agent.stunTimer - dt);
        agent.x += agent.knockVx * dt;
        agent.z += agent.knockVz * dt;
        agent.knockYaw += agent.knockYawVel * dt;
        const damp = Math.exp(-3.4 * dt);
        agent.knockVx *= damp;
        agent.knockVz *= damp;
        agent.knockYawVel *= Math.exp(-4.2 * dt);
        agent.speed *= Math.exp(-2.8 * dt);
        agent.braking = true;
      } else {
        agent.knockYaw *= Math.exp(-3.8 * dt);
        let targetSpeed = getRoadSpeedLimitMs(route.roadType, agent.meshInfo.maxSpeedKmh);
        if (route.isRoundabout) {
          targetSpeed = Math.min(targetSpeed, 10.5);
          agent.rbAge += (agent.speed * dt) / Math.max(10, route.totalLen);
        }

        // Traffic light check along approach
        if (!route.isRoundabout && route.roadType === 'city') {
          const axis = Math.abs(agent.fz) >= Math.abs(agent.fx) ? 'NS' : 'EW';
          for (const inter of SIGNALIZED) {
            const dx = inter.x - agent.x;
            const dz = inter.z - agent.z;
            const fwdDist = dx * agent.fx + dz * agent.fz;
            if (fwdDist > 9 && fwdDist < 34) {
              const latDist = Math.abs(dx * -agent.fz + dz * agent.fx);
              if (latDist < 12) {
                const sig = this.lightController.getSignalForIntersection(inter.id, axis);
                if (sig !== 'green') {
                  const stopDist = fwdDist - 13.5;
                  if (stopDist < 22) {
                    const factor = Math.max(0, stopDist / 22);
                    targetSpeed = Math.min(targetSpeed, targetSpeed * factor * factor);
                    if (stopDist <= 1.8) targetSpeed = 0;
                  }
                }
              }
            }
          }
        }

        // Headway check (player + other traffic)
        let minGap = Infinity;
        let leadSpeed = targetSpeed;
        const checkObstacle = (ox, oz, oHalfW, oHalfL, oSpeed) => {
          const dx = ox - agent.x;
          const dz = oz - agent.z;
          if (dx * dx + dz * dz > 1250) return;
          const proj = dx * agent.fx + dz * agent.fz;
          if (proj <= -1.0) return;
          const lat = Math.abs(dx * -agent.fz + dz * agent.fx);
          if (lat < agent.meshInfo.halfWidth + oHalfW + 0.95) {
            const gap = proj - (agent.meshInfo.length * 0.5 + oHalfL);
            if (gap < minGap) {
              minGap = gap;
              leadSpeed = oSpeed;
            }
          }
        };
        checkObstacle(pTrans.x, pTrans.z, pHalfW, pHalfL, playerVehicle.forwardSpeed);
        for (const other of this.agents) {
          if (other.id === agent.id) continue;
          checkObstacle(other.x, other.z, other.meshInfo.halfWidth, other.meshInfo.length * 0.5, other.speed);
        }

        if (minGap < 25) {
          if (minGap <= 4.0) targetSpeed = 0;
          else {
            const gf = THREE.MathUtils.clamp((minGap - 4.0) / 21.0, 0, 1);
            const safeFollow = Math.max(0, leadSpeed) + (targetSpeed - Math.max(0, leadSpeed)) * gf;
            targetSpeed = Math.min(targetSpeed, Math.max(0, safeFollow * gf));
          }
        }

        const prevSpeed = agent.speed;
        if (agent.speed < targetSpeed) {
          const accel = agent.type === 'truck' || agent.type === 'bus' ? 2.6 : 4.2;
          agent.speed = Math.min(targetSpeed, agent.speed + accel * dt);
          agent.braking = false;
        } else {
          const decel = targetSpeed === 0 ? 11.5 : 8.0;
          agent.speed = Math.max(targetSpeed, agent.speed - decel * dt);
          agent.braking = prevSpeed - agent.speed > 0.02 || agent.speed < 0.35;
        }

        // Advance along exact road spline
        agent.s += agent.speed * dt * agent.dir;
        if (agent.dir > 0 && agent.s >= route.totalLen - 1.5) {
          this._advanceToConnectedRoute(agent, true);
        } else if (agent.dir < 0 && agent.s <= 1.5) {
          this._advanceToConnectedRoute(agent, false);
        }

        const activeRoute = routes[agent.routeIdx];
        const sample = sampleRouteAt(activeRoute, agent.s, agent.dir);
        const laneX = sample.x + sample.rx * agent.offset;
        const laneZ = sample.z + sample.rz * agent.offset;
        const blend = Math.min(1, dt * 7.0);
        agent.x += (laneX - agent.x) * blend;
        agent.z += (laneZ - agent.z) * blend;
        agent.y = sample.y;
        agent.fx = agent.fx + (sample.fx - agent.fx) * blend;
        agent.fz = agent.fz + (sample.fz - agent.fz) * blend;
        const fl = Math.hypot(agent.fx, agent.fz) || 1;
        agent.fx /= fl;
        agent.fz /= fl;
      }

      // --- Exact 2D OBB (SAT) Player <-> AI Collision with Symmetric Momentum Exchange ---
      const aHalfL = agent.meshInfo.length * 0.5;
      const aHalfW = agent.meshInfo.halfWidth;
      const broadR = pHalfL + aHalfL + 1.2;
      const dx = pTrans.x - agent.x;
      const dz = pTrans.z - agent.z;

      if (dx * dx + dz * dz < broadR * broadR) {
        const hit = checkOBBOverlap(
          pTrans.x, pTrans.z, pFx, pFz, pHalfW, pHalfL,
          agent.x, agent.z, agent.fx, agent.fz, aHalfW, aHalfL
        );
        if (hit) {
          const { overlap, nx, nz, cpX, cpZ } = hit;
          const invMp = 1 / pMass;
          const invMa = 1 / agent.mass;
          const invSum = invMp + invMa;

          // Gentle positional separation (velocity impulse handles bounce without shoving into walls)
          const sepScale = Math.min(0.45, overlap * 0.6);
          const sepP = sepScale * (invMp / invSum);
          const sepA = overlap * (invMa / invSum) * 1.02;
          playerVehicle.body.setTranslation(
            { x: pTrans.x + nx * sepP, y: pTrans.y, z: pTrans.z + nz * sepP },
            true
          );
          agent.x -= nx * sepA;
          agent.z -= nz * sepA;

          const aiVx = agent.stunTimer > 0 ? agent.knockVx : agent.fx * agent.speed;
          const aiVz = agent.stunTimer > 0 ? agent.knockVz : agent.fz * agent.speed;
          const rvx = pLinVel.x - aiVx;
          const rvz = pLinVel.z - aiVz;
          const relVn = rvx * nx + rvz * nz;

          if (relVn < 0) {
            const restitution = 0.28;
            // Newton's 3rd law: equal & opposite impulse, generous cap for heavy buses/high speed
            const jMag = Math.min(120000, -(1 + restitution) * relVn / invSum);

            // Apply impulse at world contact point so glancing/corner hits realistically spin player!
            playerVehicle.body.applyImpulseAtPoint(
              { x: nx * jMag, y: 0, z: nz * jMag },
              { x: cpX, y: pTrans.y, z: cpZ },
              true
            );

            const aiPush = jMag * invMa;
            agent.knockVx = aiVx - nx * aiPush;
            agent.knockVz = aiVz - nz * aiPush;
            const lever = (cpX - agent.x) * -nz + (cpZ - agent.z) * nx;
            agent.knockYawVel = THREE.MathUtils.clamp(-lever * aiPush * 0.10, -3.2, 3.2);
            agent.stunTimer = Math.max(agent.stunTimer, 1.8);
            agent.braking = true;

            if (agent.hitCooldown <= 0 && Math.abs(relVn) > 4.5) {
              const dmg = Math.min(14, (Math.abs(relVn) - 4.0) * 0.45);
              playerVehicle.condition = Math.max(10, playerVehicle.condition - dmg);
              agent.hitCooldown = 0.35;
            }
          }
        }
      }

      // Compute final heading + flush road surface height/pitch
      agent.yaw = Math.atan2(-agent.fx, -agent.fz) + agent.knockYaw;
      if (agent.stunTimer > 0) {
        agent.y = getRoadSurfaceHeight(agent.x, agent.z);
      }
      const yAhead = getRoadSurfaceHeight(agent.x + agent.fx * 2.0, agent.z + agent.fz * 2.0);
      const yBehind = getRoadSurfaceHeight(agent.x - agent.fx * 2.0, agent.z - agent.fz * 2.0);
      agent.pitch = Math.atan2(yAhead - yBehind, 4.0);
    }

    // Pairwise AI-vs-AI collision separation so knocked cars never ghost straight through each other
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      for (let j = i + 1; j < this.agents.length; j++) {
        const b = this.agents[j];
        if (a.stunTimer <= 0 && b.stunTimer <= 0) continue;
        const broad = a.meshInfo.length * 0.5 + b.meshInfo.length * 0.5 + 0.5;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        if (dx * dx + dz * dz >= broad * broad) continue;
        const hit = checkOBBOverlap(
          a.x, a.z, a.fx, a.fz, a.meshInfo.halfWidth, a.meshInfo.length * 0.5,
          b.x, b.z, b.fx, b.fz, b.meshInfo.halfWidth, b.meshInfo.length * 0.5
        );
        if (!hit) continue;
        const invA = 1 / a.mass;
        const invB = 1 / b.mass;
        const invSum = invA + invB;
        a.x += hit.nx * hit.overlap * (invA / invSum);
        a.z += hit.nz * hit.overlap * (invA / invSum);
        b.x -= hit.nx * hit.overlap * (invB / invSum);
        b.z -= hit.nz * hit.overlap * (invB / invSum);
      }
    }
  }

  syncVisuals(frameDt, playerPos, showHeadlights = false, isNight = false) {
    this._blinkTime = (this._blinkTime || 0) + frameDt;
    const hazardBlink = Math.sin(this._blinkTime * 9.0) > 0 ? 3.2 : 0.0;
    setTrafficHeadlightPoolIntensity(showHeadlights, isNight);

    for (const agent of this.agents) {
      const m = agent.meshInfo;
      const distSq =
        (agent.x - playerPos.x) * (agent.x - playerPos.x) +
        (agent.z - playerPos.z) * (agent.z - playerPos.z);
      if (distSq > 122500) {
        m.root.visible = false;
        continue;
      }

      m.root.position.set(agent.x, agent.y, agent.z);
      m.root.rotation.order = 'YXZ';
      m.root.rotation.y = agent.yaw;
      m.root.rotation.x = agent.pitch;

      agent.wheelSpin += (agent.stunTimer > 0 ? 0.5 : agent.speed) * 2.4 * frameDt;
      for (const w of m.wheels) {
        w.rotation.x = -agent.wheelSpin;
      }
      m.brakeMat.emissiveIntensity = agent.braking ? 3.6 : 0.6;
      if (m.hlPool) m.hlPool.visible = showHeadlights && distSq < 22500;
      if (m.signalMat) {
        m.signalMat.emissiveIntensity = agent.stunTimer > 0 ? hazardBlink : 0.0;
      }
    }
  }
}
