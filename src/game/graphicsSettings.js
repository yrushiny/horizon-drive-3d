export const GRAPHICS_PROFILES = {
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    dprCap: 2.0,
    shadowSize: 2048,
    shadowRadius: 3.5,
    bloomEnabled: true,
    bloomStrength: 0.24,
    bloomThreshold: 0.90,
    bloomRadius: 0.35,
    planarReflections: true,
    foliageScale: 1.0,
    terrainHighDist: 620,
    particleScale: 1.0,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'MEDIUM',
    dprCap: 1.4,
    shadowSize: 1024,
    shadowRadius: 2.5,
    bloomEnabled: true,
    bloomStrength: 0.16,
    bloomThreshold: 0.92,
    bloomRadius: 0.30,
    planarReflections: true,
    foliageScale: 0.68,
    terrainHighDist: 420,
    particleScale: 0.65,
  },
  LOW: {
    id: 'LOW',
    label: 'LOW',
    dprCap: 1.0,
    shadowSize: 512,
    shadowRadius: 1.5,
    bloomEnabled: false,
    bloomStrength: 0.0,
    bloomThreshold: 1.0,
    bloomRadius: 0.0,
    planarReflections: false,
    foliageScale: 0.35,
    terrainHighDist: 280,
    particleScale: 0.35,
  },
};

export const PROFILE_ORDER = ['HIGH', 'MEDIUM', 'LOW'];

export function detectDefaultQuality(isMobile) {
  if (isMobile) {
    const cores = navigator.hardwareConcurrency || 4;
    return cores >= 6 ? 'MEDIUM' : 'LOW';
  }
  return 'HIGH';
}
