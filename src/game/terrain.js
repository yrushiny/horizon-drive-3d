import * as THREE from 'three';
import { ROAD_PATHS, SEA_LEVEL, WORLD_BOUNDS } from './worldData.js';
import { applyWorldMacroVariation, createGroundPBRMaps } from './pbrTextures.js';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// Fast 2D value noise for deterministic mountain ridges & terrain displacement
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x, z) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    const n = noise2(x * freq, z * freq);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

// --- Precomputed O(1) Road Corridor Lookup Grid ---
const GRID_W = 240;
const GRID_H = 220;
const GRID_MIN_X = WORLD_BOUNDS.minX;
const GRID_SPAN_X = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
const GRID_MIN_Z = WORLD_BOUNDS.minZ;
const GRID_SPAN_Z = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;

const roadDistGrid = new Float32Array(GRID_W * GRID_H);
const roadHalfWidthGrid = new Float32Array(GRID_W * GRID_H);
const roadGradeYGrid = new Float32Array(GRID_W * GRID_H);
let gridsBuilt = false;

function computeNaturalElevation(x, z) {
  // 1. Peninsula / Coastline shape matching images.jpg:
  // East bay & South harbor ocean cutout
  const eastCoastLine = 465 + Math.sin(z * 0.008) * 85 + Math.cos(z * 0.022) * 38;
  const eastBayMask = smoothstep(eastCoastLine - 55, eastCoastLine + 65, x);

  const southCoastLine = 655 + Math.sin(x * 0.01) * 45;
  const southSeaMask = smoothstep(southCoastLine - 45, southCoastLine + 55, z);

  // Harbor Pier landmass protruding into the southern bay
  const onPier = (1 - smoothstep(115, 148, Math.abs(x - 50))) * (1 - smoothstep(745, 780, z)) * smoothstep(630, 660, z);

  // Southeast Island around (555, 225)
  const islandDist = Math.hypot((x - 555) / 115, (z - 220) / 125);
  const islandMask = 1 - smoothstep(0.75, 1.15, islandDist);

  // Central Valley Lake around (175, -110)
  const lakeDist = Math.hypot((x - 175) / 88, (z + 110) / 72);
  const lakeMask = 1 - smoothstep(0.65, 1.05, lakeDist);

  // City flat coastal terrace (z: +240..+645, |x| < 250)
  const cityMask = (1 - smoothstep(235, 310, Math.abs(x))) * smoothstep(200, 260, z) * (1 - smoothstep(625, 675, z));

  // Alpine northern mountains (z < -470) & western forested ridges (x < -530)
  const northMtnMask = smoothstep(-450, -820, z);
  const westRidgeMask = smoothstep(-510, -760, -x) * (1 - smoothstep(280, 560, z));

  const mtnRidge = ridgedFbm(x * 0.0032 + 4.1, z * 0.0032 + 2.7);
  const valleyRoll = (noise2(x * 0.0045 + 10, z * 0.0045 + 10) - 0.35) * 14;

  let h = 2.4 + Math.max(-0.5, valleyRoll) * (1 - cityMask);
  h += northMtnMask * (18 + mtnRidge * 112);
  h += westRidgeMask * (12 + mtnRidge * 52);

  // Flatten city cleanly at +1.8m
  h = THREE.MathUtils.lerp(h, 1.8, cityMask);

  // Apply water basins (ocean + bay + valley lake), keeping pier & island raised
  const oceanFactor = Math.max(eastBayMask * (1 - islandMask), southSeaMask * (1 - onPier));
  h = THREE.MathUtils.lerp(h, -6.5, oceanFactor);
  h = THREE.MathUtils.lerp(h, 1.8, onPier * 0.9);
  h = THREE.MathUtils.lerp(h, 2.2 + mtnRidge * 10, islandMask);
  h = THREE.MathUtils.lerp(h, -4.8, lakeMask);

  return h;
}

