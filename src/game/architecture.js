import * as THREE from 'three';
import { getTerrainHeight } from './terrain.js';

/**
 * Procedural multi-part building templates & functional/enterable structures.
 * Replaces simple boxes with stepped skyscrapers, balconies, awnings,
 * pitched-roof traditional village houses with verandas/courtyards,
 * the Western Stadium Dome, and open drive-through/enterable landmarks.
 */
export function buildWorldArchitecture(scene, addBoxCollider, facadeMats, physics = null) {
  const addCylinderCollider = (x, y, z, halfH, radius, friction = 0.28, restitution = 0.14) => {
    if (physics?.RAPIER && physics?.world && physics?.staticBody) {
      physics.world.createCollider(
        physics.RAPIER.ColliderDesc.cylinder(halfH, radius)
          .setTranslation(x, y, z)
          .setFriction(friction)
          .setRestitution(restitution),
        physics.staticBody
      );
    } else {
      addBoxCollider(x, y, z, radius, halfH, radius, friction, restitution);
    }
  };
  const addRotatedBoxCollider = (x, y, z, hx, hy, hz, yaw, friction = 0.28, restitution = 0.14) => {
    if (physics?.RAPIER && physics?.world && physics?.staticBody) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
      physics.world.createCollider(
        physics.RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(x, y, z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(friction)
          .setRestitution(restitution),
        physics.staticBody
      );
    } else {
      addBoxCollider(x, y, z, hx, hy, hz, friction, restitution);
    }
  };
  const buildingRegistry = [];
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.65, roughness: 0.35 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.78 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3a5f,
    metalness: 0.25,
    roughness: 0.08,
    transparent: true,
    opacity: 0.62,
    clearcoat: 1.0,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.88 });
  const stoneWallMat = new THREE.MeshStandardMaterial({ color: 0x7a766e, roughness: 0.92 });
  const roofTerracotta = new THREE.MeshStandardMaterial({ color: 0x8f3f2b, roughness: 0.82 });
  const roofSlate = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.76 });
  const warmInteriorMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: 0xffc86b,
    emissiveIntensity: 0.85,
    roughness: 0.5,
  });
  const neonOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.6,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.5,
  });
  const neonPurpleMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0xa855f7,
    emissiveIntensity: 1.6,
  });
  const neonPinkMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xec4899,
    emissiveIntensity: 1.5,
  });

  // --- 1. Stepped Modern Skyscraper (LOD0 Full + LOD1 Silhouette Proxy + Occluder!) ---
  const addSkyscraper = (x, z, w, d, h, variant) => {
    const gy = getTerrainHeight(x, z);
    const fMat = facadeMats[variant % facadeMats.length];
    const lod0 = new THREE.Group();

    const podH = 6.0;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, podH, d + 2.4), concreteMat);
    podium.position.set(x, gy + podH / 2, z);
    podium.castShadow = true;
    podium.receiveShadow = true;
    lod0.add(podium);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.35, 3.2), glassMat);
    canopy.position.set(x, gy + 4.4, z + d / 2 + 2.2);
    lod0.add(canopy);

    const shaftH = h * 0.72;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, shaftH, d), fMat);
    shaft.position.set(x, gy + podH + shaftH / 2, z);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    lod0.add(shaft);

    const topH = h * 0.28;
    const topW = w * 0.76;
    const topD = d * 0.76;
    const topMesh = new THREE.Mesh(new THREE.BoxGeometry(topW, topH, topD), fMat);
    topMesh.position.set(x, gy + podH + shaftH + topH / 2, z);
    topMesh.castShadow = true;
    lod0.add(topMesh);

    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.55, shaftH + 1.5, d + 0.6), darkMetalMat);
      fin.position.set(x + side * (w * 0.35), gy + podH + shaftH / 2, z);
      lod0.add(fin);
    }

    const mech = new THREE.Mesh(new THREE.BoxGeometry(topW * 0.5, 3.0, topD * 0.5), roofDarkMat);
    mech.position.set(x, gy + podH + h + 1.5, z);
    lod0.add(mech);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 7.5, 6), darkMetalMat);
    spire.position.set(x, gy + podH + h + 6.5, z);
    lod0.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), neonOrangeMat);
    beacon.position.set(x, gy + podH + h + 10.4, z);
    lod0.add(beacon);

    const crownMats = [neonCyanMat, neonPinkMat, neonPurpleMat, neonOrangeMat];
    const crownTrim = new THREE.Mesh(
      new THREE.BoxGeometry(topW + 0.5, 0.55, topD + 0.5),
      crownMats[variant % crownMats.length]
    );
    crownTrim.position.set(x, gy + podH + h - 1.2, z);
    lod0.add(crownTrim);

    scene.add(lod0);

    // Lightweight LOD1 skyline proxy (1 box + glowing crown = 1/5th the draw calls!)
    const lod1 = new THREE.Group();
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(w, podH + h, d), fMat);
    proxy.position.set(x, gy + (podH + h) * 0.5, z);
    lod1.add(proxy);
    const proxyCrown = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.4, 0.7, d + 0.4),
      crownMats[variant % crownMats.length]
    );
    proxyCrown.position.set(x, gy + podH + h - 1.0, z);
    lod1.add(proxyCrown);
    lod1.visible = false;
    scene.add(lod1);

    buildingRegistry.push({
      x,
      y: gy + (podH + h) * 0.5,
      z,
      hx: (w + 2.4) * 0.5,
      hy: (podH + h) * 0.5,
      hz: (d + 2.4) * 0.5,
      lod0,
      lod1,
      isOccluder: true,
    });

    addBoxCollider(x, gy + (podH + h) * 0.5, z, (w + 2.4) / 2, (podH + h) * 0.5, (d + 2.4) / 2, 0.25, 0.1);
  };

  // --- 2. Mid-Rise Apartment / Commercial Block (LOD0 + LOD1 Proxy) ---
  const addApartmentBlock = (x, z, w, d, h, variant, awningColor = 0xd97706) => {
    const gy = getTerrainHeight(x, z);
    const fMat = facadeMats[variant % facadeMats.length];
    const lod0 = new THREE.Group();

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fMat);
    body.position.set(x, gy + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    lod0.add(body);

    const floors = Math.max(2, Math.floor(h / 4.2));
    for (let f = 1; f < floors; f++) {
      const by = gy + f * 4.0 + 1.2;
      const balc = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.28, d + 1.8), concreteMat);
      balc.position.set(x, by, z);
      lod0.add(balc);
    }

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.85, 0.25, 2.4),
      new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.7 })
    );
    awning.position.set(x, gy + 3.4, z + d / 2 + 1.0);
    awning.rotation.x = 0.22;
    lod0.add(awning);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.7, d + 0.8), roofDarkMat);
    roof.position.set(x, gy + h + 0.35, z);
    lod0.add(roof);
    scene.add(lod0);

    // Lightweight LOD1 single-box proxy
    const lod1 = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fMat);
    lod1.position.set(x, gy + h / 2, z);
    lod1.visible = false;
    scene.add(lod1);

    buildingRegistry.push({
      x,
      y: gy + h * 0.5,
      z,
      hx: w * 0.5,
      hy: h * 0.5,
      hz: d * 0.5,
      lod0,
      lod1,
      isOccluder: h >= 18,
    });

    addBoxCollider(x, gy + h / 2, z, w / 2, h / 2, d / 2, 0.25, 0.1);
  };

  // --- 3. Traditional Japanese/Rural Village House (Pitched Eaves, Veranda & Courtyard Wall) ---
  const addVillageHouse = (x, z, w, d, h, wallColor, roofMat, hasCourtyard = true) => {
    const gy = getTerrainHeight(x, z);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.9 });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wall.position.set(x, gy + h / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);

    // Timber veranda deck & porch columns
    const veranda = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.35, 2.4), woodMat);
    veranda.position.set(x, gy + 0.2, z + d / 2 + 1.1);
    scene.add(veranda);

    for (const px of [-w * 0.38, w * 0.38]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, h * 0.85, 0.24), woodMat);
      post.position.set(x + px, gy + h * 0.42, z + d / 2 + 2.0);
      scene.add(post);
    }

    // Warm glowing shoji door / window
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 0.15), warmInteriorMat);
    door.position.set(x, gy + 1.6, z + d / 2 + 0.05);
    scene.add(door);

    // Overhanging pitched roof
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w + 2.4, d + 3.2) * 0.72, 3.2, 4).rotateY(Math.PI / 4),
      roofMat
    );
    roof.scale.set((w + 2.4) / Math.max(w + 2.4, d + 3.2), 1, (d + 3.2) / Math.max(w + 2.4, d + 3.2));
    roof.position.set(x, gy + h + 1.5, z + 0.4);
    roof.castShadow = true;
    scene.add(roof);

    if (hasCourtyard) {
      // Solid stone courtyard boundary walls with open front gate
      for (const side of [-1, 1]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, d + 6), stoneWallMat);
        sideWall.position.set(x + side * (w / 2 + 3.2), gy + 0.65, z + 1.2);
        scene.add(sideWall);
        addBoxCollider(x + side * (w / 2 + 3.2), gy + 0.65, z + 1.2, 0.3, 0.65, (d + 6) * 0.5, 0.35, 0.12);
      }
    }

    addBoxCollider(x, gy + h / 2, z, w / 2, h / 2, d / 2, 0.3, 0.1);
  };

  // --- POPULATE SOUTHERN HARBOR CITY ---
  // NW & NE Downtown Skyscraper Core (clear of fuel_city & city avenues)
  addSkyscraper(-110, 385, 24, 22, 62, 0);
  addSkyscraper(-58, 390, 22, 20, 48, 1);
  addSkyscraper(50, 390, 24, 22, 54, 0);
  addSkyscraper(118, 385, 22, 22, 44, 1);

  // Outer West & East Skyline
  addSkyscraper(-235, 370, 26, 26, 46, 1);
  addApartmentBlock(-235, 430, 24, 24, 24, 2, 0x2563eb);
  addApartmentBlock(-235, 535, 24, 24, 20, 3, 0x059669);
  addApartmentBlock(-235, 594, 22, 20, 16, 2, 0xd97706);

  addSkyscraper(235, 370, 26, 26, 48, 0);
  addApartmentBlock(235, 424, 24, 22, 22, 3, 0xdc2626);
  addApartmentBlock(235, 535, 24, 24, 18, 2, 0x0284c7);
  addApartmentBlock(235, 592, 22, 20, 15, 3, 0x9333ea);

  // Mid City Apartments around Sakura Park Avenue
  addApartmentBlock(-125, 520, 20, 18, 20, 2, 0xec4899);
  addApartmentBlock(125, 520, 20, 18, 22, 3, 0xf97316);

  // --- FUNCTIONAL BUILDING 1: Horizon Motors Dealership (75, 545) ---
  // Open-front glass pavilion with showroom display car!
  const dy = getTerrainHeight(75, 545);
  const dRoof = new THREE.Mesh(new THREE.BoxGeometry(28, 0.9, 18), darkMetalMat);
  dRoof.position.set(75, dy + 6.8, 534);
  dRoof.castShadow = true;
  scene.add(dRoof);
  const dNeon = new THREE.Mesh(new THREE.BoxGeometry(28.4, 0.65, 18.4), neonOrangeMat);
  dNeon.position.set(75, dy + 7.4, 534);
  scene.add(dNeon);
  const dBackWall = new THREE.Mesh(new THREE.BoxGeometry(28, 6.8, 1.2), concreteMat);
  dBackWall.position.set(75, dy + 3.4, 525.5);
  scene.add(dBackWall);
  addBoxCollider(75, dy + 3.4, 525.5, 14, 3.4, 0.8);
  for (const px of [62, 88]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.8, 0.9), darkMetalMat);
    col.position.set(px, dy + 3.4, 542);
    scene.add(col);
    addBoxCollider(px, dy + 3.4, 542, 0.5, 3.4, 0.5, 0.28, 0.12);
  }
  // Display plinth & miniature showroom showcase car silhouette inside dealership (solid colliders!)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.35, 24), concreteMat);
  plinth.position.set(75, dy + 0.18, 534);
  scene.add(plinth);
  addCylinderCollider(75, dy + 0.18, 534, 0.22, 3.6, 0.3, 0.12);
  const showCar = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 0.85, 4.3),
    new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.2, clearcoat: 1.0 })
  );
  showCar.position.set(75, dy + 0.78, 534);
  showCar.rotation.y = 0.45;
  scene.add(showCar);
  addRotatedBoxCollider(75, dy + 0.78, 534, 1.0, 0.52, 2.2, 0.45, 0.25, 0.15);

  // --- FUNCTIONAL BUILDING 2: Velocity Workshop (-85, 545) ---
  // Open drive-through tuning bay with steel lift frame & neon sign
  const wy = getTerrainHeight(-85, 545);
  const wsRoof = new THREE.Mesh(new THREE.BoxGeometry(26, 0.8, 16), darkMetalMat);
  wsRoof.position.set(-85, wy + 6.4, 560);
  wsRoof.castShadow = true;
  scene.add(wsRoof);
  const wsNeon = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.65, 16.4), neonPurpleMat);
  wsNeon.position.set(-85, wy + 7.0, 560);
  scene.add(wsNeon);
  const wsBack = new THREE.Mesh(new THREE.BoxGeometry(26, 6.4, 1.2), darkMetalMat);
  wsBack.position.set(-85, wy + 3.2, 567.5);
  scene.add(wsBack);
  addBoxCollider(-85, wy + 3.2, 567.5, 13, 3.2, 0.8);
  for (const px of [-97, -73]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.4, 0.9), darkMetalMat);
    col.position.set(px, wy + 3.2, 552.5);
    scene.add(col);
    addBoxCollider(px, wy + 3.2, 552.5, 0.5, 3.2, 0.5, 0.28, 0.12);
  }

  // --- FUNCTIONAL BUILDING 3: Apex Fuel Station (85, 380) ---
  const fy = getTerrainHeight(85, 380);
  const fCanopy = new THREE.Mesh(new THREE.BoxGeometry(24, 0.8, 14), concreteMat);
  fCanopy.position.set(85, fy + 5.6, 380);
  fCanopy.castShadow = true;
  scene.add(fCanopy);
  const fFascia = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.55, 14.4), neonCyanMat);
  fFascia.position.set(85, fy + 6.1, 380);
  scene.add(fFascia);
  for (const px of [75, 95]) {
    for (const pz of [375, 385]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.6, 0.6), darkMetalMat);
      p.position.set(px, fy + 2.8, pz);
      scene.add(p);
      addBoxCollider(px, fy + 2.8, pz, 0.35, 2.8, 0.35);
    }
  }
  for (const px of [81, 89]) {
    const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.7), concreteMat);
    pump.position.set(px, fy + 0.9, 380);
    scene.add(pump);
    addBoxCollider(px, fy + 0.9, 380, 0.55, 0.9, 0.35);
  }

  // --- FUNCTIONAL ENTERABLE BUILDING 4: Sakura Bistro & Cafe (-85, 380) ---
  const by = getTerrainHeight(-85, 380);
  const bistroBack = new THREE.Mesh(new THREE.BoxGeometry(20, 5.2, 1.2), woodMat);
  bistroBack.position.set(-85, by + 2.6, 368);
  scene.add(bistroBack);
  addBoxCollider(-85, by + 2.6, 368, 10, 2.6, 0.8);
  const bistroRoof = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 14), roofSlate);
  bistroRoof.position.set(-85, by + 5.2, 374);
  bistroRoof.castShadow = true;
  scene.add(bistroRoof);
  const bistroSign = new THREE.Mesh(new THREE.BoxGeometry(12, 0.9, 0.4), neonPinkMat);
  bistroSign.position.set(-85, by + 4.8, 381.1);
  scene.add(bistroSign);
  const bistroCounter = new THREE.Mesh(new THREE.BoxGeometry(12, 1.1, 1.6), warmInteriorMat);
  bistroCounter.position.set(-85, by + 0.55, 371.5);
  scene.add(bistroCounter);
  addBoxCollider(-85, by + 0.55, 371.5, 6.0, 0.55, 0.8, 0.3, 0.12);

  // --- WESTERN OVAL STADIUM ("Horizon Dome" at (-1160, -180)) ---
  const sy = getTerrainHeight(-1160, -180);
  const stadiumBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(64, 52, 22, 28, 1, true),
    concreteMat
  );
  stadiumBowl.position.set(-1160, sy + 11, -180);
  stadiumBowl.scale.set(1.0, 1.0, 1.35);
  stadiumBowl.castShadow = true;
  scene.add(stadiumBowl);
  const stadiumRim = new THREE.Mesh(
    new THREE.TorusGeometry(60, 4.8, 8, 28).rotateX(Math.PI / 2),
    neonOrangeMat
  );
  stadiumRim.position.set(-1160, sy + 22, -180);
  stadiumRim.scale.set(1.0, 1.0, 1.35);
  scene.add(stadiumRim);
  // Segmented oval wall colliders matching the curved stadium exterior (no giant invisible box corners!)
  {
    const segs = 16;
    const rx = 56;
    const rz = 56 * 1.35;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = -1160 + Math.cos(a0) * rx;
      const z0 = -180 + Math.sin(a0) * rz;
      const x1 = -1160 + Math.cos(a1) * rx;
      const z1 = -180 + Math.sin(a1) * rz;
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      addRotatedBoxCollider((x0 + x1) * 0.5, sy + 11, (z0 + z1) * 0.5, 2.2, 11, segLen * 0.52, yaw, 0.28, 0.12);
    }
  }

  // --- SAKURA VALLEY VILLAGE BUILDINGS (Anchored around (-520, -320)) ---
  addVillageHouse(-590, -360, 12, 10, 5.0, 0xf3eadc, roofTerracotta, true);
  addVillageHouse(-465, -395, 11, 9, 4.8, 0xe8dfd0, roofSlate, true);
  addVillageHouse(-655, -450, 12, 10, 5.2, 0xf5efe6, roofTerracotta, true);
  addVillageHouse(-530, -520, 11, 9, 4.8, 0xede2d2, roofSlate, true);
  addVillageHouse(-740, -490, 11, 9, 4.6, 0xf4eadc, roofTerracotta, false);
  addVillageHouse(-720, -360, 12, 10, 5.2, 0xe7dcd0, roofSlate, true);

  // Emerald Island Resort Villas & Coastal Cottages (clear of ring road & coastal expressway)
  addVillageHouse(1595, 365, 13, 10, 5.2, 0xf5efe6, roofTerracotta, true);
  addVillageHouse(1675, 485, 14, 11, 5.4, 0xf3eadc, roofSlate, true);
  addVillageHouse(918, -320, 12, 9, 4.8, 0xf5efe6, roofTerracotta, true);

  // Rural Red Barn & Silo near Sakura Valley Timber Trail
  addVillageHouse(-680, -720, 20, 14, 8.2, 0x9b2c2c, roofSlate, false);
  const siloY = getTerrainHeight(-660, -720);
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 14, 14), concreteMat);
  silo.position.set(-660, siloY + 7, -720);
  silo.castShadow = true;
  scene.add(silo);
  addCylinderCollider(-660, siloY + 7, -720, 7, 3.4);

  // --- ALPINE SUMMIT OBSERVATION PAVILION (148, -2008, clear of touge road!) ---
  const pavX = 148;
  const pavZ = -2008;
  const sumY = getTerrainHeight(pavX, pavZ);
  const pavBase = new THREE.Mesh(new THREE.BoxGeometry(18, 0.9, 16), stoneWallMat);
  pavBase.position.set(pavX, sumY + 0.45, pavZ);
  scene.add(pavBase);
  for (const px of [pavX - 7, pavX + 7]) {
    for (const pz of [pavZ - 6, pavZ + 6]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.8, 0.5), woodMat);
      p.position.set(px, sumY + 2.8, pz);
      scene.add(p);
      addBoxCollider(px, sumY + 2.8, pz, 0.3, 2.4, 0.3, 0.3, 0.12);
    }
  }
  const pavRoof = new THREE.Mesh(
    new THREE.ConeGeometry(13, 4.2, 4).rotateY(Math.PI / 4),
    roofTerracotta
  );
  pavRoof.position.set(pavX, sumY + 6.9, pavZ);
  pavRoof.castShadow = true;
  scene.add(pavRoof);

  // --- ICONIC HARBOR SKYLINE OBSERVATION SPIRE (inspired by FH6 Tokyo skyline) ---
  {
    const sx = 36;
    const sz = 342;
    const gy = getTerrainHeight(sx, sz);
    const spireMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65, roughness: 0.32 });
    const spireGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    const basePod = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 11.5, 18, 12), concreteMat);
    basePod.position.set(sx, gy + 9, sz);
    basePod.castShadow = true;
    scene.add(basePod);

    const shaftLow = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 7.0, 52, 12), spireMat);
    shaftLow.position.set(sx, gy + 44, sz);
    shaftLow.castShadow = true;
    scene.add(shaftLow);

    const deck1 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.2, 5.5, 16), glassMat);
    deck1.position.set(sx, gy + 70, sz);
    scene.add(deck1);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(6.9, 0.45, 8, 24).rotateX(Math.PI / 2), spireGlowMat);
    ring1.position.set(sx, gy + 72.5, sz);
    scene.add(ring1);

    const shaftHigh = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.6, 26, 12), spireMat);
    shaftHigh.position.set(sx, gy + 85, sz);
    scene.add(shaftHigh);

    const deck2 = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 3.8, 4.0, 16), glassMat);
    deck2.position.set(sx, gy + 98, sz);
    scene.add(deck2);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.35, 8, 20).rotateX(Math.PI / 2), neonCyanMat);
    ring2.position.set(sx, gy + 99.8, sz);
    scene.add(ring2);

    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.15, 28, 8), spireMat);
    needle.position.set(sx, gy + 114, sz);
    scene.add(needle);

    const topBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), neonOrangeMat);
    topBeacon.position.set(sx, gy + 128.4, sz);
    scene.add(topBeacon);

    addCylinderCollider(sx, gy + 20, sz, 20, 11.5);
  }

  // Additional dense skyline towers framing Harbor City vista (clear of avenues)
  addSkyscraper(-154, 352, 24, 22, 52, 1);
  addSkyscraper(154, 348, 22, 20, 58, 0);
  addSkyscraper(-28, 336, 20, 18, 42, 0);

  // --- GRAND COASTAL BAY SUSPENSION BRIDGE (520m iconic span to Emerald Island!) ---
  {
    const ax = 955;
    const az = -92;
    const bx = 1385;
    const bz = 235;
    const dx = bx - ax;
    const dz = bz - az;
    const spanLen = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set((ax + bx) * 0.5, 2.5, (az + bz) * 0.5);
    bridgeGroup.rotation.y = yaw;

    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.45 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.35 });
    const pylonOffset = spanLen * 0.28;
    const pylonH = 74;

    for (const pz of [-pylonOffset, pylonOffset]) {
      for (const px of [-10.2, 10.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(2.4, pylonH, 2.8), pylonMat);
        leg.position.set(px, pylonH * 0.5 - 5, pz);
        leg.castShadow = true;
        bridgeGroup.add(leg);

        // Exact world-space rotated Rapier collider for each massive suspension tower leg
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const wx = bridgeGroup.position.x + px * cosY + pz * sinY;
        const wz = bridgeGroup.position.z - px * sinY + pz * cosY;
        addRotatedBoxCollider(wx, bridgeGroup.position.y + pylonH * 0.5 - 5, wz, 1.25, pylonH * 0.5, 1.45, yaw, 0.25, 0.14);

        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), neonOrangeMat);
        beacon.position.set(px, pylonH - 4.4, pz);
        bridgeGroup.add(beacon);
      }
      const crossTop = new THREE.Mesh(new THREE.BoxGeometry(22.6, 2.6, 2.2), pylonMat);
      crossTop.position.set(0, pylonH - 12, pz);
      bridgeGroup.add(crossTop);
      const crossMid = new THREE.Mesh(new THREE.BoxGeometry(21.8, 2.0, 2.0), pylonMat);
      crossMid.position.set(0, pylonH * 0.52, pz);
      bridgeGroup.add(crossMid);
    }

    for (const px of [-10.2, 10.2]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, 3.0, -spanLen * 0.52),
        new THREE.Vector3(px, pylonH - 6, -pylonOffset),
        new THREE.Vector3(px, 16.5, 0),
        new THREE.Vector3(px, pylonH - 6, pylonOffset),
        new THREE.Vector3(px, 3.0, spanLen * 0.52),
      ]);
      const cableGeo = new THREE.TubeGeometry(curve, 36, 0.42, 6, false);
      bridgeGroup.add(new THREE.Mesh(cableGeo, cableMat));
    }

    scene.add(bridgeGroup);
  }

  // --- HARBOR PIER WAREHOUSES & LIGHTHOUSES ---
  addApartmentBlock(135, 700, 24, 16, 12, 1, 0x0284c7);
  addApartmentBlock(-35, 700, 22, 16, 10, 0, 0x0ea5e9);

  return buildingRegistry;
}
