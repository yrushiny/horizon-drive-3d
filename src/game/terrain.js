import * as THREE from 'three';
import { SEA_LEVEL, TERRAIN_MAX_BLEND_OUT, WORLD_BOUNDS, searchRoadSurface } from './worldData.js';
import { applyWorldMacroVariation, createGroundPBRMaps } from './pbrTextures.js';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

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

const GRID_MIN_X = WORLD_BOUNDS.minX;
const GRID_SPAN_X = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
const GRID_MIN_Z = WORLD_BOUNDS.minZ;
const GRID_SPAN_Z = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;

function computeNaturalElevation(x, z) {
  // Peninsula coastline matching images.jpg
  const eastCoastLine = 940 + Math.sin(z * 0.0042) * 140 + Math.cos(z * 0.011) * 65;
  const eastBayMask = smoothstep(eastCoastLine - 80, eastCoastLine + 110, x);

  const southCoastLine = 940 + Math.sin(x * 0.005) * 95;
  const southSeaMask = smoothstep(southCoastLine - 70, southCoastLine + 100, z);

  const onPier =
    (1 - smoothstep(140, 210, Math.abs(x - 160))) *
    (1 - smoothstep(900, 960, z)) *
    smoothstep(630, 690, z);

  const islandDist = Math.hypot((x - 1580) / 310, (z - 420) / 290);
  const islandMask = 1 - smoothstep(0.76, 1.15, islandDist);

  const lakeDist = Math.hypot((x - 380) / 145, (z + 260) / 115);
  const lakeMask = 1 - smoothstep(0.65, 1.05, lakeDist);

  const cityMask =
    (1 - smoothstep(320, 420, Math.abs(x))) *
    smoothstep(180, 250, z) *
    (1 - smoothstep(660, 740, z));

  const circuitMask =
    smoothstep(-760, -680, x) *
    (1 - smoothstep(-300, -250, x)) *
    smoothstep(245, 295, z) *
    (1 - smoothstep(595, 645, z));

  // Giant Northern Alpine Mountain Range + Iconic Snow-Capped Mt. Horizon Peak (Fuji-inspired!)
  const northMtnMask = smoothstep(-980, -1820, z);
  const westRidgeMask = smoothstep(-1420, -1980, x) * (1 - smoothstep(450, 820, z));

  const mtnRidge = ridgedFbm(x * 0.0018 + 4.1, z * 0.0018 + 2.7);
  const valleyRoll = (noise2(x * 0.0024 + 10, z * 0.0024 + 10) - 0.35) * 18;

  // Majestic symmetrical snow-capped volcanic peak visible straight north from Sakura Avenue!
  const fujiDist = Math.hypot((x - 120) / 480, (z + 2150) / 460);
  const fujiCone = Math.max(0, 1 - fujiDist);
  const fujiPeak = Math.pow(fujiCone, 1.6) * 215;

  let h = 2.6 + Math.max(-0.5, valleyRoll) * (1 - Math.max(cityMask, circuitMask));
  h += northMtnMask * (24 + mtnRidge * 128) + fujiPeak;
  h += westRidgeMask * (18 + mtnRidge * 72) * (1 - circuitMask);

  // Flatten city & Horizon Circuit cleanly at +1.8m
  h = THREE.MathUtils.lerp(h, 1.8, Math.max(cityMask, circuitMask));

  // Water basins
  const oceanFactor = Math.max(eastBayMask * (1 - islandMask), southSeaMask * (1 - onPier));
  h = THREE.MathUtils.lerp(h, -7.5, oceanFactor);
  h = THREE.MathUtils.lerp(h, 1.8, onPier * 0.92);
  h = THREE.MathUtils.lerp(h, 2.4 + mtnRidge * 18, islandMask);
  h = THREE.MathUtils.lerp(h, -5.0, lakeMask);

  return h;
}

