import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_PATHS, SEA_LEVEL, WORLD_BOUNDS, getNearestRoadInfo } from './worldData.js';
import { getBiomeAt, getTerrainHeight } from './terrain.js';
import { GrassFieldSystem } from './grassField.js';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Helper to create a tapered cylinder limb starting at (x0,y0,z0) pointing to (x1,y1,z1).
 */
function makeLimbGeo(x0, y0, z0, x1, y1, z1, rBottom, rTop, radialSegs = 6) {
  const start = new THREE.Vector3(x0, y0, z0);
  const end = new THREE.Vector3(x1, y1, z1);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1);
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

/**
 * Helper to create a cluster of intersecting angled leaf-card sub-crowns at (ox, oy, oz).
 */
function addSubCrown(parts, ox, oy, oz, r, h, layers = 3, tilt = 0.22, capOffset = 0.16) {
  for (let i = 0; i < layers; i++) {
    const yaw = (i / layers) * Math.PI + (i % 2) * 0.18;
    const p = new THREE.PlaneGeometry(r * 2.08, h * 1.06);
    p.rotateY(yaw);
    p.rotateX((i % 2 === 0 ? 1 : -1) * tilt);
    p.translate(ox, oy, oz);
    parts.push(p);
  }
  const cap = new THREE.PlaneGeometry(r * 1.98, r * 1.98);
  cap.rotateX(-Math.PI / 2);
  cap.rotateZ(ox * 0.35 + oz * 0.25);
  cap.translate(ox, oy + h * capOffset, oz);
  parts.push(cap);
}

/**
 * 4 distinct multi-branched Sakura (Somei Yoshino) variants — each trunk pairs
 * directly with a denser, fuller matching cloud canopy!
 */
function buildSakuraVariant(variant) {
  const trunk = [];
  const crown = [];

  if (variant === 0) {
    // Classic wide umbrella Somei Yoshino with crooked trunk & secondary twigs
    trunk.push(
      makeLimbGeo(0, -0.35, 0, 0.12, 1.35, 0.06, 0.58, 0.35, 7),
      makeLimbGeo(0.12, 1.2, 0.06, -0.18, 4.15, 0.16, 0.36, 0.25, 7),
      makeLimbGeo(-0.14, 3.6, 0.12, -2.7, 6.2, 1.45, 0.21, 0.09, 6),
      makeLimbGeo(-0.12, 3.8, 0.14, 2.65, 6.45, 1.15, 0.21, 0.09, 6),
      makeLimbGeo(-0.16, 3.9, 0.15, 0.45, 6.85, -2.6, 0.19, 0.08, 6),
      makeLimbGeo(-0.10, 4.0, 0.16, -2.05, 6.4, -1.9, 0.17, 0.075, 5),
      makeLimbGeo(-0.12, 3.75, 0.12, 1.55, 6.0, -2.0, 0.16, 0.07, 5),
      makeLimbGeo(-2.5, 6.05, 1.35, -3.75, 7.65, 2.35, 0.095, 0.04, 5),
      makeLimbGeo(2.45, 6.25, 1.05, 3.75, 7.9, 0.25, 0.095, 0.04, 5),
      makeLimbGeo(0.35, 6.65, -2.4, 1.2, 8.25, -3.45, 0.085, 0.035, 5),
      makeLimbGeo(-1.95, 6.25, -1.8, -3.15, 7.6, -2.65, 0.08, 0.035, 5),
      makeLimbGeo(-0.14, 4.0, 0.15, -0.25, 7.55, 0.3, 0.17, 0.07, 5)
    );
    addSubCrown(crown, -0.1, 7.75, 0.2, 3.85, 3.1, 4, 0.24);
    addSubCrown(crown, -3.15, 6.85, 1.75, 3.1, 2.65, 3, 0.20);
    addSubCrown(crown, 3.05, 7.05, 1.05, 3.15, 2.7, 3, 0.20);
    addSubCrown(crown, 0.65, 7.35, -2.85, 3.0, 2.55, 3, 0.22);
    addSubCrown(crown, -2.35, 6.95, -2.15, 2.65, 2.35, 3, 0.18);
    addSubCrown(crown, 1.75, 6.55, -2.1, 2.45, 2.2, 2, 0.18);
    addSubCrown(crown, 0.25, 8.65, 0.35, 2.75, 2.25, 3, 0.16);
  } else if (variant === 1) {
    // Wind-swept leaning park Sakura with arching weeping outer limbs
    trunk.push(
      makeLimbGeo(0, -0.35, 0, 0.38, 1.5, 0.12, 0.56, 0.36, 7),
      makeLimbGeo(0.35, 1.35, 0.1, 1.05, 4.1, 0.48, 0.36, 0.24, 7),
      // Long sweeping right/forward arching boughs
      makeLimbGeo(0.95, 3.8, 0.42, 3.35, 5.75, 1.45, 0.22, 0.10, 6),
      makeLimbGeo(3.2, 5.65, 1.4, 4.65, 5.25, 2.05, 0.11, 0.045, 5),
      makeLimbGeo(0.98, 4.0, 0.45, 2.55, 6.6, -1.65, 0.19, 0.085, 5),
      makeLimbGeo(2.4, 6.45, -1.5, 3.85, 6.25, -2.65, 0.09, 0.04, 5),
      // Shorter counterweight limbs extending left
      makeLimbGeo(0.88, 3.7, 0.38, -1.65, 6.1, 0.9, 0.18, 0.08, 6),
      makeLimbGeo(-1.5, 5.95, 0.85, -2.85, 7.0, 1.6, 0.085, 0.035, 5),
      makeLimbGeo(0.92, 4.05, 0.45, 0.55, 7.25, 1.6, 0.17, 0.075, 5),
      makeLimbGeo(0.9, 3.9, 0.4, -0.55, 6.95, -1.9, 0.15, 0.07, 5)
    );
    addSubCrown(crown, 0.85, 7.45, 0.65, 3.7, 3.0, 4, 0.22);
    addSubCrown(crown, 3.55, 6.15, 1.65, 3.35, 2.85, 3, 0.24);
    addSubCrown(crown, 4.65, 5.45, 2.1, 2.4, 2.4, 2, 0.26);
    addSubCrown(crown, 2.95, 6.85, -2.0, 3.0, 2.6, 3, 0.20);
    addSubCrown(crown, -2.0, 6.65, 1.15, 2.9, 2.45, 3, 0.18);
    addSubCrown(crown, -0.65, 7.25, -2.05, 2.65, 2.3, 2, 0.18);
    addSubCrown(crown, 1.35, 8.35, 0.15, 2.8, 2.25, 3, 0.16);
  } else if (variant === 2) {
    // Tall twin-trunk forked vase Sakura with high billowing double dome
    trunk.push(
      makeLimbGeo(0, -0.35, 0, 0.0, 1.15, 0.0, 0.64, 0.44, 7),
      // Fork A (rising left-back)
      makeLimbGeo(-0.08, 0.95, -0.04, -1.25, 4.9, -0.65, 0.29, 0.18, 6),
      makeLimbGeo(-1.18, 4.65, -0.6, -3.0, 7.4, -1.3, 0.17, 0.075, 5),
      makeLimbGeo(-1.2, 4.75, -0.6, -0.35, 7.9, -2.35, 0.16, 0.07, 5),
      makeLimbGeo(-1.15, 4.7, -0.58, -2.15, 7.65, 1.55, 0.15, 0.065, 5),
      // Fork B (rising right-front)
      makeLimbGeo(0.12, 0.95, 0.06, 1.35, 5.2, 0.75, 0.28, 0.17, 6),
      makeLimbGeo(1.28, 4.95, 0.7, 3.1, 7.55, 1.35, 0.17, 0.075, 5),
      makeLimbGeo(1.3, 5.0, 0.72, 0.85, 8.2, 2.45, 0.15, 0.065, 5),
      makeLimbGeo(1.25, 4.9, 0.68, 2.4, 7.75, -1.4, 0.15, 0.065, 5)
    );
    addSubCrown(crown, -1.6, 8.15, -0.75, 3.45, 2.95, 3, 0.20);
    addSubCrown(crown, 1.75, 8.35, 0.85, 3.4, 2.95, 3, 0.20);
    addSubCrown(crown, -3.15, 7.55, -1.35, 2.7, 2.45, 3, 0.22);
    addSubCrown(crown, 3.25, 7.7, 1.4, 2.75, 2.45, 3, 0.22);
    addSubCrown(crown, -0.35, 8.25, -2.55, 2.65, 2.35, 2, 0.18);
    addSubCrown(crown, 0.85, 8.45, 2.55, 2.65, 2.35, 2, 0.18);
    addSubCrown(crown, 0.1, 9.15, 0.1, 2.95, 2.35, 3, 0.16);
  } else {
    // Gnarled low-spreading ancient Sakura with wide pillowy cushion crown
    trunk.push(
      makeLimbGeo(0, -0.35, 0, -0.25, 1.1, 0.18, 0.66, 0.42, 7),
      makeLimbGeo(-0.22, 0.95, 0.16, 0.28, 3.25, -0.18, 0.41, 0.29, 7),
      makeLimbGeo(0.18, 2.85, -0.1, -3.15, 4.95, 1.55, 0.23, 0.10, 6),
      makeLimbGeo(0.22, 2.95, -0.12, 3.25, 5.1, 1.25, 0.23, 0.10, 6),
      makeLimbGeo(0.2, 3.05, -0.14, 0.35, 5.45, -3.1, 0.22, 0.095, 6),
      makeLimbGeo(0.15, 2.95, -0.1, -2.4, 5.3, -2.4, 0.20, 0.09, 5),
      makeLimbGeo(0.2, 2.9, -0.08, 2.15, 5.15, -2.35, 0.19, 0.085, 5),
      makeLimbGeo(-2.95, 4.85, 1.45, -4.15, 6.05, 2.0, 0.10, 0.045, 5),
      makeLimbGeo(3.05, 5.0, 1.15, 4.25, 6.2, 1.65, 0.10, 0.045, 5),
      makeLimbGeo(0.28, 5.3, -2.95, 0.75, 6.5, -4.05, 0.095, 0.04, 5),
      makeLimbGeo(0.24, 3.15, -0.15, -0.15, 6.1, 0.65, 0.20, 0.085, 5)
    );
    addSubCrown(crown, 0.0, 6.4, 0.1, 4.15, 2.95, 4, 0.22);
    addSubCrown(crown, -3.45, 5.65, 1.7, 3.2, 2.55, 3, 0.20);
    addSubCrown(crown, 3.55, 5.75, 1.4, 3.2, 2.55, 3, 0.20);
    addSubCrown(crown, 0.55, 6.15, -3.35, 3.15, 2.5, 3, 0.22);
    addSubCrown(crown, -2.55, 5.85, -2.55, 2.8, 2.3, 2, 0.18);
    addSubCrown(crown, 2.35, 5.75, -2.45, 2.75, 2.3, 2, 0.18);
    addSubCrown(crown, 0.0, 7.25, 0.2, 2.95, 2.15, 3, 0.16);
  }

  return {
    trunkGeo: mergeGeometries(trunk, false),
    crownGeo: mergeGeometries(crown, false),
  };
}

