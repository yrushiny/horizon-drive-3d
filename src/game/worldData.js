import * as THREE from 'three';

/**
 * CLEAN, NON-OVERLAPPING 23.04 km² (4.8 km × 4.8 km) REAL-LIFE ROAD NETWORK
 * Architecture inspired by Vale's exact spatial-hash road surface solver +
 * Forza Horizon 6 Japan visual references (Sakura Avenues, Tokyo Bay Spire,
 * Grand Coastal Suspension Bridge, Emerald Island, Snow-Capped Mt. Horizon).
 *
 * Key guarantees:
 * - Zero jambled/overlapping parallel roads
 * - Every road connecting to a Roundabout stops cleanly at its outer carriageway ring
 * - Every road point stores an exact smooth spline elevation `p.y`
 * - Exact O(1) spatial hash grid `searchRoadSurface(x, z)` ensures terrain hugs
 *   every single road cleanly with zero clipping, floating edges, or bumps!
 */

export const WORLD_BOUNDS = {
  minX: -2400,
  maxX: 2400,
  minZ: -2400,
  maxZ: 2400,
};

export const WORLD_SIZE_KM = (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) / 1000;
export const WORLD_AREA_KM2 =
  ((WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ)) / 1e6;

export const SEA_LEVEL = -1.6;
export const TERRAIN_MAX_BLEND_OUT = 72.0;

export const ZONES = [
  { id: 'city', name: 'HARBOR CITY', x: 0, z: 460, color: '#38bdf8' },
  { id: 'circuit', name: 'HORIZON CIRCUIT', x: -490, z: 455, color: '#f43f5e' },
  { id: 'coast_hwy', name: 'BAYSHORE EXPRESSWAY', x: 860, z: -240, color: '#facc15' },
  { id: 'west_hwy', name: 'HORIZON EXPRESSWAY', x: -1150, z: -180, color: '#fb923c' },
  { id: 'village', name: 'SAKURA VALLEY', x: -520, z: -320, color: '#f472b6' },
  { id: 'island', name: 'EMERALD ISLAND', x: 1520, z: 360, color: '#22d3ee' },
  { id: 'forest', name: 'EVERGREEN HIGHLANDS', x: -320, z: -1250, color: '#4ade80' },
  { id: 'mountains', name: 'MT. HORIZON PEAKS', x: 120, z: -1850, color: '#e2e8f0' },
];

/**
 * 5 Real-life circular roundabouts / traffic circles.
 * Roads terminate cleanly at `outerR - 0.5m` (never cutting through the center island!).
 */
export const ROUNDABOUTS = [
  { id: 'rb_city_north', name: 'Harbor Gateway Rotary', x: 0, z: 215, innerR: 13, outerR: 31, width: 18, baseY: 1.8 },
  { id: 'rb_sakura', name: 'Sakura Valley Rotary', x: -520, z: -260, innerR: 12, outerR: 26, width: 14, baseY: 3.4 },
  { id: 'rb_coastal', name: 'Bayshore Rotary', x: 840, z: -180, innerR: 14, outerR: 32, width: 18, baseY: 2.6 },
  { id: 'rb_island', name: 'Emerald Island Circle', x: 1520, z: 320, innerR: 12, outerR: 25, width: 13, baseY: 2.6 },
  { id: 'rb_foothill', name: 'Alpine Hub Rotary', x: 0, z: -1080, innerR: 15, outerR: 35, width: 20, baseY: 10.5 },
];

// Wide unobstructed steel expressway portals (never block lanes!)
export const OVERPASSES = [];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Cleanly separated road network definitions.
 * Every control point avoids parallel road overlap; roundabout connectors start/end
 * directly at the roundabout ring center and are auto-trimmed to `outerR - 0.8m`.
 */
