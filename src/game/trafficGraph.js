import { INTERSECTIONS, ROAD_PATHS, ROUNDABOUTS } from './worldData.js';

/**
 * Legacy node table kept exported for compatibility while AI routing uses
 * exact spline-sampled ROAD_PATHS polylines & roundabout rings below.
 */
export const TRAFFIC_NODES = {
  c_sw: { id: 'c_sw', x: -180, z: 620 },
  c_s0: { id: 'c_s0', x: 0, z: 620 },
  c_se: { id: 'c_se', x: 180, z: 620 },
  c_w0: { id: 'c_w0', x: -180, z: 460, lightId: 'int_c_w_mid' },
  c_00: { id: 'c_00', x: 0, z: 460, lightId: 'int_c_mid' },
  c_e0: { id: 'c_e0', x: 180, z: 460, lightId: 'int_c_e_mid' },
  c_nw: { id: 'c_nw', x: -180, z: 300 },
  c_n0: { id: 'c_n0', x: 0, z: 300, lightId: 'int_c_n0' },
  c_ne: { id: 'c_ne', x: 180, z: 300 },
};

export const TRAFFIC_ADJ = new Map();

function buildArcLengthTable(pts) {
  const cum = new Float32Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    cum[i] = cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  return { cum, totalLen: cum[pts.length - 1] || 0 };
}

function getRoadLayerY(layer) {
  return layer === 4 ? 0.11 : layer === 3 ? 0.085 : layer === 2 ? 0.065 : layer === 1 ? 0.045 : 0.025;
}

const EXCLUDED_ROADS = new Set([
  'horizon_circuit',
  'circuit_access',
  'dirt_east_peninsula',
  'dirt_valley_timber',
  'dirt_alpine_ridge',
]);

/**
 * Exact spline-following traffic corridors built straight from ROAD_PATHS!
 * Guarantees AI cars stay 100% on rendered asphalt, never cut across grass/forest,
 * never drive through roundabout islands, and sit flush at exact roadY!
 */
export function buildTrafficRoutes() {
  const routes = [];
  const cityLoopIds = [];

  for (const road of ROAD_PATHS) {
    if (EXCLUDED_ROADS.has(road.id) || road.points.length < 2) continue;
    const layerOff = getRoadLayerY(road.layer);
    const pts = road.points.map((p) => ({
      x: p.x,
      z: p.z,
      y: p.y + layerOff,
      tx: p.tx,
      tz: p.tz,
    }));
    const { cum, totalLen } = buildArcLengthTable(pts);
    if (totalLen < 20) continue;

    // Normalize tangents along exact chord directions for crisp lane offsets
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      pts[i].tx = dx / l;
      pts[i].tz = dz / l;
    }

    const r = {
      id: road.id,
      roadType: road.type,
      design: road.design,
      width: road.width,
      lanes: road.lanes,
      isRoundabout: false,
      pts,
      cum,
      totalLen,
    };
    routes.push(r);
    if (road.type === 'city' || road.type === 'highway') {
      cityLoopIds.push(routes.length - 1);
    }
  }

  // Add directed circular roundabout rings so AI traffic circles smoothly around monuments!
  for (const rb of ROUNDABOUTS) {
    const midR = (rb.innerR + rb.outerR) * 0.5;
    const segs = 28;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      // Counter-clockwise in XZ corresponds to right-hand drive around a rotary
      const a = (i / segs) * Math.PI * 2;
      const x = rb.x + Math.cos(a) * midR;
      const z = rb.z - Math.sin(a) * midR;
      const tx = -Math.sin(a);
      const tz = -Math.cos(a);
      pts.push({ x, z, y: rb.baseY + 0.088, tx, tz });
    }
    const { cum, totalLen } = buildArcLengthTable(pts);
    routes.push({
      id: `rb_ring_${rb.id}`,
      roadType: 'city',
      design: 'roundabout',
      width: rb.width,
      lanes: 2,
      isRoundabout: true,
      pts,
      cum,
      totalLen,
    });
  }

  // Build spatial endpoint connectivity table so cars smoothly transfer between touching roads & rotaries
  const routeById = new Map(routes.map((r, idx) => [r.id, idx]));
  const connects = routes.map(() => ({ atStart: [], atEnd: [] }));

  for (let i = 0; i < routes.length; i++) {
    const ri = routes[i];
    if (ri.isRoundabout) continue;
    const pStart = ri.pts[0];
    const pEnd = ri.pts[ri.pts.length - 1];

    for (let j = 0; j < routes.length; j++) {
      if (i === j) continue;
      const rj = routes[j];
      if (rj.isRoundabout) {
        // Connect road end to roundabout ring if it terminates near outerR
        const rb = ROUNDABOUTS.find((b) => rj.id === `rb_ring_${b.id}`);
        if (!rb) continue;
        if (Math.hypot(pEnd.x - rb.x, pEnd.z - rb.z) < rb.outerR + 8) {
          connects[i].atEnd.push({ routeIdx: j, dir: 1, s: findClosestSOnRoute(rj, pEnd.x, pEnd.z) });
          connects[j].atEnd.push({ routeIdx: i, dir: -1, s: ri.totalLen - 1.5 });
        }
        if (Math.hypot(pStart.x - rb.x, pStart.z - rb.z) < rb.outerR + 8) {
          connects[i].atStart.push({ routeIdx: j, dir: 1, s: findClosestSOnRoute(rj, pStart.x, pStart.z) });
          connects[j].atEnd.push({ routeIdx: i, dir: 1, s: 1.5 });
        }
        continue;
      }

      const qStart = rj.pts[0];
      const qEnd = rj.pts[rj.pts.length - 1];
      const thresh = 22;
      if (Math.hypot(pEnd.x - qStart.x, pEnd.z - qStart.z) < thresh) {
        connects[i].atEnd.push({ routeIdx: j, dir: 1, s: 2.0 });
      }
      if (Math.hypot(pEnd.x - qEnd.x, pEnd.z - qEnd.z) < thresh) {
        connects[i].atEnd.push({ routeIdx: j, dir: -1, s: rj.totalLen - 2.0 });
      }
      if (Math.hypot(pStart.x - qStart.x, pStart.z - qStart.z) < thresh) {
        connects[i].atStart.push({ routeIdx: j, dir: 1, s: 2.0 });
      }
      if (Math.hypot(pStart.x - qEnd.x, pStart.z - qEnd.z) < thresh) {
        connects[i].atStart.push({ routeIdx: j, dir: -1, s: rj.totalLen - 2.0 });
      }
    }
  }

  return { routes, routeById, connects, cityLoopIds };
}