/**
 * Exact O(1) terrain elevation query using Vale-style exact road segment lookup!
 * On steep mountain/touge roads, carves a wide flat recessed bench (`halfW + 17m`,
 * recessed `-0.55m` below asphalt) so NO coarse terrain triangle edge can ever
 * slice diagonally up onto the road surface!
 */
export function getTerrainHeight(x, z) {
  const natY = computeNaturalElevation(x, z);
  const s = searchRoadSurface(x, z);
  const isMountainRoad =
    s.road &&
    (s.road.design === 'touge' ||
      s.road.id === 'dirt_alpine_ridge' ||
      s.road.id === 'dirt_valley_timber' ||
      s.roadY > 8.5 ||
      z < -950);

  const flatMargin = isMountainRoad ? 17.5 : 4.5;
  const blendOut = isMountainRoad ? Math.min(70.0, TERRAIN_MAX_BLEND_OUT) : 42.0;
  const recess = isMountainRoad ? 0.55 : 0.16;

  if (s.dist > s.halfW + blendOut) {
    if (natY > SEA_LEVEL + 0.6) {
      const dispAmp = natY > 45 ? 1.8 : 0.42;
      return natY + (noise2(x * 0.055, z * 0.055) - 0.5) * dispAmp;
    }
    return natY;
  }

  // Directly under carriageway + wide cut-bench: 100% flat recessed shelf below asphalt!
  if (s.dist <= s.halfW + flatMargin) {
    return s.roadY - recess;
  }

  // Smooth natural embankment/cut slope out into surrounding ridge or valley
  const t = smoothstep(s.halfW + flatMargin, s.halfW + blendOut, s.dist);
  const ditch = isMountainRoad
    ? 0
    : -0.22 * smoothstep(s.halfW + flatMargin, s.halfW + flatMargin + 4.5, s.dist) * (1 - smoothstep(s.halfW + flatMargin + 4.5, s.halfW + flatMargin + 15, s.dist));
  return THREE.MathUtils.lerp(s.roadY - recess, natY, t) + ditch;
}

export function getBiomeAt(x, z, y = getTerrainHeight(x, z)) {
  if (y < SEA_LEVEL + 0.2) return 'ocean';
  if (y < SEA_LEVEL + 3.0 && (x > 760 || z > 840)) return 'beach';
  if (y > 98) return 'snow';
  if (y > 52) return 'alpine_rock';
  if (z > 220 && Math.abs(x) < 340) return 'city';
  if (x < -270 && x > -710 && z > 260 && z < 630) return 'city';
  if (z < -960 || x < -1280) return 'forest';
  return 'valley';
}

function getTerrainSlopeApprox(x, z) {
  const hL = getTerrainHeight(x - 4, z);
  const hR = getTerrainHeight(x + 4, z);
  const hU = getTerrainHeight(x, z - 4);
  const hD = getTerrainHeight(x, z + 4);
  return Math.hypot(hR - hL, hD - hU) / 8;
}

/**
 * 16 × 16 Chunked LOD Terrain + Rapier physics collider system across 23.04 km².
 * Uses Vale-inspired forest floor, olive-gold meadow, granite cliff, and Mt. Horizon snow coloring!
 */
