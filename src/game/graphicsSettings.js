export const GRAPHICS_PROFILES = {
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    dprCap: 2.0,
    shadowSize: 2048,
    shadowRadius: 3.5,
    shadowBounds: 68,
    bloomEnabled: true,
    bloomStrength: 0.22,
    bloomThreshold: 1.08,
    bloomRadius: 0.52,
    colorGradeEnabled: true,
    planarReflections: true,
    foliageScale: 1.0,
    terrainHighDist: 660,
    particleScale: 1.0,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'MEDIUM',
    dprCap: 1.4,
    shadowSize: 1024,
    shadowRadius: 2.5,
    shadowBounds: 48,
    bloomEnabled: true,
    bloomStrength: 0.15,
    bloomThreshold: 1.12,
    bloomRadius: 0.42,
    colorGradeEnabled: true,
    planarReflections: true,
    foliageScale: 0.68,
    terrainHighDist: 440,
    particleScale: 0.65,
  },
  LOW: {
    id: 'LOW',
    label: 'LOW',
    dprCap: 1.0,
    shadowSize: 512,
    shadowRadius: 1.5,
    shadowBounds: 32,
    bloomEnabled: false,
    bloomStrength: 0.0,
    bloomThreshold: 1.5,
    bloomRadius: 0.0,
    colorGradeEnabled: false,
    planarReflections: false,
    foliageScale: 0.35,
    terrainHighDist: 280,
    particleScale: 0.35,
  },
};

export const PROFILE_ORDER = ['HIGH', 'MEDIUM', 'LOW'];

export function resolveGraphicsProfile(profileId, isMobile = false) {
  const base = GRAPHICS_PROFILES[profileId] || GRAPHICS_PROFILES.HIGH;
  if (!isMobile) return { ...base, fxaaEnabled: base.id !== 'LOW' };
  if (base.id === 'HIGH') {
    return {
      ...base,
      dprCap: 1.5,
      shadowSize: 1024,
      shadowBounds: 48,
      planarReflections: false,
      fxaaEnabled: true,
    };
  }
  if (base.id === 'MEDIUM') {
    return {
      ...base,
      dprCap: 1.15,
      shadowSize: 512,
      shadowBounds: 38,
      planarReflections: false,
      bloomEnabled: false,
      foliageScale: 0.55,
      fxaaEnabled: true,
    };
  }
  return {
    ...base,
    dprCap: 0.85,
    shadowSize: 512,
    shadowBounds: 28,
    planarReflections: false,
    bloomEnabled: false,
    colorGradeEnabled: false,
    foliageScale: 0.30,
    fxaaEnabled: false,
  };
}

export function detectDefaultQuality(isMobile) {
  if (isMobile) {
    const cores = navigator.hardwareConcurrency || 4;
    return cores >= 6 ? 'MEDIUM' : 'LOW';
  }
  return 'HIGH';
}
