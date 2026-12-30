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
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb8b0a1, roughness: 0.85 });
  const limestoneMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.80, metalness: 0.04 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ color: 0xc8a47c, roughness: 0.84, metalness: 0.03 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0x9b5a42, roughness: 0.86, metalness: 0.02 });
  const copperRoofMat = new THREE.MeshStandardMaterial({ color: 0x3b8f7a, roughness: 0.52, metalness: 0.38 });
  const tealGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e4d5e,
    metalness: 0.62,
    roughness: 0.14,
    clearcoat: 0.9,
    envMapIntensity: 1.5,
  });
  const neonRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.85,
  });
  const chromeMastMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.82, roughness: 0.24 });

  // Helper: retro neon rooftop / café sign texture
  const makeNeonSignTex = (text, bg = '#1b1412', fg = '#ff4b4b', sub = '') => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = fg;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, sub ? 25 : 34);
    if (sub) {
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(sub, 128, 48);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  // --- Rooftop Manhattan Wooden Water Tower helper ---
  const addWaterTower = (grp, x, topY, z) => {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.2, 8), woodMat);
    tank.position.set(x, topY + 2.4, z);
    grp.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.28, 0.9, 8), roofSlate);
    cap.position.set(x, topY + 3.9, z);
    grp.add(cap);
    for (const sx of [-0.65, 0.65]) {
      for (const sz of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 0.14), darkMetalMat);
        leg.position.set(x + sx, topY + 0.7, z + sz);
        grp.add(leg);
      }
    }
  };

  // --- 1B. Iconic Empire Horizon Tower (Stepped Limestone Art-Deco Skyscraper!) ---
  const addEmpireStateTower = (x, z) => {
    const gy = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    const fMat = facadeMats[1]; // Warm limestone windows

    const tiers = [
      { w: 30, d: 28, h: 12, mat: limestoneMat },
      { w: 25, d: 23, h: 16, mat: fMat },
      { w: 20, d: 18, h: 14, mat: fMat },
      { w: 16.5, d: 15, h: 58, mat: fMat }, // Soaring vertical fluted shaft
      { w: 13.0, d: 11.8, h: 11, mat: limestoneMat },
      { w: 9.8, d: 9.0, h: 8, mat: limestoneMat },
      { w: 6.8, d: 6.4, h: 6.5, mat: limestoneMat },
    ];
    let curY = gy;
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const box = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), t.mat);
      box.position.set(x, curY + t.h * 0.5, z);
      box.castShadow = true;
      box.receiveShadow = true;
      grp.add(box);

      // Vertical limestone corner pilasters framing the towering main shaft
      if (i === 3) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, t.h + 1.5, 1.1), limestoneMat);
            rib.position.set(x + sx * (t.w * 0.48), curY + t.h * 0.5, z + sz * (t.d * 0.48));
            grp.add(rib);
          }
          // Recessed center vertical fins
          const midRib = new THREE.Mesh(new THREE.BoxGeometry(0.65, t.h, t.d + 0.5), limestoneMat);
          midRib.position.set(x + sx * (t.w * 0.2), curY + t.h * 0.5, z);
          grp.add(midRib);
        }
      }
      curY += t.h;
    }

    // Illuminated observation deck crown + iconic Art-Deco metallic mooring mast & needle spire!
    const obsRing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.2, 6.8), warmInteriorMat);
    obsRing.position.set(x, curY + 0.4, z);
    grp.add(obsRing);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.5, 22, 12), chromeMastMat);
    mast.position.set(x, curY + 12.0, z);
    grp.add(mast);

    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.55, 18, 8), chromeMastMat);
    needle.position.set(x, curY + 31.5, z);
    grp.add(needle);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), neonRedMat);
    beacon.position.set(x, curY + 41.0, z);
    grp.add(beacon);

    scene.add(grp);
    addBoxCollider(x, gy + 50, z, 15.2, 50, 14.2, 0.25, 0.1);
  };

  // --- 1C. Vintage Stepped Hotel Tower w/ Glowing Red Sign ("NEW YORKER" style!) ---
  const addVintageHotelTower = (x, z, w, d, h, signText) => {
    const gy = getTerrainHeight(x, z);
    const fMat = facadeMats[1];
    const grp = new THREE.Group();

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.46, d), fMat);
    base.position.set(x, gy + h * 0.23, z);
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    const mid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.34, d * 0.78), fMat);
    mid.position.set(x, gy + h * 0.46 + h * 0.17, z);
    mid.castShadow = true;
    grp.add(mid);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, h * 0.20, d * 0.56), limestoneMat);
    crown.position.set(x, gy + h * 0.80 + h * 0.10, z);
    grp.add(crown);

    const signMat = new THREE.MeshStandardMaterial({
      map: makeNeonSignTex(signText, '#231312', '#ff3b3b'),
      emissive: 0xff2b2b,
      emissiveMap: makeNeonSignTex(signText, '#000000', '#ff3b3b'),
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 3.2, 0.45), signMat);
    signBoard.position.set(x, gy + h + 1.5, z + d * 0.28);
    grp.add(signBoard);
    const signBack = signBoard.clone();
    signBack.position.z = z - d * 0.28;
    grp.add(signBack);

    scene.add(grp);
    addBoxCollider(x, gy + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, 0.25, 0.1);
  };

  // --- 1D. Sleek Dark Teal Glass Curtain-Wall Monolith (right side of reference photo!) ---
  const addTealGlassMonolith = (x, z, w, d, h) => {
    const gy = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tealGlassMat);
    tower.position.set(x, gy + h * 0.5, z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    grp.add(tower);

    // Subtle crisp metallic floor louver bands
    const bands = Math.max(3, Math.floor(h / 18));
    for (let i = 1; i <= bands; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.65, d + 0.35), darkMetalMat);
      band.position.set(x, gy + (h * i) / (bands + 1), z);
      grp.add(band);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 3.2, d * 0.88), roofDarkMat);
    roof.position.set(x, gy + h + 1.6, z);
    grp.add(roof);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.4), neonRedMat);
    badge.position.set(x + w * 0.25, gy + h - 3.2, z + d * 0.5 + 0.15);
    grp.add(badge);

    scene.add(grp);
    addBoxCollider(x, gy + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, 0.25, 0.1);
  };

  // --- 1E. Verdigris Copper Pyramid-Roof Sandstone Building (left of Empire State!) ---
  const addCopperRoofTower = (x, z, w, d, h) => {
    const gy = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMats[1]);
    body.position.set(x, gy + h * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);
    const pyr = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.66, 7.5, 4).rotateY(Math.PI / 4),
      copperRoofMat
    );
    pyr.position.set(x, gy + h + 3.7, z);
    pyr.castShadow = true;
    grp.add(pyr);
    scene.add(grp);
    addBoxCollider(x, gy + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, 0.25, 0.1);
  };

  // --- 1F. Street-Level Midtown / Boulevard Cafe with Striped Awning & Umbrella Patio ---
  const addStreetCafe = (x, z, w, d, awningHex, signText, rotY = 0) => {
    const gy = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, gy, z);
    grp.rotation.y = rotY;

    const h = 9.5 + ((Math.abs(x * 7 + z * 3) % 7) * 1.4);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), terracottaMat);
    body.position.set(0, h * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const storefront = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 3.0, 0.25), warmInteriorMat);
    storefront.position.set(0, 1.8, d * 0.5 + 0.08);
    grp.add(storefront);

    const awningMat = new THREE.MeshStandardMaterial({ color: awningHex, roughness: 0.72 });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.28, 2.8), awningMat);
    awning.position.set(0, 3.6, d * 0.5 + 1.3);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    grp.add(awning);

    const signMat = new THREE.MeshStandardMaterial({
      map: makeNeonSignTex(signText, '#1d1614', '#fde68a', 'OPEN DAILY'),
      emissive: 0xffd166,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 1.3, 0.26), signMat);
    sign.position.set(0, 4.6, d * 0.5 + 0.16);
    grp.add(sign);

    // Outdoor patio café umbrella tables
    for (const tx of [-w * 0.28, w * 0.28]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.55, 0.75, 8), concreteMat);
      tbl.position.set(tx, 0.38, d * 0.5 + 2.4);
      grp.add(tbl);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), darkMetalMat);
      pole.position.set(tx, 1.4, d * 0.5 + 2.4);
      grp.add(pole);
      const umb = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 8), awningMat);
      umb.position.set(tx, 2.45, d * 0.5 + 2.4);
      umb.castShadow = true;
      grp.add(umb);
    }

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.65, d + 0.7), limestoneMat);
    cornice.position.set(0, h + 0.25, 0);
    grp.add(cornice);

    scene.add(grp);
    addRotatedBoxCollider(x, gy + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, rotY, 0.25, 0.1);
  };

  // --- 1G. Varied Midtown Brick/Sandstone/Concrete Filler Building w/ Optional Water Tower ---
  const addMidtownFiller = (x, z, w, d, h, styleIdx, waterTower = false) => {
    const gy = getTerrainHeight(x, z);
    const mats = [facadeMats[1], facadeMats[2], facadeMats[3], sandstoneMat, terracottaMat, concreteMat];
    const fMat = mats[styleIdx % mats.length];
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fMat);
    body.position.set(x, gy + h * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.85, d + 0.6), limestoneMat);
    parapet.position.set(x, gy + h + 0.35, z);
    grp.add(parapet);

    const mech = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 2.0, d * 0.36), roofDarkMat);
    mech.position.set(x - w * 0.14, gy + h + 1.1, z);
    grp.add(mech);

    if (waterTower) addWaterTower(grp, x + w * 0.22, gy + h + 0.7, z - d * 0.15);

    scene.add(grp);
    addBoxCollider(x, gy + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, 0.25, 0.1);
  };
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.78 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a6678,
    metalness: 0.32,
    roughness: 0.06,
    transparent: true,
    opacity: 0.68,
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

    const isArtDeco = variant % 2 === 1;
    const podH = 6.0;
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(w + 2.4, podH, d + 2.4),
      isArtDeco ? limestoneMat : concreteMat
    );
    podium.position.set(x, gy + podH / 2, z);
    podium.castShadow = true;
    podium.receiveShadow = true;
    lod0.add(podium);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.35, 3.2), glassMat);
    canopy.position.set(x, gy + 4.4, z + d / 2 + 2.2);
    lod0.add(canopy);

    const shaftH = h * (isArtDeco ? 0.62 : 0.72);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, shaftH, d), fMat);
    shaft.position.set(x, gy + podH + shaftH / 2, z);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    lod0.add(shaft);

    const topH = h * (isArtDeco ? 0.24 : 0.28);
    const topW = w * 0.74;
    const topD = d * 0.74;
    const topMesh = new THREE.Mesh(new THREE.BoxGeometry(topW, topH, topD), fMat);
    topMesh.position.set(x, gy + podH + shaftH + topH / 2, z);
    topMesh.castShadow = true;
    lod0.add(topMesh);

    if (isArtDeco) {
      // Art-Deco limestone setback crown + spire inspired by Image 4!
      const tier2H = h * 0.14;
      const tier2 = new THREE.Mesh(
        new THREE.BoxGeometry(topW * 0.68, tier2H, topD * 0.68),
        limestoneMat
      );
      tier2.position.set(x, gy + podH + shaftH + topH + tier2H * 0.5, z);
      tier2.castShadow = true;
      lod0.add(tier2);

      // Vertical limestone corner pilasters framing Art-Deco facade
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pilaster = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, shaftH + 1.0, 1.1),
            limestoneMat
          );
          pilaster.position.set(x + sx * (w * 0.48), gy + podH + shaftH * 0.5, z + sz * (d * 0.48));
          lod0.add(pilaster);
        }
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.15, 16.5, 8), limestoneMat);
      mast.position.set(x, gy + podH + h + 8.2, z);
      lod0.add(mast);
    } else {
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
    }

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), neonOrangeMat);
    beacon.position.set(x, gy + podH + h + (isArtDeco ? 16.7 : 10.4), z);
    lod0.add(beacon);

    const crownMats = [neonCyanMat, neonPinkMat, neonPurpleMat, neonOrangeMat];
    const crownW = isArtDeco ? topW * 0.68 : topW;
    const crownD = isArtDeco ? topD * 0.68 : topD;
    const crownY = isArtDeco ? gy + podH + shaftH + topH - 0.3 : gy + podH + h - 1.2;
    const crownTrim = new THREE.Mesh(
      new THREE.BoxGeometry(crownW + 0.5, isArtDeco ? 0.42 : 0.55, crownD + 0.5),
      isArtDeco ? limestoneMat : crownMats[variant % crownMats.length]
    );
    crownTrim.position.set(x, crownY, z);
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

  // --- POPULATE SOUTHERN HARBOR CITY & EXPANDED MIDTOWN MANHATTAN SKYLINE ---
  // NW & NE Downtown Core (dramatic varied heights: 16m to 152m!)
  addSkyscraper(-118, 382, 24, 22, 68, 0);
  addVintageHotelTower(-56, 388, 22, 20, 74, 'HORIZON');
  addTealGlassMonolith(56, 388, 22, 20, 86);
  addCopperRoofTower(118, 385, 22, 22, 46);

  // Mid City Apartments around Sakura Park Avenue (clear of Dealership/Workshop/Fuel/Bistro)
  addMidtownFiller(-128, 520, 22, 18, 24, 1, true);
  addMidtownFiller(128, 520, 22, 18, 32, 3, true);
  addMidtownFiller(-136, 342, 20, 18, 38, 4, false);
  addMidtownFiller(138, 344, 22, 18, 52, 0, true);

  // === HERO MIDTOWN EAST DISTRICT (Between x=180..370, inspired by Empire State photo!) ===
  // 1) Iconic Empire Horizon Tower (~152m stepped limestone Art-Deco centerpiece!)
  addEmpireStateTower(225, 342);
  // 2) Tall Teal Glass Curtain-Wall Monolith flanking east skyline (~94m)
  addTealGlassMonolith(320, 342, 28, 24, 94);
  // 3) Vintage "MANHATTAN" Hotel w/ glowing crimson neon rooftop sign (~64m)
  addVintageHotelTower(225, 422, 24, 20, 64, 'MANHATTAN');
  // 4) Dense varied mid-rises, stepped offices, brick blocks & water towers!
  addMidtownFiller(320, 422, 26, 22, 42, 1, true);
  addMidtownFiller(225, 580, 24, 22, 36, 4, true);
  addSkyscraper(320, 500, 24, 22, 58, 1);
  addMidtownFiller(320, 580, 28, 22, 26, 3, false);
  addMidtownFiller(225, 658, 24, 18, 18, 2, true);
  addMidtownFiller(320, 658, 28, 18, 22, 4, false);
  addMidtownFiller(292, 658, 16, 16, 14, 5, false);

  // === WEST MIDTOWN DISTRICT (Between x=-260..-180, stepped heights facing Horizon Circuit!) ===
  addSkyscraper(-220, 342, 24, 22, 62, 1);
  addCopperRoofTower(-220, 422, 22, 20, 34);
  addMidtownFiller(-220, 500, 22, 20, 24, 4, true);
  addMidtownFiller(-220, 580, 22, 20, 17, 2, false);
  addMidtownFiller(-220, 658, 22, 18, 13, 3, false);

  // === SOUTH DOWNTOWN WATERFRONT ROW (z = 658, low-mid rise cafes & galleries framing bay!) ===
  addMidtownFiller(-128, 658, 22, 18, 16, 4, false);
  addMidtownFiller(-48, 658, 20, 18, 22, 1, true);
  addMidtownFiller(138, 658, 22, 18, 14, 5, false);

  // === 6 CHARMING NEW STREET-LEVEL CAFES, ESPRESSO BARS & BAKERIES (w/ awnings & patio umbrellas!) ===
  addStreetCafe(225, 500, 20, 16, 0xb91c1c, 'ESPRESSO', 0);       // Midtown East (Manhattan Espresso)
  addStreetCafe(90, 658, 20, 15, 0x0369a1, 'ROASTERY', Math.PI);  // Harbor Waterfront Roastery
  addStreetCafe(-85, 658, 18, 14, 0x047857, 'BAKERY', Math.PI);   // South Downtown Bakery
  addStreetCafe(-46, 512, 16, 12, 0xbe185d, 'PATISSERIE', 0);     // Near Sakura Park Avenue
  addStreetCafe(48, 594, 16, 12, 0xd97706, 'CORNER CAFE', 0);     // Opposite Dealership South
  addStreetCafe(294, 500, 16, 14, 0x7c2d12, 'BISTRO', 0);         // Outer Midtown East Bistro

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

  // Harbor City skyline accents framing the central boulevard (clear of all roads & spire!)
  addVintageHotelTower(-154, 344, 22, 20, 56, 'GRAND');
  addTealGlassMonolith(-152, 594, 20, 18, 42);
  addMidtownFiller(152, 594, 20, 18, 29, 4, true);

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
      for (const px of [-13.6, 13.6]) {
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
      const crossTop = new THREE.Mesh(new THREE.BoxGeometry(29.6, 2.6, 2.2), pylonMat);
      crossTop.position.set(0, pylonH - 12, pz);
      bridgeGroup.add(crossTop);
      const crossMid = new THREE.Mesh(new THREE.BoxGeometry(28.8, 2.0, 2.0), pylonMat);
      crossMid.position.set(0, pylonH * 0.52, pz);
      bridgeGroup.add(crossMid);
    }

    for (const px of [-13.6, 13.6]) {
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