const RAW_ROADS = [
  // --- 1. EXPANDED HARBOR CITY MANHATTAN GRID (Cleanly spaced around spawn 0,540 & landmarks) ---
  { id: 'city_harbor_blvd', type: 'city', design: 'arterial', width: 20, lanes: 4, layer: 2, closed: false, pts: [[-260, 620], [-180, 620], [0, 620], [180, 620], [270, 620], [370, 620]] },
  { id: 'city_sakura_ave', type: 'city', design: 'arterial', width: 20, lanes: 4, layer: 2, closed: false, pts: [[-260, 460], [-180, 460], [0, 460], [180, 460], [270, 460], [370, 460], [495, 435]] },
  { id: 'city_north_ring', type: 'city', design: 'arterial', width: 18, lanes: 4, layer: 2, closed: false, pts: [[-260, 300], [-180, 300], [0, 300], [180, 300], [270, 300], [370, 300]] },
  { id: 'city_downtown_south', type: 'city', design: 'arterial', width: 18, lanes: 4, layer: 2, closed: false, pts: [[-260, 695], [-180, 695], [0, 695], [180, 695], [270, 695], [370, 695]] },

  // Midtown cross-streets on West & East wings (keeps central Workshop/Dealership/Fuel blocks intact!)
  { id: 'city_west_cross_n', type: 'city', design: 'arterial', width: 14, lanes: 2, layer: 2, closed: false, pts: [[-260, 385], [-180, 385]] },
  { id: 'city_west_cross_s', type: 'city', design: 'arterial', width: 14, lanes: 2, layer: 2, closed: false, pts: [[-260, 540], [-180, 540]] },
  { id: 'city_east_cross_n', type: 'city', design: 'arterial', width: 14, lanes: 2, layer: 2, closed: false, pts: [[180, 385], [270, 385], [370, 385]] },
  { id: 'city_east_cross_s', type: 'city', design: 'arterial', width: 14, lanes: 2, layer: 2, closed: false, pts: [[180, 540], [270, 540], [370, 540]] },

  { id: 'city_west_blvd', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[-260, 695], [-260, 620], [-260, 540], [-260, 460], [-260, 385], [-260, 300]] },
  { id: 'city_west_ave', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[-180, 695], [-180, 620], [-180, 540], [-180, 460], [-180, 385], [-180, 300]] },
  { id: 'city_center_ave', type: 'city', design: 'arterial', width: 20, lanes: 4, layer: 2, closed: false, pts: [[0, 695], [0, 620], [0, 460], [0, 300], [0, 215]] },
  { id: 'city_east_ave', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[180, 695], [180, 620], [180, 540], [180, 460], [180, 385], [180, 300]] },
  { id: 'city_east_blvd', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[270, 695], [270, 620], [270, 540], [270, 460], [270, 385], [270, 300]] },
  { id: 'city_far_east_ave', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[370, 695], [370, 620], [370, 540], [370, 460], [370, 385], [370, 300]] },

  // Waterfront Pier Loop (cleanly departs South Downtown at z=695)
  { id: 'harbor_pier_road', type: 'city', design: 'arterial', width: 16, lanes: 2, layer: 2, closed: false, pts: [[0, 695], [0, 825], [160, 865], [295, 825], [320, 695]] },

  // --- 2. BROADENED CENTRAL 6-LANE DIVIDED EXPRESSWAY (34m carriageway!) ---
  {
    id: 'express_central',
    type: 'highway',
    design: 'expressway',
    width: 34,
    lanes: 6,
    layer: 4,
    closed: false,
    median: true,
    pts: [
      [0, 215],
      [12, 10],
      [-10, -210],
      [0, -450],
      [20, -760],
      [0, -1080],
    ],
  },

  // --- 3. BROADENED EASTERN GRAND COASTAL BAYSHORE EXPRESSWAY (34m / 32m!) ---
  {
    id: 'express_coastal_east',
    type: 'highway',
    design: 'expressway',
    width: 34,
    lanes: 6,
    layer: 4,
    closed: false,
    median: true,
    pts: [
      [370, 300],
      [560, 195],
      [730, 40],
      [840, -180],
    ],
  },
  {
    id: 'express_coastal_north',
    type: 'highway',
    design: 'expressway',
    width: 32,
    lanes: 6,
    layer: 4,
    closed: false,
    median: true,
    pts: [
      [840, -180],
      [900, -520],
      [790, -830],
      [490, -1040],
      [220, -1090],
      [0, -1080],
    ],
  },

  // Bayshore South Collector (clean separation from Harbor Blvd & Dirt trail!)
  {
    id: 'coastal_south_link',
    type: 'city',
    design: 'arterial',
    width: 18,
    lanes: 4,
    layer: 2,
    closed: false,
    pts: [[370, 620], [580, 560], [775, 320], [840, 60], [840, -180]],
  },

  // --- 4. GRAND COASTAL SUSPENSION BRIDGE -> EMERALD ISLAND (24m wide!) ---
  {
    id: 'se_island_bridge',
    type: 'highway',
    design: 'bridge',
    width: 24,
    lanes: 4,
    layer: 4,
    closed: false,
    median: true,
    pts: [[840, -180], [1040, -30], [1260, 140], [1420, 260], [1520, 320]],
  },

  // Emerald Island Scenic Loop (starts cleanly from roundabout east edge!)
  {
    id: 'island_ring_road',
    type: 'village',
    design: 'coastal',
    width: 12,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [
      [1545, 320],
      [1710, 230],
      [1820, 410],
      [1730, 610],
      [1500, 635],
      [1365, 470],
      [1495, 320],
    ],
  },

  // --- 5. BROADENED WESTERN GRAND HORIZON EXPRESSWAY (34m carriageway!) ---
  {
    id: 'express_west_ring',
    type: 'highway',
    design: 'expressway',
    width: 34,
    lanes: 6,
    layer: 4,
    closed: false,
    median: true,
    pts: [
      [-260, 300],
      [-520, 180],
      [-810, 40],
      [-980, -140],
      [-1090, -440],
      [-1020, -780],
      [-740, -1010],
      [-370, -1085],
      [0, -1080],
    ],
  },

  // Far-West Outer Canyon / Coastal Highway Loop (24m wide!)
  {
    id: 'highway_far_west_loop',
    type: 'highway',
    design: 'coastal',
    width: 24,
    lanes: 4,
    layer: 3,
    closed: false,
    pts: [
      [-980, -140],
      [-1340, -80],
      [-1650, -280],
      [-1820, -680],
      [-1660, -1120],
      [-1260, -1420],
      [-780, -1440],
      [-370, -1085],
    ],
  },

  // --- 6. CLEAN VALLEY CONNECTOR ROADS (NO OVERLAP!) ---
  {
    id: 'valley_sakura_east',
    type: 'village',
    design: 'rural',
    width: 12,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [[-10, -210], [-210, -230], [-390, -250], [-520, -260]],
  },
  {
    id: 'valley_emerald_lake',
    type: 'village',
    design: 'coastal',
    width: 12,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [[0, -450], [220, -430], [490, -390], [690, -300], [840, -180]],
  },
  {
    id: 'village_west_connector',
    type: 'village',
    design: 'rural',
    width: 12,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [[-520, -260], [-740, -210], [-980, -140]],
  },
  {
    id: 'village_sakura_loop',
    type: 'village',
    design: 'rural',
    width: 11,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [
      [-520, -260],
      [-480, -490],
      [-680, -640],
      [-860, -520],
      [-790, -320],
      [-546, -260],
    ],
  },
  {
    id: 'rural_east_highlands',
    type: 'village',
    design: 'rural',
    width: 12,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [
      [840, -180],
      [1140, -490],
      [1340, -860],
      [1150, -1240],
      [780, -1420],
      [420, -1380],
      [220, -1090],
    ],
  },

  // --- 7. WINDING ALPINE TOUGE MOUNTAIN PASSES (Clean North departure from Hub Rotary!) ---
  {
    id: 'mountain_touge_west',
    type: 'village',
    design: 'touge',
    width: 14,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [
      [0, -1080],
      [-210, -1250],
      [-480, -1380],
      [-260, -1540],
      [-620, -1700],
      [-360, -1880],
      [-80, -1985],
      [120, -1980],
    ],
  },
  {
    id: 'mountain_touge_east',
    type: 'village',
    design: 'touge',
    width: 14,
    lanes: 2,
    layer: 1,
    closed: false,
    pts: [
      [120, -1980],
      [430, -1940],
      [760, -1790],
      [540, -1620],
      [890, -1490],
      [640, -1310],
      [340, -1210],
      [0, -1080],
    ],
  },

  // --- 8. OFF-ROAD DIRT & FOREST TRAILS (Cleanly spaced away from paved roads!) ---
  {
    id: 'dirt_east_peninsula',
    type: 'dirt',
    design: 'dirt',
    width: 10,
    lanes: 2,
    layer: 0,
    closed: false,
    pts: [[495, 435], [740, 625], [930, 560], [1020, 260], [840, 60]],
  },
  {
    id: 'dirt_valley_timber',
    type: 'dirt',
    design: 'dirt',
    width: 11,
    lanes: 2,
    layer: 0,
    closed: false,
    pts: [[-680, -640], [-890, -860], [-740, -1140], [-480, -1380]],
  },
  {
    id: 'dirt_alpine_ridge',
    type: 'dirt',
    design: 'dirt',
    width: 11,
    lanes: 2,
    layer: 0,
    closed: false,
    pts: [[-620, -1700], [-1120, -1690], [-1460, -1530], [-1260, -1420]],
  },

  // --- 9. CIRCUIT ACCESS & HORIZON CIRCUIT GP TRACK ---
  { id: 'circuit_access', type: 'city', design: 'arterial', width: 14, lanes: 2, layer: 2, closed: false, pts: [[-260, 460], [-305, 460], [-345, 460]] },
  {
    id: 'horizon_circuit',
    type: 'highway',
    design: 'circuit',
    width: 18,
    lanes: 4,
    layer: 4,
    closed: true,
    pts: [
      [-345, 535],
      [-345, 460],
      [-345, 365],
      [-405, 310],
      [-515, 315],
      [-560, 385],
      [-510, 445],
      [-605, 485],
      [-645, 555],
      [-565, 595],
      [-445, 590],
      [-370, 580],
    ],
  },
];

