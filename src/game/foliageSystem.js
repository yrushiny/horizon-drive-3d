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

function createFoliageTexture(kind) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(kind === 'sakura' ? 101 : kind === 'conifer' ? 202 : kind === 'grass' ? 303 : 404);

  if (kind === 'grass') {
    // Tapered blades of grass & wild meadow stalks
    for (let i = 0; i < 24; i++) {
      const bx = 28 + rand() * 200;
      const h = 110 + rand() * 125;
      const lean = (rand() - 0.5) * 65;
      const g = Math.round(105 + rand() * 55);
      ctx.fillStyle = `rgb(${Math.round(g * 0.62)}, ${g}, ${Math.round(g * 0.36)})`;
      ctx.beginPath();
      ctx.moveTo(bx - 6, size);
      ctx.quadraticCurveTo(bx + lean * 0.5, size - h * 0.55, bx + lean, size - h);
      ctx.quadraticCurveTo(bx + lean * 0.5 + 5, size - h * 0.5, bx + 6, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'conifer') {
    // Layered dark evergreen pine needle sprays
    const cx = size / 2;
    const cy = size / 2;
    for (let i = 0; i < 160; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.6) * 108;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const len = 14 + rand() * 22;
      const shade = Math.round(48 + rand() * 46);
      ctx.strokeStyle = `rgb(${Math.round(shade * 0.48)}, ${shade}, ${Math.round(shade * 0.52)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang + (rand() - 0.5) * 0.6) * len, py + Math.sin(ang + (rand() - 0.5) * 0.6) * len);
      ctx.stroke();
    }
  } else if (kind === 'sakura') {
    // Rich clusters of pink/white cherry blossoms + subtle dark twig hints
    const cx = size / 2;
    const cy = size / 2;
    ctx.strokeStyle = '#4a352c';
    ctx.lineWidth = 4;
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * 78, cy + Math.sin(ang) * 78);
      ctx.stroke();
    }
    for (let i = 0; i < 155; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.65) * 106;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const r = 6 + rand() * 11;
      const bright = rand();
      ctx.fillStyle =
        bright > 0.72
          ? '#fff0f6'
          : bright > 0.3
            ? '#fbcfe8'
            : '#f472b6';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Broadleaf oak/maple summer canopy cluster
    const cx = size / 2;
    const cy = size / 2;
    for (let i = 0; i < 140; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.62) * 104;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      const rx = 8 + rand() * 11;
      const ry = 6 + rand() * 8;
      const g = Math.round(92 + rand() * 68);
      ctx.fillStyle = `rgb(${Math.round(g * 0.56)}, ${g}, ${Math.round(g * 0.38)})`;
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
 * Builds a volumetric 3D canopy geometry from intersecting angled/cupped leaf planes
 * so trees never look like flat 2D cardboard cutouts from any driving angle.
 */
function buildVolumetricCrownGeo(radius, height, layers = 4) {
  const parts = [];
  for (let i = 0; i < layers; i++) {
    const yaw = (i / layers) * Math.PI;
    const p = new THREE.PlaneGeometry(radius * 2, height);
    p.rotateY(yaw);
    p.rotateX((i % 2 === 0 ? 1 : -1) * 0.16);
    parts.push(p);
  }
  const cap = new THREE.PlaneGeometry(radius * 1.85, radius * 1.85);
  cap.rotateX(-Math.PI / 2);
  cap.translate(0, height * 0.12, 0);
  parts.push(cap);
  return mergeGeometries(parts, false);
}

/**
 * Builds a tiered evergreen conifer crown (3 overlapping vertical bough whorls).
 */
function buildConiferCrownGeo() {
  const parts = [];
  const tiers = [
    { y: 3.4, r: 2.5, h: 2.8 },
    { y: 5.3, r: 1.9, h: 2.5 },
    { y: 7.0, r: 1.25, h: 2.2 },
  ];
  for (const t of tiers) {
    for (let i = 0; i < 3; i++) {
      const p = new THREE.PlaneGeometry(t.r * 2, t.h);
      p.rotateY((i / 3) * Math.PI);
      p.translate(0, t.y, 0);
      parts.push(p);
    }
    const coneCap = new THREE.PlaneGeometry(t.r * 1.65, t.r * 1.65);
    coneCap.rotateX(-Math.PI / 2 + 0.15);
    coneCap.translate(0, t.y - 0.1, 0);
    parts.push(coneCap);
  }
  return mergeGeometries(parts, false);
}

function buildGrassTuftGeo() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.15, 0.85);
    p.translate(0, 0.42, 0);
    p.rotateY((i / 3) * Math.PI);
    parts.push(p);
  }
  return mergeGeometries(parts, false);
}

/**
 * Injects wind vertex sway and selective subsurface scattering (SSS) backlighting
 * into alpha-cutout foliage materials.
 */
function createFoliageMaterial(tex, sssColorHex, sssStrength, windAmp, isTreeCrown = true) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
  });

  const sharedUniforms = {
    uWindTime: { value: 0 },
    uWindAmp: { value: windAmp },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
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
         varying vec3 vFoliageWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float swayMask = ${isTreeCrown ? 'smoothstep(0.5, 4.5, position.y)' : 'smoothstep(0.05, 0.8, position.y)'};
         vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
         #endif
         float phase = instOrigin.x * 0.19 + instOrigin.z * 0.23;
         transformed.x += sin(uWindTime * 1.9 + phase) * uWindAmp * swayMask;
         transformed.z += cos(uWindTime * 1.5 + phase * 1.3) * uWindAmp * 0.7 * swayMask;`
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
         varying vec3 vFoliageWorldPos;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         vec3 viewToCam = normalize(cameraPosition - vFoliageWorldPos);
         float sssBack = pow(clamp(dot(-viewToCam, normalize(uSunDir)), 0.0, 1.0), 2.4);
         float sssUp = clamp(uSunDir.y * 0.5 + 0.5, 0.15, 1.0);
         reflectedLight.directDiffuse += diffuseColor.rgb * uSssColor * sssBack * uSssStrength * sssUp;`
      );
  };

  mat.customProgramCacheKey = () => `foliage_sss_${sssColorHex}_${windAmp}_${isTreeCrown}`;
  return mat;
}

/**
 * Multi-species alpha-cutout instanced vegetation & dense mountain forest generator.
 * Includes:
 * - Cherry Blossom (Sakura) avenues & falling pink petals
 * - Dense dark Alpine Conifers & Pine forests on mountain slopes
 * - Broadleaf valley & highway trees
 * - Instanced bushes, grass tufts & rocky boulders with wind sway + SSS
 */
export class FoliageSystem {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.materials = [];
    this.layers = []; // { mesh, maxCount }

    const rand = seededRand(4242);

    const sakuraSpots = [];
    const coniferSpots = [];
    const broadleafSpots = [];
    const bushSpots = [];
    const grassSpots = [];
    const rockSpots = [];

    // 1. Cherry Blossom (Sakura) Avenues in City & Sakura Village
    for (let x = -205; x <= 205; x += 22) {
      if (Math.abs(x) < 15 || Math.abs(Math.abs(x) - 180) < 15) continue;
      sakuraSpots.push({ x, z: 446, s: 0.9 + rand() * 0.25 });
      sakuraSpots.push({ x, z: 474, s: 0.9 + rand() * 0.25 });
    }
    // Sakura Park cluster & Village lanes
    for (let i = 0; i < 48; i++) {
      const x = -290 + rand() * 140;
      const z = -245 + rand() * 165;
      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist > (road?.width || 10) * 0.5 + 3.5) {
        sakuraSpots.push({ x, z, s: 0.85 + rand() * 0.35 });
      }
    }

    // 2. Highway Tree Lines (behind safety barriers)
    for (const road of ROAD_PATHS) {
      if (road.type !== 'highway') continue;
      const pts = road.points;
      for (let i = 2; i < pts.length - 2; i += 2) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        for (const side of [-1, 1]) {
          const offset = road.width * 0.5 + 6.5 + rand() * 10;
          const tx = p.x + nx * side * offset;
          const tz = p.z + nz * side * offset;
          const ty = getTerrainHeight(tx, tz);
          if (ty < SEA_LEVEL + 0.8) continue;
          const info = getNearestRoadInfo(tx, tz);
          if (info.dist < (info.road?.width || 14) * 0.5 + 4.0) continue;

          if (tz < -440 || tx < -360) {
            coniferSpots.push({ x: tx, z: tz, s: 1.0 + rand() * 0.45 });
          } else {
            broadleafSpots.push({ x: tx, z: tz, s: 0.95 + rand() * 0.45 });
          }
        }
      }
    }

    // 3. Dense Dark Mountain Conifer Forests & Valley Broadleaf Trees
    for (let i = 0; i < 2600; i++) {
      const x = WORLD_BOUNDS.minX + 60 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 120);
      const z = WORLD_BOUNDS.minZ + 60 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 120);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      if (biome === 'ocean' || biome === 'city' || biome === 'snow') continue;

      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 12) * 0.5 + 4.2) continue;

      // Natural forest clearing modulation
      const clearing = Math.sin(x * 0.015) * Math.cos(z * 0.017);
      if (biome === 'forest' || (biome === 'alpine_rock' && y < 60)) {
        if (clearing < -0.58) continue;
        coniferSpots.push({ x, z, s: 0.9 + rand() * 0.85 });
        if (rand() > 0.45) bushSpots.push({ x: x + (rand() - 0.5) * 6, z: z + (rand() - 0.5) * 6, s: 0.8 + rand() * 0.7 });
      } else if (biome === 'valley' && rand() > 0.62) {
        broadleafSpots.push({ x, z, s: 0.85 + rand() * 0.6 });
        if (rand() > 0.5) grassSpots.push({ x: x + (rand() - 0.5) * 5, z: z + (rand() - 0.5) * 5, s: 1.0 + rand() * 0.6 });
      }
    }

    // 4. Roadside & Valley Grass Tufts + Mountain Boulders
    for (let i = 0; i < 1400; i++) {
      const x = WORLD_BOUNDS.minX + 80 + rand() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 160);
      const z = WORLD_BOUNDS.minZ + 80 + rand() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 160);
      const y = getTerrainHeight(x, z);
      const biome = getBiomeAt(x, z, y);
      if (biome === 'ocean' || biome === 'beach' || biome === 'city' || biome === 'snow') continue;
      const { dist, road } = getNearestRoadInfo(x, z);
      if (dist < (road?.width || 12) * 0.5 + 1.5) continue;

      if (biome === 'alpine_rock' && rand() > 0.5) {
        rockSpots.push({ x, z, s: 1.0 + rand() * 2.4 });
      } else {
        grassSpots.push({ x, z, s: 0.85 + rand() * 0.85 });
      }
    }

    // --- Build Instanced Meshes ---
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3629, roughness: 0.94 });
    const sakuraBarkMat = new THREE.MeshStandardMaterial({ color: 0x3f2d27, roughness: 0.92 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7078, roughness: 0.92, metalness: 0.05 });

    const coniferMat = createFoliageMaterial(createFoliageTexture('conifer'), 0x65a30d, 0.35, 0.16, true);
    const broadleafMat = createFoliageMaterial(createFoliageTexture('broadleaf'), 0xa3e635, 0.55, 0.22, true);
    const sakuraMat = createFoliageMaterial(createFoliageTexture('sakura'), 0xfbcfe8, 0.65, 0.24, true);
    const grassMat = createFoliageMaterial(createFoliageTexture('grass'), 0xbef264, 0.6, 0.14, false);
    this.materials.push(coniferMat, broadleafMat, sakuraMat, grassMat);

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    const addInstancedLayer = (geo, mat, items, yOffsetFn, colorFn, castShadow = false) => {
      if (items.length === 0) return;
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;

      items.forEach((it, i) => {
        const gy = getTerrainHeight(it.x, it.z);
        dummy.position.set(it.x, gy + yOffsetFn(it.s), it.z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(it.s, it.s, it.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (colorFn) {
          mesh.setColorAt(i, colorFn(tmpCol, rand));
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      this.layers.push({ mesh, maxCount: items.length });
    };

    // Conifer trunks + evergreen tiered boughs
    addInstancedLayer(
      new THREE.CylinderGeometry(0.18, 0.36, 4.2, 6),
      barkMat,
      coniferSpots,
      (s) => 2.1 * s,
      null,
      false
    );
    addInstancedLayer(
      buildConiferCrownGeo(),
      coniferMat,
      coniferSpots,
      () => 0,
      (c, r) => c.setHSL(0.32 + r() * 0.04, 0.48, 0.24 + r() * 0.12),
      true
    );

    // Broadleaf trunks + summer canopies
    addInstancedLayer(
      new THREE.CylinderGeometry(0.22, 0.38, 3.6, 6),
      barkMat,
      broadleafSpots,
      (s) => 1.8 * s,
      null,
      false
    );
    addInstancedLayer(
      buildVolumetricCrownGeo(2.8, 3.2, 4),
      broadleafMat,
      broadleafSpots,
      (s) => 4.4 * s,
      (c, r) => c.setHSL(0.26 + r() * 0.06, 0.55, 0.38 + r() * 0.14),
      true
    );

    // Cherry Blossom (Sakura) trunks + pink/white canopies
    addInstancedLayer(
      new THREE.CylinderGeometry(0.20, 0.34, 3.4, 6),
      sakuraBarkMat,
      sakuraSpots,
      (s) => 1.7 * s,
      null,
      false
    );
    addInstancedLayer(
      buildVolumetricCrownGeo(2.7, 2.7, 4),
      sakuraMat,
      sakuraSpots,
      (s) => 4.1 * s,
      (c, r) => c.setHSL(0.92 + r() * 0.04, 0.65, 0.78 + r() * 0.14),
      true
    );

    // Bushes & ferns (short broadleaf clusters)
    addInstancedLayer(
      buildVolumetricCrownGeo(1.1, 1.0, 3),
      broadleafMat,
      bushSpots,
      (s) => 0.45 * s,
      (c, r) => c.setHSL(0.28 + r() * 0.05, 0.5, 0.30 + r() * 0.1),
      false
    );

    // Grass tufts
    addInstancedLayer(
      buildGrassTuftGeo(),
      grassMat,
      grassSpots,
      () => 0,
      (c, r) => c.setHSL(0.22 + r() * 0.08, 0.48, 0.38 + r() * 0.14),
      false
    );

    // Mountain Boulders
    addInstancedLayer(
      new THREE.DodecahedronGeometry(1.1, 0),
      rockMat,
      rockSpots,
      (s) => 0.4 * s,
      (c, r) => c.setScalar(0.75 + r() * 0.35),
      true
    );

    // --- Falling Cherry Blossom Petals (around City Sakura Ave & Sakura Village) ---
    this.petalCount = 260;
    const petalPositions = new Float32Array(this.petalCount * 3);
    for (let i = 0; i < this.petalCount; i++) {
      const inCity = i < 140;
      petalPositions[i * 3] = inCity ? (rand() - 0.5) * 420 : -320 + rand() * 190;
      petalPositions[i * 3 + 1] = 2 + rand() * 14;
      petalPositions[i * 3 + 2] = inCity ? 430 + rand() * 60 : -240 + rand() * 170;
    }
    this.petalGeo = new THREE.BufferGeometry();
    this.petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
    this.petalMat = new THREE.PointsMaterial({
      color: 0xf9a8d4,
      size: 0.28,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.petalPoints = new THREE.Points(this.petalGeo, this.petalMat);
    this.petalPoints.frustumCulled = false;
    scene.add(this.petalPoints);
  }

  setQuality(profile) {
    const scale = profile === 'LOW' ? 0.35 : profile === 'MEDIUM' ? 0.68 : 1.0;
    for (const layer of this.layers) {
      layer.mesh.count = Math.max(1, Math.floor(layer.maxCount * scale));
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

    if (this.petalPoints.visible) {
      const arr = this.petalGeo.attributes.position.array;
      for (let i = 0; i < this.petalCount; i++) {
        const idx = i * 3;
        arr[idx] += Math.sin(this.time * 1.4 + i) * 0.7 * dt;
        arr[idx + 1] -= 1.35 * dt;
        arr[idx + 2] += Math.cos(this.time * 1.1 + i) * 0.5 * dt;
        if (arr[idx + 1] < 0.4) arr[idx + 1] = 11 + (i % 5);
      }
      this.petalGeo.attributes.position.needsUpdate = true;
    }
  }
}