function buildRoadLookupGrids() {
  if (gridsBuilt) return;
  gridsBuilt = true;

  for (let gz = 0; gz < GRID_H; gz++) {
    const wz = GRID_MIN_Z + (gz / (GRID_H - 1)) * GRID_SPAN_Z;
    for (let gx = 0; gx < GRID_W; gx++) {
      const wx = GRID_MIN_X + (gx / (GRID_W - 1)) * GRID_SPAN_X;
      let minDist = Infinity;
      let hw = 9;
      let targetRoadY = 1.8;

      for (const road of ROAD_PATHS) {
        const pts = road.points;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const vx = b.x - a.x;
          const vz = b.z - a.z;
          const lenSq = vx * vx + vz * vz;
          const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((wx - a.x) * vx + (wz - a.z) * vz) / lenSq)) : 0;
          const px = a.x + vx * t;
          const pz = a.z + vz * t;
          const d = Math.hypot(wx - px, wz - pz);
          if (d < minDist) {
            minDist = d;
            hw = road.width * 0.5;
            // Compute gentle drivable road elevation (never underwater, carved cleanly into mountains)
            if (road.id === 'se_island_bridge' || road.id === 'harbor_pier_road') {
              targetRoadY = 2.4;
            } else if (pz > 230) {
              targetRoadY = 1.8;
            } else if (pz < -560) {
              // Mountain touge climbs smoothly up to ~52m at Summit (40, -990)
              const climb = smoothstep(-560, -990, pz) * 44.0;
              const hillUndul = Math.sin(px * 0.008) * 3.0;
              targetRoadY = 8.5 + climb + hillUndul;
            } else {
              // Central/Coastal/West highways roll smoothly across valleys
              const ramp = smoothstep(230, -560, pz) * 6.5;
              const wave = Math.sin(pz * 0.014) * 3.8 + Math.cos(px * 0.012) * 2.2;
              targetRoadY = Math.max(2.0, 2.2 + ramp + wave);
            }
          }
        }
      }

      const idx = gz * GRID_W + gx;
      roadDistGrid[idx] = minDist;
      roadHalfWidthGrid[idx] = hw;
      roadGradeYGrid[idx] = targetRoadY;
    }
  }
}

function sampleRoadGrid(x, z) {
  buildRoadLookupGrids();
  const u = clamp01((x - GRID_MIN_X) / GRID_SPAN_X) * (GRID_W - 1);
  const v = clamp01((z - GRID_MIN_Z) / GRID_SPAN_Z) * (GRID_H - 1);
  const ix = Math.min(GRID_W - 2, Math.floor(u));
  const iz = Math.min(GRID_H - 2, Math.floor(v));
  const fx = u - ix;
  const fz = v - iz;

  const i00 = iz * GRID_W + ix;
  const i10 = i00 + 1;
  const i01 = i00 + GRID_W;
  const i11 = i01 + 1;

  const bilerp = (arr) =>
    arr[i00] * (1 - fx) * (1 - fz) +
    arr[i10] * fx * (1 - fz) +
    arr[i01] * (1 - fx) * fz +
    arr[i11] * fx * fz;

  return {
    dist: bilerp(roadDistGrid),
    halfW: bilerp(roadHalfWidthGrid),
    roadY: bilerp(roadGradeYGrid),
  };
}

/**
 * Exact O(1) terrain elevation query used by chunked terrain, Rapier physics,
 * curved roads, vegetation, buildings, and traffic AI.
 */
export function getTerrainHeight(x, z) {
  const natY = computeNaturalElevation(x, z);
  const { dist, halfW, roadY } = sampleRoadGrid(x, z);

  // Smooth road grading shoulder transition (cleanly recessed 0.08m under tarmac so grass never pokes through crests)
  const flatten = 1 - smoothstep(halfW + 4.5, halfW + 22.0, dist);
  let y = THREE.MathUtils.lerp(natY, roadY - 0.08, flatten);

  // Selective micro-displacement outside paved roads (rocky ridges, sandy ripples, uneven turf)
  if (flatten < 0.85 && y > SEA_LEVEL + 0.5) {
    const dispAmp = y > 35 ? 1.8 : 0.45;
    const micro = (noise2(x * 0.09, z * 0.09) - 0.5) * dispAmp;
    y += micro * (1 - flatten);
  }

  return y;
}

/**
 * Returns biome tag for procedural vegetation & surface coloring.
 */
export function getBiomeAt(x, z, y = getTerrainHeight(x, z)) {
  if (y < SEA_LEVEL + 0.2) return 'ocean';
  if (y < SEA_LEVEL + 2.6 && (x > 330 || z > 620)) return 'beach';
  if (y > 68) return 'snow';
  if (y > 38) return 'alpine_rock';
  if (z > 240 && Math.abs(x) < 250) return 'city';
  if (z < -470 || x < -500) return 'forest';
  return 'valley';
}

function getTerrainSlopeApprox(x, z) {
  const hL = getTerrainHeight(x - 3, z);
  const hR = getTerrainHeight(x + 3, z);
  const hU = getTerrainHeight(x, z - 3);
  const hD = getTerrainHeight(x, z + 3);
  return Math.hypot(hR - hL, hD - hU) / 6;
}

/**
 * Chunked LOD Terrain + Rapier physics collider system.
 * Splits the world into 12x11 chunks so high-detail displacement renders
 * near the player while distant mountain chunks use lighter LOD geometry.
 */