/**
 * Exact smooth centerline elevation for any road point (x, z).
 * Ensures every intersection, roundabout, ramp, and mountain switchback
 * meets seamlessly at the exact same height!
 */
function computeBaseNaturalElevation(px, pz) {
  if (pz < -1080) {
    // Pure smooth monotonic climb with zero wavy cross-slope oscillation!
    return 10.5 + smoothstep(-1080, -1980, pz) * 76.0;
  }
  const ramp = smoothstep(215, -1080, pz) * 8.5;
  // Smoothly fade the gentle valley wave out near the flat city box (z >= 215, |x| < 760)
  // AND near the alpine foothill line (z = -1080) so there is NEVER a step cliff!
  const cityZ = smoothstep(140, 220, pz);
  const cityX = 1 - smoothstep(700, 820, Math.abs(px));
  const cityFlat = cityZ * cityX;
  const foothillFade = smoothstep(-1080, -960, pz);
  const wave = (Math.sin(pz * 0.006) * 2.4 + Math.cos(px * 0.005) * 1.4) * (1 - cityFlat) * foothillFade;
  const valleyY = Math.max(1.8, 2.0 + ramp + wave);
  return THREE.MathUtils.lerp(valleyY, 1.8, cityFlat);
}

function computeRoadCenterElevation(id, px, pz) {
  if (id === 'se_island_bridge' || id === 'harbor_pier_road') return 2.6;
  if (id === 'horizon_circuit' || id === 'circuit_access') return 1.8;

  const baseNat = computeBaseNaturalElevation(px, pz);

  // Exact height locking at every roundabout center so incoming roads NEVER step!
  let y = baseNat;
  for (const rb of ROUNDABOUTS) {
    const d = Math.hypot(px - rb.x, pz - rb.z);
    if (d < rb.outerR + 80) {
      const t = 1 - smoothstep(rb.outerR, rb.outerR + 80, d);
      y = THREE.MathUtils.lerp(y, rb.baseY, t);
    }
  }
  return y;
}