function findClosestSOnRoute(route, x, z) {
  let bestD2 = Infinity;
  let bestI = 0;
  for (let i = 0; i < route.pts.length; i++) {
    const dx = route.pts[i].x - x;
    const dz = route.pts[i].z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestI = i;
    }
  }
  return route.cum[bestI];
}

/**
 * Sample exact position, elevation `y`, and unit tangent along a route polyline at arc-length `s`.
 */
export function sampleRouteAt(route, s, dir) {
  const clampedS = Math.max(0, Math.min(route.totalLen, s));
  const cum = route.cum;
  const pts = route.pts;
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= clampedS) lo = mid;
    else hi = mid;
  }
  const segLen = Math.max(1e-4, cum[hi] - cum[lo]);
  const t = (clampedS - cum[lo]) / segLen;
  const a = pts[lo];
  const b = pts[hi];

  const txRaw = a.tx + (b.tx - a.tx) * t;
  const tzRaw = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(txRaw, tzRaw) || 1;
  const fx = (txRaw / tLen) * dir;
  const fz = (tzRaw / tLen) * dir;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    fx,
    fz,
    rx: -fz,
    rz: fx,
  };
}

export class TrafficLightController {
  constructor(trafficLightMeshes = []) {
    this.meshes = trafficLightMeshes;
    this.cycleDuration = 18.0;
    this.time = 0;

    this.offsets = new Map();
    let idx = 0;
    for (const inter of INTERSECTIONS) {
      if (inter.hasLights) {
        this.offsets.set(inter.id, (idx * 4.5) % this.cycleDuration);
        idx++;
      }
    }

    // Cache lightId on each light mesh once (eliminates per-frame INTERSECTIONS.find!)
    for (const tl of this.meshes) {
      const inter = INTERSECTIONS.find(
        (it) => it.hasLights && Math.abs(it.x - tl.x) < 1 && Math.abs(it.z - tl.z) < 1
      );
      tl._lightId = inter ? inter.id : null;
    }
  }

  update(dt) {
    this.time += dt;

    for (const tl of this.meshes) {
      if (!tl._lightId) continue;
      const baseY = tl.baseY ?? 0;
      const state = this.getSignalForIntersection(tl._lightId, tl.axis);
      if (state === 'green') {
        tl.lens.material = tl.greenMat;
        tl.lens.position.y = baseY + 4.95;
      } else if (state === 'amber') {
        tl.lens.material = tl.amberMat;
        tl.lens.position.y = baseY + 5.35;
      } else {
        tl.lens.material = tl.redMat;
        tl.lens.position.y = baseY + 5.75;
      }
    }
  }

  getSignalForIntersection(lightId, axis) {
    const offset = this.offsets.get(lightId) || 0;
    const t = (this.time + offset) % this.cycleDuration;

    // 1.5s all-red clearance interval between NS & EW phases
    if (axis === 'NS') {
      if (t < 6.0) return 'green';
      if (t < 7.5) return 'amber';
      return 'red';
    }
    if (t >= 9.0 && t < 15.0) return 'green';
    if (t >= 15.0 && t < 16.5) return 'amber';
    return 'red';
  }
}