export class ChunkedTerrainManager {
  constructor(scene, RAPIER, world, staticBody, maxAnisotropy) {
    this.scene = scene;
    this.chunks = [];

    buildRoadLookupGrids();

    const grassMaps = createGroundPBRMaps('grass', 8, 8, maxAnisotropy);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: grassMaps.map,
      normalMap: grassMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: grassMaps.roughnessMap,
      aoMap: grassMaps.aoMap,
      aoMapIntensity: 0.65,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    });
    applyWorldMacroVariation(this.terrainMat, 0.018, 0.14);

    const cols = 12;
    const rows = 11;
    const chunkW = GRID_SPAN_X / cols;
    const chunkD = GRID_SPAN_Z / rows;

    const cBeach = new THREE.Color(0xdec58a);
    const cValley = new THREE.Color(0x88a35a);
    const cForest = new THREE.Color(0x4b683b);
    const cRock = new THREE.Color(0x6e737b);
    const cSnow = new THREE.Color(0xf1f5f9);
    const cCity = new THREE.Color(0x7c8e63);
    const tmpCol = new THREE.Color();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const minX = GRID_MIN_X + c * chunkW;
        const minZ = GRID_MIN_Z + r * chunkD;
        const cx = minX + chunkW * 0.5;
        const cz = minZ + chunkD * 0.5;

        const buildChunkGeo = (segs) => {
          const geo = new THREE.PlaneGeometry(chunkW, chunkD, segs, segs).rotateX(-Math.PI / 2);
          const pos = geo.attributes.position;
          const colors = new Float32Array(pos.count * 3);

          for (let i = 0; i < pos.count; i++) {
            const wx = cx + pos.getX(i);
            const wz = cz + pos.getZ(i);
            const wy = getTerrainHeight(wx, wz);
            pos.setY(i, wy);

            const slope = getTerrainSlopeApprox(wx, wz);
            const biome = getBiomeAt(wx, wz, wy);

            if (biome === 'ocean' || biome === 'beach') {
              tmpCol.copy(cBeach);
            } else if (biome === 'snow') {
              tmpCol.copy(slope > 0.72 ? cRock : cSnow);
            } else if (biome === 'alpine_rock' || slope > 0.58) {
              tmpCol.copy(cRock).lerp(cForest, clamp01(1 - (slope - 0.45) * 1.8));
            } else if (biome === 'forest') {
              tmpCol.copy(cForest);
            } else if (biome === 'city') {
              tmpCol.copy(cCity);
            } else {
              tmpCol.copy(cValley);
            }

            colors[i * 3] = tmpCol.r;
            colors[i * 3 + 1] = tmpCol.g;
            colors[i * 3 + 2] = tmpCol.b;
          }

          geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
          geo.computeVertexNormals();
          return geo;
        };

        // High-detail geometry for close chunks + physics trimesh
        const highGeo = buildChunkGeo(22);
        const lowGeo = buildChunkGeo(9);

        const highMesh = new THREE.Mesh(highGeo, this.terrainMat);
        highMesh.position.set(cx, 0, cz);
        highMesh.receiveShadow = true;

        const lowMesh = new THREE.Mesh(lowGeo, this.terrainMat);
        lowMesh.position.set(cx, 0, cz);
        lowMesh.receiveShadow = true;
        lowMesh.visible = false;

        scene.add(highMesh);
        scene.add(lowMesh);

        // Physics trimesh built from chunk vertices in world space
        const physPos = highGeo.attributes.position.array;
        const worldVerts = new Float32Array(physPos.length);
        for (let i = 0; i < physPos.length; i += 3) {
          worldVerts[i] = physPos[i] + cx;
          worldVerts[i + 1] = physPos[i + 1];
          worldVerts[i + 2] = physPos[i + 2] + cz;
        }
        const indices = new Uint32Array(highGeo.index.array);
        const trimeshDesc = RAPIER.ColliderDesc.trimesh(worldVerts, indices)
          .setFriction(0.95)
          .setRestitution(0.05);
        world.createCollider(trimeshDesc, staticBody);

        this.chunks.push({ cx, cz, highMesh, lowMesh });
      }
    }
  }

  updateLOD(playerPos, qualityProfile = 'HIGH') {
    const highDistSq = qualityProfile === 'LOW' ? 280 * 280 : qualityProfile === 'MEDIUM' ? 420 * 420 : 620 * 620;
    const maxDistSq = qualityProfile === 'LOW' ? 950 * 950 : 1650 * 1650;

    for (const ch of this.chunks) {
      const dx = ch.cx - playerPos.x;
      const dz = ch.cz - playerPos.z;
      const dSq = dx * dx + dz * dz;

      if (dSq > maxDistSq) {
        ch.highMesh.visible = false;
        ch.lowMesh.visible = false;
      } else if (dSq <= highDistSq) {
        ch.highMesh.visible = true;
        ch.lowMesh.visible = false;
      } else {
        ch.highMesh.visible = false;
        ch.lowMesh.visible = true;
      }
    }
  }
}