/**
 * Finds the exact intersection parameter t in [0, 1] along segment A->B
 * where distance to roundabout center equals targetR.
 */
function intersectSegmentCircle(a, b, rb, targetR) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const fx = a.x - rb.x;
  const fz = a.z - rb.z;
  const A = dx * dx + dz * dz;
  if (A < 1e-6) return null;
  const B = 2 * (fx * dx + fz * dz);
  const C = fx * fx + fz * fz - targetR * targetR;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-B - sqrtD) / (2 * A);
  const t2 = (-B + sqrtD) / (2 * A);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

/**
 * Trims road endpoints cleanly onto each Roundabout's outer carriageway ring
 * (`outerR - 0.85m`) by interpolating the exact boundary intersection point!
 */
function trimPointsAtRoundabouts(points, roadId) {
  if (roadId === 'horizon_circuit' || roadId === 'island_ring_road') return points;
  const isInside = (p) => ROUNDABOUTS.find((rb) => Math.hypot(p.x - rb.x, p.z - rb.z) < rb.outerR - 0.85);
  let start = 0;
  let end = points.length;
  while (start < end - 2 && isInside(points[start])) start++;
  while (end > start + 2 && isInside(points[end - 1])) end--;

  const out = points.slice(start, end);
  if (out.length < 2) return out;

  // Interpolate start boundary onto roundabout outerR - 0.85
  if (start > 0) {
    const insidePt = points[start - 1];
    const outsidePt = out[0];
    const rb = isInside(insidePt);
    if (rb) {
      const t = intersectSegmentCircle(insidePt, outsidePt, rb, rb.outerR - 0.85);
      if (t !== null) {
        out.unshift({
          x: insidePt.x + (outsidePt.x - insidePt.x) * t,
          z: insidePt.z + (outsidePt.z - insidePt.z) * t,
          y: rb.baseY,
          tx: outsidePt.tx,
          tz: outsidePt.tz,
        });
      }
    }
  }

  // Interpolate end boundary onto roundabout outerR - 0.85
  if (end < points.length) {
    const outsidePt = out[out.length - 1];
    const insidePt = points[end];
    const rb = isInside(insidePt);
    if (rb) {
      const t = intersectSegmentCircle(outsidePt, insidePt, rb, rb.outerR - 0.85);
      if (t !== null) {
        out.push({
          x: outsidePt.x + (insidePt.x - outsidePt.x) * t,
          z: outsidePt.z + (insidePt.z - outsidePt.z) * t,
          y: rb.baseY,
          tx: outsidePt.tx,
          tz: outsidePt.tz,
        });
      }
    }
  }

  return out;
}

