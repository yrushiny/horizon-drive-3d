import * as THREE from 'three';
import { getTerrainHeight } from './terrain.js';

/**
 * Procedural multi-part building templates & functional/enterable structures.
 * Replaces simple boxes with stepped skyscrapers, balconies, awnings,
 * pitched-roof traditional village houses with verandas/courtyards,
 * the Western Stadium Dome, and open drive-through/enterable landmarks.
 */
export function buildWorldArchitecture(scene, addBoxCollider, facadeMats) {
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

  // --- 1. Stepped Modern Skyscraper (Podium + Tower + Setback + Rooftop Crown) ---
  const addSkyscraper = (x, z, w, d, h, variant) => {
    const gy = getTerrainHeight(x, z);
    const fMat = facadeMats[variant % facadeMats.length];

    // Ground lobby podium
    const podH = 6.0;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, podH, d + 2.4), concreteMat);
    podium.position.set(x, gy + podH / 2, z);
    podium.castShadow = true;
    podium.receiveShadow = true;
    scene.add(podium);

    // Entrance glass canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.35, 3.2), glassMat);
    canopy.position.set(x, gy + 4.4, z + d / 2 + 2.2);
    scene.add(canopy);

    // Main shaft
    const shaftH = h * 0.72;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, shaftH, d), fMat);
    shaft.position.set(x, gy + podH + shaftH / 2, z);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    scene.add(shaft);

    // Upper setback tier
    const topH = h * 0.28;
    const topW = w * 0.76;
    const topD = d * 0.76;
    const topMesh = new THREE.Mesh(new THREE.BoxGeometry(topW, topH, topD), fMat);
    topMesh.position.set(x, gy + podH + shaftH + topH / 2, z);
    topMesh.castShadow = true;
    scene.add(topMesh);

    // Vertical architectural fins
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.55, shaftH + 1.5, d + 0.6), darkMetalMat);
      fin.position.set(x + side * (w * 0.35), gy + podH + shaftH / 2, z);
      scene.add(fin);
    }

    // Rooftop mechanical penthouse & antenna spire
    const mech = new THREE.Mesh(new THREE.BoxGeometry(topW * 0.5, 3.0, topD * 0.5), roofDarkMat);
    mech.position.set(x, gy + podH + h + 1.5, z);
    scene.add(mech);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 7.5, 6), darkMetalMat);
    spire.position.set(x, gy + podH + h + 6.5, z);
    scene.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), neonOrangeMat);
    beacon.position.set(x, gy + podH + h + 10.4, z);
    scene.add(beacon);

    addBoxCollider(x, gy + h / 2, z, (w + 2.4) / 2, h / 2 + 3, (d + 2.4) / 2, 0.25, 0.1);
  };

  // --- 2. Mid-Rise Apartment / Commercial Block with Balconies & Storefront Awning ---
  const addApartmentBlock = (x, z, w, d, h, variant, awningColor = 0xd97706) => {
    const gy = getTerrainHeight(x, z);
    const fMat = facadeMats[variant % facadeMats.length];

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fMat);
    body.position.set(x, gy + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    scene.add(body);

    // Protruding balconies on front & back
    const floors = Math.max(2, Math.floor(h / 4.2));
    for (let f = 1; f < floors; f++) {
      const by = gy + f * 4.0 + 1.2;
      const balc = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.28, d + 1.8), concreteMat);
      balc.position.set(x, by, z);
      scene.add(balc);
    }

    // Street-level shop awning & warm window glow
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.85, 0.25, 2.4),
      new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.7 })
    );
    awning.position.set(x, gy + 3.4, z + d / 2 + 1.0);
    awning.rotation.x = 0.22;
    scene.add(awning);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.7, d + 0.8), roofDarkMat);
    roof.position.set(x, gy + h + 0.35, z);
    scene.add(roof);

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
      // Stone courtyard boundary wall with open front gate
      for (const side of [-1, 1]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, d + 6), stoneWallMat);
        sideWall.position.set(x + side * (w / 2 + 3.2), gy + 0.65, z + 1.2);
        scene.add(sideWall);
      }
    }

    addBoxCollider(x, gy + h / 2, z, w / 2, h / 2, d / 2, 0.3, 0.1);
  };

  // --- POPULATE SOUTHERN HARBOR CITY ---
  // NW & NE Downtown Skyscraper Core
  addSkyscraper(-110, 385, 24, 22, 62, 0);
  addSkyscraper(-58, 390, 22, 20, 48, 1);
  addSkyscraper(62, 390, 24, 22, 54, 0);
  addSkyscraper(115, 385, 22, 22, 44, 1);

  // Outer West & East Skyline
  addSkyscraper(-235, 370, 26, 26, 46, 1);
  addApartmentBlock(-235, 435, 24, 24, 24, 2, 0x2563eb);
  addApartmentBlock(-235, 535, 24, 24, 20, 3, 0x059669);
  addApartmentBlock(-235, 600, 22, 20, 16, 2, 0xd97706);

  addSkyscraper(235, 370, 26, 26, 48, 0);
  addApartmentBlock(235, 445, 24, 24, 22, 3, 0xdc2626);
  addApartmentBlock(235, 535, 24, 24, 18, 2, 0x0284c7);
  addApartmentBlock(235, 600, 22, 20, 15, 3, 0x9333ea);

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
  }
  // Display plinth & miniature showroom showcase car silhouette inside dealership
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.35, 24), concreteMat);
  plinth.position.set(75, dy + 0.18, 534);
  scene.add(plinth);
  const showCar = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 0.85, 4.3),
    new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.2, clearcoat: 1.0 })
  );
  showCar.position.set(75, dy + 0.78, 534);
  showCar.rotation.y = 0.45;
  scene.add(showCar);

  // --- FUNCTIONAL BUILDING 2: Velocity Workshop (-85, 545) ---
  // Open drive-through tuning bay with steel lift frame & neon sign
  const wy = getTerrainHeight(-85, 545);
  const wsRoof = new THREE.Mesh(new THREE.BoxGeometry(26, 0.8, 16), darkMetalMat);
  wsRoof.position.set(-85, wy + 6.4, 560);
  wsRoof.castShadow = true;
  scene.add(wsRoof);
  const wsNeon = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.65, 16.4), neonPurpleMat);
  wsNeon.position.set(-85, dy + 7.0, 560);
  scene.add(wsNeon);
  const wsBack = new THREE.Mesh(new THREE.BoxGeometry(26, 6.4, 1.2), darkMetalMat);
  wsBack.position.set(-85, wy + 3.2, 567.5);
  scene.add(wsBack);
  addBoxCollider(-85, wy + 3.2, 567.5, 13, 3.2, 0.8);
  for (const px of [-97, -73]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.4, 0.9), darkMetalMat);
    col.position.set(px, wy + 3.2, 552.5);
    scene.add(col);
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

  // --- WESTERN OVAL STADIUM ("Horizon Dome" at (-575, -55) matching images.jpg) ---
  const sy = getTerrainHeight(-575, -55);
  const stadiumBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(52, 42, 18, 24, 1, true),
    concreteMat
  );
  stadiumBowl.position.set(-575, sy + 9, -55);
  stadiumBowl.scale.set(1.0, 1.0, 1.35);
  stadiumBowl.castShadow = true;
  scene.add(stadiumBowl);
  const stadiumRim = new THREE.Mesh(
    new THREE.TorusGeometry(49, 4.2, 8, 28).rotateX(Math.PI / 2),
    neonOrangeMat
  );
  stadiumRim.position.set(-575, sy + 18, -55);
  stadiumRim.scale.set(1.0, 1.0, 1.35);
  scene.add(stadiumRim);
  addBoxCollider(-575, sy + 9, -55, 48, 10, 62);

  // --- SAKURA VILLAGE BUILDINGS ---
  addVillageHouse(-275, -135, 11, 9, 4.8, 0xf3eadc, roofTerracotta, true);
  addVillageHouse(-210, -105, 10, 9, 4.5, 0xe8dfd0, roofSlate, true);
  addVillageHouse(-295, -205, 12, 9, 5.0, 0xf5efe6, roofTerracotta, true);
  addVillageHouse(-185, -235, 11, 9, 4.6, 0xede2d2, roofSlate, true);
  addVillageHouse(-145, -135, 10, 8, 4.5, 0xf4eadc, roofTerracotta, false);
  addVillageHouse(-320, -245, 12, 10, 5.2, 0xe7dcd0, roofSlate, true);

  // Coastal Village Cottages on East Bay & SE Island
  addVillageHouse(465, -125, 11, 9, 4.6, 0xf5efe6, roofTerracotta, true);
  addVillageHouse(555, 225, 12, 10, 5.0, 0xf3eadc, roofSlate, true);

  // Rural Red Barn & Silo near Dirt Valley Farm
  addVillageHouse(-295, -420, 18, 13, 7.6, 0x9b2c2c, roofSlate, false);
  const siloY = getTerrainHeight(-278, -420);
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 13, 14), concreteMat);
  silo.position.set(-278, siloY + 6.5, -420);
  silo.castShadow = true;
  scene.add(silo);
  addBoxCollider(-278, siloY + 6.5, -420, 3.2, 6.5, 3.2);

  // --- ALPINE SUMMIT OBSERVATION PAVILION (40, -990) ---
  const sumY = getTerrainHeight(40, -990);
  const pavBase = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 14), stoneWallMat);
  pavBase.position.set(40, sumY + 0.4, -990);
  scene.add(pavBase);
  for (const px of [34, 46]) {
    for (const pz of [-995, -985]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.4, 0.45), woodMat);
      p.position.set(px, sumY + 2.6, pz);
      scene.add(p);
    }
  }
  const pavRoof = new THREE.Mesh(
    new THREE.ConeGeometry(11.5, 3.6, 4).rotateY(Math.PI / 4),
    roofTerracotta
  );
  pavRoof.position.set(40, sumY + 6.4, -990);
  pavRoof.castShadow = true;
  scene.add(pavRoof);

  // --- HARBOR PIER WAREHOUSES & LIGHTHOUSES ---
  addApartmentBlock(135, 700, 24, 16, 12, 1, 0x0284c7);
  addApartmentBlock(-35, 700, 22, 16, 10, 0, 0x0ea5e9);
}
