import * as THREE from 'three';
import {
  createCurbTexture,
  createGroundTexture,
  createRoadTextures,
} from './textures.js';

/**
 * Builds the prototype environment:
 * - A wide 600m straight highway with procedural PBR asphalt and lane markings
 * - Red/white curbs and steel guardrails (with real Rapier collision walls)
 * - Roadside distance marker posts for strong sensation of speed
 * - Expansive horizon ground plane
 */
export function buildPrototypeRoad(scene, RAPIER, world, maxAnisotropy) {
  const roadLength = 600;
  const roadWidth = 18;
  const halfLength = roadLength / 2;
  const halfWidth = roadWidth / 2;

  // --- Horizon Ground Plane (visual + Rapier ground collider) ---
  const groundTex = createGroundTexture(maxAnisotropy);
  const groundGeo = new THREE.PlaneGeometry(1600, 1600);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = -0.02;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Rapier static infinite-ish ground slab at y = 0
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const groundCollider = RAPIER.ColliderDesc.cuboid(800, 0.5, 800)
    .setTranslation(0, -0.5, 0)
    .setFriction(0.95)
    .setRestitution(0.05);
  world.createCollider(groundCollider, groundBody);

  // --- Road Asphalt Surface ---
  const { colorMap, roughnessMap } = createRoadTextures(maxAnisotropy);
  const roadGeo = new THREE.PlaneGeometry(roadWidth, roadLength);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = new THREE.MeshStandardMaterial({
    map: colorMap,
    roughnessMap,
    roughness: 0.85,
    metalness: 0.05,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.set(0, 0.01, -halfLength + 40);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // --- Curbs & Guardrails on both sides ---
  const curbTex = createCurbTexture(maxAnisotropy);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.72,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xaab4c0,
    metalness: 0.72,
    roughness: 0.34,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x5c6672,
    metalness: 0.55,
    roughness: 0.5,
  });
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xff9d2e,
    emissive: 0xff6a00,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });

  const roadCenterZ = -halfLength + 40;

  for (const side of [-1, 1]) {
    // Curb strip
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.14, roadLength),
      curbMat
    );
    curb.position.set(side * (halfWidth + 0.45), 0.06, roadCenterZ);
    curb.receiveShadow = true;
    scene.add(curb);

    // Steel guardrail beam
    const railX = side * (halfWidth + 1.35);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.38, roadLength),
      railMat
    );
    rail.position.set(railX, 0.76, roadCenterZ);
    rail.castShadow = true;
    rail.receiveShadow = true;
    scene.add(rail);

    // Rapier collision wall for guardrail
    const wallCollider = RAPIER.ColliderDesc.cuboid(0.2, 1.2, halfLength)
      .setTranslation(railX, 0.8, roadCenterZ)
      .setFriction(0.2)
      .setRestitution(0.25);
    world.createCollider(wallCollider, groundBody);
  }

  // End barriers so car can't fall off into empty horizon at ends of prototype road
  for (const endZ of [40, -roadLength + 40]) {
    const endWall = new THREE.Mesh(
      new THREE.BoxGeometry(roadWidth + 3.2, 1.1, 0.6),
      curbMat
    );
    endWall.position.set(0, 0.55, endZ);
    endWall.castShadow = true;
    endWall.receiveShadow = true;
    scene.add(endWall);

    const endCollider = RAPIER.ColliderDesc.cuboid(halfWidth + 1.6, 1.2, 0.4)
      .setTranslation(0, 0.8, endZ)
      .setFriction(0.2)
      .setRestitution(0.3);
    world.createCollider(endCollider, groundBody);
  }

  // Instanced guardrail posts + amber reflectors for awesome speed perception (fast on Android!)
  const spacing = 12;
  const postCount = Math.floor(roadLength / spacing) * 2;
  const postGeo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
  postInst.castShadow = true;

  const refGeo = new THREE.BoxGeometry(0.08, 0.14, 0.24);
  const refInst = new THREE.InstancedMesh(refGeo, reflectorMat, postCount);

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let z = 36; z > -roadLength + 44 && idx < postCount - 1; z -= spacing) {
    for (const side of [-1, 1]) {
      const x = side * (halfWidth + 1.48);
      dummy.position.set(x, 0.45, z);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(side * (halfWidth + 1.22), 0.78, z);
      dummy.updateMatrix();
      refInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  postInst.count = idx;
  refInst.count = idx;
  scene.add(postInst);
  scene.add(refInst);

  // Subtle roadside marker cones / arches at start so direction reads immediately
  const archMat = new THREE.MeshStandardMaterial({
    color: 0x1c222c,
    metalness: 0.5,
    roughness: 0.4,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    roughness: 0.45,
  });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.55), archMat);
    pillar.position.set(side * (halfWidth + 1.6), 3.1, -18);
    pillar.castShadow = true;
    scene.add(pillar);
  }
  const crossbar = new THREE.Mesh(
    new THREE.BoxGeometry(roadWidth + 4.0, 0.9, 0.65),
    bannerMat
  );
  crossbar.position.set(0, 6.0, -18);
  crossbar.castShadow = true;
  scene.add(crossbar);

  return { roadLength, roadWidth };
}