/**
 * 3 distinct tall broadleaf Oak / Maple variants with forked limbs and lush layered sub-crowns.
 */
function buildBroadleafVariant(variant) {
  const trunk = [];
  const crown = [];

  if (variant === 0) {
    // Classic broad spreading Oak
    trunk.push(
      makeLimbGeo(0, -0.4, 0, 0.05, 1.65, 0.0, 0.64, 0.37, 7),
      makeLimbGeo(0.05, 1.45, 0.0, -0.08, 5.9, 0.1, 0.38, 0.24, 7),
      makeLimbGeo(-0.04, 4.75, 0.05, -2.6, 8.2, 1.25, 0.21, 0.09, 6),
      makeLimbGeo(-0.02, 5.15, 0.08, 2.55, 8.5, -1.0, 0.21, 0.09, 6),
      makeLimbGeo(-0.05, 5.35, 0.06, 0.55, 9.3, 2.4, 0.18, 0.08, 5),
      makeLimbGeo(-0.06, 5.05, 0.04, -1.5, 8.9, -2.4, 0.18, 0.08, 5),
      makeLimbGeo(-0.08, 5.6, 0.08, -0.1, 10.4, 0.2, 0.19, 0.075, 5),
      makeLimbGeo(-2.35, 7.9, 1.15, -3.55, 9.35, 2.0, 0.10, 0.045, 5),
      makeLimbGeo(2.35, 8.2, -0.9, 3.6, 9.7, -1.65, 0.10, 0.045, 5)
    );
    addSubCrown(crown, 0.0, 10.8, 0.15, 3.95, 3.85, 4, 0.20);
    addSubCrown(crown, -2.85, 8.85, 1.35, 3.25, 3.2, 3, 0.22);
    addSubCrown(crown, 2.85, 9.15, -1.1, 3.25, 3.2, 3, 0.22);
    addSubCrown(crown, 0.55, 9.65, 2.45, 2.95, 2.85, 3, 0.18);
    addSubCrown(crown, -1.65, 9.3, -2.45, 2.95, 2.85, 3, 0.18);
    addSubCrown(crown, 1.55, 10.15, 1.35, 2.6, 2.6, 2, 0.16);
    addSubCrown(crown, -1.45, 10.15, -0.9, 2.6, 2.6, 2, 0.16);
  } else if (variant === 1) {
    // Tall upright stepped Maple
    trunk.push(
      makeLimbGeo(0, -0.4, 0, 0.0, 1.8, 0.0, 0.54, 0.31, 7),
      makeLimbGeo(0, 1.6, 0, 0.14, 7.6, -0.1, 0.32, 0.17, 6),
      makeLimbGeo(0.14, 7.4, -0.1, -0.05, 11.4, 0.1, 0.18, 0.065, 5),
      // Lower stepped limbs
      makeLimbGeo(0.06, 4.9, -0.03, -2.25, 7.35, 0.85, 0.16, 0.07, 5),
      makeLimbGeo(0.08, 5.2, -0.04, 2.25, 7.75, -0.65, 0.16, 0.07, 5),
      // Mid stepped limbs
      makeLimbGeo(0.12, 7.1, -0.08, 0.55, 9.8, 2.05, 0.14, 0.06, 5),
      makeLimbGeo(0.11, 7.4, -0.08, -1.25, 10.1, -1.75, 0.14, 0.06, 5),
      makeLimbGeo(0.08, 7.9, -0.04, 1.65, 10.4, 0.95, 0.13, 0.055, 5)
    );
    addSubCrown(crown, -0.05, 12.15, 0.1, 3.0, 3.35, 3, 0.18);
    addSubCrown(crown, -2.35, 7.75, 0.95, 2.85, 2.8, 3, 0.20);
    addSubCrown(crown, 2.35, 8.15, -0.7, 2.85, 2.8, 3, 0.20);
    addSubCrown(crown, 0.65, 10.15, 2.05, 2.65, 2.75, 3, 0.18);
    addSubCrown(crown, -1.35, 10.4, -1.8, 2.65, 2.75, 3, 0.18);
    addSubCrown(crown, 1.65, 10.55, 0.95, 2.45, 2.5, 2, 0.16);
    addSubCrown(crown, 0.0, 9.25, -0.2, 3.35, 3.3, 3, 0.20);
  } else {
    // Multi-stemmed billowing meadow tree (3 forked rising stems)
    trunk.push(
      makeLimbGeo(0, -0.4, 0, 0, 0.95, 0, 0.68, 0.45, 7),
      makeLimbGeo(-0.1, 0.8, 0.05, -1.55, 5.2, 0.75, 0.29, 0.16, 6),
      makeLimbGeo(0.12, 0.8, -0.04, 1.65, 5.5, -0.65, 0.29, 0.16, 6),
      makeLimbGeo(0.02, 0.85, -0.1, -0.15, 5.8, -1.45, 0.25, 0.14, 5),
      makeLimbGeo(-1.45, 4.95, 0.7, -3.15, 7.65, 1.55, 0.16, 0.07, 5),
      makeLimbGeo(-1.45, 5.05, 0.7, -0.65, 8.2, 2.1, 0.15, 0.065, 5),
      makeLimbGeo(1.55, 5.25, -0.6, 3.25, 7.9, -1.35, 0.16, 0.07, 5),
      makeLimbGeo(1.55, 5.3, -0.6, 1.35, 8.4, 1.55, 0.15, 0.065, 5),
      makeLimbGeo(-0.12, 5.6, -1.38, -0.55, 8.6, -2.95, 0.15, 0.065, 5)
    );
    addSubCrown(crown, -2.05, 8.1, 1.05, 3.45, 3.3, 3, 0.20);
    addSubCrown(crown, 2.15, 8.35, -0.75, 3.45, 3.3, 3, 0.20);
    addSubCrown(crown, -0.25, 8.85, -2.15, 3.15, 3.1, 3, 0.20);
    addSubCrown(crown, -0.55, 8.65, 2.1, 2.85, 2.8, 3, 0.18);
    addSubCrown(crown, 1.45, 8.75, 1.55, 2.75, 2.7, 2, 0.18);
    addSubCrown(crown, -3.2, 7.8, 1.55, 2.45, 2.45, 2, 0.20);
    addSubCrown(crown, 0.05, 9.6, 0.1, 3.15, 2.95, 3, 0.16);
  }

  return {
    trunkGeo: mergeGeometries(trunk, false),
    crownGeo: mergeGeometries(crown, false),
  };
}

