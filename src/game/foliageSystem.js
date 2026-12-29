import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_PATHS, SEA_LEVEL, WORLD_BOUNDS, getNearestRoadInfo } from './worldData.js';
import { getBiomeAt, getTerrainHeight } from './terrain.js';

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
 * Majestic multi-branched Sakura (Somei Yoshino) trunk with root flare,
 * slightly crooked main stem, forked primary limbs, and fine secondary twigs.
 */
function buildSakuraTrunkGeo() {
  const parts = [
    // Root flare buttress
    makeLimbGeo(0, -0.3, 0, 0.1, 1.3, 0.05, 0.56, 0.34, 7),
    // Slightly angled sculptural trunk
    makeLimbGeo(0.1, 1.15, 0.05, -0.18, 4.1, 0.18, 0.35, 0.24, 7),
    // Forked primary limbs reaching wide outward (classic umbrella sakura silhouette)
    makeLimbGeo(-0.14, 3.6, 0.12, -2.6, 6.2, 1.4, 0.20, 0.09, 6),
    makeLimbGeo(-0.12, 3.8, 0.14, 2.5, 6.5, 1.1, 0.21, 0.09, 6),
    makeLimbGeo(-0.16, 3.9, 0.15, 0.4, 6.8, -2.5, 0.19, 0.08, 6),
    makeLimbGeo(-0.10, 4.0, 0.16, -1.9, 6.4, -1.8, 0.16, 0.07, 5),
    makeLimbGeo(-0.12, 3.7, 0.12, 1.4, 5.9, -1.9, 0.15, 0.07, 5),
    // Secondary upward blossom-bearing twigs
    makeLimbGeo(-2.4, 6.0, 1.3, -3.5, 7.6, 2.2, 0.09, 0.04, 5),
    makeLimbGeo(2.3, 6.3, 1.0, 3.5, 7.9, 0.2, 0.09, 0.04, 5),
    makeLimbGeo(0.3, 6.6, -2.3, 1.1, 8.2, -3.3, 0.08, 0.035, 5),
    makeLimbGeo(-0.14, 4.0, 0.15, -0.25, 7.4, 0.35, 0.17, 0.07, 5),
  ];
  return mergeGeometries(parts, false);
}

/**
 * Tall realistic broadleaf Oak / Maple trunk with flared roots and forked crown limbs.
 */
function buildBroadleafTrunkGeo() {
  const parts = [
    makeLimbGeo(0, -0.3, 0, 0.05, 1.6, 0.0, 0.62, 0.36, 7),
    makeLimbGeo(0.05, 1.4, 0.0, -0.08, 5.8, 0.1, 0.37, 0.24, 7),
    // Strong spreading primary limbs
    makeLimbGeo(-0.04, 4.8, 0.05, -2.4, 8.2, 1.1, 0.20, 0.09, 6),
    makeLimbGeo(-0.02, 5.2, 0.08, 2.3, 8.5, -0.9, 0.20, 0.09, 6),
    makeLimbGeo(-0.05, 5.4, 0.06, 0.5, 9.2, 2.2, 0.17, 0.08, 5),
    makeLimbGeo(-0.06, 5.1, 0.04, -1.3, 8.8, -2.2, 0.17, 0.08, 5),
    makeLimbGeo(-0.08, 5.6, 0.08, -0.1, 10.2, 0.2, 0.18, 0.07, 5),
  ];
  return mergeGeometries(parts, false);
}

/**
 * Towering alpine pine / Japanese cedar trunk with root buttress.
 */
function buildConiferTrunkGeo() {
  const parts = [
    makeLimbGeo(0, -0.4, 0, 0, 2.2, 0, 0.58, 0.38, 7),
    makeLimbGeo(0, 2.0, 0, 0, 14.5, 0, 0.38, 0.08, 6),
  ];
  return mergeGeometries(parts, false);
}

/**
 * Helper to create a cluster of intersecting angled leaf-card sub-crowns at (ox, oy, oz).
 */