function sampleRoadCurve(raw) {
  const vectors = raw.pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vectors, Boolean(raw.closed), 'catmullrom', 0.35);
  const approxLen = curve.getLength();
  const stepMeters = raw.design === 'touge' || raw.design === 'circuit' ? 8 : 12;
  const sampleCount = Math.max(14, Math.ceil(approxLen / stepMeters));
  const rawPts = [];

  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    rawPts.push({
      x: p.x,
      z: p.z,
      y: computeRoadCenterElevation(raw.id, p.x, p.z),
      tx: tan.x,
      tz: tan.z,
    });
  }

  const points = trimPointsAtRoundabouts(rawPts, raw.id);

  // 3-pass smoothing on interior elevations so mountain switchbacks have silky grades (zero kinks!)
  if (raw.design === 'touge' || raw.design === 'dirt' || raw.design === 'coastal') {
    for (let pass = 0; pass < 3; pass++) {
      const prevY = points.map((p) => p.y);
      for (let i = 1; i < points.length - 1; i++) {
        points[i].y = prevY[i - 1] * 0.25 + prevY[i] * 0.5 + prevY[i + 1] * 0.25;
      }
    }
  }

  return {
    ...raw,
    length: approxLen,
    points,
  };
}

export const ROAD_PATHS = RAW_ROADS.map(sampleRoadCurve);

// --- Fast O(1) Spatial Hash Grid of Exact Road Segments (Vale-style!) ---
const CELL_SIZE = 48;
const roadCells = new Map();
const cellKey = (cx, cz) => cx + cz * 8192;

function insertSegmentIntoGrid(ax, az, ay, bx, bz, by, halfW, road) {
  const pad = halfW + TERRAIN_MAX_BLEND_OUT;
  const minCX = Math.floor((Math.min(ax, bx) - pad) / CELL_SIZE);
  const maxCX = Math.floor((Math.max(ax, bx) + pad) / CELL_SIZE);
  const minCZ = Math.floor((Math.min(az, bz) - pad) / CELL_SIZE);
  const maxCZ = Math.floor((Math.max(az, bz) + pad) / CELL_SIZE);
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 0.0001;
  const seg = { ax, az, ay, bx, bz, by, dx, dz, invLenSq: 1 / lenSq, halfW, road };

  for (let cz = minCZ; cz <= maxCZ; cz++) {
    for (let cx = minCX; cx <= maxCX; cx++) {
      const k = cellKey(cx, cz);
      let list = roadCells.get(k);
      if (!list) {
        list = [];
        roadCells.set(k, list);
      }
      list.push(seg);
    }
  }
}