export class ChunkedTerrainManager {
  constructor(scene, RAPIER, world, staticBody, maxAnisotropy) {
    this.scene = scene;
    this.chunks = [];

    const grassMaps = createGroundPBRMaps('grass', 10, 10, maxAnisotropy);
    this.canopyUniform = { value: null };
    this.hasCanopyUniform = { value: 0.0 };
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: grassMaps.map,
      normalMap: grassMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: grassMaps.roughnessMap,
      aoMap: grassMaps.aoMap,
      aoMapIntensity: 0.62,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });
    // Combined world-space macro breakup + Vale-inspired baked Canopy AO field!
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCanopyAO = this.canopyUniform;
      shader.uniforms.uHasCanopyAO = this.hasCanopyUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vTerWPos;`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvTerWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vTerWPos;\nuniform sampler2D uCanopyAO;\nuniform float uHasCanopyAO;`)
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float m1 = sin(vTerWPos.x * 0.011) * cos(vTerWPos.z * 0.01287);
           float m2 = sin((vTerWPos.x + vTerWPos.z) * 0.00473);
           diffuseColor.rgb *= (1.0 + (m1 * 0.6 + m2 * 0.4) * 0.16);
           if (uHasCanopyAO > 0.5) {
             vec2 aoUv = (vTerWPos.xz + 2400.0) / 4800.0;
             float cAo = texture2D(uCanopyAO, aoUv).r;
             diffuseColor.rgb *= mix(0.46, 1.0, cAo);
           }`
        )
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + m1 * 0.08, 0.12, 0.99);`);
    };
    this.terrainMat.customProgramCacheKey = () => 'terrain_macro_canopy_ao_v1';

    const cols = 16;
    const rows = 16;
    const chunkW = GRID_SPAN_X / cols;
    const chunkD = GRID_SPAN_Z / rows;

    const cBeach = new THREE.Color(0xcab384);
    const cValley = new THREE.Color(0x526734);
    const cForest = new THREE.Color(0x223421);
    const cRock = new THREE.Color(0x525b66);
    const cSnow = new THREE.Color(0xedf2f8);
    const cCity = new THREE.Color(0x4b5540);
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
            } else if (biome === 'alpine_rock' || slope > 0.56) {
              tmpCol.copy(cRock).lerp(cForest, clamp01(1 - (slope - 0.42) * 1.8));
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

        // Higher mesh density on mountain chunks (28×28 ≈ 10.7m cells) for ultra-clean cut benches; 20×20 elsewhere
        const isMountainChunk = minZ < -900;
        const highGeo = buildChunkGeo(isMountainChunk ? 28 : 20);
        const lowGeo = buildChunkGeo(7);

        const highMesh = new THREE.Mesh(highGeo, this.terrainMat);
        highMesh.position.set(cx, 0, cz);
        highMesh.receiveShadow = true;

        const lowMesh = new THREE.Mesh(lowGeo, this.terrainMat);
        lowMesh.position.set(cx, 0, cz);
        lowMesh.receiveShadow = true;
        lowMesh.visible = false;

        scene.add(highMesh);
        scene.add(lowMesh);

        const physPos = highGeo.attributes.position.array;
        const worldVerts = new Float32Array(physPos.length);
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < physPos.length; i += 3) {
          const vy = physPos[i + 1];
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
          worldVerts[i] = physPos[i] + cx;
          worldVerts[i + 1] = vy;
          worldVerts[i + 2] = physPos[i + 2] + cz;
        }
        const indices = new Uint32Array(highGeo.index.array);
        const trimeshDesc = RAPIER.ColliderDesc.trimesh(worldVerts, indices)
          .setFriction(0.95)
          .setRestitution(0.05);
        world.createCollider(trimeshDesc, staticBody);

        const cy = (minY + maxY) * 0.5;
        const radius = Math.hypot(chunkW * 0.52, (maxY - minY) * 0.5 + 8, chunkD * 0.52);
        this.chunks.push({ cx, cy, cz, radius, highMesh, lowMesh, state: 'low' });
      }
    }
  }

  setCanopyAO(texture) {
    if (!texture) return;
    this.canopyUniform.value = texture;
    this.hasCanopyUniform.value = 1.0;
  }

  updateLOD(playerPos, qualityProfile = 'HIGH') {
    const highDistSq = qualityProfile === 'LOW' ? 420 * 420 : qualityProfile === 'MEDIUM' ? 680 * 680 : 980 * 980;
    const maxDistSq = qualityProfile === 'LOW' ? 1400 * 1400 : qualityProfile === 'MEDIUM' ? 2100 * 2100 : 2900 * 2900;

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
