import * as THREE from 'three';

/**
 * Photograph-driven Open-World Layout inspired by images.jpg (Forza Horizon 6 Summer Map):
 * - SOUTH (z: +240 .. +700): Coastal City, Harbor Piers, Sakura Park Avenue
 * - EAST COAST (x > +250): Turquoise Bay, Sandy Beaches, Coastal Highway & SE Island
 * - CENTER & WEST (z: -480 .. +220): Green Valleys, Farmland, Sakura Village, Western Oval Stadium
 * - NORTH (z: -1150 .. -460): Alpine Snow-Capped Mountains, Dense Conifer Forests, Winding Touge Roads
 */

export const WORLD_BOUNDS = {
  minX: -1150,
  maxX: 1150,
  minZ: -1200,
  maxZ: 920,
};

export const SEA_LEVEL = -1.6;

export const ZONES = [
  { id: 'city', name: 'HARBOR CITY', x: 0, z: 460, color: '#38bdf8' },
  { id: 'coast_hwy', name: 'COASTAL HIGHWAY', x: 380, z: -120, color: '#facc15' },
  { id: 'west_hwy', name: 'STADIUM EXPRESSWAY', x: -420, z: -60, color: '#fb923c' },
  { id: 'village', name: 'SAKURA VILLAGE', x: -160, z: -180, color: '#f472b6' },
  { id: 'forest', name: 'EVERGREEN HIGHLANDS', x: -180, z: -620, color: '#4ade80' },
  { id: 'mountains', name: 'ALPINE PEAKS', x: 0, z: -920, color: '#e2e8f0' },
];

/**
 * Raw road definitions (mix of city grid streets, sweeping curved highways,
 * coastal drives, village lanes, forest dirt roads, and mountain switchbacks).
 */
const RAW_ROADS = [
  // --- 1. SOUTHERN COASTAL CITY GRID ---
  { id: 'city_harbor_blvd', type: 'city', width: 18, lanes: 4, closed: false, pts: [[-220, 620], [0, 620], [220, 620]] },
  { id: 'city_sakura_ave', type: 'city', width: 18, lanes: 4, closed: false, pts: [[-220, 460], [0, 460], [220, 460]] },
  { id: 'city_north_ring', type: 'city', width: 16, lanes: 2, closed: false, pts: [[-220, 300], [0, 300], [220, 300]] },

  { id: 'city_west_ave', type: 'city', width: 16, lanes: 2, closed: false, pts: [[-180, 640], [-180, 460], [-180, 300]] },
  { id: 'city_center_ave', type: 'city', width: 18, lanes: 4, closed: false, pts: [[0, 640], [0, 460], [0, 300]] },
  { id: 'city_east_ave', type: 'city', width: 16, lanes: 2, closed: false, pts: [[180, 640], [180, 460], [180, 300]] },

  // Harbor Pier Loop
  { id: 'harbor_pier_road', type: 'city', width: 14, lanes: 2, closed: false, pts: [[0, 620], [0, 725], [105, 725], [105, 620]] },

  // --- 2. CENTRAL VALLEY HIGHWAY SPINE (City -> Foothills Hub) ---
  {
    id: 'highway_central',
    type: 'highway',
    width: 22,
    lanes: 4,
    closed: false,
    pts: [[0, 300], [10, 140], [-25, -40], [15, -240], [55, -430], [20, -560]],
  },

  // --- 3. EASTERN COASTAL HIGHWAY (Curves along the turquoise bay!) ---
  {
    id: 'highway_coastal',
    type: 'highway',
    width: 20,
    lanes: 4,
    closed: false,
    pts: [[180, 300], [310, 190], [410, 30], [435, -160], [360, -340], [200, -475], [20, -560]],
  },

  // Coastal Bridge to Southeast Peninsula / Island
  {
    id: 'se_island_bridge',
    type: 'city',
    width: 14,
    lanes: 2,
    closed: false,
    pts: [[410, 30], [530, 80], [610, 190], [575, 290], [495, 250], [530, 80]],
  },

  // --- 4. WESTERN STADIUM EXPRESSWAY ---
  {
    id: 'highway_west',
    type: 'highway',
    width: 20,
    lanes: 4,
    closed: false,
    pts: [[-180, 300], [-340, 210], [-470, 50], [-495, -140], [-380, -330], [-180, -470], [20, -560]],
  },

  // --- 5. SAKURA VILLAGE & CENTRAL RURAL ROADS ---
  {
    id: 'village_main_west',
    type: 'village',
    width: 12,
    lanes: 2,
    closed: false,
    pts: [[-25, -40], [-135, -90], [-240, -160], [-330, -210], [-460, -155]],
  },
  {
    id: 'village_cross_loop',
    type: 'village',
    width: 11,
    lanes: 2,
    closed: false,
    pts: [[-185, 60], [-220, -60], [-240, -160], [-225, -295], [-100, -365], [35, -340]],
  },

  // Rural Dirt / Forest Roads
  {
    id: 'dirt_east_beach',
    type: 'dirt',
    width: 9,
    lanes: 2,
    closed: false,
    pts: [[220, 460], [340, 420], [440, 330], [370, 220]],
  },
  {
    id: 'dirt_valley_farm',
    type: 'dirt',
    width: 9,
    lanes: 2,
    closed: false,
    pts: [[-225, -295], [-340, -390], [-290, -510], [-140, -570]],
  },

  // --- 6. NORTHERN ALPINE MOUNTAIN SWITCHBACKS (TOUGE) ---
  {
    id: 'mountain_touge_west',
    type: 'village',
    width: 12,
    lanes: 2,
    closed: false,
    pts: [
      [20, -560],
      [-110, -630],
      [-230, -700],
      [-80, -780],
      [-250, -860],
      [-120, -960],
      [40, -990],
      [190, -910],
      [260, -780],
      [140, -670],
      [20, -560],
    ],
  },
];

