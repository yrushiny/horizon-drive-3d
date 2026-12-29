import * as THREE from 'three';
import { INTERSECTIONS, OVERPASSES, ROAD_PATHS, ROUNDABOUTS, searchRoadSurface } from './worldData.js';
import { ChunkedTerrainManager, getTerrainHeight } from './terrain.js';
import { FoliageSystem } from './foliageSystem.js';
import { buildWorldArchitecture } from './architecture.js';
import {
  applyWorldMacroVariation,
  createBuildingPBRMaps,
  createGroundPBRMaps,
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
         }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float uLat = abs(vRoadUvLocal.x - 0.5) * 2.0; // 0 = center, 1 = shoulder edge
         float mBreak = rNoise(vRoadWPos.xz * 0.055) * 0.65 + rNoise(vRoadWPos.xz * 0.19) * 0.35;
         // Soft darkening along twin wheel ruts per half-carriageway
         float rutDist = abs(abs(uLat - 0.52) - 0.16);
         float wheelRut = 1.0 - smoothstep(0.02, 0.14, rutDist);
         float edgeGrime = smoothstep(0.76, 1.0, uLat);
         float tarSeam = (1.0 - smoothstep(0.004, 0.018, abs(uLat - 0.04))) * 0.14;
         diffuseColor.rgb *= (0.93 + mBreak * 0.15) * (1.0 - wheelRut * 0.10 - edgeGrime * 0.22 - tarSeam);

         // Rain puddles: dark glossy pools along wheel ruts & low micro-basins
         float puddleField = rNoise(vRoadWPos.xz * 0.095 + vec2(1.7, 3.1));
         float puddleMask = smoothstep(0.46, 0.72, puddleField + wheelRut * 0.16) * uRoadWetness * (1.0 - edgeGrime * 0.5);
         diffuseColor.rgb *= (1.0 - puddleMask * 0.30);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rPuddle = smoothstep(0.46, 0.72, (rNoise(vRoadWPos.xz * 0.095 + vec2(1.7, 3.1))) + (1.0 - smoothstep(0.02, 0.14, abs(abs(abs(vRoadUvLocal.x - 0.5) * 2.0 - 0.52) - 0.16))) * 0.16) * uRoadWetness;
         roughnessFactor = clamp(mix(roughnessFactor, 0.06, rPuddle * 0.85), 0.05, 0.99);`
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
  material.customProgramCacheKey = () => 'vale_road_camber_puddle_beam_v1';
}

/**
 * Baked alpha-blended fallen cherry blossom petal carpet texture (inspired by
 * forza-horizon-6.webp & Vale's leafLitter() single-pass technique!).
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

  for (let i = 0; i < 1650; i++) {
    // Concentrate petals more densely near both road shoulders (realistic drift!)
    const u = rand();
    const edgeBias = u < 0.42 ? Math.pow(rand(), 1.8) * 0.40 : u < 0.84 ? 1 - Math.pow(rand(), 1.8) * 0.40 : rand();
    const px = edgeBias * size;
    const py = rand() * size;
    const rx = 2.2 + rand() * 3.8;
    const ry = 1.4 + rand() * 2.4;
    const pick = rand();
    ctx.fillStyle =
      pick > 0.66
        ? 'rgba(255, 240, 246, 0.85)'
        : pick > 0.30
          ? 'rgba(251, 207, 232, 0.82)'
          : 'rgba(244, 114, 182, 0.72)';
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

  // Strict non-fighting vertical hierarchy: dirt < rural/touge < city < roundabout < expressway/bridge
  const layerOff =
    road.layer === 4 ? 0.11 : road.layer === 3 ? 0.085 : road.layer === 2 ? 0.065 : road.layer === 1 ? 0.045 : 0.025;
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

  // Lean 2-vertex-wide Rapier trimesh roadbed collider matching crown height cleanly
  if (physics && pts.length >= 2) {
    const { RAPIER, world, staticBody } = physics;
    const colPos = new Float32Array(pts.length * 6);
    const colIdx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const nx = -p.tz;
      const nz = p.tx;
      const py = (p.y ?? getTerrainHeight(p.x, p.z)) + yOff;
      colPos[i * 6] = p.x - nx * halfW;
      colPos[i * 6 + 1] = py;
      colPos[i * 6 + 2] = p.z - nz * halfW;
      colPos[i * 6 + 3] = p.x + nx * halfW;
      colPos[i * 6 + 4] = py;
      colPos[i * 6 + 5] = p.z + nz * halfW;
      if (i < pts.length - 1) {
        const a = i * 2;
        colIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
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
    ringMesh.position.set(rb.x, ry + 0.088, rb.z);
    ringMesh.receiveShadow = true;
    scene.add(ringMesh);

    // Exact Rapier trimesh collider for the roundabout carriageway ring so cars never sink ~25cm!
    {
      const rPos = ringGeo.attributes.position.array;
      const worldVerts = new Float32Array(rPos.length);
      for (let i = 0; i < rPos.length; i += 3) {
        worldVerts[i] = rPos[i] + rb.x;
        worldVerts[i + 1] = rPos[i + 1] + ry + 0.088;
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
    yieldRing.position.set(rb.x, ry + 0.115, rb.z);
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

  for (const inter of INTERSECTIONS) {
    if (inter.id.startsWith('int_rb') || inter.id === 'int_foothill') continue; // Roundabouts have their own circular ring & center island!
    const roadSample = searchRoadSurface(inter.x, inter.z);
    const iy = roadSample.road ? roadSample.roadY : getTerrainHeight(inter.x, inter.z) + 0.16;
    const size = inter.z < 200 ? 15 : 21;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), junctionMat);
    pad.position.set(inter.x, iy + 0.072, inter.z);
    pad.receiveShadow = true;
    scene.add(pad);

    if (inter.hasLights) {
      for (let i = -3; i <= 3; i++) {
        const stripeS = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 2.2).rotateX(-Math.PI / 2), crosswalkMat);
        stripeS.position.set(inter.x + i * 1.4, iy + 0.082, inter.z + 10.6);
        scene.add(stripeS);
        const stripeN = stripeS.clone();
        stripeN.position.set(inter.x + i * 1.4, iy + 0.082, inter.z - 10.6);
        scene.add(stripeN);
      }
    }
  }

  // Sidewalk blocks (skipping roundabout footprints)
  const sidewalkPBR = createGroundPBRMaps('gravel', 10, 10, maxAnisotropy);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0a3,
    map: sidewalkPBR.map,
    normalMap: sidewalkPBR.normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.95,
    metalness: 0.0,
  });
  for (const bc of [
    { x: -90, z: 540 }, { x: 90, z: 540 },
    { x: -90, z: 380 }, { x: 90, z: 380 },
  ]) {
    const sy = 1.8;
    const sw = new THREE.Mesh(new THREE.BoxGeometry(156, 0.14, 136), sidewalkMat);
    sw.position.set(bc.x, sy - 0.04, bc.z);
    sw.receiveShadow = true;
    scene.add(sw);
  }

  // --- 3. Multi-Part Buildings & Functional Locations ---
  const facadeMats = [0, 1, 2, 3].map((v) => {
    const bPBR = createBuildingPBRMaps(v, maxAnisotropy);
    return new THREE.MeshStandardMaterial({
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
  const barriers = [];
  const medians = [];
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
        if (!isBlockedByOtherRoad(sx, sz, road.id, 2.8)) {
          streetLights.push({ x: sx, z: sz, y: p.y ?? getTerrainHeight(sx, sz), yaw: Math.atan2(nx, nz) });
        }
      }
    } else if (road.type === 'highway' || road.design === 'touge') {
      for (let i = 1; i < pts.length - 1; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        if (road.type === 'highway') {
          const sx = p.x - nx * (road.width * 0.5 + 2.5);
          const sz = p.z - nz * (road.width * 0.5 + 2.5);
          if (!isBlockedByOtherRoad(sx, sz, road.id, 3.2)) {
            streetLights.push({ x: sx, z: sz, y: p.y ?? getTerrainHeight(sx, sz), yaw: Math.atan2(-nx, -nz) });
          }
        }
      }

      // Per-segment side guardrails & center Jersey medians with clean junction/intersection breaks!
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const my = ((a.y ?? getTerrainHeight(a.x, a.z)) + (b.y ?? getTerrainHeight(b.x, b.z))) * 0.5;
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.5) continue;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const anx = -a.tz;
        const anz = a.tx;
        const bnx = -b.tz;
        const bnz = b.tx;
        const bOff = road.width * 0.5 + 1.05;

        for (const side of [-1, 1]) {
          const lax = a.x + anx * side * bOff;
          const laz = a.z + anz * side * bOff;
          const lbx = b.x + bnx * side * bOff;
          const lbz = b.z + bnz * side * bOff;
          const lmx = (lax + lbx) * 0.5;
          const lmz = (laz + lbz) * 0.5;

          if (!isSegmentClear(lax, laz, lbx, lbz, road.id, 3.8)) continue;

          // Also prevent two separate roads' guardrails from overlapping right next to each other
          let collidesBarrier = false;
          for (let k = 0; k < placedBarrierPts.length; k++) {
            const pb = placedBarrierPts[k];
            if (pb.roadId === road.id) continue;
            const dx = lmx - pb.x;
            const dz = lmz - pb.z;
            if (dx * dx + dz * dz < 16) { // < 4m from another road's barrier
              collidesBarrier = true;
              break;
            }
          }
          if (collidesBarrier) continue;

          barriers.push({ x: lmx, z: lmz, y: my, len: segLen + 0.25, yaw });
          placedBarrierPts.push({ x: lmx, z: lmz, roadId: road.id });
        }

        // Central concrete Jersey median divider with generous open breaks at EVERY junction/crossing!
        if (road.median && isSegmentClear(a.x, a.z, b.x, b.z, road.id, 8.5)) {
          medians.push({ x: mx, z: mz, y: my, len: segLen + 0.2, yaw });
        }
      }
    }
  }

  // Highway overhead directional signs
  const addHighwayGantry = (x, z, yaw, topText, bottomText) => {
    const gy = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, gy, z);
    grp.rotation.y = yaw;
    const gMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.2, 0.6), gMat);
      post.position.set(side * 12.2, 4.1, 0);
      grp.add(post);

      // Solid gantry pillar collider
      const px = x + Math.cos(yaw) * side * 12.2;
      const pz = z - Math.sin(yaw) * side * 12.2;
      addBoxCollider(px, gy + 4.1, pz, 0.35, 4.1, 0.35, 0.3, 0.15);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.5, 0.5), gMat);
    bar.position.set(0, 7.9, 0);
    grp.add(bar);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 3.0),
      new THREE.MeshStandardMaterial({ map: createHighwaySignTexture(topText, bottomText), roughness: 0.4 })
    );
    face.position.set(0, 7.6, 0.32);
    grp.add(face);
    const back = face.clone();
    back.rotation.y = Math.PI;
    back.position.set(0, 7.6, -0.32);
    grp.add(back);
    scene.add(grp);
  };

  addHighwayGantry(0, 150, 0, '↑ EXPRESSWAY · ALPINE PASS', 'EXIT 1: SAKURA / COAST');
  addHighwayGantry(0, -1010, 0, '↑ ALPINE TOUGE SUMMIT', 'ELEVATION 1,840M');
  addHighwayGantry(840, -60, 0, '↑ BAYSHORE BRIDGE →', 'EMERALD ISLAND 1.2 KM');
  addHighwayGantry(-960, 0, 0, '↑ HORIZON EXPRESSWAY', 'DOME & FAR-WEST LOOP');

  const dummy = new THREE.Object3D();

  // Instanced Streetlights
  const slPoleGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.2, 6);
  const slPoleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.6, roughness: 0.45 });
  const slHeadGeo = new THREE.BoxGeometry(1.1, 0.18, 0.45);
  const slHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd56a, emissiveIntensity: 1.4 });

  const slPoles = new THREE.InstancedMesh(slPoleGeo, slPoleMat, streetLights.length);
  const slHeads = new THREE.InstancedMesh(slHeadGeo, slHeadMat, streetLights.length);
  streetLights.forEach((sl, i) => {
    const sy = sl.y ?? getTerrainHeight(sl.x, sl.z);
    dummy.position.set(sl.x, sy + 3.6, sl.z);
    dummy.rotation.set(0, sl.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slPoles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x, sy + 7.1, sl.z);
    dummy.updateMatrix();
    slHeads.setMatrixAt(i, dummy.matrix);

    // Solid streetlight pole collider
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(3.5, 0.18)
        .setTranslation(sl.x, sy + 3.5, sl.z)
        .setFriction(0.28)
        .setRestitution(0.15),
      staticBody
    );
  });
  scene.add(slPoles);
  scene.add(slHeads);

  // Instanced Concrete Jersey Medians on Divided 6-Lane Expressways + Solid Colliders
  if (medians.length > 0) {
    const medGeo = new THREE.BoxGeometry(0.68, 0.78, 1);
    const medMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.90 });
    const medInst = new THREE.InstancedMesh(medGeo, medMat, medians.length);
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    medians.forEach((m, i) => {
      const my = m.y ?? getTerrainHeight(m.x, m.z);
      dummy.position.set(m.x, my + 0.48, m.z);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.scale.set(1, 1, m.len);
      dummy.updateMatrix();
      medInst.setMatrixAt(i, dummy.matrix);

      e.set(0, m.yaw, 0, 'YXZ');
      q.setFromEuler(e);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.36, 0.40, m.len * 0.5)
          .setTranslation(m.x, my + 0.48, m.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.18)
          .setRestitution(0.14),
        staticBody
      );
    });
    scene.add(medInst);
  }

  // Instanced Highway Guardrails + Steel Support Posts + Amber Reflectors (Vale-style speed cues!)
  if (barriers.length > 0) {
    const railGeo = new THREE.BoxGeometry(0.28, 0.44, 1);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb6c0cb, metalness: 0.72, roughness: 0.34 });
    const railInst = new THREE.InstancedMesh(railGeo, railMat, barriers.length);

    const postGeo = new THREE.BoxGeometry(0.14, 0.96, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.55 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, barriers.length);

    const refGeo = new THREE.BoxGeometry(0.12, 0.16, 0.08);
    const refMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const refCount = Math.ceil(barriers.length / 2);
    const refInst = new THREE.InstancedMesh(refGeo, refMat, refCount);
    let rIdx = 0;

    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    barriers.forEach((b, i) => {
      const by = b.y ?? getTerrainHeight(b.x, b.z);
      dummy.position.set(b.x, by + 0.66, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, b.len);
      dummy.updateMatrix();
      railInst.setMatrixAt(i, dummy.matrix);

      // Vertical guardrail support post at segment midpoint
      dummy.position.set(b.x, by + 0.42, b.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      // Amber delineator reflector mounted on every 2nd post
      if (i % 2 === 0 && rIdx < refCount) {
        dummy.position.set(b.x, by + 0.94, b.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        refInst.setMatrixAt(rIdx++, dummy.matrix);
      }

      e.set(0, b.yaw, 0, 'YXZ');
      q.setFromEuler(e);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.24, 0.42, b.len * 0.5)
          .setTranslation(b.x, by + 0.65, b.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.18)
          .setRestitution(0.14),
        staticBody
      );
    });
    refInst.count = rIdx;
    scene.add(railInst);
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

  // --- 6. Multi-Species Tall Branched Foliage, Sakura Petals & Solid Trunk Colliders ---
  const foliageSystem = new FoliageSystem(scene, RAPIER, world, staticBody);
  // Apply baked world-space Canopy AO field from real tree crowns to terrain (zero extra draw calls!)
  if (foliageSystem.canopyAOTexture && chunkedTerrain.setCanopyAO) {
    chunkedTerrain.setCanopyAO(foliageSystem.canopyAOTexture);
  }

  return {
    trafficLights,
    roadMaterials: [...roadMatCache.values(), dirtRoadMat, junctionMat],
    streetLightHeadMat: slHeadMat,
    buildingMaterials: facadeMats,
    buildingRegistry,
    chunkedTerrain,
    foliageSystem,
  };
}
