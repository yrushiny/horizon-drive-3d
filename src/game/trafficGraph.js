import { INTERSECTIONS } from './worldData.js';

/**
 * Directed road-node graph across the redesigned peninsula:
 * - Southern Harbor City grid (z: 300..620)
 * - Central Valley Highway, East Coastal Highway, West Stadium Expressway
 * - Sakura Village loop & Northern Alpine Touge foothills
 */
export const TRAFFIC_NODES = {
  // Southern Coastal City 3x3 grid
  c_sw: { id: 'c_sw', x: -180, z: 620 },
  c_s0: { id: 'c_s0', x: 0, z: 620 },
  c_se: { id: 'c_se', x: 180, z: 620 },

  c_w0: { id: 'c_w0', x: -180, z: 460, lightId: 'int_c_w_mid' },
  c_00: { id: 'c_00', x: 0, z: 460, lightId: 'int_c_mid' },
  c_e0: { id: 'c_e0', x: 180, z: 460, lightId: 'int_c_e_mid' },

  c_nw: { id: 'c_nw', x: -180, z: 300 },
  c_n0: { id: 'c_n0', x: 0, z: 300, lightId: 'int_c_n0' },
  c_ne: { id: 'c_ne', x: 180, z: 300 },

  // Central Valley Highway waypoints
  hc_1: { id: 'hc_1', x: -25, z: -40 },
  hc_2: { id: 'hc_2', x: 55, z: -430 },
  foothill: { id: 'foothill', x: 20, z: -560 },

  // East Coastal Highway waypoints
  he_1: { id: 'he_1', x: 410, z: 30 },
  he_2: { id: 'he_2', x: 435, z: -160 },
  he_3: { id: 'he_3', x: 200, z: -475 },

  // West Stadium Expressway waypoints
  hw_1: { id: 'hw_1', x: -470, z: 50 },
  hw_2: { id: 'hw_2', x: -495, z: -140 },
  hw_3: { id: 'hw_3', x: -180, z: -470 },

  // Sakura Village
  v_0: { id: 'v_0', x: -240, z: -160 },
  v_s: { id: 'v_s', x: -220, z: -60 },
  v_n: { id: 'v_n', x: -225, z: -295 },
};

const ROAD_LINKS = [
  // City E-W
  ['c_sw', 'c_s0', 'city', 4],
  ['c_s0', 'c_se', 'city', 4],
  ['c_w0', 'c_00', 'city', 4],
  ['c_00', 'c_e0', 'city', 4],
  ['c_nw', 'c_n0', 'city', 2],
  ['c_n0', 'c_ne', 'city', 2],

  // City N-S
  ['c_sw', 'c_w0', 'city', 2],
  ['c_w0', 'c_nw', 'city', 2],
  ['c_s0', 'c_00', 'city', 4],
  ['c_00', 'c_n0', 'city', 4],
  ['c_se', 'c_e0', 'city', 2],
  ['c_e0', 'c_ne', 'city', 2],

  // Central Highway
  ['c_n0', 'hc_1', 'highway', 4],
  ['hc_1', 'hc_2', 'highway', 4],
  ['hc_2', 'foothill', 'highway', 4],

  // East Coastal Highway
  ['c_ne', 'he_1', 'highway', 4],
  ['he_1', 'he_2', 'highway', 4],
  ['he_2', 'he_3', 'highway', 4],
  ['he_3', 'foothill', 'highway', 4],

  // West Stadium Expressway
  ['c_nw', 'hw_1', 'highway', 4],
  ['hw_1', 'hw_2', 'highway', 4],
  ['hw_2', 'hw_3', 'highway', 4],
  ['hw_3', 'foothill', 'highway', 4],

  // Sakura Village connections
  ['hc_1', 'v_0', 'village', 2],
  ['v_s', 'v_0', 'village', 2],
  ['v_0', 'v_n', 'village', 2],
  ['v_n', 'hw_3', 'village', 2],
];

export const TRAFFIC_ADJ = new Map();
for (const key of Object.keys(TRAFFIC_NODES)) {
  TRAFFIC_ADJ.set(key, []);
}
for (const [a, b, roadType, lanes] of ROAD_LINKS) {
  TRAFFIC_ADJ.get(a).push({ to: b, roadType, lanes });
  TRAFFIC_ADJ.get(b).push({ to: a, roadType, lanes });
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
  }

  update(dt) {
    this.time += dt;

    for (const tl of this.meshes) {
      const inter = INTERSECTIONS.find(
        (it) => it.hasLights && Math.abs(it.x - tl.x) < 1 && Math.abs(it.z - tl.z) < 1
      );
      if (!inter) continue;

      const iy = tl.lens.parent ? 0 : 0;
      void iy;
      const baseY = tl.baseY ?? 0;
      const state = this.getSignalForIntersection(inter.id, tl.axis);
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

    if (axis === 'NS') {
      if (t < 7.0) return 'green';
      if (t < 9.0) return 'amber';
      return 'red';
    } else {
      if (t >= 9.0 && t < 16.0) return 'green';
      if (t >= 16.0) return 'amber';
      return 'red';
    }
  }
}