function sampleRoadCurve(raw) {
  const vectors = raw.pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vectors, Boolean(raw.closed), 'catmullrom', 0.35);
  const approxLen = curve.getLength();
  const sampleCount = Math.max(12, Math.ceil(approxLen / 10));
  const points = [];

  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    points.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z });
  }

  return {
    ...raw,
    length: approxLen,
    points,
  };
}

export const ROAD_PATHS = RAW_ROADS.map(sampleRoadCurve);

// Keep compatibility alias for any existing modules
export const ROAD_SEGMENTS = ROAD_PATHS.map((rp) => ({
  id: rp.id,
  type: rp.type,
  width: rp.width,
  lanes: rp.lanes,
  points: rp.points,
}));

export const INTERSECTIONS = [
  { id: 'int_c_s0', x: 0, z: 620, hasLights: false },
  { id: 'int_c_mid', x: 0, z: 460, hasLights: true },
  { id: 'int_c_n0', x: 0, z: 300, hasLights: true },
  { id: 'int_c_w_mid', x: -180, z: 460, hasLights: true },
  { id: 'int_c_e_mid', x: 180, z: 460, hasLights: true },
  { id: 'int_c_wn', x: -180, z: 300, hasLights: false },
  { id: 'int_c_en', x: 180, z: 300, hasLights: false },
  { id: 'int_v_center', x: -240, z: -160, hasLights: false },
  { id: 'int_foothill', x: 20, z: -560, hasLights: false },
];

export const LANDMARKS = [
  { id: 'dealership_city', type: 'dealership', name: 'Horizon Motors', x: 75, z: 545, zone: 'city', color: '#f97316' },
  { id: 'workshop_city', type: 'workshop', name: 'Velocity Workshop', x: -85, z: 545, zone: 'city', color: '#a855f7' },
  { id: 'fuel_city', type: 'fuel', name: 'Apex Fuel Station', x: 85, z: 380, zone: 'city', color: '#38bdf8' },
  { id: 'bistro_city', type: 'shop', name: 'Sakura Bistro', x: -85, z: 380, zone: 'city', color: '#f472b6' },
  { id: 'harbor_pier', type: 'scenic', name: 'Harbor Pier', x: 52, z: 715, zone: 'city', color: '#22d3ee' },
  { id: 'exchange_village', type: 'exchange', name: 'Sakura Exchange', x: -215, z: -130, zone: 'village', color: '#10b981' },
  { id: 'shop_village', type: 'shop', name: 'Sakura Market', x: -268, z: -185, zone: 'village', color: '#eab308' },
  { id: 'fuel_village', type: 'fuel', name: 'Valley Service Pump', x: -195, z: -205, zone: 'village', color: '#38bdf8' },
  { id: 'stadium_west', type: 'scenic', name: 'Horizon Dome', x: -575, z: -55, zone: 'west_hwy', color: '#fb923c' },
  { id: 'summit_pavilion', type: 'scenic', name: 'Alpine Summit', x: 40, z: -990, zone: 'mountains', color: '#f8fafc' },
];

/**
 * Returns shortest distance & tangent info from (x, z) to any road centerline.
 */
export function getNearestRoadInfo(x, z) {
  let minDist = Infinity;
  let nearestRoad = null;

  for (const road of ROAD_PATHS) {
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const wx = x - a.x;
      const wz = z - a.z;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
      const px = a.x + vx * t;
      const pz = a.z + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minDist) {
        minDist = d;
        nearestRoad = road;
      }
    }
  }

  return { dist: minDist, road: nearestRoad };
}

export function getZoneAt(x, z) {
  if (z < -720) return ZONES[5]; // Alpine Peaks
  if (z < -500) return ZONES[4]; // Evergreen Highlands
  if (z > 240) return ZONES[0];  // Harbor City
  if (x > 250) return ZONES[1];  // Coastal Highway
  if (x < -310) return ZONES[2]; // Stadium Expressway
  return ZONES[3];               // Sakura Village & Valleys
}