function addSubCrown(parts, ox, oy, oz, r, h, layers = 3, tilt = 0.2) {
  for (let i = 0; i < layers; i++) {
    const yaw = (i / layers) * Math.PI;
    const p = new THREE.PlaneGeometry(r * 2, h);
    p.rotateY(yaw);
    p.rotateX((i % 2 === 0 ? 1 : -1) * tilt);
    p.translate(ox, oy, oz);
    parts.push(p);
  }
  const cap = new THREE.PlaneGeometry(r * 1.9, r * 1.9);
  cap.rotateX(-Math.PI / 2);
  cap.translate(ox, oy + h * 0.18, oz);
  parts.push(cap);
}

/**
 * Rich asymmetric multi-cloud Sakura blossom canopy resting naturally across the forked limbs!
 */
function buildSakuraCrownGeo() {
  const parts = [];
  addSubCrown(parts, -0.1, 7.6, 0.2, 3.6, 2.8, 3, 0.22);
  addSubCrown(parts, -2.9, 6.7, 1.6, 2.8, 2.4, 3, 0.18);
  addSubCrown(parts, 2.8, 6.9, 1.1, 2.9, 2.4, 3, 0.18);
  addSubCrown(parts, 0.5, 7.2, -2.6, 2.7, 2.3, 3, 0.20);
  addSubCrown(parts, -1.9, 6.8, -1.9, 2.3, 2.0, 2, 0.16);
  return mergeGeometries(parts, false);
}

/**
 * Tall layered broadleaf Oak / Maple canopy with 4 organic sub-crowns.
 */
function buildBroadleafCrownGeo() {
  const parts = [];
  addSubCrown(parts, 0.0, 10.6, 0.1, 3.6, 3.6, 3, 0.18);
  addSubCrown(parts, -2.5, 8.6, 1.1, 3.0, 3.0, 3, 0.20);
  addSubCrown(parts, 2.4, 8.9, -0.9, 2.9, 3.0, 3, 0.20);
  addSubCrown(parts, 0.4, 9.4, 2.2, 2.6, 2.6, 2, 0.16);
  addSubCrown(parts, -1.4, 9.1, -2.2, 2.6, 2.6, 2, 0.16);
  return mergeGeometries(parts, false);
}

/**
 * Majestic 5-tier drooping evergreen alpine conifer bough whorls (total height ~16.5m!).
 */
function buildConiferCrownGeo() {
  const parts = [];
  const tiers = [
    { y: 4.6, r: 4.2, h: 3.8 },
    { y: 7.4, r: 3.5, h: 3.5 },
    { y: 10.0, r: 2.7, h: 3.2 },
    { y: 12.4, r: 1.9, h: 2.8 },
    { y: 14.5, r: 1.15, h: 2.4 },
  ];
  for (const t of tiers) {
    for (let i = 0; i < 3; i++) {
      const p = new THREE.PlaneGeometry(t.r * 2, t.h);
      p.rotateY((i / 3) * Math.PI);
      p.translate(0, t.y, 0);
      parts.push(p);
    }
    const coneCap = new THREE.PlaneGeometry(t.r * 1.75, t.r * 1.75);
    coneCap.rotateX(-Math.PI / 2 + 0.22);
    coneCap.translate(0, t.y - 0.15, 0);
    parts.push(coneCap);
  }
  return mergeGeometries(parts, false);
}

function buildBushCrownGeo() {
  const parts = [];
  addSubCrown(parts, 0, 0.65, 0, 1.35, 1.2, 3, 0.18);
  return mergeGeometries(parts, false);
}

function buildGrassTuftGeo() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.25, 0.95);
    p.translate(0, 0.46, 0);
    p.rotateY((i / 3) * Math.PI);
    parts.push(p);
  }
  return mergeGeometries(parts, false);
}

