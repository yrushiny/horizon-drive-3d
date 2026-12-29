import { INTERSECTIONS, getNearestRoadInfo } from './worldData.js';
import { getBiomeAt, getTerrainHeight } from './terrain.js';

/**
 * Physical surface material properties (independent of visual meshes).
 */
export const SURFACE_MATERIALS = {
  asphalt: {
    id: 'asphalt',
    label: 'Asphalt',
    baseGrip: 1.0,
    rollingResistance: 0.014,
    brakingMult: 1.0,
    cornerStiffnessScale: 1.0,
  },
  wet_asphalt: {
    id: 'wet_asphalt',
    label: 'Wet Asphalt',
    baseGrip: 0.80,
    rollingResistance: 0.019,
    brakingMult: 0.80,
    cornerStiffnessScale: 0.86,
  },
  concrete: {
    id: 'concrete',
    label: 'Sidewalk',
    baseGrip: 0.86,
    rollingResistance: 0.020,
    brakingMult: 0.88,
    cornerStiffnessScale: 0.90,
  },
  rock: {
    id: 'rock',
    label: 'Rock',
    baseGrip: 0.82,
    rollingResistance: 0.026,
    brakingMult: 0.84,
    cornerStiffnessScale: 0.86,
  },
  gravel: {
    id: 'gravel',
    label: 'Gravel',
    baseGrip: 0.72,
    rollingResistance: 0.044,
    brakingMult: 0.72,
    cornerStiffnessScale: 0.76,
  },
  dirt: {
    id: 'dirt',
    label: 'Dirt Road',
    baseGrip: 0.68,
    rollingResistance: 0.055,
    brakingMult: 0.68,
    cornerStiffnessScale: 0.72,
  },
  grass: {
    id: 'grass',
    label: 'Grass',
    baseGrip: 0.56,
    rollingResistance: 0.072,
    brakingMult: 0.60,
    cornerStiffnessScale: 0.64,
  },
  sand: {
    id: 'sand',
    label: 'Sand',
    baseGrip: 0.44,
    rollingResistance: 0.125,
    brakingMult: 0.52,
    cornerStiffnessScale: 0.54,
  },
  snow: {
    id: 'snow',
    label: 'Snow',
    baseGrip: 0.36,
    rollingResistance: 0.088,
    brakingMult: 0.44,
    cornerStiffnessScale: 0.48,
  },
};

export const TIRE_PROFILES = {
  standard: {
    id: 'standard',
    label: 'Standard Tires',
    cornerStiffMult: 1.0,
    rollResMult: 1.0,
    surfaceMultipliers: {
      asphalt: 1.0,
      wet_asphalt: 0.96,
      concrete: 0.98,
      rock: 0.96,
      gravel: 0.92,
      dirt: 0.90,
      grass: 0.88,
      sand: 0.80,
      snow: 0.82,
    },
  },
  sport: {
    id: 'sport',
    label: 'Sports Tires',
    cornerStiffMult: 1.18,
    rollResMult: 0.92,
    surfaceMultipliers: {
      asphalt: 1.12,
      wet_asphalt: 0.90,
      concrete: 1.04,
      rock: 0.98,
      gravel: 0.78,
      dirt: 0.74,
      grass: 0.70,
      sand: 0.60,
      snow: 0.56,
    },
  },
  offroad: {
    id: 'offroad',
    label: 'Off-Road Tires',
    cornerStiffMult: 0.9,
    rollResMult: 1.28,
    surfaceMultipliers: {
      asphalt: 0.88,
      wet_asphalt: 0.90,
      concrete: 0.90,
      rock: 1.12,
      gravel: 1.26,
      dirt: 1.32,
      grass: 1.28,
      sand: 1.44,
      snow: 1.38,
    },
  },
};

// Compatibility exports for minimap/world references
export const DIRT_ROADS = [];
export const SAND_ZONES = [];
export const GRAVEL_ZONES = [];

const APRON_PADS = [
  { x: 75, z: 545, hx: 18, hz: 22 },   // Dealership
  { x: -85, z: 545, hx: 18, hz: 22 },  // Workshop
  { x: 85, z: 380, hx: 16, hz: 14 },   // Fuel station
  { x: -85, z: 380, hx: 16, hz: 14 },  // Bistro
];

/**
 * Determines the physical ground material beneath any (x, z) wheel contact point
 * matched closely to visual roads, gravel verges, sidewalks, beaches, rock & snow.
 */
export class SurfaceMaterialSystem {
  getSurfaceAt(x, z, weather = 'CLEAR') {
    const isWet = weather === 'RAIN';

    // 1. Check curved roads (Asphalt vs Dirt vs Visual Gravel Shoulders)
    const { dist, road } = getNearestRoadInfo(x, z);
    if (road) {
      if (dist <= road.width * 0.52) {
        if (road.type === 'dirt') return SURFACE_MATERIALS.dirt;
        return isWet ? SURFACE_MATERIALS.wet_asphalt : SURFACE_MATERIALS.asphalt;
      }
      // Match openWorld.js visual gravel verge (+1.4m outside paved non-city, non-bridge roads)
      if (
        road.type !== 'dirt' &&
        road.type !== 'city' &&
        road.design !== 'bridge' &&
        road.design !== 'roundabout' &&
        dist <= road.width * 0.5 + 1.4
      ) {
        return SURFACE_MATERIALS.gravel;
      }
    }

    // 2. Intersection tarmac pads
    for (const inter of INTERSECTIONS) {
      const half = inter.z < 200 ? 8.5 : 11.5;
      if (Math.abs(x - inter.x) <= half && Math.abs(z - inter.z) <= half) {
        return isWet ? SURFACE_MATERIALS.wet_asphalt : SURFACE_MATERIALS.asphalt;
      }
    }

    // 3. Dealership / Workshop / Fuel / Bistro aprons vs City sidewalk blocks
    for (const ap of APRON_PADS) {
      if (Math.abs(x - ap.x) <= ap.hx && Math.abs(z - ap.z) <= ap.hz) {
        return isWet ? SURFACE_MATERIALS.wet_asphalt : SURFACE_MATERIALS.asphalt;
      }
    }
    if (z >= 305 && z <= 615 && Math.abs(x) <= 175) {
      return SURFACE_MATERIALS.concrete;
    }

    // 4. Biome-based natural surfaces
    const y = getTerrainHeight(x, z);
    const biome = getBiomeAt(x, z, y);
    if (biome === 'snow') return SURFACE_MATERIALS.snow;
    if (biome === 'alpine_rock') return SURFACE_MATERIALS.rock;
    if (biome === 'beach' || biome === 'ocean') return SURFACE_MATERIALS.sand;

    return SURFACE_MATERIALS.grass;
  }

  getTireProfile(tireType) {
    return TIRE_PROFILES[tireType] || TIRE_PROFILES.standard;
  }
}