/**
 * 3 distinct Alpine Conifer variants with visible drooping branch limbs under lush bough tiers!
 */
function buildConiferVariant(variant) {
  const trunk = [];
  const crown = [];

  if (variant === 0) {
    // Towering narrow Japanese Cedar (Sugi) ~19m with stepped branch limbs
    trunk.push(
      makeLimbGeo(0, -0.45, 0, 0.05, 2.4, 0.02, 0.58, 0.39, 7),
      makeLimbGeo(0.05, 2.2, 0.02, -0.1, 16.8, -0.05, 0.39, 0.07, 6)
    );
    // Visible lower branch stubs radiating outward
    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2 + 0.3;
      const by = 4.2 + (b % 4) * 1.9;
      const len = 2.6 - (b % 4) * 0.32;
      trunk.push(makeLimbGeo(0, by, 0, Math.cos(a) * len, by - 0.55, Math.sin(a) * len, 0.10, 0.035, 4));
    }
    const tiers = [
      { y: 4.5, r: 3.9, h: 3.6, planes: 3 },
      { y: 6.9, r: 3.45, h: 3.4, planes: 3 },
      { y: 9.2, r: 2.9, h: 3.2, planes: 3 },
      { y: 11.4, r: 2.35, h: 3.0, planes: 3 },
      { y: 13.4, r: 1.85, h: 2.8, planes: 3 },
      { y: 15.2, r: 1.35, h: 2.5, planes: 3 },
      { y: 16.9, r: 0.9, h: 2.3, planes: 2 },
    ];
    for (const t of tiers) {
      for (let i = 0; i < t.planes; i++) {
        const p = new THREE.PlaneGeometry(t.r * 2.1, t.h);
        p.rotateY((i / t.planes) * Math.PI + t.y * 0.35);
        p.translate(0, t.y, 0);
        crown.push(p);
      }
      const coneCap = new THREE.PlaneGeometry(t.r * 1.85, t.r * 1.85);
      coneCap.rotateX(-Math.PI / 2 + 0.24);
      coneCap.rotateZ(t.y * 0.5);
      coneCap.translate(0, t.y - 0.2, 0);
      crown.push(coneCap);
    }
  } else if (variant === 1) {
    // Broad heavy-shouldered Alpine Spruce / Fir (~16.5m) with wide drooping limbs
    trunk.push(
      makeLimbGeo(0, -0.45, 0, 0, 2.3, 0, 0.64, 0.42, 7),
      makeLimbGeo(0, 2.1, 0, 0.08, 14.8, 0.06, 0.42, 0.08, 6)
    );
    for (let b = 0; b < 9; b++) {
      const a = (b / 9) * Math.PI * 2;
      const by = 3.5 + (b % 3) * 1.8;
      const len = 3.6 - (b % 3) * 0.55;
      trunk.push(makeLimbGeo(0, by, 0, Math.cos(a) * len, by - 0.9, Math.sin(a) * len, 0.12, 0.04, 4));
    }
    const tiers = [
      { y: 3.9, r: 4.85, h: 4.1, planes: 4 },
      { y: 6.4, r: 4.15, h: 3.8, planes: 4 },
      { y: 8.8, r: 3.35, h: 3.5, planes: 3 },
      { y: 11.0, r: 2.5, h: 3.2, planes: 3 },
      { y: 13.0, r: 1.7, h: 2.8, planes: 3 },
      { y: 14.8, r: 1.05, h: 2.4, planes: 2 },
    ];
    for (const t of tiers) {
      for (let i = 0; i < t.planes; i++) {
        const p = new THREE.PlaneGeometry(t.r * 2.1, t.h);
        p.rotateY((i / t.planes) * Math.PI + t.y * 0.27);
        p.translate(0, t.y, 0);
        crown.push(p);
      }
      const coneCap = new THREE.PlaneGeometry(t.r * 1.9, t.r * 1.9);
      coneCap.rotateX(-Math.PI / 2 + 0.26);
      coneCap.rotateZ(t.y * 0.42);
      coneCap.translate(0, t.y - 0.25, 0);
      crown.push(coneCap);
    }
  } else {
    // Windswept crooked Mountain Pine (Japanese Red Pine) with gnarly spreading boughs & pads
    trunk.push(
      makeLimbGeo(0, -0.45, 0, 0.45, 2.8, 0.2, 0.56, 0.36, 7),
      makeLimbGeo(0.42, 2.6, 0.18, -0.35, 7.1, 0.65, 0.36, 0.24, 6),
      makeLimbGeo(-0.32, 6.9, 0.6, 0.65, 11.2, -0.35, 0.24, 0.11, 5),
      // Gnarled spreading horizontal pine boughs
      makeLimbGeo(-0.22, 6.2, 0.52, -3.15, 7.35, 1.35, 0.18, 0.08, 5),
      makeLimbGeo(-0.15, 6.8, 0.55, 2.95, 8.2, 1.1, 0.17, 0.075, 5),
      makeLimbGeo(0.25, 8.9, 0.05, -2.15, 10.1, -1.65, 0.15, 0.065, 5),
      makeLimbGeo(0.45, 9.6, -0.15, 2.65, 10.65, -1.35, 0.14, 0.06, 5),
      makeLimbGeo(0.55, 10.8, -0.3, 0.45, 12.6, -0.15, 0.12, 0.05, 5)
    );
    addSubCrown(crown, -3.25, 7.65, 1.4, 2.85, 2.2, 3, 0.22);
    addSubCrown(crown, 3.05, 8.5, 1.15, 2.9, 2.25, 3, 0.22);
    addSubCrown(crown, -2.25, 10.4, -1.7, 2.65, 2.15, 3, 0.20);
    addSubCrown(crown, 2.75, 10.9, -1.4, 2.55, 2.1, 3, 0.20);
    addSubCrown(crown, 0.45, 12.8, -0.15, 3.15, 2.45, 3, 0.18);
    addSubCrown(crown, -0.35, 10.8, 1.35, 2.55, 2.1, 2, 0.18);
  }

  return {
    trunkGeo: mergeGeometries(trunk, false),
    crownGeo: mergeGeometries(crown, false),
  };
}

function buildBushVariant(variant) {
  const parts = [];
  if (variant === 0) {
    addSubCrown(parts, 0, 0.72, 0, 1.5, 1.3, 3, 0.20);
    addSubCrown(parts, 0.95, 0.55, 0.4, 1.05, 0.95, 2, 0.18);
    addSubCrown(parts, -0.9, 0.58, -0.35, 1.05, 0.95, 2, 0.18);
  } else {
    addSubCrown(parts, 0, 0.85, 0, 1.35, 1.5, 3, 0.18);
    addSubCrown(parts, 0, 1.35, 0.2, 0.95, 0.95, 2, 0.16);
  }
  return mergeGeometries(parts, false);
}

function buildGrassTuftGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.PlaneGeometry(1.95, 1.18);
    p.translate(0, 0.56, 0);
    p.rotateY((i / 4) * Math.PI);
    p.rotateX((i % 2 === 0 ? 1 : -1) * 0.14);
    parts.push(p);
  }
  return mergeGeometries(parts, false);
}

/**
 * Helper: draws one crisp pointed broadleaf blade with central vein & shaded base.
 */
function drawIndividualLeaf(ctx, x, y, angle, len, wid, colDark, colLight) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0.0, colDark);
  grad.addColorStop(1.0, colLight);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.38, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.38, wid, 0, 0);
  ctx.closePath();
  ctx.fill();
  // Crisp leaf midrib highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = Math.max(0.7, wid * 0.12);
  ctx.beginPath();
  ctx.moveTo(len * 0.08, 0);
  ctx.lineTo(len * 0.88, 0);
  ctx.stroke();
  ctx.restore();
}

/**
 * Helper: draws one distinct 5-petal notched cherry blossom flower!
 */
function drawSakuraBlossom(ctx, x, y, radius, rot, shade = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const pOuter = shade < 0.32 ? '#e69cbe' : shade < 0.72 ? '#f8cde0' : '#fff5f9';
  const pInner = shade < 0.32 ? '#b85c88' : shade < 0.72 ? '#e99bbd' : '#fbd4e6';
  for (let k = 0; k < 5; k++) {
    ctx.save();
    ctx.rotate((k / 5) * Math.PI * 2);
    const g = ctx.createLinearGradient(0, 0, 0, -radius);
    g.addColorStop(0, pInner);
    g.addColorStop(0.65, pOuter);
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.08);
    ctx.bezierCurveTo(-radius * 0.56, -radius * 0.42, -radius * 0.46, -radius * 0.98, -radius * 0.10, -radius * 0.95);
    ctx.lineTo(0, -radius * 0.78);
    ctx.lineTo(radius * 0.10, -radius * 0.95);
    ctx.bezierCurveTo(radius * 0.46, -radius * 0.98, radius * 0.56, -radius * 0.42, 0, -radius * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = shade < 0.32 ? '#8f2e56' : '#c04f7c';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function createFoliageTexture(kind) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(kind === 'sakura' ? 101 : kind === 'conifer' ? 202 : kind === 'grass' ? 303 : 404);

  if (kind === 'grass') {
    for (let i = 0; i < 68; i++) {
      const bx = 28 + rand() * 456;
      const h = 210 + rand() * 280;
      const lean = (rand() - 0.5) * 155;
      const gold = rand() > 0.42;
      const grad = ctx.createLinearGradient(bx, size, bx + lean, size - h);
      grad.addColorStop(0.0, 'rgba(28, 42, 18, 0.98)');
      grad.addColorStop(0.42, gold ? 'rgba(96, 108, 42, 0.98)' : 'rgba(62, 98, 36, 0.98)');
      grad.addColorStop(1.0, gold ? 'rgba(218, 186, 102, 0.95)' : 'rgba(148, 178, 76, 0.95)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - 8.5, size);
      ctx.quadraticCurveTo(bx + lean * 0.42, size - h * 0.56, bx + lean, size - h);
      ctx.quadraticCurveTo(bx + lean * 0.52 + 6.5, size - h * 0.5, bx + 8.5, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'pampas') {
    for (let i = 0; i < 24; i++) {
      const bx = 56 + rand() * 400;
      const h = 250 + rand() * 235;
      const lean = (rand() - 0.5) * 140;
      ctx.strokeStyle = 'rgba(116, 102, 54, 0.92)';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(bx, size);
      ctx.quadraticCurveTo(bx + lean * 0.45, size - h * 0.55, bx + lean, size - h);
      ctx.stroke();

      const tipX = bx + lean;
      const tipY = size - h;
      const isWarm = rand() > 0.65;
      ctx.fillStyle = isWarm ? 'rgba(222, 148, 106, 0.92)' : 'rgba(238, 212, 152, 0.92)';
      for (let p = 0; p < 10; p++) {
        const px = tipX - lean * (p * 0.052) + (rand() - 0.5) * 26;
        const py = tipY + p * 12;
        ctx.beginPath();
        ctx.ellipse(px, py, 16 + rand() * 9, 7.5, lean > 0 ? 0.35 : -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'conifer') {
    // Crisp feathered conifer branchlet sprays with woody stems & chevron needle fans (zero blobs!)
    const cx = size / 2;
    const cy = size / 2;
    for (let b = 0; b < 14; b++) {
      const bAng = (b / 14) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const bLen = 155 + rand() * 88;
      const cosB = Math.cos(bAng);
      const sinB = Math.sin(bAng);
      // Woody branch spine
      ctx.strokeStyle = 'rgba(48, 36, 26, 0.95)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx + cosB * 8, cy + sinB * 8);
      ctx.lineTo(cx + cosB * (bLen * 0.92), cy + sinB * (bLen * 0.92));
      ctx.stroke();

      // Secondary side branchlets & paired chevron pine needles
      const steps = 22;
      for (let s = 2; s < steps; s++) {
        const frac = s / steps;
        const sx = cx + cosB * (bLen * frac);
        const sy = cy + sinB * (bLen * frac);
        const nLen = (36 + rand() * 20) * (1.15 - frac * 0.55);
        const bright = Math.min(1, 0.32 + frac * 0.72 + (rand() - 0.5) * 0.18);
        const r = Math.round(18 + bright * 46);
        const g = Math.round(52 + bright * 92);
        const bl = Math.round(30 + bright * 44);
        ctx.strokeStyle = `rgb(${r},${g},${bl})`;
        ctx.lineWidth = 4.2 + (1 - frac) * 1.4;
        for (const side of [-1, 1]) {
          const nAng = bAng + side * (0.62 + (rand() - 0.5) * 0.26);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(nAng) * nLen, sy + Math.sin(nAng) * nLen);
          ctx.stroke();
        }
      }
    }
    // Delicate inner needle sprigs filling center seam naturally while keeping jagged open edges
    for (let i = 0; i < 120; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = rand() * 145;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const nLen = 22 + rand() * 20;
      const shade = Math.round(28 + rand() * 58);
      ctx.strokeStyle = `rgb(${Math.round(shade * 0.42)}, ${Math.round(shade * 1.18)}, ${Math.round(shade * 0.62)})`;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang + (rand() - 0.5) * 0.8) * nLen, py + Math.sin(ang + (rand() - 0.5) * 0.8) * nLen);
      ctx.stroke();
    }
  } else if (kind === 'sakura') {
    // Branching dark cherry twigs + airy sprays of distinct 5-petal notched blossoms!
    const cx = size / 2;
    const cy = size / 2;
    const anchors = [];
    for (let b = 0; b < 9; b++) {
      const ang = (b / 9) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const len = 148 + rand() * 68;
      const mx = cx + Math.cos(ang) * (len * 0.5) + (rand() - 0.5) * 26;
      const my = cy + Math.sin(ang) * (len * 0.5) + (rand() - 0.5) * 22;
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;
      ctx.strokeStyle = '#3a2420';
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 16);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      // Forked fine sub-twigs
      for (const side of [-1, 1]) {
        const sAng = ang + side * (0.48 + rand() * 0.28);
        const sEx = mx + Math.cos(sAng) * (58 + rand() * 44);
        const sEy = my + Math.sin(sAng) * (58 + rand() * 44);
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(sEx, sEy);
        ctx.stroke();
        anchors.push([sEx, sEy], [(mx + sEx) * 0.5, (my + sEy) * 0.5]);
      }
      anchors.push([mx, my], [ex, ey]);
    }

    // Occasional fresh tender green spring leaf buds peeking behind blossoms
    for (let i = 0; i < 36; i++) {
      const [ax, ay] = anchors[i % anchors.length];
      drawIndividualLeaf(
        ctx,
        ax + (rand() - 0.5) * 32,
        ay + (rand() - 0.5) * 32,
        rand() * Math.PI * 2,
        18 + rand() * 14,
        6 + rand() * 4,
        '#4c6c34',
        '#95ba5e'
      );
    }

    // 220 distinct 5-petal cherry blossoms clustered organically around twigs (with open sky gaps!)
    for (let i = 0; i < 220; i++) {
      const [ax, ay] = anchors[Math.floor(rand() * anchors.length)];
      const jRad = Math.pow(rand(), 0.72) * 58;
      const jAng = rand() * Math.PI * 2;
      const px = ax + Math.cos(jAng) * jRad;
      const py = ay + Math.sin(jAng) * jRad;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist > 236) continue;
      const r = 11 + rand() * 11;
      const shade = py > cy + 48 ? rand() * 0.4 : 0.25 + rand() * 0.75;
      drawSakuraBlossom(ctx, px, py, r, rand() * Math.PI * 2, shade);
    }
  } else {
    // Broadleaf Oak / Maple: radiating twigs + distinct pointed veined leaf rosettes!
    const cx = size / 2;
    const cy = size / 2;
    const anchors = [[cx, cy]];
    for (let b = 0; b < 10; b++) {
      const ang = (b / 10) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const len = 140 + rand() * 72;
      const mx = cx + Math.cos(ang) * (len * 0.52);
      const my = cy + Math.sin(ang) * (len * 0.52);
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;
      ctx.strokeStyle = '#3b2b1d';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 12);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();
      anchors.push([mx, my], [ex, ey]);
    }

    // Stamp 285 individual crisp pointed leaves in natural airy rosettes around twigs
    for (let i = 0; i < 285; i++) {
      const [ax, ay] = anchors[Math.floor(rand() * anchors.length)];
      const jRad = Math.pow(rand(), 0.7) * 64;
      const jAng = rand() * Math.PI * 2;
      const px = ax + Math.cos(jAng) * jRad;
      const py = ay + Math.sin(jAng) * jRad;
      if (Math.hypot(px - cx, py - cy) > 236) continue;
      const leafAng = jAng + (rand() - 0.5) * 1.1;
      const isOuter = Math.hypot(px - cx, py - cy) > 125;
      const baseG = isOuter ? 96 + rand() * 68 : 48 + rand() * 54;
      const colDark = `rgb(${Math.round(baseG * 0.42)}, ${Math.round(baseG * 0.85)}, ${Math.round(baseG * 0.28)})`;
      const colLight = `rgb(${Math.round(baseG * 0.68)}, ${Math.min(220, Math.round(baseG * 1.24))}, ${Math.round(baseG * 0.42)})`;
      drawIndividualLeaf(ctx, px, py, leafAng, 22 + rand() * 20, 8.5 + rand() * 7.5, colDark, colLight);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a delicate curved notched cherry blossom petal alpha texture!
 */
function createSakuraPetalTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(32, 34, 4, 32, 32, 28);
  grad.addColorStop(0.0, '#fff4f8');
  grad.addColorStop(0.55, '#fbcfe8');
  grad.addColorStop(1.0, '#f472b6');
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(32, 54);
  ctx.bezierCurveTo(10, 42, 8, 16, 26, 12);
  // Signature cherry-blossom tip notch
  ctx.lineTo(32, 20);
  ctx.lineTo(38, 12);
  ctx.bezierCurveTo(56, 16, 54, 42, 32, 54);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFoliageMaterial(tex, sssColorHex, sssStrength, windAmp, isTreeCrown = true) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.44,
    side: THREE.DoubleSide,
    roughness: 0.80,
    metalness: 0.0,
  });

  const sharedUniforms = {
    uWindTime: { value: 0 },
    uWindAmp: { value: windAmp },
    uSunDir: { value: new THREE.Vector3(-0.7, 0.25, -0.6).normalize() },
    uSssColor: { value: new THREE.Color(sssColorHex) },
    uSssStrength: { value: sssStrength },
  };
  mat.userData.foliageUniforms = sharedUniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindAmp;
         varying vec3 vFoliageWorldPos;
         varying float vFoliageHeight;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float swayMask = ${isTreeCrown ? 'smoothstep(2.0, 12.0, position.y)' : 'smoothstep(0.05, 0.9, position.y)'};
         vFoliageHeight = ${isTreeCrown ? 'clamp((position.y - 3.5) / 11.0, 0.0, 1.0)' : 'clamp(position.y / 0.95, 0.0, 1.0)'};
         vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
         #endif
         float phase = instOrigin.x * 0.17 + instOrigin.z * 0.21;
         transformed.x += sin(uWindTime * 1.65 + phase) * uWindAmp * swayMask;
         transformed.z += cos(uWindTime * 1.35 + phase * 1.3) * uWindAmp * 0.7 * swayMask;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vFoliageWorldPos = worldPosition.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uSunDir;
         uniform vec3 uSssColor;
         uniform float uSssStrength;
         varying vec3 vFoliageWorldPos;
         varying float vFoliageHeight;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         float canopyAO = mix(0.45, 1.08, vFoliageHeight);
         reflectedLight.indirectDiffuse *= canopyAO;
         reflectedLight.directDiffuse *= mix(0.56, 1.06, vFoliageHeight);
         vec3 viewToCam = normalize(cameraPosition - vFoliageWorldPos);
         float sssBack = pow(clamp(dot(-viewToCam, normalize(uSunDir)), 0.0, 1.0), 2.2);
         float sssUp = clamp(uSunDir.y * 0.45 + 0.55, 0.25, 1.0);
         float sssEdge = mix(0.42, 1.25, vFoliageHeight);
         reflectedLight.directDiffuse += diffuseColor.rgb * uSssColor * sssBack * uSssStrength * sssUp * sssEdge;`
      );
  };

  mat.customProgramCacheKey = () => `foliage_branched_sss_${isTreeCrown}`;
  return mat;
}

/**
 * Large realistic multi-branched tree & dense forest generator with:
 * - Sculpted spreading Sakura trees + real tumbling petal particle shader!
 * - Towering 13m-21m multi-tier Alpine Conifer Pines
 * - Large forked Broadleaf Oaks / Maples
 * - Golden meadow grass, sunlit pampas plumes, and alpine boulders
 * - Real Rapier solid cylinder/sphere colliders on roadside trees & boulders!
 */
export class FoliageSystem {
  constructor(scene, RAPIER = null, world = null, staticBody = null) {
    this.scene = scene;
    this.time = 0;
    this.materials = [];
    this.layers = [];

    const rand = seededRand(4242);

    const sakuraSpots = [];
    const coniferSpots = [];
    const broadleafSpots = [];
    const bushSpots = [];
    const grassSpots = [];
    const pampasSpots = [];
    const rockSpots = [];

    // Exact village house/barn exclusion centers so denser Sakura groves never clip roofs!
    const villageBuildings = [
      [-590, -360], [-465, -395], [-655, -450], [-530, -520],
      [-740, -490], [-720, -360], [-680, -720], [-660, -720],
    ];
    const isNearVillageBuilding = (x, z) => {
      for (const [bx, bz] of villageBuildings) {
        if ((x - bx) * (x - bx) + (z - bz) * (z - bz) < 19 * 19) return true;
      }
      return false;
    };

    // 1. Dense Multi-Variant Sakura Avenues in Harbor City & Sakura Valley Village
    for (let x = -206; x <= 206; x += 16) {
      if (Math.abs(x) < 16 || Math.abs(Math.abs(x) - 180) < 16) continue;
      sakuraSpots.push({ x, z: 444, s: 1.05 + rand() * 0.32, v: Math.floor(rand() * 4) });
      sakuraSpots.push({ x, z: 476, s: 1.05 + rand() * 0.32, v: Math.floor(rand() * 4) });
    }
    // Sakura Park central boulevard + secondary flanking lawn rows
    for (let z = 324; z <= 596; z += 22) {
      if (Math.abs(z - 460) < 20) continue;
      sakuraSpots.push({ x: -16, z, s: 1.02 + rand() * 0.28, v: Math.floor(rand() * 4) });
      sakuraSpots.push({ x: 16, z, s: 1.02 + rand() * 0.28, v: Math.floor(rand() * 4) });
    }
    for (let z = 488; z <= 586; z += 26) {
      for (const px of [-30, 30]) {
        const info = getNearestRoadInfo(px, z);
        if (info.dist > (info.road?.width || 12) * 0.5 + 4.5) {
          sakuraSpots.push({ x: px + (rand() - 0.5) * 3.0, z: z + (rand() - 0.5) * 3.0, s: 0.96 + rand() * 0.32, v: Math.floor(rand() * 4) });
        }
      }
    }
    // Lush Sakura Valley Village groves around (-520, -320)
    for (let i = 0; i < 220; i++) {
      const x = -820 + rand() * 500;
      const z = -660 + rand() * 480;
      if (isNearVillageBuilding(x, z)) continue;
      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist > (road?.width || 10) * 0.5 + 5.2) {
        sakuraSpots.push({ x, z, s: 0.98 + rand() * 0.42, v: Math.floor(rand() * 4) });
      }
    }

    // 2. Layered Highway Tree Corridors (double staggered rows behind safety barriers!)
    for (const road of ROAD_PATHS) {
      if (road.type !== 'highway' || road.id === 'horizon_circuit') continue;
      const pts = road.points;
      for (let i = 2; i < pts.length - 2; i += 2) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        for (const side of [-1, 1]) {
          // Row 1 (roadside barrier line) + Row 2 (staggered deep forest backdrop)
          const rows = [road.width * 0.5 + 8.0 + rand() * 7.5];
          if (rand() > 0.22) rows.push(road.width * 0.5 + 21.0 + rand() * 14.0);
          for (const offset of rows) {
            const tx = p.x + nx * side * offset;
            const tz = p.z + nz * side * offset;
            const ty = getTerrainHeight(tx, tz);
            if (ty < SEA_LEVEL + 0.8) continue;
            const info = getNearestRoadInfo(tx, tz);
            if (info.dist < (info.road?.width || 14) * 0.5 + 5.0) continue;

            if (tz < -440 || tx < -360) {
              coniferSpots.push({ x: tx, z: tz, s: 1.0 + rand() * 0.55, v: Math.floor(rand() * 3) });
            } else if (rand() > 0.93) {
              sakuraSpots.push({ x: tx, z: tz, s: 1.0 + rand() * 0.35, v: Math.floor(rand() * 4) });
            } else {
              broadleafSpots.push({ x: tx, z: tz, s: 1.05 + rand() * 0.5, v: Math.floor(rand() * 3) });
            }
          }
        }
      }
    }

    // 3. Ultra-Dense Dark Mountain Conifer Forests & Valley Broadleaf Oaks across 23 km²!
    for (let i = 0; i < 12500; i++) {
      const x = WORLD_BOUNDS.minX + 100 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 200);
      const z = WORLD_BOUNDS.minZ + 100 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 200);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      if (biome === 'ocean' || biome === 'city' || biome === 'snow') continue;

      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 14) * 0.5 + 5.8) continue;

      const clearing = Math.sin(x * 0.008) * Math.cos(z * 0.009);
      if (biome === 'forest' || (biome === 'alpine_rock' && y < 96)) {
        if (clearing < -0.68) continue;
        coniferSpots.push({ x, z, s: 0.95 + rand() * 0.92, v: Math.floor(rand() * 3) });
        if (rand() > 0.30) {
          bushSpots.push({ x: x + (rand() - 0.5) * 10, z: z + (rand() - 0.5) * 10, s: 0.95 + rand() * 0.78, v: Math.floor(rand() * 2) });
        }
      } else if (biome === 'valley' && rand() > 0.40) {
        if (rand() > 0.90) {
          sakuraSpots.push({ x, z, s: 0.95 + rand() * 0.42, v: Math.floor(rand() * 4) });
        } else {
          broadleafSpots.push({ x, z, s: 0.98 + rand() * 0.65, v: Math.floor(rand() * 3) });
        }
        if (rand() > 0.25) {
          grassSpots.push({ x: x + (rand() - 0.5) * 8.5, z: z + (rand() - 0.5) * 8.5, s: 1.0 + rand() * 0.72 });
        }
        if (rand() > 0.62) {
          bushSpots.push({ x: x + (rand() - 0.5) * 9, z: z + (rand() - 0.5) * 9, s: 0.9 + rand() * 0.65, v: Math.floor(rand() * 2) });
        }
      }
    }

    this.sakuraSpots = sakuraSpots;

    // 4. Dense World-Wide Grass, Small Alpine Bushes, Pampas & Boulders (fills mountains & plains except roads!)
    for (let i = 0; i < 22000; i++) {
      const x = WORLD_BOUNDS.minX + 60 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 120);
      const z = WORLD_BOUNDS.minZ + 60 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 120);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      // Skip water, city paved core, and upper snow peaks — keep grass & shrubs on alpine slopes up to 124m!
      if (biome === 'ocean' || biome === 'city' || y > 124) continue;
      if (biome === 'beach' && rand() > 0.35) continue;

      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 12) * 0.5 + 1.8) continue;

      if (biome === 'alpine_rock' && y > 78 && rand() > 0.62) {
        rockSpots.push({ x, z, s: 1.0 + rand() * 2.5 });
      } else {
        // Dense grass rosettes carpeting valleys, meadows, foothills AND steep alpine mountain faces!
        const sScale = biome === 'alpine_rock' || biome === 'forest' ? 1.05 + rand() * 1.45 : 1.0 + rand() * 1.35;
        grassSpots.push({ x, z, s: sScale });

        // Small hardy alpine shrubs & mountain bushes filling hillsides across the entire map
        const bushChance = biome === 'alpine_rock' || biome === 'forest' ? 0.28 : 0.14;
        if (rand() < bushChance) {
          bushSpots.push({
            x: x + (rand() - 0.5) * 6.5,
            z: z + (rand() - 0.5) * 6.5,
            s: 0.72 + rand() * 1.15,
            v: Math.floor(rand() * 2),
          });
        }
        if (rand() > 0.68 && biome !== 'beach' && y < 105) {
          pampasSpots.push({
            x: x + (rand() - 0.5) * 4.8,
            z: z + (rand() - 0.5) * 4.8,
            s: 0.95 + rand() * 0.95,
          });
        }
      }
    }

    this.treeStats = {
      sakura: sakuraSpots.length,
      conifer: coniferSpots.length,
      broadleaf: broadleafSpots.length,
      bushes: bushSpots.length,
      grass: grassSpots.length,
      pampas: pampasSpots.length,
      totalTrees: sakuraSpots.length + coniferSpots.length + broadleafSpots.length,
      variants: { sakura: 4, conifer: 3, broadleaf: 3, bush: 2 },
    };

    // --- Build Instanced Meshes ---
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.95 });
    const sakuraBarkMat = new THREE.MeshStandardMaterial({ color: 0x3b2923, roughness: 0.94 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x626770, roughness: 0.92, metalness: 0.04 });

    const coniferMat = createFoliageMaterial(createFoliageTexture('conifer'), 0x8ea862, 0.42, 0.18, true);
    const broadleafMat = createFoliageMaterial(createFoliageTexture('broadleaf'), 0xcbd16e, 0.58, 0.24, true);
    const sakuraMat = createFoliageMaterial(createFoliageTexture('sakura'), 0xffd2b8, 0.65, 0.26, true);
    const grassMat = createFoliageMaterial(createFoliageTexture('grass'), 0xffc66e, 0.85, 0.16, false);
    grassMat.alphaTest = 0.22; // Prevents thin grass strands vanishing under mipmaps!
    const pampasMat = createFoliageMaterial(createFoliageTexture('pampas'), 0xffcb85, 1.05, 0.22, false);
    pampasMat.alphaTest = 0.22;
    this.materials.push(coniferMat, broadleafMat, sakuraMat, grassMat, pampasMat);

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // Spatial chunked InstancedMesh builder (480m × 480m chunks) so WorldOptimizer
    // can frustum-cull, occlusion-cull, shadow-LOD, and distance-stream foliage cleanly!
    const CHUNK_SIZE = 480;
    const chunkMap = new Map();
    const getOrCreateChunk = (x, z) => {
      const gx = Math.floor(x / CHUNK_SIZE);
      const gz = Math.floor(z / CHUNK_SIZE);
      const key = `${gx}_${gz}`;
      let ch = chunkMap.get(key);
      if (!ch) {
        const cx = (gx + 0.5) * CHUNK_SIZE;
        const cz = (gz + 0.5) * CHUNK_SIZE;
        const group = new THREE.Group();
        scene.add(group);
        ch = {
          cx,
          cy: getTerrainHeight(cx, cz) + 8,
          cz,
          radius: CHUNK_SIZE * 0.72 + 16,
          group,
          items: [],
          minY: Infinity,
          maxY: -Infinity,
        };
        chunkMap.set(key, ch);
      }
      return ch;
    };

    const addInstancedLayer = (geo, mat, items, yOffsetFn, colorFn, castShadow = false, tier = 'crown') => {
      if (items.length === 0) return;
      const buckets = new Map();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const ch = getOrCreateChunk(it.x, it.z);
        let list = buckets.get(ch);
        if (!list) {
          list = [];
          buckets.set(ch, list);
        }
        list.push(it);
      }

      for (const [ch, list] of buckets.entries()) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;

        list.forEach((it, i) => {
          const gy = getTerrainHeight(it.x, it.z);
          const py = gy + yOffsetFn(it.s);
          if (py < ch.minY) ch.minY = py;
          if (py + 16 > ch.maxY) ch.maxY = py + 16;
          dummy.position.set(it.x, py, it.z);
          dummy.rotation.set(0, it.yaw ?? (rand() * Math.PI * 2), 0);
          dummy.scale.set(it.s, it.s, it.s);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          if (colorFn) {
            mesh.setColorAt(i, colorFn(tmpCol, rand));
          }
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        ch.group.add(mesh);
        ch.items.push({ mesh, tier, castShadowBase: castShadow });
        this.layers.push({ mesh, maxCount: list.length, tier, castShadowBase: castShadow });
      }
    };

    // Assign stable per-tree yaw & variant so trunk branches align 100% with canopy sub-crowns!
    coniferSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; if (it.v === undefined) it.v = Math.floor(rand() * 3); });
    broadleafSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; if (it.v === undefined) it.v = Math.floor(rand() * 3); });
    sakuraSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; if (it.v === undefined) it.v = Math.floor(rand() * 4); });
    bushSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; if (it.v === undefined) it.v = Math.floor(rand() * 2); });

    const bucketByVariant = (list, count) => {
      const buckets = Array.from({ length: count }, () => []);
      for (const it of list) buckets[it.v % count].push(it);
      return buckets;
    };

    const coniferBuckets = bucketByVariant(coniferSpots, 3);
    for (let v = 0; v < 3; v++) {
      const { trunkGeo, crownGeo } = buildConiferVariant(v);
      addInstancedLayer(trunkGeo, barkMat, coniferBuckets[v], () => 0, null, true, 'trunk');
      addInstancedLayer(
        crownGeo,
        coniferMat,
        coniferBuckets[v],
        () => 0,
        (c, r) => c.setHSL(0.31 + r() * 0.05, 0.44 + r() * 0.08, 0.19 + r() * 0.13),
        true,
        'crown'
      );
    }

    const broadleafBuckets = bucketByVariant(broadleafSpots, 3);
    for (let v = 0; v < 3; v++) {
      const { trunkGeo, crownGeo } = buildBroadleafVariant(v);
      addInstancedLayer(trunkGeo, barkMat, broadleafBuckets[v], () => 0, null, true, 'trunk');
      addInstancedLayer(
        crownGeo,
        broadleafMat,
        broadleafBuckets[v],
        () => 0,
        (c, r) => c.setHSL(0.24 + r() * 0.07, 0.50 + r() * 0.08, 0.34 + r() * 0.15),
        true,
        'crown'
      );
    }

    const sakuraBuckets = bucketByVariant(sakuraSpots, 4);
    for (let v = 0; v < 4; v++) {
      const { trunkGeo, crownGeo } = buildSakuraVariant(v);
      addInstancedLayer(trunkGeo, sakuraBarkMat, sakuraBuckets[v], () => 0, null, true, 'trunk');
      // Soft pastel blush-pink & cream cherry blossom hues matching Image 7 reference!
      addInstancedLayer(
        crownGeo,
        sakuraMat,
        sakuraBuckets[v],
        () => 0,
        (c, r) => c.setHSL(0.945 + r() * 0.025, 0.30 + r() * 0.12, 0.80 + r() * 0.12),
        true,
        'crown'
      );
    }

    const bushBuckets = bucketByVariant(bushSpots, 2);
    for (let v = 0; v < 2; v++) {
      addInstancedLayer(
        buildBushVariant(v),
        broadleafMat,
        bushBuckets[v],
        () => 0,
        (c, r) => c.setHSL(0.24 + r() * 0.06, 0.42, 0.27 + r() * 0.11),
        false,
        'detail'
      );
    }

    addInstancedLayer(
      buildGrassTuftGeo(),
      grassMat,
      grassSpots,
      () => 0,
      (c, r) => c.setHSL(0.18 + r() * 0.09, 0.42, 0.36 + r() * 0.16),
      false,
      'detail'
    );

    addInstancedLayer(
      buildGrassTuftGeo(),
      pampasMat,
      pampasSpots,
      () => 0,
      (c, r) => c.setHSL(0.08 + r() * 0.05, 0.56, 0.60 + r() * 0.16),
      false,
      'detail'
    );

    addInstancedLayer(
      new THREE.DodecahedronGeometry(1.1, 0),
      rockMat,
      rockSpots,
      (s) => 0.4 * s,
      (c, r) => c.setScalar(0.75 + r() * 0.35),
      true,
      'rock'
    );

    // Finalize exact chunk bounding vertical centers for tight frustum culling
    this.chunks = [...chunkMap.values()];
    for (const ch of this.chunks) {
      if (ch.minY < ch.maxY) {
        ch.cy = (ch.minY + ch.maxY) * 0.5;
        ch.radius = Math.max(ch.radius, Math.hypot(CHUNK_SIZE * 0.72, (ch.maxY - ch.minY) * 0.5));
      }
    }

    // --- Vale-Inspired Baked World-Space Canopy AO Field (512×512) ---
    // Grounds every single tree, cherry-blossom avenue & mountain forest with zero draw calls!
    {
      const aoSize = 512;
      const aoCanvas = document.createElement('canvas');
      aoCanvas.width = aoSize;
      aoCanvas.height = aoSize;
      const ctx = aoCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, aoSize, aoSize);

      const stampAO = (list, radiusM, darkness) => {
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const u = (t.x + 2400) / 4800;
          const v = (t.z + 2400) / 4800;
          if (u < 0 || u > 1 || v < 0 || v > 1) continue;
          const px = u * aoSize;
          const py = v * aoSize;
          const r = Math.max(2.0, ((radiusM * (t.s || 1)) / 4800) * aoSize);
          const g = ctx.createRadialGradient(px, py, 0, px, py, r);
          g.addColorStop(0, `rgba(0,0,0,${darkness})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
        }
      };

      stampAO(sakuraSpots, 11.5, 0.28);
      stampAO(broadleafSpots, 13.0, 0.32);
      stampAO(coniferSpots, 11.0, 0.34);

      const aoTex = new THREE.CanvasTexture(aoCanvas);
      aoTex.colorSpace = THREE.NoColorSpace;
      aoTex.flipY = false; // Matches world XZ uv=(xz+2400)/4800 directly!
      aoTex.minFilter = THREE.LinearFilter;
      aoTex.magFilter = THREE.LinearFilter;
      this.canopyAOTexture = aoTex;
    }

    // --- Real Solid Rapier Colliders for Sakura Trees, Roadside Trees & Boulders ---
    if (RAPIER && world && staticBody) {
      const addTrunkCollider = (x, z, radius, height = 4.5) => {
        const gy = getTerrainHeight(x, z);
        const col = RAPIER.ColliderDesc.cylinder(height * 0.5, radius)
          .setTranslation(x, gy + height * 0.5, z)
          .setFriction(0.35)
          .setRestitution(0.18);
        world.createCollider(col, staticBody);
      };

      for (const s of sakuraSpots) {
        addTrunkCollider(s.x, s.z, 0.38 * s.s, 4.2);
      }
      // Collide roadside broadleaf & conifer trees independently (keep physics light & balanced!)
      for (const list of [broadleafSpots, coniferSpots]) {
        let colCount = 0;
        for (const t of list) {
          if (colCount >= 420) break;
          const { dist } = getNearestRoadInfo(t.x, t.z);
          if (dist < 28) {
            addTrunkCollider(t.x, t.z, 0.42 * t.s, 5.0);
            colCount++;
          }
        }
      }
      // Boulders near roads
      for (const rk of rockSpots) {
        const { dist } = getNearestRoadInfo(rk.x, rk.z);
        if (dist < 42) {
          const gy = getTerrainHeight(rk.x, rk.z);
          world.createCollider(
            RAPIER.ColliderDesc.ball(0.95 * rk.s)
              .setTranslation(rk.x, gy + 0.4 * rk.s, rk.z)
              .setFriction(0.4)
              .setRestitution(0.15),
            staticBody
          );
        }
      }
    }

    // --- Rich Fluttering Sakura Petal Shader Particle System (900 tumbling petals!) ---
    this.petalCount = 900;
    this._petalPos = new Float32Array(this.petalCount * 3);
    this._petalRot = new Float32Array(this.petalCount);
    this._petalSpin = new Float32Array(this.petalCount);
    this._petalSize = new Float32Array(this.petalCount);
    this._petalPhase = new Float32Array(this.petalCount);
    this._petalFall = new Float32Array(this.petalCount);

    for (let i = 0; i < this.petalCount; i++) {
      const src = sakuraSpots[i % sakuraSpots.length] || { x: 0, z: 460, s: 1 };
      const gy = getTerrainHeight(src.x, src.z);
      const spread = 8.5 * src.s;
      const i3 = i * 3;
      this._petalPos[i3] = src.x + (rand() - 0.5) * spread * 2;
      this._petalPos[i3 + 1] = gy + 0.6 + rand() * 11.5 * src.s;
      this._petalPos[i3 + 2] = src.z + (rand() - 0.5) * spread * 2;
      this._petalRot[i] = rand() * Math.PI * 2;
      this._petalSpin[i] = (rand() > 0.5 ? 1 : -1) * (1.4 + rand() * 2.4);
      this._petalSize[i] = 0.28 + rand() * 0.28;
      this._petalPhase[i] = rand() * Math.PI * 2;
      this._petalFall[i] = 0.75 + rand() * 0.95;
    }

    this.petalGeo = new THREE.BufferGeometry();
    this.petalGeo.setAttribute('position', new THREE.BufferAttribute(this._petalPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.petalGeo.setAttribute('aRot', new THREE.BufferAttribute(this._petalRot, 1).setUsage(THREE.DynamicDrawUsage));
    this.petalGeo.setAttribute('aSize', new THREE.BufferAttribute(this._petalSize, 1));

    this.petalMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: createSakuraPetalTexture() },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float aRot;
        attribute float aSize;
        uniform float uPixelRatio;
        varying float vRot;
        void main() {
          vRot = aRot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mv.z);
          gl_PointSize = clamp(aSize * 420.0 * uPixelRatio / dist, 2.0, 28.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vRot;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float cs = cos(vRot);
          float sn = sin(vRot);
          vec2 rUv = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) + 0.5;
          vec4 tex = texture2D(uMap, rUv);
          if (tex.a < 0.15) discard;
          gl_FragColor = vec4(tex.rgb, tex.a * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.petalPoints = new THREE.Points(this.petalGeo, this.petalMat);
    this.petalPoints.frustumCulled = false;
    scene.add(this.petalPoints);

    // Dense player-centered 3D curved grass strand field (7,056 swaying clumps, 1 draw call!)
    this.grassField = new GrassFieldSystem(scene);
    this.season = 'SPRING';
  }

  setSeason(seasonId) {
    this.season = seasonId || 'SPRING';
    const [coniferMat, broadleafMat, sakuraMat, grassMat] = this.materials;
    if (seasonId === 'AUTUMN') {
      broadleafMat?.color.setHex(0xe89b3c);
      sakuraMat?.color.setHex(0xd97442);
      coniferMat?.color.setHex(0x889c78);
      grassMat?.color.setHex(0xdca85b);
    } else if (seasonId === 'SUMMER') {
      broadleafMat?.color.setHex(0x7fb062);
      sakuraMat?.color.setHex(0x73a858);
      coniferMat?.color.setHex(0x78986c);
      grassMat?.color.setHex(0x96c06e);
    } else if (seasonId === 'WINTER') {
      broadleafMat?.color.setHex(0xcbd5e1);
      sakuraMat?.color.setHex(0xe2e8f0);
      coniferMat?.color.setHex(0xb8c8d4);
      grassMat?.color.setHex(0xd1dae2);
    } else {
      // SPRING
      broadleafMat?.color.setHex(0xffffff);
      sakuraMat?.color.setHex(0xffffff);
      coniferMat?.color.setHex(0xffffff);
      grassMat?.color.setHex(0xffffff);
    }
    this.grassField?.setSeason(seasonId);
    if (this.petalPoints) {
      this.petalPoints.visible = seasonId !== 'SUMMER' && this._quality !== 'LOW';
    }
  }

  setQuality(profile) {
    this._quality = profile;
    const scale = profile === 'LOW' ? 0.35 : profile === 'MEDIUM' ? 0.68 : 1.0;
    const allowCrownShadow = profile === 'HIGH';
    for (const layer of this.layers) {
      // Only trim non-colliding detail layers (grass/pampas/bushes) so players NEVER hit invisible tree trunks!
      if (layer.tier === 'detail') {
        layer.mesh.count = Math.max(1, Math.floor(layer.maxCount * scale));
      } else if ((layer.tier === 'crown' || layer.tier === 'rock') && layer.castShadowBase) {
        layer.mesh.castShadow = allowCrownShadow;
      }
    }
    this.petalPoints.visible = profile !== 'LOW';
    this.grassField?.setQuality(profile);
  }

  update(dt, sunDirection, playerPos = null) {
    this.time += dt;
    this.grassField?.update(dt, playerPos, sunDirection);
    for (const mat of this.materials) {
      const u = mat.userData.foliageUniforms;
      if (!u) continue;
      u.uWindTime.value = this.time;
      if (sunDirection) u.uSunDir.value.copy(sunDirection);
    }

    if (this.petalPoints.visible && this.sakuraSpots.length > 0) {
      const pos = this._petalPos;
      const rot = this._petalRot;
      const gustX = 1.45 + Math.sin(this.time * 0.45) * 0.85;
      const gustZ = 0.55 + Math.cos(this.time * 0.38) * 0.45;

      for (let i = 0; i < this.petalCount; i++) {
        const i3 = i * 3;
        const ph = this._petalPhase[i];
        pos[i3] += (gustX + Math.sin(this.time * 1.9 + ph) * 1.1) * dt;
        pos[i3 + 1] -= this._petalFall[i] * dt;
        pos[i3 + 2] += (gustZ + Math.cos(this.time * 1.6 + ph * 1.3) * 0.8) * dt;
        rot[i] += this._petalSpin[i] * dt;

        // Recycle drifted petal softly back into its host Sakura canopy!
        if (pos[i3 + 1] < 1.2) {
          const src = this.sakuraSpots[i % this.sakuraSpots.length];
          const gy = getTerrainHeight(src.x, src.z);
          pos[i3] = src.x + (Math.sin(ph + i) * 7.5 * src.s);
          pos[i3 + 1] = gy + 7.5 + (i % 5) * 1.1;
          pos[i3 + 2] = src.z + (Math.cos(ph * 1.3 + i) * 7.5 * src.s);
        }
      }
      this.petalGeo.attributes.position.needsUpdate = true;
      this.petalGeo.attributes.aRot.needsUpdate = true;
    }
  }
}
