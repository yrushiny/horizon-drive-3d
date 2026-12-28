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
    baseGrip: 0.84,
    rollingResistance: 0.018,
    brakingMult: 0.84,
    cornerStiffnessScale: 0.88,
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
};

export const TIRE_PROFILES = {
  standard: {
    id: 'standard',
    label: 'Standard Tires',
    cornerStiffMult: 1.0,
    surfaceMultipliers: {
      asphalt: 1.0,
      wet_asphalt: 0.96,
      gravel: 0.92,
      dirt: 0.90,
      grass: 0.88,
      sand: 0.80,
    },
  },
  sport: {
    id: 'sport',
    label: 'Sports Tires',
    cornerStiffMult: 1.2,
    surfaceMultipliers: {
      asphalt: 1.18,
      wet_asphalt: 0.90,
      gravel: 0.78,
      dirt: 0.74,
      grass: 0.70,
      sand: 0.60,
    },
  },
  offroad: {
    id: 'offroad',
    label: 'Off-Road Tires',
    cornerStiffMult: 0.9,
    surfaceMultipliers: {
      asphalt: 0.88,
      wet_asphalt: 0.90,
      gravel: 1.26,
      dirt: 1.32,
      grass: 1.28,
      sand: 1.44,
    },
  },
};

// Compatibility exports for minimap/world references
export const DIRT_ROADS = [];
export const SAND_ZONES = [];
export const GRAVEL_ZONES = [];

/**
 * Determines the physical ground material beneath any (x, z) wheel contact point
 * across the expanded curved road splines, coastal beaches, alpine rock/gravel, and valleys.
 */
export class SurfaceMaterialSystem {
  getSurfaceAt(x, z, weather = 'CLEAR') {
    const isWet = weather === 'RAIN';

    // 1. Check curved roads (Asphalt vs Dirt roads vs Gravel shoulders)
    const { dist, road } = getNearestRoadInfo(x, z);
    if (road) {
      if (dist <= road.width * 0.54) {
        if (road.type === 'dirt') return SURFACE_MATERIALS.dirt;
        return isWet ? SURFACE_MATERIALS.wet_asphalt : SURFACE_MATERIALS.asphalt;
      }
      if (road.type === 'highway' && dist <= road.width * 0.54 + 4.5) {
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

    // 3. Paved City blocks / Dealership / Workshop / Fuel / Bistro aprons
    if (z >= 305 && z <= 615 && Math.abs(x) <= 175) {
      return isWet ? SURFACE_MATERIALS.wet_asphalt : SURFACE_MATERIALS.asphalt;
    }

    // 4. Biome-based natural surfaces (Coastal sand beaches, Alpine rock/gravel, Grass valleys)
    const y = getTerrainHeight(x, z);
    const biome = getBiomeAt(x, z, y);
    if (biome === 'beach' || biome === 'ocean') return SURFACE_MATERIALS.sand;
    if (biome === 'alpine_rock' || biome === 'snow') return SURFACE_MATERIALS.gravel;

    return SURFACE_MATERIALS.grass;
  }

  getTireProfile(tireType) {
    return TIRE_PROFILES[tireType] || TIRE_PROFILES.standard;
  }
}
