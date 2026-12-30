import * as THREE from 'three';
import { INTERSECTIONS, OVERPASSES, ROAD_PATHS, ROUNDABOUTS, searchRoadSurface } from './worldData.js';
import { ChunkedTerrainManager, getTerrainHeight } from './terrain.js';
import { FoliageSystem } from './foliageSystem.js';
import { buildWorldArchitecture } from './architecture.js';
import { buildWorldStoryProps } from './worldProps.js';
import {
  applyWorldMacroVariation,
  createBuildingPBRMaps,
  createGroundPBRMaps,
  createPaverSidewalkPBRMaps,
  createRoadPBRMaps,
} from './pbrTextures.js';
import { createHighwaySignTexture } from './textures.js';
import { ROAD_FX_UNIFORMS } from './environment.js';

/**
 * Vale-inspired multi-layer road shader:
 * - World-space macro breakup (eliminates repetitive tiling)
 * - Darkened twin wheel-track wear ruts & longitudinal tar seam
 * - Dynamic wet puddles during RAIN with glossy reflection contrast
 * - Analytical dipped-beam headlamp ground wash ahead of the player car at dusk/night!
 */
function applyValeRoadShader(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ROAD_FX_UNIFORMS);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWPos;
         varying vec2 vRoadUvLocal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vRoadWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vRoadUvLocal = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRoadWetness;
         uniform float uRoadTime;
         uniform float uHeadlightOn;
         uniform vec3 uCarWorldPos;
         uniform vec2 uCarForwardXZ;
         varying vec3 vRoadWPos;
         varying vec2 vRoadUvLocal;
         float rHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float rNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x),
                      mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         // Fast cellular concentric raindrop ripples inside wet puddles (zero textures!)
         float puddleRipple(vec2 xz, float t) {
           vec2 g = xz * 1.45;
           vec2 id = floor(g);
           vec2 f = fract(g) - 0.5;
           float rnd = rHash(id);
           float ph = fract(t * (0.75 + rnd * 0.65) + rnd * 7.13);
           vec2 ctr = vec2(rHash(id + 3.1) - 0.5, rHash(id + 8.7) - 0.5) * 0.42;
           float d = length(f - ctr);
           float ring = 1.0 - smoothstep(0.0, 0.065, abs(d - ph * 0.42));
           return ring * (1.0 - ph) * (1.0 - ph);
         }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float uLat = abs(vRoadUvLocal.x - 0.5) * 2.0; // 0 = center, 1 = shoulder edge
         float mBreak = rNoise(vRoadWPos.xz * 0.055) * 0.65 + rNoise(vRoadWPos.xz * 0.19) * 0.35;
         // Soft darkening along twin wheel ruts & subtle oil drip down lane centers
         float rutDist = abs(abs(uLat - 0.52) - 0.16);
         float wheelRut = 1.0 - smoothstep(0.02, 0.14, rutDist);
         float oilStrip = (1.0 - smoothstep(0.02, 0.11, abs(uLat - 0.50))) * 0.07;
         float edgeGrime = smoothstep(0.76, 1.0, uLat);
         float tarSeam = (1.0 - smoothstep(0.004, 0.018, abs(uLat - 0.04))) * 0.14;
         diffuseColor.rgb *= (0.93 + mBreak * 0.15) * (1.0 - wheelRut * 0.10 - oilStrip - edgeGrime * 0.22 - tarSeam);

         // Rain puddles + animated concentric raindrop ripples
         float puddleField = rNoise(vRoadWPos.xz * 0.095 + vec2(1.7, 3.1));
         float puddleMask = smoothstep(0.46, 0.72, puddleField + wheelRut * 0.16) * uRoadWetness * (1.0 - edgeGrime * 0.5);
         diffuseColor.rgb *= (1.0 - puddleMask * 0.30);
         if (puddleMask > 0.08) {
           float rip = puddleRipple(vRoadWPos.xz, uRoadTime);
           diffuseColor.rgb += vec3(0.24, 0.27, 0.32) * rip * puddleMask * 0.55;
         }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rPuddle = smoothstep(0.46, 0.72, (rNoise(vRoadWPos.xz * 0.095 + vec2(1.7, 3.1))) + (1.0 - smoothstep(0.02, 0.14, abs(abs(abs(vRoadUvLocal.x - 0.5) * 2.0 - 0.52) - 0.16))) * 0.16) * uRoadWetness;
         float rRip = rPuddle > 0.08 ? puddleRipple(vRoadWPos.xz, uRoadTime) * 0.18 : 0.0;
         roughnessFactor = clamp(mix(roughnessFactor, 0.06, rPuddle * 0.85) + rRip, 0.05, 0.99);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         if (uHeadlightOn > 0.01) {
           vec2 rel = vRoadWPos.xz - uCarWorldPos.xz;
           vec2 fDir = normalize(uCarForwardXZ);
           vec2 rDir = vec2(-fDir.y, fDir.x);
           float ahead = dot(rel, fDir) - 1.9;
           float across = abs(dot(rel, rDir));
           if (ahead > -0.2 && ahead < 46.0) {
             float d = max(0.0, ahead);
             float beamW = 1.05 + d * 0.26;
             float edgeSoft = 0.35 + d * 0.07;
             float footprint = 1.0 - smoothstep(beamW - edgeSoft, beamW + edgeSoft, across);
             float lobe = exp(-pow((across - 0.65 - d * 0.035) / (0.48 + d * 0.085), 2.0));
             float falloff = (1.0 - smoothstep(18.0, 46.0, d)) / (1.0 + 0.008 * d * d);
             float wash = smoothstep(-0.1, 0.35, ahead) * footprint * falloff * (0.58 + 0.42 * lobe);
             reflectedLight.directDiffuse += vec3(1.0, 0.95, 0.84) * wash * uHeadlightOn * 1.15 * diffuseColor.rgb;
           }
         }`
      );
  };
  material.customProgramCacheKey = () => 'vale_road_camber_puddle_ripple_beam_v2';
}

function createWarmLampPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 198, 108, 0.52)');
  g.addColorStop(0.45, 'rgba(255, 178, 82, 0.24)');
  g.addColorStop(1, 'rgba(255, 160, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dense pastel blush-pink & cream cherry blossom shoulder drifts (Image 7!).
 * Piles blossoms naturally along both edges while leaving clean dark tire tracks down the center.
 */
function createFallenPetalCarpetTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  let s = 918273;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < 4800; i++) {
    // Heavily hug left & right gutters, keeping center wheel paths dark charcoal tarmac
    const u = rand();
    let px;
    if (u < 0.45) {
      px = Math.pow(rand(), 2.2) * 0.36 * size;
    } else if (u < 0.90) {
      px = (1 - Math.pow(rand(), 2.2) * 0.36) * size;
    } else {
      px = rand() * size;
    }
    const py = rand() * size;
    const rx = 1.0 + rand() * 2.1;
    const ry = 0.65 + rand() * 1.3;
    const pick = rand();
    ctx.fillStyle =
      pick > 0.56
        ? 'rgba(255, 245, 248, 0.86)'
        : pick > 0.22
          ? 'rgba(250, 218, 232, 0.84)'
          : 'rgba(239, 178, 206, 0.78)';
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rand() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a Vale-inspired 5-vertex parabolic cambered road ribbon for realistic drainage
 * crown shading while keeping a lean 2-vertex Rapier trimesh collider for fast physics!
 */
function buildCurvedRoadMesh(road, material, widthBonus = 0, extraY = 0, physics = null) {
  const pts = road.points;
  const halfW = road.width * 0.5 + widthBonus;
  const isFlatOverlay = widthBonus !== 0 || extraY !== 0 || road.type === 'dirt';
  const cross = isFlatOverlay ? [-1, 1] : [-1, -0.5, 0, 0.5, 1];
  const crossLen = cross.length;
  const crownDrop = isFlatOverlay ? 0 : 0.032; // Subtle realistic drainage crown

  const vertCount = pts.length * crossLen;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  // Flush, leveled vertical hierarchy: virtually level with terrain while avoiding z-fighting
  const layerOff =
    road.layer === 4 ? 0.05 : road.layer === 3 ? 0.04 : road.layer === 2 ? 0.035 : road.layer === 1 ? 0.03 : 0.02;
  const yOff = layerOff + extraY;
  let accumLen = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) {
      accumLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    }
    const nx = -p.tz;
    const nz = p.tx;
    const basePy = (p.y ?? getTerrainHeight(p.x, p.z)) + yOff;
    const vCoord = accumLen / 16;

    for (let c = 0; c < crossLen; c++) {
      const s = cross[c];
      const camber = -crownDrop * s * s;
      const idx = i * crossLen + c;
      positions[idx * 3] = p.x + nx * s * halfW;
      positions[idx * 3 + 1] = basePy + camber;
      positions[idx * 3 + 2] = p.z + nz * s * halfW;
      uvs[idx * 2] = s * 0.5 + 0.5;
      uvs[idx * 2 + 1] = vCoord;
    }

    if (i < pts.length - 1) {
      const rowA = i * crossLen;
      const rowB = (i + 1) * crossLen;
      for (let c = 0; c < crossLen - 1; c++) {
        indices.push(rowA + c, rowA + c + 1, rowB + c, rowA + c + 1, rowB + c + 1, rowB + c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Drive-on Rapier trimesh roadbed collider with gentle sloped shoulder aprons
  // so cars can ALWAYS climb smoothly back onto any road from off-road grass/slopes!
  if (physics && pts.length >= 2) {
    const { RAPIER, world, staticBody } = physics;
    const isElevated = road.design === 'bridge' || road.id === 'harbor_pier_road';
    const apronW = isElevated ? 0 : 2.2;
    const apronDrop = isElevated ? 0 : 0.65;
    const cols = isElevated ? 2 : 4;
    const colPos = new Float32Array(pts.length * cols * 3);
    const colIdx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const nx = -p.tz;
      const nz = p.tx;
      const py = (p.y ?? getTerrainHeight(p.x, p.z)) + yOff;
      const base = i * cols * 3;
      if (isElevated) {
        colPos[base] = p.x - nx * halfW;
        colPos[base + 1] = py;
        colPos[base + 2] = p.z - nz * halfW;
        colPos[base + 3] = p.x + nx * halfW;
        colPos[base + 4] = py;
        colPos[base + 5] = p.z + nz * halfW;
      } else {
        // Left sloped ramp -> Left edge -> Right edge -> Right sloped ramp
        colPos[base] = p.x - nx * (halfW + apronW);
        colPos[base + 1] = py - apronDrop;
        colPos[base + 2] = p.z - nz * (halfW + apronW);
        colPos[base + 3] = p.x - nx * halfW;
        colPos[base + 4] = py;
        colPos[base + 5] = p.z - nz * halfW;
        colPos[base + 6] = p.x + nx * halfW;
        colPos[base + 7] = py;
        colPos[base + 8] = p.z + nz * halfW;
        colPos[base + 9] = p.x + nx * (halfW + apronW);
        colPos[base + 10] = py - apronDrop;
        colPos[base + 11] = p.z + nz * (halfW + apronW);
      }
      if (i < pts.length - 1) {
        const a = i * cols;
        const b = (i + 1) * cols;
        for (let c = 0; c < cols - 1; c++) {
          colIdx.push(a + c, a + c + 1, b + c, a + c + 1, b + c + 1, b + c);
        }
      }
    }
    const triDesc = RAPIER.ColliderDesc.trimesh(colPos, new Uint32Array(colIdx))
      .setFriction(road.type === 'dirt' ? 0.85 : 0.98)
      .setRestitution(0.04);
    world.createCollider(triDesc, staticBody);
  }

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the redesigned open world inspired by images.jpg:
 * - Chunked LOD displaced terrain + coastal water
 * - Curved highways, coastal bridge, city grid, village lanes, mountain switchbacks
 * - Multi-species alpha-cutout vegetation & dense mountain conifer forests
 * - Multi-part architectural buildings + functional/enterable landmarks
 * - Environmental life: streetlights, guardrails, signs, parked cars, benches
 */
export function buildOpenWorld(scene, RAPIER, world, maxAnisotropy) {
  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const addBoxCollider = (x, y, z, hx, hy, hz, friction = 0.3, restitution = 0.15) => {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setFriction(friction)
      .setRestitution(restitution);
    world.createCollider(desc, staticBody);
  };

  // --- 1. Chunked LOD Terrain + Displacement + Physics Colliders ---
  const chunkedTerrain = new ChunkedTerrainManager(scene, RAPIER, world, staticBody, maxAnisotropy);

  // --- 2. Curved Road Network (City, Highways, Coastal Bridge, Village, Dirt, Touge) ---
  const roadMatCache = new Map();
  const dirtPBR = createGroundPBRMaps('dirt', 1, 1, maxAnisotropy);
  const dirtRoadMat = new THREE.MeshStandardMaterial({
    map: dirtPBR.map,
    normalMap: dirtPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: dirtPBR.roughnessMap,
    aoMap: dirtPBR.aoMap,
    aoMapIntensity: 0.5,
    roughness: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const getRoadMat = (type) => {
    if (type === 'dirt') return dirtRoadMat;
    if (!roadMatCache.has(type)) {
      const pbr = createRoadPBRMaps(type, 16, maxAnisotropy);
      const rMat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: pbr.roughnessMap,
        aoMap: pbr.aoMap,
        aoMapIntensity: 0.45,
        roughness: type === 'village' ? 0.94 : 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      applyValeRoadShader(rMat);
      roadMatCache.set(type, rMat);
    }
    return roadMatCache.get(type);
  };

  // Soft Vale-style gravel shoulder material beneath expressways, touge & rural roads
  const shoulderPBR = createGroundPBRMaps('gravel', 1, 1, maxAnisotropy);
  const shoulderMat = new THREE.MeshStandardMaterial({
    map: shoulderPBR.map,
    normalMap: shoulderPBR.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    color: 0x8b867d,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  // Fallen cherry-blossom petal carpet overlay (forza-horizon-6.webp signature!)
  const petalCarpetMat = new THREE.MeshStandardMaterial({
    map: createFallenPetalCarpetTexture(),
    transparent: true,
    roughness: 0.88,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const roadPhysics = { RAPIER, world, staticBody };
  for (const road of ROAD_PATHS) {
    if (road.id === 'horizon_circuit') continue;
    // Render subtle gravel shoulder verge under paved non-city roads
    if (road.type !== 'dirt' && road.design !== 'bridge' && road.type !== 'city') {
      scene.add(buildCurvedRoadMesh(road, shoulderMat, 2.2, -0.055));
    }
    // Attach exact smooth Rapier roadbed collider to every drivable road!
    scene.add(buildCurvedRoadMesh(road, getRoadMat(road.type), 0, 0, roadPhysics));

    // Drifting carpets of fallen pink cherry blossom petals along Sakura roads!
    if (road.id === 'city_sakura_ave' || road.id === 'city_center_ave' || road.id === 'village_sakura_loop') {
      scene.add(buildCurvedRoadMesh(road, petalCarpetMat, 0.2, 0.032));
    }
  }

  // --- Real-Life Circular Roundabouts (Carriageway Ring + Raised Granite Island + Floral Core) ---
  const rbRoadMat = getRoadMat('city');
  const rbCurbMat = new THREE.MeshStandardMaterial({ color: 0x767d84, roughness: 0.94, metalness: 0.0 });
  const rbGrassMat = new THREE.MeshStandardMaterial({ color: 0x3b4e2b, roughness: 0.96 });
  const rbShrubMat = new THREE.MeshStandardMaterial({ color: 0x2d4224, roughness: 0.92 });
  const rbFlowerMat = new THREE.MeshStandardMaterial({ color: 0xb97a8e, roughness: 0.94 });

  for (const rb of ROUNDABOUTS) {
    const ry = rb.baseY;
    // 3-lane circular tarmac carriageway (matches incoming road p.y cleanly!)
    const ringGeo = new THREE.RingGeometry(rb.innerR, rb.outerR + 0.6, 56).rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, rbRoadMat);
    ringMesh.position.set(rb.x, ry + 0.042, rb.z);
    ringMesh.receiveShadow = true;
    scene.add(ringMesh);

    // Exact Rapier trimesh collider for the roundabout carriageway ring flush with incoming roads!
    {
      const rPos = ringGeo.attributes.position.array;
      const worldVerts = new Float32Array(rPos.length);
      for (let i = 0; i < rPos.length; i += 3) {
        worldVerts[i] = rPos[i] + rb.x;
        worldVerts[i + 1] = rPos[i + 1] + ry + 0.042;
        worldVerts[i + 2] = rPos[i + 2] + rb.z;
      }
      const rIndices = new Uint32Array(ringGeo.index.array);
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(worldVerts, rIndices)
          .setFriction(0.98)
          .setRestitution(0.04),
        staticBody
      );
    }

    const yieldRing = new THREE.Mesh(
      new THREE.RingGeometry(rb.outerR - 0.8, rb.outerR - 0.3, 56).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72 })
    );
    yieldRing.position.set(rb.x, ry + 0.056, rb.z);
    scene.add(yieldRing);

    // Raised weathered granite curb island (solid collider!)
    const island = new THREE.Mesh(new THREE.CylinderGeometry(rb.innerR - 0.3, rb.innerR + 0.2, 0.55, 32), rbCurbMat);
    island.position.set(rb.x, ry + 0.32, rb.z);
    island.castShadow = true;
    island.receiveShadow = true;
    scene.add(island);

    world.createCollider(
      RAPIER.ColliderDesc.cylinder(0.65, rb.innerR)
        .setTranslation(rb.x, ry + 0.65, rb.z)
        .setFriction(0.28)
        .setRestitution(0.14),
      staticBody
    );

    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(rb.innerR - 1.1, rb.innerR - 1.1, 0.22, 28), rbGrassMat);
    lawn.position.set(rb.x, ry + 0.64, rb.z);
    lawn.receiveShadow = true;
    scene.add(lawn);

    // Landscaped stepped garden mound + stone plinth + subtle low floral clusters
    const shrubMound = new THREE.Mesh(new THREE.CylinderGeometry(rb.innerR * 0.48, rb.innerR * 0.62, 0.85, 16), rbShrubMat);
    shrubMound.position.set(rb.x, ry + 1.05, rb.z);
    shrubMound.castShadow = true;
    scene.add(shrubMound);

    const floral = new THREE.Mesh(new THREE.CylinderGeometry(rb.innerR * 0.54, rb.innerR * 0.56, 0.24, 18), rbFlowerMat);
    floral.position.set(rb.x, ry + 0.78, rb.z);
    scene.add(floral);

    const monument = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.55, 2.8, 12), rbCurbMat);
    monument.position.set(rb.x, ry + 2.45, rb.z);
    monument.castShadow = true;
    scene.add(monument);
  }

  // --- Grade-Separated Expressway Overpass Spans (Concrete Decks + Piers) ---
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x8f98a2, roughness: 0.90 });
  for (const op of OVERPASSES) {
    const oy = getTerrainHeight(op.x, op.z);
    const grp = new THREE.Group();
    grp.position.set(op.x, oy, op.z);
    grp.rotation.y = op.yaw;

    // Arch/sign frame overhead indicating grade-separated expressway portal
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, op.height + 1.2, op.length * 0.72), pierMat);
      pier.position.set(side * (op.width * 0.5 + 1.6), (op.height + 1.2) * 0.5, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      grp.add(pier);

      const px = op.x + Math.cos(op.yaw) * side * (op.width * 0.5 + 1.6);
      const pz = op.z - Math.sin(op.yaw) * side * (op.width * 0.5 + 1.6);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, op.yaw, 0, 'YXZ'));
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.95, (op.height + 1.2) * 0.5, op.length * 0.36)
          .setTranslation(px, oy + (op.height + 1.2) * 0.5, pz)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.2)
          .setRestitution(0.14),
        staticBody
      );
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(op.width + 5.2, 1.4, 24), pierMat);
    lintel.position.set(0, op.height + 1.2, 0);
    lintel.castShadow = true;
    grp.add(lintel);
    scene.add(grp);
  }

  // City intersection tarmac pads & crisp unburied crosswalks
  const junctionMat = new THREE.MeshStandardMaterial({
    color: 0x2b3038,
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const crosswalkMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaf0,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // Painted white straight/turn road arrow decal texture (zero z-fighting)
  const makeRoadArrowTex = () => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);
    ctx.fillStyle = 'rgba(232, 236, 242, 0.78)';
    ctx.beginPath();
    ctx.moveTo(64, 18);
    ctx.lineTo(106, 98);
    ctx.lineTo(78, 98);
    ctx.lineTo(78, 236);
    ctx.lineTo(50, 236);
    ctx.lineTo(50, 98);
    ctx.lineTo(22, 98);
    ctx.closePath();
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const arrowDecalMat = new THREE.MeshStandardMaterial({
    map: makeRoadArrowTex(),
    transparent: true,
    roughness: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const arrowGeo = new THREE.PlaneGeometry(1.85, 4.2).rotateX(-Math.PI / 2);

  for (const inter of INTERSECTIONS) {
    if (inter.id.startsWith('int_rb') || inter.id === 'int_foothill') continue; // Roundabouts have their own circular ring & center island!
    const roadSample = searchRoadSurface(inter.x, inter.z);
    const iy = roadSample.road ? roadSample.roadY : getTerrainHeight(inter.x, inter.z) + 0.16;
    const size = inter.z < 200 ? 15 : 21;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), junctionMat);
    pad.position.set(inter.x, iy + 0.038, inter.z);
    pad.receiveShadow = true;
    scene.add(pad);

    if (inter.hasLights) {
      // Crosswalk zebra stripes + crisp painted stop bars + straight lane arrows!
      for (let i = -3; i <= 3; i++) {
        const stripeS = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 2.2).rotateX(-Math.PI / 2), crosswalkMat);
        stripeS.position.set(inter.x + i * 1.4, iy + 0.048, inter.z + 10.6);
        scene.add(stripeS);
        const stripeN = stripeS.clone();
        stripeN.position.set(inter.x + i * 1.4, iy + 0.048, inter.z - 10.6);
        scene.add(stripeN);
      }
      // Solid stop bars ahead of crosswalks (NS & EW)
      const stopNS = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 0.55).rotateX(-Math.PI / 2), crosswalkMat);
      stopNS.position.set(inter.x + 4.4, iy + 0.049, inter.z + 12.6);
      const stopN = stopNS.clone();
      stopN.position.set(inter.x - 4.4, iy + 0.049, inter.z - 12.6);
      scene.add(stopNS, stopN);

      const stopE = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 8.2).rotateX(-Math.PI / 2), crosswalkMat);
      stopE.position.set(inter.x + 12.6, iy + 0.049, inter.z - 4.4);
      const stopW = stopE.clone();
      stopW.position.set(inter.x - 12.6, iy + 0.049, inter.z + 4.4);
      scene.add(stopE, stopW);

      // Painted incoming lane arrows
      const arrowS = new THREE.Mesh(arrowGeo, arrowDecalMat);
      arrowS.position.set(inter.x + 4.4, iy + 0.049, inter.z + 17.5);
      const arrowN = new THREE.Mesh(arrowGeo, arrowDecalMat);
      arrowN.position.set(inter.x - 4.4, iy + 0.049, inter.z - 17.5);
      arrowN.rotation.y = Math.PI;
      scene.add(arrowS, arrowN);
    }
  }

  // Interlocking stone/brick paver sidewalk blocks + rounded granite curbs, bollards & hedges (Image 3!)
  const sidewalkPBR = createPaverSidewalkPBRMaps(24, 22, maxAnisotropy);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c8,
    map: sidewalkPBR.map,
    normalMap: sidewalkPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: sidewalkPBR.roughnessMap,
    aoMap: sidewalkPBR.aoMap,
    aoMapIntensity: 0.65,
    roughness: 0.94,
    metalness: 0.0,
  });
  const curbGraniteMat = new THREE.MeshStandardMaterial({ color: 0x9ca0a4, roughness: 0.88, metalness: 0.02 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x20262e, metalness: 0.72, roughness: 0.36 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2e5026, roughness: 0.94 });

  const cityBlocks = [
    // Core 4 landmark blocks (Dealership, Workshop, Fuel, Sakura Bistro, Skyscrapers)
    { x: -91, z: 540, w: 152, d: 134, hedge: true },
    { x: 91, z: 540, w: 152, d: 134, hedge: true },
    { x: -91, z: 380, w: 152, d: 134, hedge: true },
    { x: 91, z: 380, w: 152, d: 134, hedge: true },
    // South Downtown waterfront strip (between z=620 and z=695)
    { x: -91, z: 658, w: 152, d: 52, hedge: false },
    { x: 91, z: 658, w: 152, d: 52, hedge: false },
    { x: -220, z: 658, w: 60, d: 52, hedge: false },
    { x: 225, z: 658, w: 70, d: 52, hedge: false },
    { x: 320, z: 658, w: 80, d: 52, hedge: false },
    // West Midtown blocks (x between -260 and -180)
    { x: -220, z: 342, w: 60, d: 64, hedge: false },
    { x: -220, z: 422, w: 60, d: 54, hedge: false },
    { x: -220, z: 500, w: 60, d: 58, hedge: false },
    { x: -220, z: 580, w: 60, d: 58, hedge: false },
    // East Midtown inner blocks (x between 180 and 270)
    { x: 225, z: 342, w: 70, d: 64, hedge: false },
    { x: 225, z: 422, w: 70, d: 54, hedge: false },
    { x: 225, z: 500, w: 70, d: 58, hedge: false },
    { x: 225, z: 580, w: 70, d: 58, hedge: false },
    // East Midtown outer blocks (x between 270 and 370)
    { x: 320, z: 342, w: 80, d: 64, hedge: false },
    { x: 320, z: 422, w: 80, d: 54, hedge: false },
    { x: 320, z: 500, w: 80, d: 58, hedge: false },
    { x: 320, z: 580, w: 80, d: 58, hedge: false },
  ];
  const bollardPts = [];
  const hedgeSegments = [];

  for (const bc of cityBlocks) {
    const sy = 1.8;
    const hw = bc.w * 0.5;
    const hd = bc.d * 0.5;
    const sw = new THREE.Mesh(new THREE.BoxGeometry(bc.w, 0.14, bc.d), sidewalkMat);
    sw.position.set(bc.x, sy - 0.04, bc.z);
    sw.receiveShadow = true;
    scene.add(sw);

    // Light granite curb framing all 4 edges + rounded corner curb fillets!
    for (const s of [-1, 1]) {
      const curbEW = new THREE.Mesh(new THREE.BoxGeometry(bc.w + 0.6, 0.18, 0.45), curbGraniteMat);
      curbEW.position.set(bc.x, sy - 0.02, bc.z + s * (hd + 0.1));
      curbEW.receiveShadow = true;
      scene.add(curbEW);
      const curbNS = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, bc.d + 0.6), curbGraniteMat);
      curbNS.position.set(bc.x + s * (hw + 0.1), sy - 0.02, bc.z);
      curbNS.receiveShadow = true;
      scene.add(curbNS);
    }
    const cornerFilletGeo = new THREE.CylinderGeometry(1.9, 1.9, 0.17, 10);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fillet = new THREE.Mesh(cornerFilletGeo, curbGraniteMat);
        fillet.position.set(bc.x + sx * (hw - 1.5), sy - 0.025, bc.z + sz * (hd - 1.5));
        fillet.receiveShadow = true;
        scene.add(fillet);
      }
    }

    if (bc.hedge) {
      for (let dx = -hw + 8; dx <= hw - 8; dx += 14) {
        if (Math.abs(dx) < 16) continue;
        bollardPts.push({ x: bc.x + dx, z: bc.z + hd - 1.4, y: sy + 0.03 });
        bollardPts.push({ x: bc.x + dx, z: bc.z - hd + 1.4, y: sy + 0.03 });
      }
      for (const sz of [-hd + 11, hd - 11]) {
        hedgeSegments.push({ x: bc.x - 42, z: bc.z + sz, y: sy + 0.48, w: 30, d: 1.5 });
        hedgeSegments.push({ x: bc.x + 42, z: bc.z + sz, y: sy + 0.48, w: 30, d: 1.5 });
      }
    }
  }

  // Instanced cast-iron sidewalk bollards + trimmed boxwood hedges (only 2 draw calls!)
  const tmpDummy = new THREE.Object3D();
  if (bollardPts.length > 0) {
    const bolGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.88, 8);
    const bolInst = new THREE.InstancedMesh(bolGeo, bollardMat, bollardPts.length);
    bollardPts.forEach((bp, i) => {
      tmpDummy.position.set(bp.x, bp.y + 0.44, bp.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(1, 1, 1);
      tmpDummy.updateMatrix();
      bolInst.setMatrixAt(i, tmpDummy.matrix);
    });
    scene.add(bolInst);
  }
  if (hedgeSegments.length > 0) {
    const hedgeGeo = new THREE.BoxGeometry(1, 0.92, 1);
    const hedgeInst = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedgeSegments.length);
    hedgeSegments.forEach((hs, i) => {
      tmpDummy.position.set(hs.x, hs.y, hs.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(hs.w, 1, hs.d);
      tmpDummy.updateMatrix();
      hedgeInst.setMatrixAt(i, tmpDummy.matrix);
    });
    hedgeInst.castShadow = true;
    hedgeInst.receiveShadow = true;
    scene.add(hedgeInst);
  }

  // --- 3. Multi-Part Buildings & Functional Locations (with Parallax Window Interior Mapping!) ---
  const applyParallaxWindowShader = (mat) => {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWinWPos;
           varying vec3 vWinWNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vWinWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vWinWNorm = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWinWPos;
           varying vec3 vWinWNorm;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Cheap parallax interior-mapping rooms behind bright facade windows!
           float winMask = step(0.12, max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)));
           if (winMask > 0.5 && abs(vWinWNorm.y) < 0.5) {
             vec3 vToCam = normalize(cameraPosition - vWinWPos);
             vec2 roomUV = fract(vec2(vWinWPos.x + vWinWPos.z, vWinWPos.y) * 0.28 + vToCam.xy * 0.16);
             float ceilLight = smoothstep(0.65, 0.92, roomUV.y);
             float blinds = 0.86 + 0.14 * sin(roomUV.y * 28.0);
             float floorShade = mix(0.62, 1.18, ceilLight) * blinds;
             totalEmissiveRadiance *= floorShade;
           }`
        );
    };
    mat.customProgramCacheKey = () => 'facade_parallax_interior_v1';
  };

  const facadeMats = [0, 1, 2, 3].map((v) => {
    const bPBR = createBuildingPBRMaps(v, maxAnisotropy);
    const bm = new THREE.MeshStandardMaterial({
      map: bPBR.map,
      normalMap: bPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: bPBR.roughnessMap,
      metalnessMap: bPBR.metalnessMap,
      aoMap: bPBR.aoMap,
      aoMapIntensity: 0.5,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: bPBR.emissiveMap,
      emissiveIntensity: 0.32,
      roughness: 0.92,
      metalness: 0.85,
      envMapIntensity: 1.35,
    });
    applyParallaxWindowShader(bm);
    return bm;
  });

  const buildingRegistry = buildWorldArchitecture(scene, addBoxCollider, facadeMats, { RAPIER, world, staticBody });

  // --- 4. Traffic Lights at Signalized City Intersections ---
  const trafficLights = [];
  const tlPoleMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.6, roughness: 0.4 });
  const redLensMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.2 });
  const amberLensMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 2.2 });
  const greenLensMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 2.2 });

  for (const inter of INTERSECTIONS) {
    if (!inter.hasLights) continue;
    const iy = getTerrainHeight(inter.x, inter.z);
    for (const [ox, oz] of [[-11, -11], [11, 11]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), tlPoleMat);
      pole.position.set(inter.x + ox, iy + 3.1, inter.z + oz);
      scene.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 0.16), tlPoleMat);
      arm.position.set(inter.x + ox * 0.84, iy + 5.8, inter.z + oz);
      scene.add(arm);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.45), tlPoleMat);
      housing.position.set(inter.x + ox * 0.72, iy + 5.35, inter.z + oz);
      scene.add(housing);

      const isNS = ox < 0;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.56), isNS ? greenLensMat : redLensMat);
      lens.position.set(inter.x + ox * 0.72, iy + (isNS ? 4.95 : 5.75), inter.z + oz);
      scene.add(lens);

      trafficLights.push({
        x: inter.x,
        z: inter.z,
        baseY: iy,
        axis: isNS ? 'NS' : 'EW',
        lens,
        redMat: redLensMat,
        amberMat: amberLensMat,
        greenMat: greenLensMat,
      });

      // Solid traffic light pole collider
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(3.1, 0.22)
          .setTranslation(inter.x + ox, iy + 3.1, inter.z + oz)
          .setFriction(0.3)
          .setRestitution(0.15),
        staticBody
      );
    }
  }

  // --- 5. Instanced Streetlights, Guardrails, Medians, Parked Cars & Street Props ---
  // Exact distance test against every OTHER road so dividers/medians/poles NEVER cross
  // or merge into intersecting highways, ramps, village lanes, dirt trails, or roundabouts!
  const isBlockedByOtherRoad = (x, z, ownRoadId, extraPad) => {
    for (const rb of ROUNDABOUTS) {
      if (Math.hypot(x - rb.x, z - rb.z) < rb.outerR + extraPad + 4.0) return true;
    }
    for (const inter of INTERSECTIONS) {
      if (Math.hypot(x - inter.x, z - inter.z) < 15.0 + extraPad * 0.6) return true;
    }
    for (const other of ROAD_PATHS) {
      if (other.id === ownRoadId) continue;
      const maxD = other.width * 0.5 + extraPad;
      const maxD2 = maxD * maxD;
      const opts = other.points;
      for (let j = 0; j < opts.length - 1; j++) {
        const oa = opts[j];
        const ob = opts[j + 1];
        const vx = ob.x - oa.x;
        const vz = ob.z - oa.z;
        const lenSq = vx * vx + vz * vz || 0.0001;
        const t = Math.max(0, Math.min(1, ((x - oa.x) * vx + (z - oa.z) * vz) / lenSq));
        const dx = x - (oa.x + vx * t);
        const dz = z - (oa.z + vz * t);
        if (dx * dx + dz * dz < maxD2) return true;
      }
    }
    return false;
  };

  // Helper checking midpoint AND both ends of a divider segment so tips never protrude into lanes
  const isSegmentClear = (ax, az, bx, bz, ownRoadId, extraPad) => {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    return (
      !isBlockedByOtherRoad(mx, mz, ownRoadId, extraPad) &&
      !isBlockedByOtherRoad(ax, az, ownRoadId, extraPad) &&
      !isBlockedByOtherRoad(bx, bz, ownRoadId, extraPad)
    );
  };

  const streetLights = [];
  const barrierRuns = [];
  const medianRuns = [];
  const barrierPosts = [];
  const placedBarrierPts = [];

  for (const road of ROAD_PATHS) {
    if (road.id === 'horizon_circuit' || road.id === 'circuit_access') continue;
    const pts = road.points;
    if (road.type === 'city') {
      for (let i = 1; i < pts.length; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        const sx = p.x + nx * (road.width * 0.5 + 1.6);
        const sz = p.z + nz * (road.width * 0.5 + 1.6);
        if (!isBlockedByOtherRoad(sx, sz, road.id, 3.0)) {
          streetLights.push({ x: sx, z: sz, y: p.y ?? getTerrainHeight(sx, sz), yaw: Math.atan2(nx, nz) });
        }
      }
    } else if (road.type === 'highway' || road.design === 'touge') {
      for (let i = 1; i < pts.length - 1; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        if (road.type === 'highway') {
          const sx = p.x - nx * (road.width * 0.5 + 2.8);
          const sz = p.z - nz * (road.width * 0.5 + 2.8);
          if (!isBlockedByOtherRoad(sx, sz, road.id, 3.5)) {
            streetLights.push({ x: sx, z: sz, y: p.y ?? getTerrainHeight(sx, sz), yaw: Math.atan2(-nx, -nz) });
          }
        }
      }

      const bOff = road.width * 0.5 + 1.08;
      // Continuous seamless side W-beam guardrail runs (split cleanly at junctions!)
      for (const side of [-1, 1]) {
        let activeRun = null;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const segLen = Math.hypot(b.x - a.x, b.z - a.z);
          if (segLen < 0.5) continue;
          const anx = -a.tz;
          const anz = a.tx;
          const bnx = -b.tz;
          const bnz = b.tx;
          const lax = a.x + anx * side * bOff;
          const laz = a.z + anz * side * bOff;
          const lbx = b.x + bnx * side * bOff;
          const lbz = b.z + bnz * side * bOff;
          const lmx = (lax + lbx) * 0.5;
          const lmz = (laz + lbz) * 0.5;

          let blocked = !isSegmentClear(lax, laz, lbx, lbz, road.id, 4.2);
          if (!blocked) {
            for (let k = 0; k < placedBarrierPts.length; k++) {
              const pb = placedBarrierPts[k];
              if (pb.roadId === road.id) continue;
              const dx = lmx - pb.x;
              const dz = lmz - pb.z;
              if (dx * dx + dz * dz < 20) {
                blocked = true;
                break;
              }
            }
          }

          if (blocked) {
            if (activeRun && activeRun.length >= 2) barrierRuns.push(activeRun);
            activeRun = null;
            continue;
          }

          placedBarrierPts.push({ x: lmx, z: lmz, roadId: road.id });
          const ya = (a.y ?? getTerrainHeight(a.x, a.z)) + 0.11;
          const yb = (b.y ?? getTerrainHeight(b.x, b.z)) + 0.11;
          if (!activeRun) {
            activeRun = [{ x: lax, y: ya, z: laz, nx: anx * side, nz: anz * side }];
            barrierPosts.push({ x: lax, y: ya, z: laz, yaw: Math.atan2(b.x - a.x, b.z - a.z) });
          }
          activeRun.push({ x: lbx, y: yb, z: lbz, nx: bnx * side, nz: bnz * side });
          barrierPosts.push({ x: lbx, y: yb, z: lbz, yaw: Math.atan2(b.x - a.x, b.z - a.z) });
        }
        if (activeRun && activeRun.length >= 2) barrierRuns.push(activeRun);
      }

      // Continuous seamless flared concrete Jersey median runs (zero blocky gaps!)
      if (road.median) {
        let activeMed = null;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const segLen = Math.hypot(b.x - a.x, b.z - a.z);
          if (segLen < 0.5) continue;
          const clear = isSegmentClear(a.x, a.z, b.x, b.z, road.id, 9.5);
          if (!clear) {
            if (activeMed && activeMed.length >= 2) medianRuns.push(activeMed);
            activeMed = null;
            continue;
          }
          const ya = (a.y ?? getTerrainHeight(a.x, a.z)) + 0.11;
          const yb = (b.y ?? getTerrainHeight(b.x, b.z)) + 0.11;
          if (!activeMed) {
            activeMed = [{ x: a.x, y: ya, z: a.z, nx: -a.tz, nz: a.tx }];
          }
          activeMed.push({ x: b.x, y: yb, z: b.z, nx: -b.tz, nz: b.tx });
        }
        if (activeMed && activeMed.length >= 2) medianRuns.push(activeMed);
      }
    }
  }

  // Wide overhead highway gantry boards anchored PERPENDICULAR to each road spline!
  // Both steel portal frame & green sign truss are explicitly BROADER than road.width!
  const makeWideGantryTex = (topText, bottomText, laneCount) => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 192;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0c5c39';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = '#f2f5f7';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 1000, 168);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 52px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(topText, 512, 74);
    ctx.font = '600 34px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillStyle = '#d8f3dc';
    ctx.fillText(bottomText, 512, 126);

    // Crisp lane down-arrows spaced evenly across the full road span
    const arrows = Math.max(2, Math.min(6, laneCount));
    ctx.font = 'bold 34px sans-serif';
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < arrows; i++) {
      const ax = 120 + (i / (arrows - 1 || 1)) * 784;
      ctx.fillText('↓', ax, 166);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  const addRoadGantry = (roadId, fracT, topText, bottomText) => {
    const road = ROAD_PATHS.find((r) => r.id === roadId);
    if (!road || road.points.length < 3) return;
    const idx = Math.max(1, Math.min(road.points.length - 2, Math.floor(road.points.length * fracT)));
    const p = road.points[idx];
    const prev = road.points[idx - 1];
    const next = road.points[idx + 1];
    const tLen = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
    const tx = (next.x - prev.x) / tLen;
    const tz = (next.z - prev.z) / tLen;
    const yaw = Math.atan2(tx, tz);
    const roadY = (p.y ?? getTerrainHeight(p.x, p.z)) + 0.11;

    // Guaranteed broader than the full road carriageway on every single expressway!
    const postOffset = road.width * 0.5 + 3.6;
    const portalSpan = postOffset * 2;
    const boardWidth = road.width + 2.4;

    const grp = new THREE.Group();
    grp.position.set(p.x, roadY, p.z);
    grp.rotation.y = yaw;
    const gMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, metalness: 0.70, roughness: 0.36 });

    for (const side of [-1, 1]) {
      const px = p.x + Math.cos(yaw) * side * postOffset;
      const pz = p.z - Math.sin(yaw) * side * postOffset;
      const groundY = getTerrainHeight(px, pz);
      const legBottom = Math.min(0, groundY - roadY - 2.0);
      const legH = 10.6 - legBottom;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.85, legH, 0.85), gMat);
      post.position.set(side * postOffset, legBottom + legH * 0.5, 0);
      post.castShadow = true;
      grp.add(post);

      // Solid pillar collider placed safely outside road edges
      addBoxCollider(px, roadY + legBottom + legH * 0.5, pz, 0.45, legH * 0.5, 0.45, 0.3, 0.15);
    }

    // Twin horizontal overhead steel truss beams spanning wider than road.width
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(portalSpan + 1.8, 0.55, 0.65), gMat);
    barTop.position.set(0, 10.4, 0);
    const barBot = new THREE.Mesh(new THREE.BoxGeometry(portalSpan + 1.8, 0.55, 0.65), gMat);
    barBot.position.set(0, 7.2, 0);
    grp.add(barTop, barBot);

    // Wide green highway board spanning beyond carriageway width!
    const boardTex = makeWideGantryTex(topText, bottomText, road.lanes || 6);
    const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.38 });
    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(boardWidth, 3.6, 0.35), gMat);
    backBoard.position.set(0, 8.8, 0);
    backBoard.castShadow = true;
    grp.add(backBoard);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(boardWidth - 0.2, 3.45), boardMat);
    face.position.set(0, 8.8, 0.20);
    const backFace = face.clone();
    backFace.rotation.y = Math.PI;
    backFace.position.set(0, 8.8, -0.20);
    grp.add(face, backFace);
    scene.add(grp);
  };

  addRoadGantry('express_central', 0.08, '↑ EXPRESSWAY · ALPINE PASS', 'EXIT 1: SAKURA / COAST');
  addRoadGantry('express_central', 0.90, '↑ ALPINE TOUGE SUMMIT', 'ELEVATION 1,840M');
  addRoadGantry('express_coastal_east', 0.45, '↑ BAYSHORE EXPRESSWAY', 'COASTAL ROTARY & BRIDGE');
  addRoadGantry('express_coastal_north', 0.42, '↑ NORTH COAST EXPRESSWAY', 'ALPINE HUB 1.4 KM');
  addRoadGantry('express_west_ring', 0.25, '↑ HORIZON EXPRESSWAY', 'DOME & FAR-WEST LOOP');
  addRoadGantry('express_west_ring', 0.72, '↑ ALPINE FOOTHILL HUB', 'MOUNTAIN PASS AHEAD');
  addRoadGantry('se_island_bridge', 0.22, '↑ BAYSHORE SUSPENSION BRIDGE', 'EMERALD ISLAND 1.2 KM');

  const dummy = new THREE.Object3D();

  // --- Ornate Cast-Iron Twin-Lantern Vintage Streetlamps (Images 3 & 6!) ---
  const slPoleGeo = new THREE.CylinderGeometry(0.10, 0.18, 6.8, 8);
  const slPoleMat = new THREE.MeshStandardMaterial({ color: 0x181c22, metalness: 0.78, roughness: 0.36 });
  const slBaseGeo = new THREE.CylinderGeometry(0.24, 0.34, 0.95, 8);
  const slArmGeo = new THREE.BoxGeometry(2.0, 0.14, 0.14);
  const slCapGeo = new THREE.ConeGeometry(0.32, 0.28, 6);
  const slBrassMat = new THREE.MeshStandardMaterial({ color: 0x9a7a3a, metalness: 0.85, roughness: 0.32 });
  const slHeadGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.52, 6);
  const slHeadMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffb347,
    emissiveIntensity: 2.0,
    roughness: 0.18,
  });

  const slPoles = new THREE.InstancedMesh(slPoleGeo, slPoleMat, streetLights.length);
  const slBases = new THREE.InstancedMesh(slBaseGeo, slPoleMat, streetLights.length);
  const slArms = new THREE.InstancedMesh(slArmGeo, slPoleMat, streetLights.length);
  const slHeads = new THREE.InstancedMesh(slHeadGeo, slHeadMat, streetLights.length * 2);
  const slCaps = new THREE.InstancedMesh(slCapGeo, slBrassMat, streetLights.length * 2);

  // Warm radial amber sidewalk glow pool decal under every vintage lamp (zero dynamic PointLight cost!)
  const poolTex = createWarmLampPoolTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const poolGeo = new THREE.PlaneGeometry(7.8, 7.8).rotateX(-Math.PI / 2);
  const slPools = new THREE.InstancedMesh(poolGeo, poolMat, streetLights.length);

  streetLights.forEach((sl, i) => {
    const sy = sl.y ?? getTerrainHeight(sl.x, sl.z);
    const cosY = Math.cos(sl.yaw);
    const sinY = Math.sin(sl.yaw);

    dummy.position.set(sl.x, sy + 3.4, sl.z);
    dummy.rotation.set(0, sl.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slPoles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x, sy + 0.48, sl.z);
    dummy.updateMatrix();
    slBases.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x, sy + 6.35, sl.z);
    dummy.updateMatrix();
    slArms.setMatrixAt(i, dummy.matrix);

    // Twin ornate glowing amber lanterns with brass crowns
    for (let k = 0; k < 2; k++) {
      const off = k === 0 ? -0.92 : 0.92;
      const lx = sl.x + off * cosY;
      const lz = sl.z - off * sinY;
      dummy.position.set(lx, sy + 6.72, lz);
      dummy.rotation.set(0, sl.yaw, 0);
      dummy.updateMatrix();
      slHeads.setMatrixAt(i * 2 + k, dummy.matrix);

      dummy.position.set(lx, sy + 7.10, lz);
      dummy.updateMatrix();
      slCaps.setMatrixAt(i * 2 + k, dummy.matrix);
    }

    dummy.position.set(sl.x, sy + 0.09, sl.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    slPools.setMatrixAt(i, dummy.matrix);

    // Solid streetlight pole collider
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(3.5, 0.22)
        .setTranslation(sl.x, sy + 3.5, sl.z)
        .setFriction(0.28)
        .setRestitution(0.15),
      staticBody
    );
  });
  scene.add(slPoles);
  scene.add(slBases);
  scene.add(slArms);
  scene.add(slHeads);
  scene.add(slCaps);
  scene.add(slPools);

  // --- Japanese Wooden Utility Poles + Crossarms + Sagging Power Wires (Image 7!) ---
  {
    const poleSpots = [];
    const wireGeos = [];
    const utilityRoads = ROAD_PATHS.filter(
      (r) => r.id === 'village_sakura_loop' || r.id === 'valley_sakura_east' || r.id === 'city_sakura_ave'
    );
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b3128, roughness: 0.92 });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x181b20 });

    for (const road of utilityRoads) {
      const pts = road.points;
      let prevTop = null;
      for (let i = 2; i < pts.length - 1; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        const px = p.x - nx * (road.width * 0.5 + 2.4);
        const pz = p.z - nz * (road.width * 0.5 + 2.4);
        if (isBlockedByOtherRoad(px, pz, road.id, 3.0)) {
          prevTop = null;
          continue;
        }
        const py = p.y ?? getTerrainHeight(px, pz);
        const yaw = Math.atan2(nx, nz);
        poleSpots.push({ x: px, y: py, z: pz, yaw });

        const currTop = new THREE.Vector3(px, py + 8.6, pz);
        if (prevTop && prevTop.distanceTo(currTop) < 75) {
          for (const wireOff of [-0.75, 0.75]) {
            const pA = prevTop.clone().add(new THREE.Vector3(nx * wireOff, 0, nz * wireOff));
            const pB = currTop.clone().add(new THREE.Vector3(nx * wireOff, 0, nz * wireOff));
            const mid = pA.clone().lerp(pB, 0.5);
            mid.y -= 1.05; // Natural catenary power-line sag
            const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
            wireGeos.push(curve.getPoints(6));
          }
        }
        prevTop = currTop;
      }
    }

    if (poleSpots.length > 0) {
      const uPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 9.2, 6), poleMat, poleSpots.length);
      const uArmInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.16, 0.16), poleMat, poleSpots.length);
      poleSpots.forEach((ps, i) => {
        dummy.position.set(ps.x, ps.y + 4.6, ps.z);
        dummy.rotation.set(0, ps.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        uPoleInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(ps.x, ps.y + 8.6, ps.z);
        dummy.updateMatrix();
        uArmInst.setMatrixAt(i, dummy.matrix);
      });
      scene.add(uPoleInst);
      scene.add(uArmInst);

      // Single batched LineSegments draw call for ALL sagging overhead wires!
      const linePos = [];
      for (const poly of wireGeos) {
        for (let k = 0; k < poly.length - 1; k++) {
          linePos.push(poly[k].x, poly[k].y, poly[k].z, poly[k + 1].x, poly[k + 1].y, poly[k + 1].z);
        }
      }
      if (linePos.length > 0) {
        const wireBuf = new THREE.BufferGeometry();
        wireBuf.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
        scene.add(new THREE.LineSegments(wireBuf, wireMat));
      }
    }
  }

  // --- Smooth Continuous Lofted Concrete Jersey Medians & Corrugated W-Beam Guardrails ---
  // Replaces disconnected box segments with seamless curved ribbons + tapered crash-cushion ends!
  const buildSmoothBarrierRuns = (runs, profile, mat, colliderHalfW, colliderHalfH, colliderOffsetY, isClosedProfile = true) => {
    if (runs.length === 0) return;
    const positions = [];
    const indices = [];
    const pLen = profile.length;
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    for (const run of runs) {
      if (run.length < 2) continue;
      const baseVertex = positions.length / 3;

      for (let i = 0; i < run.length; i++) {
        const pt = run[i];
        // Taper the very first and last cross-section down slightly like real flared highway terminals!
        const endTaper = i === 0 || i === run.length - 1 ? 0.52 : 1.0;
        const wTaper = i === 0 || i === run.length - 1 ? 0.72 : 1.0;
        for (let k = 0; k < pLen; k++) {
          const [lat, h] = profile[k];
          positions.push(
            pt.x + pt.nx * lat * wTaper,
            pt.y + (h > 0 ? h * endTaper : h),
            pt.z + pt.nz * lat * wTaper
          );
        }

        if (i < run.length - 1) {
          const nxt = run[i + 1];
          const rowA = baseVertex + i * pLen;
          const rowB = baseVertex + (i + 1) * pLen;
          const segPairs = isClosedProfile ? pLen : pLen - 1;
          for (let k = 0; k < segPairs; k++) {
            const kn = (k + 1) % pLen;
            indices.push(rowA + k, rowB + k, rowA + kn, rowB + k, rowB + kn, rowA + kn);
          }

          // Continuous aligned solid Rapier wall collider per span
          const segLen = Math.hypot(nxt.x - pt.x, nxt.z - pt.z);
          if (segLen > 0.4) {
            const mx = (pt.x + nxt.x) * 0.5;
            const my = (pt.y + nxt.y) * 0.5 + colliderOffsetY;
            const mz = (pt.z + nxt.z) * 0.5;
            const yaw = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
            e.set(0, yaw, 0, 'YXZ');
            q.setFromEuler(e);
            world.createCollider(
              RAPIER.ColliderDesc.cuboid(colliderHalfW, colliderHalfH, segLen * 0.52)
                .setTranslation(mx, my, mz)
                .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
                .setFriction(0.16)
                .setRestitution(0.12),
              staticBody
            );
          }
        }
      }

      // Close both terminal ends cleanly with triangle fans so zero hollow cuts show!
      if (isClosedProfile && pLen >= 3) {
        const endRow = baseVertex + (run.length - 1) * pLen;
        for (let k = 1; k < pLen - 1; k++) {
          indices.push(baseVertex, baseVertex + k + 1, baseVertex + k);
          indices.push(endRow, endRow + k, endRow + k + 1);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };

  // Classic flared F-shape concrete Jersey barrier cross-section (1 seamless mesh for ALL medians!)
  const jerseyProfile = [
    [-0.46, -0.06],
    [-0.42, 0.24],
    [-0.22, 0.48],
    [-0.19, 0.88],
    [0.19, 0.88],
    [0.22, 0.48],
    [0.42, 0.24],
    [0.46, -0.06],
  ];
  const medMat = new THREE.MeshStandardMaterial({ color: 0xa2aab2, roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide });
  buildSmoothBarrierRuns(medianRuns, jerseyProfile, medMat, 0.36, 0.44, 0.42, true);

  // Corrugated steel W-beam guardrail cross-section (1 seamless mesh for ALL guardrails!)
  const wBeamProfile = [
    [-0.08, 0.42],
    [-0.16, 0.52],
    [-0.06, 0.64],
    [-0.16, 0.76],
    [-0.08, 0.86],
    [0.08, 0.86],
    [0.08, 0.42],
  ];
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, metalness: 0.72, roughness: 0.32, side: THREE.DoubleSide });
  buildSmoothBarrierRuns(barrierRuns, wBeamProfile, railMat, 0.22, 0.42, 0.54, true);

  // Support steel I-posts & slim amber reflectors along continuous W-beam guardrails
  if (barrierPosts.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.14, 0.94, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.52 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, barrierPosts.length);

    const refGeo = new THREE.BoxGeometry(0.10, 0.16, 0.08);
    const refMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const refCount = Math.ceil(barrierPosts.length / 2);
    const refInst = new THREE.InstancedMesh(refGeo, refMat, refCount);
    let rIdx = 0;

    barrierPosts.forEach((bp, i) => {
      dummy.position.set(bp.x, bp.y + 0.40, bp.z);
      dummy.rotation.set(0, bp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      if (i % 2 === 0 && rIdx < refCount) {
        dummy.position.set(bp.x, bp.y + 0.94, bp.z);
        dummy.updateMatrix();
        refInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    });
    refInst.count = rIdx;
    scene.add(postInst);
    scene.add(refInst);
  }

  // Instanced Parked Cars & Street Benches along City & Village
  const parkedSpots = [
    [-42, 472, Math.PI / 2], [44, 472, Math.PI / 2], [-140, 448, Math.PI / 2],
    [138, 448, Math.PI / 2], [-65, 608, Math.PI / 2], [65, 608, Math.PI / 2],
    [-250, -145, 0.4], [-210, -172, -0.3],
  ];
  const parkedInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.85, 1.05, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.35 }),
    parkedSpots.length
  );
  const pCol = new THREE.Color();
  const parkedColors = [0x3b82f6, 0xe2e8f0, 0x334155, 0x0f766e, 0xd97706, 0x991b1b, 0x475569, 0x1e293b];
  parkedSpots.forEach(([px, pz, pyaw], i) => {
    const py = getTerrainHeight(px, pz);
    dummy.position.set(px, py + 0.62, pz);
    dummy.rotation.set(0, pyaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parkedInst.setMatrixAt(i, dummy.matrix);
    parkedInst.setColorAt(i, pCol.setHex(parkedColors[i % parkedColors.length]));

    // Solid parked car collider
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pyaw, 0, 'YXZ'));
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.95, 0.75, 2.12)
        .setTranslation(px, py + 0.75, pz)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.32)
        .setRestitution(0.18),
      staticBody
    );
  });
  if (parkedInst.instanceColor) parkedInst.instanceColor.needsUpdate = true;
  scene.add(parkedInst);

  // --- 6. Reflective Cat's-Eye Road Studs, Touge Hairpin Chevrons, Convex Mirrors & Retaining Walls ---
  const catEyeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xffd27a,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.35,
  });
  const catEyePts = [];
  const chevronSpots = [];
  const mirrorSpots = [];
  const retainWallRuns = [];

  for (const road of ROAD_PATHS) {
    if (road.type === 'dirt' || road.id === 'horizon_circuit' || road.id === 'circuit_access') continue;
    const pts = road.points;
    const isTouge = road.design === 'touge';
    const isHwy = road.type === 'highway';
    const step = isTouge ? 2 : 3;

    if (isHwy || isTouge) {
      for (let i = 1; i < pts.length - 1; i += step) {
        const p = pts[i];
        const py = (p.y ?? getTerrainHeight(p.x, p.z)) + (road.layer === 4 ? 0.068 : 0.045);
        const nx = -p.tz;
        const nz = p.tx;
        const yaw = Math.atan2(p.tx, p.tz);
        // Center amber cat's-eye (only on un-medianed touge & lane edges on expressways)
        if (isTouge) {
          catEyePts.push({ x: p.x, y: py, z: p.z, yaw, col: 0xffb703 });
        }
        // Outer shoulder white/red-amber cat's-eyes
        const edgeOff = road.width * 0.5 - 0.48;
        catEyePts.push({ x: p.x + nx * edgeOff, y: py, z: p.z + nz * edgeOff, yaw, col: isTouge ? 0xff6b35 : 0xf8fafc });
        catEyePts.push({ x: p.x - nx * edgeOff, y: py, z: p.z - nz * edgeOff, yaw, col: isTouge ? 0xff6b35 : 0xffd166 });
      }
    }

    // Mountain Touge hairpin chevrons, convex safety mirrors & battered stone retaining walls!
    if (isTouge) {
      for (const side of [-1, 1]) {
        let activeWall = null;
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i];
          const nx = -p.tz * side;
          const nz = p.tx * side;
          const wx = p.x + nx * (road.width * 0.5 + 3.0);
          const wz = p.z + nz * (road.width * 0.5 + 3.0);
          const wy = p.y ?? getTerrainHeight(p.x, p.z);
          // Sample beyond the 17.5m flat touge road bench so retaining walls actually trigger on steep alpine cuts!
          const slopeMidY = getTerrainHeight(p.x + nx * (road.width * 0.5 + 28.0), p.z + nz * (road.width * 0.5 + 28.0));
          const slopeFarY = getTerrainHeight(p.x + nx * (road.width * 0.5 + 38.0), p.z + nz * (road.width * 0.5 + 38.0));
          const needWall = Math.max(slopeMidY, slopeFarY) > wy + 2.8 && !isBlockedByOtherRoad(wx, wz, road.id, 3.0);
          if (needWall) {
            if (!activeWall) activeWall = [];
            activeWall.push({ x: wx, y: wy, z: wz, nx, nz });
          } else if (activeWall) {
            if (activeWall.length >= 2) retainWallRuns.push(activeWall);
            activeWall = null;
          }
        }
        if (activeWall && activeWall.length >= 2) retainWallRuns.push(activeWall);
      }

      for (let i = 2; i < pts.length - 2; i += 2) {
        const a = pts[i - 2];
        const b = pts[i];
        const c = pts[i + 2];
        const ang1 = Math.atan2(b.x - a.x, b.z - a.z);
        const ang2 = Math.atan2(c.x - b.x, c.z - b.z);
        let dAng = ang2 - ang1;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        const absCurve = Math.abs(dAng);
        if (absCurve > 0.085) {
          // Outer curve shoulder always faces oncoming headlights cleanly!
          const outerSide = dAng > 0 ? -1 : 1;
          const nx = -b.tz * outerSide;
          const nz = b.tx * outerSide;
          const sx = b.x + nx * (road.width * 0.5 + 2.3);
          const sz = b.z + nz * (road.width * 0.5 + 2.3);
          if (!isBlockedByOtherRoad(sx, sz, road.id, 2.5)) {
            const sy = b.y ?? getTerrainHeight(sx, sz);
            const faceYaw = Math.atan2(-b.tx, -b.tz);
            chevronSpots.push({ x: sx, y: sy, z: sz, yaw: faceYaw });
            if (absCurve > 0.16 && i % 4 === 0) {
              mirrorSpots.push({ x: sx + nx * 0.6, y: sy, z: sz + nz * 0.6, yaw: faceYaw });
            }
          }
        }
      }
    }
  }

  // Render all cat's-eye studs in 1 single InstancedMesh draw call!
  if (catEyePts.length > 0) {
    const studGeo = new THREE.BoxGeometry(0.18, 0.045, 0.24);
    const studInst = new THREE.InstancedMesh(studGeo, catEyeMat, catEyePts.length);
    const sCol = new THREE.Color();
    catEyePts.forEach((ce, i) => {
      dummy.position.set(ce.x, ce.y, ce.z);
      dummy.rotation.set(0, ce.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(i, dummy.matrix);
      studInst.setColorAt(i, sCol.setHex(ce.col));
    });
    if (studInst.instanceColor) studInst.instanceColor.needsUpdate = true;
    scene.add(studInst);
  }

  // Render Hairpin Chevron Warning Boards & Convex Safety Mirrors!
  if (chevronSpots.length > 0) {
    const cCanvas = document.createElement('canvas');
    cCanvas.width = 128;
    cCanvas.height = 128;
    const cCtx = cCanvas.getContext('2d');
    cCtx.fillStyle = '#facc15';
    cCtx.fillRect(0, 0, 128, 128);
    cCtx.fillStyle = '#111827';
    cCtx.beginPath();
    cCtx.moveTo(22, 16);
    cCtx.lineTo(74, 16);
    cCtx.lineTo(108, 64);
    cCtx.lineTo(74, 112);
    cCtx.lineTo(22, 112);
    cCtx.lineTo(56, 64);
    cCtx.closePath();
    cCtx.fill();
    const chevTex = new THREE.CanvasTexture(cCanvas);
    chevTex.colorSpace = THREE.SRGBColorSpace;
    const chevMat = new THREE.MeshStandardMaterial({ map: chevTex, emissive: 0x3b3000, emissiveIntensity: 0.35, roughness: 0.35 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.45 });

    const chevPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), postMat, chevronSpots.length);
    const chevSignInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.95, 0.08), chevMat, chevronSpots.length);
    chevronSpots.forEach((cs, i) => {
      dummy.position.set(cs.x, cs.y + 1.1, cs.z);
      dummy.rotation.set(0, cs.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevPostInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cs.x, cs.y + 1.95, cs.z);
      dummy.updateMatrix();
      chevSignInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(chevPostInst, chevSignInst);
  }

  if (mirrorSpots.length > 0) {
    const mirrorPostMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
    const mirrorRimMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
    const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.08 });
    const mPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 3.3, 6), mirrorPostMat, mirrorSpots.length);
    const mRimInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16).rotateX(Math.PI / 2), mirrorRimMat, mirrorSpots.length);
    const mLensInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.54, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.42).rotateX(Math.PI / 2), mirrorGlassMat, mirrorSpots.length);
    mirrorSpots.forEach((ms, i) => {
      dummy.position.set(ms.x, ms.y + 1.65, ms.z);
      dummy.rotation.set(0, ms.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mPostInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ms.x, ms.y + 3.15, ms.z);
      dummy.updateMatrix();
      mRimInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ms.x, ms.y + 3.15, ms.z);
      dummy.updateMatrix();
      mLensInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(mPostInst, mRimInst, mLensInst);
  }

  // Continuous battered concrete/stone mountain retaining walls (1 seamless mesh!)
  if (retainWallRuns.length > 0) {
    const rwProfile = [
      [-0.45, -1.2],
      [-0.35, 2.85],
      [0.45, 2.85],
      [0.75, -1.2],
    ];
    const rwMat = new THREE.MeshStandardMaterial({ color: 0x6f7479, roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });
    buildSmoothBarrierRuns(retainWallRuns, rwProfile, rwMat, 0.48, 1.45, 1.0, true);
  }

  // --- 7. Phase 3 Japan & Harbor City Storytelling Props ---
  const storyProps = buildWorldStoryProps(scene, RAPIER, world, staticBody);

  // --- 8. Multi-Species Tall Branched Foliage, Sakura Petals & Solid Trunk Colliders ---
  const foliageSystem = new FoliageSystem(scene, RAPIER, world, staticBody);
  // Apply baked world-space Canopy AO field from real tree crowns to terrain (zero extra draw calls!)
  if (foliageSystem.canopyAOTexture && chunkedTerrain.setCanopyAO) {
    chunkedTerrain.setCanopyAO(foliageSystem.canopyAOTexture);
  }

  return {
    trafficLights,
    roadMaterials: [...roadMatCache.values(), dirtRoadMat, junctionMat],
    sidewalkMaterials: [sidewalkMat, curbGraniteMat],
    catEyeMat,
    streetLightHeadMat: slHeadMat,
    buildingMaterials: facadeMats,
    buildingRegistry,
    chunkedTerrain,
    foliageSystem,
    storyProps,
  };
}