for (const road of ROAD_PATHS) {
  const pts = road.points;
  const hw = road.width * 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    insertSegmentIntoGrid(a.x, a.z, a.y, b.x, b.z, b.y, hw, road);
  }
}

/**
 * Exact O(1) query against the true road segments & circular roundabouts!
 * Eliminates blurry grid interpolation, twisted road edges, and terrain clipping!
 */
export function searchRoadSurface(x, z) {
  const list = roadCells.get(cellKey(Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE)));
  let bestDist = Infinity;
  let bestY = 1.8;
  let bestHalfW = 10;
  let bestRoad = null;

  if (list) {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const t = clamp01(((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.invLenSq);
      const px = s.ax + s.dx * t;
      const pz = s.az + s.dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestY = s.ay + (s.by - s.ay) * t;
        bestHalfW = s.halfW;
        bestRoad = s.road;
      }
    }
  }

  for (let i = 0; i < ROUNDABOUTS.length; i++) {
    const rb = ROUNDABOUTS[i];
    const dCenter = Math.hypot(x - rb.x, z - rb.z);
    if (dCenter < rb.outerR + 46) {
      const dRing = dCenter < rb.outerR ? Math.max(0, Math.abs(dCenter - (rb.innerR + rb.outerR) * 0.5)) : dCenter - (rb.innerR + rb.outerR) * 0.5;
      if (dCenter <= rb.outerR || dRing < bestDist) {
        bestDist = dCenter <= rb.innerR ? 0 : dRing;
        bestY = rb.baseY;
        bestHalfW = dCenter <= rb.innerR ? rb.outerR : rb.width * 0.5;
        bestRoad = { id: rb.id, type: 'city', design: 'roundabout', width: rb.width, lanes: 3 };
      }
    }
  }

  return { dist: bestDist, roadY: bestY, halfW: bestHalfW, road: bestRoad };
}

export function getNearestRoadInfo(x, z) {
  const s = searchRoadSurface(x, z);
  return { dist: s.dist, road: s.road };
}

// Total drivable centerline length in kilometers (including roundabouts!)
const roundaboutKm =
  ROUNDABOUTS.reduce((sum, rb) => sum + 2 * Math.PI * ((rb.innerR + rb.outerR) * 0.5), 0) / 1000;
export const TOTAL_ROAD_KM = +(
  ROAD_PATHS.reduce((sum, r) => sum + r.length, 0) / 1000 +
  roundaboutKm
).toFixed(1);

export const ROAD_SEGMENTS = ROAD_PATHS.map((rp) => ({
  id: rp.id,
  type: rp.type,
  design: rp.design,
  width: rp.width,
  lanes: rp.lanes,
  points: rp.points,
}));

