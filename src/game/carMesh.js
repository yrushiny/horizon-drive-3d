import * as THREE from 'three';
import { createCarbonFiberPBRMaps, createTireTreadPBRMaps } from './pbrTextures.js';
import { buildFerrariGLBHierarchy, buildMintGLBHierarchy, loadCarGLB } from './gltfCarLoader.js';
import { VEHICLE_SPECS } from './vehicleSpecs.js';

/**
 * Creates a live-customizable 3D vehicle mesh supporting multiple vehicle silhouettes
 * ('gt_coupe' | 'drift_rx' | 'vipera_s8' | 'suv') and real-time workshop mods
 * (paint color, wheel design, spoiler style, body kit, and ride height).
 */
function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  // Soft outer ambient occlusion ellipse
  const outer = ctx.createRadialGradient(128, 256, 30, 128, 256, 238);
  outer.addColorStop(0.0, 'rgba(0,0,0,0.88)');
  outer.addColorStop(0.45, 'rgba(0,0,0,0.58)');
  outer.addColorStop(0.75, 'rgba(0,0,0,0.20)');
  outer.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.scale(0.56, 1.0);
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, 512, 512);
  ctx.restore();

  // Deeper AO directly underneath each of the 4 wheel contact patches
  const drawTireAO = (cx, cy) => {
    const tg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46);
    tg.addColorStop(0.0, 'rgba(0,0,0,0.92)');
    tg.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    tg.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();
  };
  drawTireAO(62, 128);
  drawTireAO(194, 128);
  drawTireAO(62, 384);
  drawTireAO(194, 384);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLicensePlateTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e8edf4';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(8, 8, 240, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HORIZON · JP', 128, 23);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px monospace';
  ctx.fillText('H-06 GT', 128, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSportsCarMesh(vehicleId = 'gt_coupe', mods = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Grounded soft ambient-occlusion contact shadow decal hugging the ground beneath chassis
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 5.45).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  contactShadow.position.y = 0.035;
  root.add(contactShadow);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(mods.paintColor || '#c81d18'),
    metalness: 0.88,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envMapIntensity: 2.15,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0e14,
    metalness: 0.35,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: createLicensePlateTexture(),
    emissive: 0xdbeafe,
    emissiveIntensity: 0.16,
    roughness: 0.35,
    metalness: 0.1,
  });

  const carbonMaps = createCarbonFiberPBRMaps(4);
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonMaps.map,
    normalMap: carbonMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: carbonMaps.roughnessMap,
    metalness: 0.25,
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f1622,
    metalness: 0.15,
    roughness: 0.04,
    transparent: true,
    opacity: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.4,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.95,
    roughness: 0.12,
    envMapIntensity: 1.35,
  });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0da,
    metalness: 0.9,
    roughness: 0.18,
  });

  const tireMaps = createTireTreadPBRMaps(4);
  const tireMat = new THREE.MeshStandardMaterial({
    map: tireMaps.map,
    normalMap: tireMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: 0xffffff,
    metalness: 0.04,
    roughness: 0.86,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xffb300,
    metalness: 0.4,
    roughness: 0.3,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff2ff,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0x700a0a,
    emissive: 0xff1810,
    emissiveIntensity: 1.95,
    roughness: 0.15,
  });

  const brakeBarMat = new THREE.MeshStandardMaterial({
    color: 0x550808,
    emissive: 0xff2218,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const wheels = [];
  let wheelRadius = 0.36;
  let steeringWheel = null;
  let headlightSpots = [];

  const clearGroup = (group) => {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
  };

  const buildBody = (id, curMods) => {
    clearGroup(bodyGroup);
    const isSuv = id === 'suv';
    const isVipera = id === 'vipera_s8';
    const isRx = id === 'drift_rx';
    const isWide = curMods.bodyKit === 'wide';

    paintMat.color.set(curMods.paintColor || '#d9301c');

    // --- Chassis Side Profile ---
    const chassisShape = new THREE.Shape();
    if (isSuv) {
      chassisShape.moveTo(-2.30, 0.34);
      chassisShape.lineTo(-2.32, 0.92);
      chassisShape.lineTo(-2.12, 1.08);
      chassisShape.lineTo(1.22, 1.06);
      chassisShape.lineTo(2.02, 0.96);
      chassisShape.lineTo(2.26, 0.72);
      chassisShape.lineTo(2.22, 0.34);
    } else if (isVipera) {
      chassisShape.moveTo(-2.26, 0.16);
      chassisShape.lineTo(-2.30, 0.56);
      chassisShape.lineTo(-1.85, 0.80);
      chassisShape.lineTo(-0.95, 0.84);
      chassisShape.lineTo(0.82, 0.78);
      chassisShape.lineTo(1.85, 0.60);
      chassisShape.lineTo(2.30, 0.38);
      chassisShape.lineTo(2.24, 0.16);
    } else {
      chassisShape.moveTo(-2.22, 0.20);
      chassisShape.lineTo(-2.26, 0.62);
      chassisShape.lineTo(-2.05, 0.86);
      chassisShape.lineTo(-1.15, 0.92);
      chassisShape.lineTo(0.85, 0.86);
      chassisShape.lineTo(1.75, 0.72);
      chassisShape.lineTo(2.24, 0.48);
      chassisShape.lineTo(2.20, 0.20);
    }
    chassisShape.closePath();

    const chassisWidth = (isSuv ? 2.04 : isRx ? 1.88 : 1.94) + (isWide ? 0.14 : 0);
    const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
      depth: chassisWidth,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 3,
    });
    chassisGeo.translate(0, 0, -chassisWidth / 2);
    chassisGeo.rotateY(Math.PI / 2);

    const chassisMesh = new THREE.Mesh(chassisGeo, paintMat);
    chassisMesh.castShadow = true;
    chassisMesh.receiveShadow = true;
    bodyGroup.add(chassisMesh);

    // --- Cabin Greenhouse (smoked reflective exterior glass + sleek rear fastback panel) ---
    const cabinGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a1019,
      metalness: 0.45,
      roughness: 0.04,
      transparent: true,
      opacity: 0.90,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.1,
      side: THREE.FrontSide,
    });

    const cabinShape = new THREE.Shape();
    if (isSuv) {
      cabinShape.moveTo(-2.00, 1.05);
      cabinShape.lineTo(-1.75, 1.66);
      cabinShape.lineTo(0.65, 1.66);
      cabinShape.lineTo(1.30, 1.04);
    } else if (isVipera) {
      cabinShape.moveTo(-1.18, 0.78);
      cabinShape.lineTo(-0.48, 1.18);
      cabinShape.lineTo(0.34, 1.16);
      cabinShape.lineTo(0.96, 0.76);
    } else {
      cabinShape.moveTo(-1.22, 0.86);
      cabinShape.lineTo(-0.55, 1.28);
      cabinShape.lineTo(0.32, 1.26);
      cabinShape.lineTo(0.95, 0.84);
    }
    cabinShape.closePath();

    const cabinWidth = isSuv ? 1.76 : 1.54;
    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: cabinWidth,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    cabinGeo.translate(0, 0, -cabinWidth / 2);
    cabinGeo.rotateY(Math.PI / 2);

    const cabinMesh = new THREE.Mesh(cabinGeo, cabinGlassMat);
    bodyGroup.add(cabinMesh);

    // Interior dashboard & live steering wheel (visible in CAM: COCKPIT)
    const dashY = isSuv ? 1.05 : isVipera ? 0.78 : 0.86;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinWidth - 0.14, 0.12, 0.36), carbonMat);
    dash.position.set(0, dashY, -0.45);
    bodyGroup.add(dash);

    steeringWheel = new THREE.Group();
    steeringWheel.position.set(-0.34, dashY + 0.08, -0.24);
    steeringWheel.rotation.x = 0.32;
    const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), carbonMat);
    const spokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.018), alloyMat);
    steeringWheel.add(rimTorus, spokeBar);
    bodyGroup.add(steeringWheel);

    // Roof cap & sleek smoked rear fastback glass (facing aft only so COCKPIT view stays 100% clear)
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(isSuv ? 1.64 : 1.48, 0.07, isSuv ? 2.22 : 1.02),
      paintMat
    );
    roofCap.position.set(0, isSuv ? 1.72 : isVipera ? 1.24 : 1.34, isSuv ? 0.52 : -0.02);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // Sculpted sloped rear window glass + C-pillar trims (flush to exact extruded fastback slope!)
    const rearGlassH = isSuv ? 0.64 : isVipera ? 0.78 : 0.79;
    const rearGlassY = isSuv ? 1.36 : isVipera ? 0.99 : 1.08;
    const rearGlassZ = isSuv ? 1.88 : isVipera ? 0.84 : 0.88;
    const rearGlassRotX = isSuv ? -0.38 : isVipera ? -1.05 : -1.01;
    const rearGlass = new THREE.Mesh(
      new THREE.BoxGeometry(isSuv ? 1.56 : 1.36, rearGlassH, 0.05),
      glossBlackMat
    );
    rearGlass.position.set(0, rearGlassY, rearGlassZ);
    rearGlass.rotation.x = rearGlassRotX;
    bodyGroup.add(rearGlass);

    for (const side of [-1, 1]) {
      const cPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, rearGlassH + 0.04, 0.09),
        paintMat
      );
      cPillar.position.set(side * (isSuv ? 0.82 : 0.72), rearGlassY, rearGlassZ);
      cPillar.rotation.x = rearGlassRotX;
      cPillar.castShadow = true;
      bodyGroup.add(cPillar);
    }

    // --- Front Splitter & Body Kit Flared Skirts ---
    const splitterW = (isSuv ? 2.08 : 2.04) + (isWide ? 0.22 : 0);
    const splitterD = isWide ? 0.58 : 0.42;
    const splitter = new THREE.Mesh(
      new THREE.BoxGeometry(splitterW, 0.06, splitterD),
      carbonMat
    );
    splitter.position.set(0, isSuv ? 0.34 : 0.18, isWide ? -2.20 : -2.14);
    bodyGroup.add(splitter);

    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, isSuv ? 0.34 : 0.24, 0.08),
      carbonMat
    );
    grille.position.set(0, isSuv ? 0.62 : 0.36, -2.26);
    bodyGroup.add(grille);

    const sideOffset = (isSuv ? 1.04 : 1.0) + (isWide ? 0.09 : 0);
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(isWide ? 0.24 : 0.14, isWide ? 0.11 : 0.08, 2.34),
        carbonMat
      );
      skirt.position.set(side * sideOffset, isSuv ? 0.36 : 0.21, 0);
      bodyGroup.add(skirt);

      if (isWide && !isSuv) {
        // Widebody fender flares over front and rear arches
        for (const fz of [-1.36, 1.36]) {
          const flare = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.28, 0.92),
            paintMat
          );
          flare.position.set(side * (sideOffset + 0.02), 0.54, fz);
          bodyGroup.add(flare);
        }
      }

      // Side mirrors
      const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.14), paintMat);
      mirrorCap.position.set(side * (isSuv ? 1.12 : 1.06), isSuv ? 1.18 : 0.96, -0.60);
      bodyGroup.add(mirrorCap);
    }

    // --- Rear Diffuser, Sculpted Strakes, Rear Haunches & Quad Exhausts ---
    const rearPanel = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.08, isSuv ? 0.36 : 0.28, 0.12),
      glossBlackMat
    );
    rearPanel.position.set(0, isSuv ? 0.90 : 0.68, 2.25);
    bodyGroup.add(rearPanel);

    // Sculpted wide rear fender haunches for athletic supercar stance
    if (!isSuv) {
      for (const side of [-1, 1]) {
        const haunch = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.32, 1.55),
          paintMat
        );
        haunch.position.set(side * (chassisWidth * 0.46), 0.72, 1.25);
        haunch.rotation.z = side * -0.14;
        haunch.castShadow = true;
        bodyGroup.add(haunch);
      }
    }

    // Shark-fin roof antenna & high-mount 3rd brake LED bar
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, 0.22), glossBlackMat);
    sharkFin.position.set(0, isSuv ? 1.79 : isVipera ? 1.31 : 1.41, isSuv ? 1.3 : 0.28);
    sharkFin.rotation.x = -0.25;
    bodyGroup.add(sharkFin);

    const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.03, 0.05), brakeBarMat);
    chmsl.position.set(0, isSuv ? 1.69 : isVipera ? 1.23 : 1.33, isSuv ? 1.62 : 0.46);
    bodyGroup.add(chmsl);

    // Recessed license plate & subtle glowing plate frame
    const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.19, 0.04), plateMat);
    plateMesh.position.set(0, isSuv ? 0.66 : 0.50, 2.29);
    bodyGroup.add(plateMesh);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 0.20), carbonMat);
    diffuser.position.set(0, isSuv ? 0.40 : 0.28, 2.25);
    bodyGroup.add(diffuser);

    // Diffuser vertical aero strakes
    for (const fx of [-0.68, -0.22, 0.0, 0.22, 0.68]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.20, 0.26), glossBlackMat);
      fin.position.set(fx, isSuv ? 0.36 : 0.25, 2.28);
      bodyGroup.add(fin);
    }

    const exhaustGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.22, 14).rotateX(Math.PI / 2);
    const exhaustInnerGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.23, 12).rotateX(Math.PI / 2);
    for (const x of [-0.56, -0.38, 0.38, 0.56]) {
      const tip = new THREE.Mesh(exhaustGeo, chromeMat);
      tip.position.set(x, isSuv ? 0.40 : 0.29, 2.31);
      const bore = new THREE.Mesh(exhaustInnerGeo, glossBlackMat);
      bore.position.set(x, isSuv ? 0.40 : 0.29, 2.315);
      bodyGroup.add(tip, bore);
    }

    // --- Spoiler Variants ('stock' | 'carbon_gt' | 'ducktail' | 'none') ---
    const spoilerStyle = curMods.spoiler || 'stock';
    if (spoilerStyle === 'stock' && !isSuv) {
      const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.055, 0.34), carbonMat);
      wingBlade.position.set(0, isVipera ? 1.08 : 1.15, 2.02);
      wingBlade.rotation.x = 0.12;
      wingBlade.castShadow = true;
      bodyGroup.add(wingBlade);

      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.16), carbonMat);
        pylon.position.set(side * 0.58, isVipera ? 0.94 : 1.01, 2.02);
        bodyGroup.add(pylon);
      }
    } else if (spoilerStyle === 'carbon_gt') {
      const bigBlade = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.065, 0.44), carbonMat);
      bigBlade.position.set(0, isSuv ? 1.88 : 1.28, 2.08);
      bigBlade.rotation.x = 0.16;
      bigBlade.castShadow = true;
      bodyGroup.add(bigBlade);

      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.18), carbonMat);
        pylon.position.set(side * 0.62, isSuv ? 1.68 : 1.06, 2.08);
        bodyGroup.add(pylon);

        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.50), paintMat);
        endplate.position.set(side * 1.08, isSuv ? 1.88 : 1.28, 2.08);
        bodyGroup.add(endplate);
      }
    } else if (spoilerStyle === 'ducktail') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.16, 0.24), paintMat);
      lip.position.set(0, isSuv ? 1.16 : 0.94, 2.16);
      lip.rotation.x = -0.35;
      bodyGroup.add(lip);
    }

    // --- Headlights, Real SpotLight Beams & Taillight Bar ---
    headlightSpots = [];
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.12), headlightMat);
      const lx = side * 0.68;
      const ly = isSuv ? 0.84 : 0.58;
      lamp.position.set(lx, ly, -2.22);
      lamp.rotation.y = side * -0.18;
      bodyGroup.add(lamp);

      const spot = new THREE.SpotLight(0xeef6ff, 0, 58, Math.PI / 5.2, 0.48, 1.4);
      spot.position.set(lx, ly, -2.30);
      spot.target.position.set(lx * 1.4, ly - 0.6, -24);
      bodyGroup.add(spot);
      bodyGroup.add(spot.target);
      headlightSpots.push(spot);
    }

    // Sculpted multi-element ruby LED taillights & center blade
    const tailY = isSuv ? 0.90 : 0.69;
    const centerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.028, 0.06), tailLightMat);
    centerBlade.position.set(0, tailY, 2.32);
    bodyGroup.add(centerBlade);
    for (const side of [-1, 1]) {
      const outerPod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.095, 0.07), tailLightMat);
      outerPod.position.set(side * 0.72, tailY, 2.31);
      const innerPod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.07), tailLightMat);
      innerPod.position.set(side * 0.44, tailY, 2.315);
      bodyGroup.add(outerPod, innerPod);
    }

    if (isVipera || isRx) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.015, 1.32),
        carbonMat
      );
      stripe.position.set(0, isVipera ? 0.71 : 0.80, -1.42);
      stripe.rotation.x = 0.16;
      bodyGroup.add(stripe);
    }
  };

  const buildWheels = (id, curMods) => {
    for (const w of wheels) {
      root.remove(w.pivot);
    }
    wheels.length = 0;

    const isSuv = id === 'suv';
    wheelRadius = isSuv ? 0.42 : 0.36;
    const wheelWidth = isSuv ? 0.32 : 0.28;
    const design = curMods.wheelDesign || 'sport_5';
    const trackHalf = (isSuv ? 1.02 : 0.97) + (curMods.bodyKit === 'wide' ? 0.06 : 0);

    const wheelPositions = [
      { name: 'FL', x: -trackHalf, y: wheelRadius, z: -1.36, isFront: true },
      { name: 'FR', x: trackHalf, y: wheelRadius, z: -1.36, isFront: true },
      { name: 'RL', x: -(trackHalf + 0.02), y: wheelRadius, z: 1.36, isFront: false },
      { name: 'RR', x: trackHalf + 0.02, y: wheelRadius, z: 1.36, isFront: false },
    ];

    const rimMat = design === 'track_dish' ? chromeMat : alloyMat;

    for (const wp of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wp.y, wp.z);
      root.add(pivot);

      const spinGroup = new THREE.Group();
      pivot.add(spinGroup);

      const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24).rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      spinGroup.add(tire);

      const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.7, wheelRadius * 0.7, wheelWidth + 0.01, 20).rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, carbonMat);
      spinGroup.add(rim);

      const sideSign = wp.x < 0 ? -1 : 1;
      const spokeCount = design === 'mesh_10' ? 10 : design === 'offroad' ? 6 : 5;
      const spokeW = design === 'offroad' ? 0.075 : design === 'mesh_10' ? 0.032 : 0.055;

      for (let i = 0; i < spokeCount; i++) {
        const angle = (i / spokeCount) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, wheelRadius * 1.32, spokeW),
          rimMat
        );
        spoke.position.set(sideSign * (wheelWidth * 0.46), 0, 0);
        spoke.rotation.x = angle;
        spinGroup.add(spoke);
      }

      if (design === 'track_dish') {
        const lip = new THREE.Mesh(
          new THREE.TorusGeometry(wheelRadius * 0.67, 0.025, 8, 22).rotateY(Math.PI / 2),
          chromeMat
        );
        lip.position.set(sideSign * (wheelWidth * 0.49), 0, 0);
        spinGroup.add(lip);
      }

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, wheelWidth + 0.04, 12).rotateZ(Math.PI / 2),
        paintMat
      );
      spinGroup.add(hub);

      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.11), caliperMat);
      caliper.position.set(sideSign * 0.04, 0.08, 0.16);
      pivot.add(caliper);

      wheels.push({ ...wp, pivot, spinGroup, restY: wp.y });
    }
  };

  let activeGlbRequest = 0;
  let readyPromise = Promise.resolve();

  const applyCustomization = (id, curMods) => {
    const reqId = ++activeGlbRequest;
    const spec = VEHICLE_SPECS[id] || VEHICLE_SPECS.gt_coupe;
    buildBody(id, curMods);
    buildWheels(id, curMods);

    if (spec.glbUrl) {
      readyPromise = loadCarGLB(spec.glbUrl)
        .then((gltfScene) => {
          if (reqId !== activeGlbRequest) return;
          const built =
            spec.glbKind === 'ferrari'
              ? buildFerrariGLBHierarchy({
                  gltfScene,
                  paintMat,
                  carbonMat,
                  chromeMat,
                  alloyMat,
                  headlightMat,
                  tailLightMat,
                  caliperMat,
                  mods: curMods,
                  id,
                })
              : buildMintGLBHierarchy({
                  gltfScene,
                  spec,
                });

          clearGroup(bodyGroup);
          bodyGroup.add(built.glbBody);

          for (const w of wheels) {
            root.remove(w.pivot);
          }
          wheels.length = 0;
          for (const w of built.wheels) {
            root.add(w.pivot);
            wheels.push(w);
          }

          steeringWheel = built.steeringWheel;
          headlightSpots = built.headlightSpots;
          wheelRadius = built.wheelRadius;
          setHeadlights(headlightMat.emissiveIntensity > 2.0);
        })
        .catch(() => {
          // Gracefully keep procedural fallback mesh if GLB fails to load
        });
    } else {
      readyPromise = Promise.resolve();
    }
  };

  // Dynamic rear exhaust backfire flame flash (SPORT/RACE upshifts & lift-off!)
  const exhaustFlashMat = new THREE.MeshBasicMaterial({
    color: 0xff9f43,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustFlashGeo = new THREE.ConeGeometry(0.11, 0.52, 8).rotateX(Math.PI / 2);
  const exhaustFlashL = new THREE.Mesh(exhaustFlashGeo, exhaustFlashMat);
  exhaustFlashL.position.set(-0.52, 0.34, 2.38);
  const exhaustFlashR = exhaustFlashL.clone();
  exhaustFlashR.position.x = 0.52;
  root.add(exhaustFlashL, exhaustFlashR);

  let _basePaintHex = new THREE.Color(mods.paintColor || '#c81d18');
  let _dirtLevel = 0;
  let _flashTimer = 0;

  const setHeadlights = (enabled) => {
    headlightMat.emissiveIntensity = enabled ? 3.2 : 1.3;
    tailLightMat.emissiveIntensity = enabled ? 2.55 : 1.25;
    brakeBarMat.emissiveIntensity = enabled ? 1.85 : 0.6;
    plateMat.emissiveIntensity = enabled ? 0.45 : 0.06;
    for (const spot of headlightSpots) {
      spot.intensity = enabled ? 28 : 0;
    }
  };

  const triggerExhaustPop = () => {
    _flashTimer = 0.095;
  };

  const updateEffects = (dt, isOffroad = false, speedAbs = 0, isRain = false) => {
    if (_flashTimer > 0) {
      _flashTimer = Math.max(0, _flashTimer - dt);
      exhaustFlashMat.opacity = (_flashTimer / 0.095) * 0.92;
      const sc = 0.75 + (_flashTimer / 0.095) * 0.65;
      exhaustFlashL.scale.set(sc, sc, sc);
      exhaustFlashR.scale.set(sc, sc, sc);
    } else if (exhaustFlashMat.opacity > 0) {
      exhaustFlashMat.opacity = 0;
    }

    // Progressive subtle off-road dust patina (washed clean automatically in rain!)
    if (isRain) {
      _dirtLevel = Math.max(0, _dirtLevel - dt * 0.16);
    } else if (isOffroad && speedAbs > 2.5) {
      _dirtLevel = Math.min(1.0, _dirtLevel + dt * Math.min(0.055, speedAbs * 0.0022));
    }
    paintMat.roughness = 0.12 + _dirtLevel * 0.34;
    paintMat.clearcoat = 1.0 - _dirtLevel * 0.52;
  };

  applyCustomization(vehicleId, mods);
  const origApply = applyCustomization;
  const wrappedApply = (newId, newMods) => {
    origApply(newId, newMods);
    _basePaintHex.copy(paintMat.color);
    _dirtLevel = 0;
  };

  return {
    root,
    bodyGroup,
    wheels,
    tailLightMat,
    get ready() {
      return readyPromise;
    },
    get steeringWheel() {
      return steeringWheel;
    },
    get wheelRadius() {
      return wheelRadius;
    },
    applyCustomization: wrappedApply,
    setHeadlights,
    triggerExhaustPop,
    updateEffects,
  };
}
