import * as THREE from 'three';
import { INTERSECTIONS, ROAD_PATHS } from './worldData.js';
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

/**
 * Builds a continuous curved 3D road ribbon mesh conformed directly to terrain elevation.
 */
function buildCurvedRoadMesh(road, material) {
  const pts = road.points;
  const halfW = road.width * 0.5;
  const vertCount = pts.length * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  const yOff = road.type === 'highway' ? 0.22 : road.type === 'city' ? 0.18 : 0.16;
  let accumLen = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) {
      accumLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    }
    const nx = -p.tz;
    const nz = p.tx;

    const lx = p.x - nx * halfW;
    const lz = p.z - nz * halfW;
    const rx = p.x + nx * halfW;
    const rz = p.z + nz * halfW;

    const ly = getTerrainHeight(lx, lz) + yOff;
    const ry = getTerrainHeight(rx, rz) + yOff;

    const vi = i * 6;
    positions[vi] = lx;
    positions[vi + 1] = ly;
    positions[vi + 2] = lz;
    positions[vi + 3] = rx;
    positions[vi + 4] = ry;
    positions[vi + 5] = rz;

    const ui = i * 4;
    const vCoord = accumLen / 16;
    uvs[ui] = 0;
    uvs[ui + 1] = vCoord;
    uvs[ui + 2] = 1;
    uvs[ui + 3] = vCoord;

    if (i < pts.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Upward-facing (+Y) CCW winding: (b - a) x (c - a) points +Y
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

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
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: dirtPBR.roughnessMap,
    aoMap: dirtPBR.aoMap,
    aoMapIntensity: 0.6,
    roughness: 0.94,
  });

  const getRoadMat = (type) => {
    if (type === 'dirt') return dirtRoadMat;
    if (!roadMatCache.has(type)) {
      const pbr = createRoadPBRMaps(type, 16, maxAnisotropy);
      const rMat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: pbr.roughnessMap,
        aoMap: pbr.aoMap,
        aoMapIntensity: 0.55,
        roughness: type === 'village' ? 0.92 : 0.85,
        metalness: 0.05,
      });
      applyWorldMacroVariation(rMat, 0.025, 0.10);
      roadMatCache.set(type, rMat);
    }
    return roadMatCache.get(type);
  };

  for (const road of ROAD_PATHS) {
    scene.add(buildCurvedRoadMesh(road, getRoadMat(road.type)));
  }

  // City intersection tarmac pads & crosswalks
  const junctionMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.86, metalness: 0.04 });
  const crosswalkMat = new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.78 });

  for (const inter of INTERSECTIONS) {
    const iy = getTerrainHeight(inter.x, inter.z);
    const size = inter.z < 200 ? 15 : 21;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), junctionMat);
    pad.position.set(inter.x, iy + 0.072, inter.z);
    pad.receiveShadow = true;
    scene.add(pad);

    if (inter.hasLights) {
      for (let i = -3; i <= 3; i++) {
        const stripeS = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 2.2).rotateX(-Math.PI / 2), crosswalkMat);
        stripeS.position.set(inter.x + i * 1.4, iy + 0.08, inter.z + 10.2);
        scene.add(stripeS);
        const stripeN = stripeS.clone();
        stripeN.position.set(inter.x + i * 1.4, iy + 0.08, inter.z - 10.2);
        scene.add(stripeN);
      }
    }
  }

  // City concrete sidewalks on inner city blocks (with subtle gravel/concrete PBR)
  const sidewalkPBR = createGroundPBRMaps('gravel', 8, 8, maxAnisotropy);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xb0b8c2,
    map: sidewalkPBR.map,
    normalMap: sidewalkPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.86,
  });
  for (const bc of [
    { x: -90, z: 540 }, { x: 90, z: 540 },
    { x: -90, z: 380 }, { x: 90, z: 380 },
  ]) {
    const sy = getTerrainHeight(bc.x, bc.z);
    const sw = new THREE.Mesh(new THREE.BoxGeometry(156, 0.14, 136), sidewalkMat);
    sw.position.set(bc.x, sy + 0.05, bc.z);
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
      emissive: new THREE.Color(0xffe19c),
      emissiveMap: bPBR.emissiveMap,
      emissiveIntensity: 0.25,
      roughness: 0.85,
      metalness: 0.8,
    });
  });

  buildWorldArchitecture(scene, addBoxCollider, facadeMats);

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
    }
  }

  // --- 5. Instanced Streetlights, Guardrails, Parked Cars & Street Props ---
  const streetLights = [];
  const barriers = [];

  for (const road of ROAD_PATHS) {
    const pts = road.points;
    if (road.type === 'city') {
      for (let i = 1; i < pts.length; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        streetLights.push({ x: p.x + nx * (road.width * 0.5 + 1.5), z: p.z + nz * (road.width * 0.5 + 1.5), yaw: Math.atan2(nx, nz) });
      }
    } else if (road.type === 'highway') {
      for (let i = 1; i < pts.length - 1; i += 4) {
        const p = pts[i];
        const nx = -p.tz;
        const nz = p.tx;
        streetLights.push({ x: p.x - nx * (road.width * 0.5 + 2.2), z: p.z - nz * (road.width * 0.5 + 2.2), yaw: Math.atan2(-nx, -nz) });
      }
      // Highway barrier segments
      for (let i = 0; i < pts.length - 1; i += 2) {
        const a = pts[i];
        const b = pts[Math.min(pts.length - 1, i + 2)];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const nx = -a.tz;
        const nz = a.tx;
        for (const side of [-1, 1]) {
          barriers.push({
            x: mx + nx * side * (road.width * 0.5 + 1.1),
            z: mz + nz * side * (road.width * 0.5 + 1.1),
            len: segLen + 0.5,
            yaw,
          });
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

  addHighwayGantry(0, 220, 0, '↑ ALPINE PEAKS', 'COASTAL & WEST LOOP');
  addHighwayGantry(20, -560, 0, '↑ ALPINE TOUGE SUMMIT', 'ELEVATION 1,240M');

  const dummy = new THREE.Object3D();

  // Instanced Streetlights
  const slPoleGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.2, 6);
  const slPoleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.6, roughness: 0.45 });
  const slHeadGeo = new THREE.BoxGeometry(1.1, 0.18, 0.45);
  const slHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd56a, emissiveIntensity: 1.4 });

  const slPoles = new THREE.InstancedMesh(slPoleGeo, slPoleMat, streetLights.length);
  const slHeads = new THREE.InstancedMesh(slHeadGeo, slHeadMat, streetLights.length);
  streetLights.forEach((sl, i) => {
    const sy = getTerrainHeight(sl.x, sl.z);
    dummy.position.set(sl.x, sy + 3.6, sl.z);
    dummy.rotation.set(0, sl.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slPoles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x, sy + 7.1, sl.z);
    dummy.updateMatrix();
    slHeads.setMatrixAt(i, dummy.matrix);
  });
  scene.add(slPoles);
  scene.add(slHeads);

  // Instanced Highway Guardrails
  if (barriers.length > 0) {
    const railGeo = new THREE.BoxGeometry(0.28, 0.48, 1);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb0bac5, metalness: 0.7, roughness: 0.35 });
    const railInst = new THREE.InstancedMesh(railGeo, railMat, barriers.length);
    barriers.forEach((b, i) => {
      const by = getTerrainHeight(b.x, b.z);
      dummy.position.set(b.x, by + 0.65, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, b.len);
      dummy.updateMatrix();
      railInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(railInst);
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
  });
  if (parkedInst.instanceColor) parkedInst.instanceColor.needsUpdate = true;
  scene.add(parkedInst);

  // --- 6. Multi-Species Alpha-Cutout Foliage & Dense Mountain Forests ---
  const foliageSystem = new FoliageSystem(scene);

  return {
    trafficLights,
    roadMaterials: [...roadMatCache.values(), dirtRoadMat, junctionMat],
    streetLightHeadMat: slHeadMat,
    buildingMaterials: facadeMats,
    chunkedTerrain,
    foliageSystem,
  };
}