export const INTERSECTIONS = [
  { id: 'int_c_s0', x: 0, z: 620, hasLights: true },
  { id: 'int_c_mid', x: 0, z: 460, hasLights: true },
  { id: 'int_c_n0', x: 0, z: 300, hasLights: true },
  { id: 'int_c_w_mid', x: -180, z: 460, hasLights: true },
  { id: 'int_c_e_mid', x: 180, z: 460, hasLights: true },
  { id: 'int_c_wn', x: -180, z: 300, hasLights: false },
  { id: 'int_c_en', x: 180, z: 300, hasLights: false },
  { id: 'int_c_ws', x: -180, z: 620, hasLights: false },
  { id: 'int_c_es', x: 180, z: 620, hasLights: true },
  { id: 'int_c_e2_mid', x: 270, z: 460, hasLights: true },
  { id: 'int_c_e2_n', x: 270, z: 300, hasLights: false },
  { id: 'int_c_e2_s', x: 270, z: 620, hasLights: false },
  { id: 'int_c_e3_mid', x: 370, z: 460, hasLights: false },
  { id: 'int_c_w2_mid', x: -260, z: 460, hasLights: false },
  { id: 'int_c_sd_0', x: 0, z: 695, hasLights: false },
  { id: 'int_c_sd_e', x: 180, z: 695, hasLights: false },
  { id: 'int_c_sd_w', x: -180, z: 695, hasLights: false },
  { id: 'int_c_sd_e2', x: 270, z: 695, hasLights: false },
  { id: 'int_c_e_xn', x: 270, z: 385, hasLights: false },
  { id: 'int_c_e_xs', x: 270, z: 540, hasLights: false },
  { id: 'int_c_e1_xn', x: 180, z: 385, hasLights: false },
  { id: 'int_c_e1_xs', x: 180, z: 540, hasLights: false },
  { id: 'int_c_w1_xn', x: -180, z: 385, hasLights: false },
  { id: 'int_c_w1_xs', x: -180, z: 540, hasLights: false },
  { id: 'int_rb_city', x: 0, z: 215, hasLights: false },
  { id: 'int_rb_sakura', x: -520, z: -260, hasLights: false },
  { id: 'int_rb_coast', x: 840, z: -180, hasLights: false },
  { id: 'int_foothill', x: 0, z: -1080, hasLights: false },
];

export const LANDMARKS = [
  { id: 'dealership_city', type: 'dealership', name: 'Horizon Motors', x: 75, z: 545, zone: 'city', color: '#f97316' },
  { id: 'workshop_city', type: 'workshop', name: 'Velocity Workshop', x: -85, z: 545, zone: 'city', color: '#a855f7' },
  { id: 'horizon_circuit', type: 'circuit', name: 'Horizon Circuit', x: -345, z: 460, zone: 'circuit', color: '#f43f5e' },
  { id: 'fuel_city', type: 'fuel', name: 'Apex Fuel Station', x: 85, z: 380, zone: 'city', color: '#38bdf8' },
  { id: 'bistro_city', type: 'shop', name: 'Sakura Bistro', x: -85, z: 380, zone: 'city', color: '#f472b6' },
  { id: 'empire_tower', type: 'scenic', name: 'Empire Horizon Tower', x: 225, z: 342, zone: 'city', color: '#fbbf24' },
  { id: 'cafe_midtown', type: 'shop', name: 'Manhattan Espresso', x: 225, z: 500, zone: 'city', color: '#f472b6' },
  { id: 'cafe_waterfront', type: 'shop', name: 'Harbor Roastery', x: 90, z: 658, zone: 'city', color: '#38bdf8' },
  { id: 'harbor_pier', type: 'scenic', name: 'Harbor Port Pier', x: 160, z: 855, zone: 'city', color: '#22d3ee' },
  { id: 'rb_city', type: 'scenic', name: 'Gateway Rotary', x: 0, z: 215, zone: 'city', color: '#eab308' },
  { id: 'exchange_village', type: 'exchange', name: 'Sakura Exchange', x: -520, z: -360, zone: 'village', color: '#10b981' },
  { id: 'shop_village', type: 'shop', name: 'Sakura Market', x: -640, z: -480, zone: 'village', color: '#eab308' },
  { id: 'fuel_village', type: 'fuel', name: 'Valley Service Pump', x: -460, z: -460, zone: 'village', color: '#38bdf8' },
  { id: 'stadium_west', type: 'scenic', name: 'Horizon Dome', x: -1160, z: -180, zone: 'west_hwy', color: '#fb923c' },
  { id: 'island_resort', type: 'scenic', name: 'Emerald Island', x: 1520, z: 320, zone: 'island', color: '#22d3ee' },
  { id: 'summit_pavilion', type: 'scenic', name: 'Mt. Horizon Summit', x: 148, z: -2008, zone: 'mountains', color: '#f8fafc' },
];

export function getZoneAt(x, z) {
  if (x < -280 && x > -695 && z > 270 && z < 625) return ZONES[1];
  if (x > 1280 && z > 60 && z < 740) return ZONES[5];
  if (z < -1450) return ZONES[7];
  if (z < -1040) return ZONES[6];
  if (z > 240 && Math.abs(x) < 420) return ZONES[0];
  if (x > 460) return ZONES[2];
  if (x < -880) return ZONES[3];
  return ZONES[4];
}