function createFoliageTexture(kind) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(kind === 'sakura' ? 101 : kind === 'conifer' ? 202 : kind === 'grass' ? 303 : 404);

  if (kind === 'grass') {
    for (let i = 0; i < 42; i++) {
      const bx = 18 + rand() * 220;
      const h = 115 + rand() * 135;
      const lean = (rand() - 0.5) * 76;
      const gold = rand() > 0.45;
      const grad = ctx.createLinearGradient(bx, size, bx + lean, size - h);
      grad.addColorStop(0.0, 'rgba(32, 42, 20, 0.98)');
      grad.addColorStop(0.45, gold ? 'rgba(98, 108, 46, 0.98)' : 'rgba(66, 92, 38, 0.98)');
      grad.addColorStop(1.0, gold ? 'rgba(218, 182, 108, 0.95)' : 'rgba(154, 168, 78, 0.95)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - 5.5, size);
      ctx.quadraticCurveTo(bx + lean * 0.45, size - h * 0.55, bx + lean, size - h);
      ctx.quadraticCurveTo(bx + lean * 0.52 + 4.5, size - h * 0.5, bx + 5.5, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'pampas') {
    for (let i = 0; i < 18; i++) {
      const bx = 34 + rand() * 188;
      const h = 135 + rand() * 112;
      const lean = (rand() - 0.5) * 68;
      ctx.strokeStyle = 'rgba(120, 104, 58, 0.9)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(bx, size);
      ctx.quadraticCurveTo(bx + lean * 0.45, size - h * 0.55, bx + lean, size - h);
      ctx.stroke();

      const tipX = bx + lean;
      const tipY = size - h;
      const isWarm = rand() > 0.65;
      ctx.fillStyle = isWarm ? 'rgba(222, 148, 106, 0.92)' : 'rgba(238, 212, 152, 0.92)';
      for (let p = 0; p < 7; p++) {
        const px = tipX - lean * (p * 0.055) + (rand() - 0.5) * 14;
        const py = tipY + p * 8;
        ctx.beginPath();
        ctx.ellipse(px, py, 9 + rand() * 5, 4.5, (lean > 0 ? 0.35 : -0.35), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'conifer') {
    const cx = size / 2;
    const cy = size / 2;
    for (let i = 0; i < 280; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.6) * 114;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const len = 18 + rand() * 26;
      const depthFade = 0.58 + (rad / 114) * 0.58;
      const shade = Math.round((30 + rand() * 42) * depthFade);
      ctx.strokeStyle = `rgb(${Math.round(shade * 0.44)}, ${Math.round(shade * 1.15)}, ${Math.round(shade * 0.66)})`;
      ctx.lineWidth = 4.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang + (rand() - 0.5) * 0.7) * len, py + Math.sin(ang + (rand() - 0.5) * 0.7) * len);
      ctx.stroke();
    }
  } else if (kind === 'sakura') {
    const cx = size / 2;
    const cy = size / 2;
    ctx.strokeStyle = '#3b2824';
    ctx.lineWidth = 6;
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2 + 0.15;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 16);
      ctx.quadraticCurveTo(cx + Math.cos(ang) * 44, cy + Math.sin(ang) * 32, cx + Math.cos(ang) * 92, cy + Math.sin(ang) * 78);
      ctx.stroke();
    }
    for (let i = 0; i < 240; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.68) * 112;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const r = 4.5 + rand() * 8.5;
      const lower = py > cy + 14;
      const bright = rand();
      ctx.fillStyle = lower
        ? (bright > 0.5 ? '#c07196' : '#9c4e76')
        : (bright > 0.72 ? '#fff0f6' : bright > 0.34 ? '#f2bfd6' : '#df91b6');
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const cx = size / 2;
    const cy = size / 2;
    for (let i = 0; i < 185; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.62) * 110;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const rx = 8 + rand() * 12;
      const ry = 6 + rand() * 9;
      const g = Math.round(78 + rand() * 68);
      ctx.fillStyle = `rgb(${Math.round(g * 0.56)}, ${g}, ${Math.round(g * 0.36)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
    alphaTest: 0.42,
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

    // 1. Majestic Sakura Avenues in Harbor City & Sakura Village
    for (let x = -205; x <= 205; x += 24) {
      if (Math.abs(x) < 16 || Math.abs(Math.abs(x) - 180) < 16) continue;
      sakuraSpots.push({ x, z: 444, s: 1.05 + rand() * 0.28 });
      sakuraSpots.push({ x, z: 476, s: 1.05 + rand() * 0.28 });
    }
    // Sakura Park flanking central avenue cleanly
    for (let z = 325; z <= 595; z += 36) {
      if (Math.abs(z - 460) < 20) continue;
      sakuraSpots.push({ x: -16, z, s: 1.0 + rand() * 0.24 });
      sakuraSpots.push({ x: 16, z, s: 1.0 + rand() * 0.24 });
    }
    // Sakura Valley Village groves around (-520, -320)
    for (let i = 0; i < 64; i++) {
      const x = -790 + rand() * 440;
      const z = -620 + rand() * 420;
      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist > (road?.width || 10) * 0.5 + 5.5) {
        sakuraSpots.push({ x, z, s: 1.0 + rand() * 0.35 });
      }
    }
    this.sakuraSpots = sakuraSpots;

    // 2. Highway Tree Lines (behind safety barriers)
    for (const road of ROAD_PATHS) {
      if (road.type !== 'highway' || road.id === 'horizon_circuit') continue;
      const pts = road.points;
      for (let i = 2; i < pts.length - 2; i += 3) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        for (const side of [-1, 1]) {
          const offset = road.width * 0.5 + 8.5 + rand() * 12;
          const tx = p.x + nx * side * offset;
          const tz = p.z + nz * side * offset;
          const ty = getTerrainHeight(tx, tz);
          if (ty < SEA_LEVEL + 0.8) continue;
          const info = getNearestRoadInfo(tx, tz);
          if (info.dist < (info.road?.width || 14) * 0.5 + 5.0) continue;

          if (tz < -440 || tx < -360) {
            coniferSpots.push({ x: tx, z: tz, s: 1.0 + rand() * 0.48 });
          } else {
            broadleafSpots.push({ x: tx, z: tz, s: 1.05 + rand() * 0.45 });
          }
        }
      }
    }

    // 3. Dense Dark Mountain Conifer Forests & Valley Broadleaf Oaks across 23 km²!
    for (let i = 0; i < 3600; i++) {
      const x = WORLD_BOUNDS.minX + 120 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 240);
      const z = WORLD_BOUNDS.minZ + 120 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 240);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      if (biome === 'ocean' || biome === 'city' || biome === 'snow') continue;

      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 14) * 0.5 + 6.0) continue;

      const clearing = Math.sin(x * 0.008) * Math.cos(z * 0.009);
      if (biome === 'forest' || (biome === 'alpine_rock' && y < 86)) {
        if (clearing < -0.58) continue;
        coniferSpots.push({ x, z, s: 1.0 + rand() * 0.85 });
        if (rand() > 0.55) bushSpots.push({ x: x + (rand() - 0.5) * 9, z: z + (rand() - 0.5) * 9, s: 0.95 + rand() * 0.7 });
      } else if (biome === 'valley' && rand() > 0.68) {
        broadleafSpots.push({ x, z, s: 1.0 + rand() * 0.6 });
        if (rand() > 0.5) grassSpots.push({ x: x + (rand() - 0.5) * 8, z: z + (rand() - 0.5) * 8, s: 1.0 + rand() * 0.6 });
      }
    }

    // 4. Roadside & Valley Golden Meadow Grass + Pampas Wildflowers + Mountain Boulders
    for (let i = 0; i < 2200; i++) {
      const x = WORLD_BOUNDS.minX + 80 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 160);
      const z = WORLD_BOUNDS.minZ + 80 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 160);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      if (biome === 'ocean' || biome === 'beach' || biome === 'city' || biome === 'snow') continue;
      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 12) * 0.5 + 1.8) continue;

      if (biome === 'alpine_rock' && rand() > 0.5) {
        rockSpots.push({ x, z, s: 1.0 + rand() * 2.4 });
      } else {
        grassSpots.push({ x, z, s: 0.95 + rand() * 1.1 });
        if (rand() > 0.62) {
          pampasSpots.push({ x: x + (rand() - 0.5) * 4.5, z: z + (rand() - 0.5) * 4.5, s: 0.95 + rand() * 0.85 });
        }
      }
    }

    // --- Build Instanced Meshes ---
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.95 });
    const sakuraBarkMat = new THREE.MeshStandardMaterial({ color: 0x3b2923, roughness: 0.94 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x626770, roughness: 0.92, metalness: 0.04 });

    const coniferMat = createFoliageMaterial(createFoliageTexture('conifer'), 0x8ea862, 0.42, 0.18, true);
    const broadleafMat = createFoliageMaterial(createFoliageTexture('broadleaf'), 0xcbd16e, 0.58, 0.24, true);
    const sakuraMat = createFoliageMaterial(createFoliageTexture('sakura'), 0xffd2b8, 0.65, 0.26, true);
    const grassMat = createFoliageMaterial(createFoliageTexture('grass'), 0xffc66e, 0.85, 0.16, false);
    const pampasMat = createFoliageMaterial(createFoliageTexture('pampas'), 0xffcb85, 1.05, 0.22, false);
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
        this.layers.push({ mesh, maxCount: items.length, tier, castShadowBase: castShadow });
      }
    };

    // Assign stable per-tree yaw so trunk branches align 100% with canopy sub-crowns!
    coniferSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; });
    broadleafSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; });
    sakuraSpots.forEach((it) => { it.yaw = rand() * Math.PI * 2; });

    addInstancedLayer(buildConiferTrunkGeo(), barkMat, coniferSpots, () => 0, null, true, 'trunk');
    addInstancedLayer(
      buildConiferCrownGeo(),
      coniferMat,
      coniferSpots,
      () => 0,
      (c, r) => c.setHSL(0.32 + r() * 0.04, 0.46, 0.22 + r() * 0.12),
      true,
      'crown'
    );

    addInstancedLayer(buildBroadleafTrunkGeo(), barkMat, broadleafSpots, () => 0, null, true, 'trunk');
    addInstancedLayer(
      buildBroadleafCrownGeo(),
      broadleafMat,
      broadleafSpots,
      () => 0,
      (c, r) => c.setHSL(0.25 + r() * 0.06, 0.52, 0.36 + r() * 0.14),
      true,
      'crown'
    );

    addInstancedLayer(buildSakuraTrunkGeo(), sakuraBarkMat, sakuraSpots, () => 0, null, true, 'trunk');
    addInstancedLayer(
      buildSakuraCrownGeo(),
      sakuraMat,
      sakuraSpots,
      () => 0,
      (c, r) => c.setHSL(0.93 + r() * 0.03, 0.44, 0.68 + r() * 0.14),
      true,
      'crown'
    );

    addInstancedLayer(
      buildBushCrownGeo(),
      broadleafMat,
      bushSpots,
      () => 0,
      (c, r) => c.setHSL(0.24 + r() * 0.05, 0.42, 0.28 + r() * 0.1),
      false,
      'detail'
    );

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
      'detail'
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

      stampAO(sakuraSpots, 11.5, 0.34);
      stampAO(broadleafSpots, 13.0, 0.38);
      stampAO(coniferSpots, 11.0, 0.44);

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
      // Collide roadside broadleaf & conifer trees (within 32m of roads — keep physics light & fast!)
      let colCount = 0;
      for (const list of [broadleafSpots, coniferSpots]) {
        for (const t of list) {
          if (colCount > 450) break;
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

    // --- Rich Fluttering Sakura Petal Shader Particle System (650 tumbling petals!) ---
    this.petalCount = 650;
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
  }

  setQuality(profile) {
    const scale = profile === 'LOW' ? 0.35 : profile === 'MEDIUM' ? 0.68 : 1.0;
    const allowCrownShadow = profile === 'HIGH';
    for (const layer of this.layers) {
      // Only trim non-colliding detail layers (grass/pampas/bushes) so players NEVER hit invisible tree trunks!
      if (layer.tier === 'detail') {
        layer.mesh.count = Math.max(1, Math.floor(layer.maxCount * scale));
      } else if (layer.tier === 'crown' && layer.castShadowBase) {
        layer.mesh.castShadow = allowCrownShadow;
      }
    }
    this.petalPoints.visible = profile !== 'LOW';
  }

  update(dt, sunDirection) {
    this.time += dt;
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
