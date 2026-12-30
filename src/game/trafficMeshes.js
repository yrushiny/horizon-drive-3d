import * as THREE from 'three';
import { loadCarGLB } from './gltfCarLoader.js';

const PAINT_PALETTE = [
  0x2563eb, // Cobalt Blue
  0xe2e8f0, // Pearl White
  0x475569, // Slate Metallic
  0x0f766e, // Emerald Teal
  0xd97706, // Amber Gold
  0x7c3aed, // Deep Violet
  0xb91c1c, // Ruby Red
  0x1e293b, // Obsidian
];

const PAINT_MATS = PAINT_PALETTE.map(
  (hex) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      metalness: 0.52,
      roughness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    })
);

const sharedMaterials = {
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 1.0,
  }),
  tire: new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.86 }),
  alloy: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.16 }),
  darkTrim: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.55 }),
  headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.7 }),
  cargoWhite: new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.55, metalness: 0.1 }),
  busBody: new THREE.MeshPhysicalMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.28, clearcoat: 0.65 }),
  busStripe: new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.42 }),
  marquee: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.4 }),
  riderJacket: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.68 }),
  helmet: new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.25, clearcoat: 0.9 }),
};

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.64)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function createHeadlightPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 112, 4, 64, 66, 62);
  grad.addColorStop(0.0, 'rgba(255, 248, 224, 0.58)');
  grad.addColorStop(0.45, 'rgba(232, 242, 255, 0.24)');
  grad.addColorStop(1.0, 'rgba(220, 235, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const sharedHeadlightPoolMat = new THREE.MeshBasicMaterial({
  map: createHeadlightPoolTexture(),
  transparent: true,
  opacity: 0.0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: -3,
  polygonOffsetUnits: -3,
});
const sharedHeadlightPoolGeo = new THREE.PlaneGeometry(4.4, 8.8).rotateX(-Math.PI / 2);

const sharedContactShadowMat = new THREE.MeshBasicMaterial({
  map: createContactShadowTexture(),
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -3,
  polygonOffsetUnits: -3,
});
const sharedContactShadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const sharedGeos = {
  wheelCyl: new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16).rotateZ(Math.PI / 2),
  rimCyl: new THREE.CylinderGeometry(0.21, 0.21, 0.255, 10).rotateZ(Math.PI / 2),
  truckWheelCyl: new THREE.CylinderGeometry(0.46, 0.46, 0.30, 16).rotateZ(Math.PI / 2),
  truckRimCyl: new THREE.CylinderGeometry(0.27, 0.27, 0.315, 10).rotateZ(Math.PI / 2),
  motoWheelCyl: new THREE.CylinderGeometry(0.31, 0.31, 0.14, 16).rotateZ(Math.PI / 2),
  motoRimCyl: new THREE.CylinderGeometry(0.19, 0.19, 0.15, 10).rotateZ(Math.PI / 2),
};

// Real CC0 GLB traffic fleet using existing models in public/models/
const CAR_GLB_VARIANTS = [
  { url: './models/jdm_tuner.glb', length: 4.46, rotateY: Math.PI, halfWidth: 0.94, halfHeight: 0.72, maxSpeedKmh: 58 },
  { url: './models/rally_hatch.glb', length: 4.26, rotateY: Math.PI, halfWidth: 0.92, halfHeight: 0.74, maxSpeedKmh: 54 },
  { url: './models/muscle_car.glb', length: 4.70, rotateY: Math.PI, halfWidth: 0.96, halfHeight: 0.72, maxSpeedKmh: 60 },
  { url: './models/hypercar.glb', length: 4.58, rotateY: Math.PI, halfWidth: 0.98, halfHeight: 0.66, maxSpeedKmh: 66 },
];
const SUV_GLB_VARIANTS = [
  { url: './models/suv.glb', length: 4.86, rotateY: Math.PI, halfWidth: 1.02, halfHeight: 0.92, maxSpeedKmh: 50 },
  { url: './models/coupe_suv.glb', length: 4.78, rotateY: Math.PI, halfWidth: 1.00, halfHeight: 0.88, maxSpeedKmh: 54 },
];

function addAlloyWheels(root, positions, tireGeo, rimGeo) {
  const wheels = [];
  for (const [x, y, z] of positions) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const tire = new THREE.Mesh(tireGeo, sharedMaterials.tire);
    const rim = new THREE.Mesh(rimGeo, sharedMaterials.alloy);
    grp.add(tire, rim);
    root.add(grp);
    wheels.push(grp);
  }
  return wheels;
}

/**
 * Helper: builds a smooth beveled 2D side-profile extruded mesh aligned with -Z forward!
 * Profile points are in (zForwardNegative, yUp) meters.
 */
function buildSideExtrude(pts, width, bevel = 0.08) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, width - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  // Rotate so shape X maps to world Z (front -Z) and extrude depth maps to world X (width)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Smooth aerodynamic sedan / SUV placeholder silhouettes (shown only for ~100ms while GLB loads!)
const sedProfileGeo = buildSideExtrude([
  [-2.12, 0.24], [-2.10, 0.62], [-1.72, 0.78], [-1.05, 0.84],
  [-0.50, 1.32], [0.68, 1.34], [1.28, 0.90], [2.04, 0.86],
  [2.12, 0.56], [2.06, 0.24],
], 1.84, 0.09);

const suvProfileGeo = buildSideExtrude([
  [-2.30, 0.30], [-2.26, 0.82], [-1.75, 0.98], [-1.08, 1.04],
  [-0.52, 1.68], [1.76, 1.68], [2.22, 1.24], [2.30, 0.42], [2.18, 0.30],
], 1.98, 0.10);

const truckCabGeo = buildSideExtrude([
  [-1.25, 0.40], [-1.22, 1.15], [-0.95, 1.50], [-0.62, 2.38],
  [0.10, 2.86], [1.05, 2.86], [1.10, 0.40],
], 2.24, 0.10);

const truckCargoGeo = buildSideExtrude([
  [-2.62, 0.72], [-2.62, 3.16], [2.62, 3.16], [2.62, 0.72],
], 2.38, 0.08);

const busShellGeo = buildSideExtrude([
  [-4.65, 0.44], [-4.58, 1.85], [-4.22, 2.78], [-3.75, 2.94],
  [4.35, 2.94], [4.62, 2.72], [4.68, 0.62], [4.45, 0.42],
], 2.44, 0.12);

const motoBodyGeo = buildSideExtrude([
  [-0.82, 0.52], [-0.48, 0.92], [-0.08, 0.88], [0.24, 0.66],
  [0.72, 0.82], [0.80, 0.64], [0.22, 0.38], [-0.54, 0.40],
], 0.42, 0.06);

function attachGLBToTrafficAgent(root, visualGroup, variant, brakeMat, fallbackLen, onLoaded) {
  loadCarGLB(variant.url)
    .then((gltfScene) => {
      const box = new THREE.Box3().setFromObject(gltfScene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scale = variant.length / Math.max(0.01, size.z);
      const wrap = new THREE.Group();
      wrap.rotation.y = variant.rotateY;
      wrap.scale.setScalar(scale);
      gltfScene.position.set(-center.x, -box.min.y, -center.z);
      wrap.add(gltfScene);

      gltfScene.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          const old = obj.material;
          obj.material = new THREE.MeshPhysicalMaterial({
            map: old.map || null,
            normalMap: old.normalMap || null,
            normalScale: new THREE.Vector2(0.5, 0.5),
            roughnessMap: old.roughnessMap || null,
            metalnessMap: old.metalnessMap || null,
            color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
            metalness: 0.28,
            roughness: 0.52,
            clearcoat: 0.45,
            clearcoatRoughness: 0.22,
            envMapIntensity: 1.25,
          });
        }
      });

      // Clear fallback & replace with authentic GLB car model
      while (visualGroup.children.length > 0) {
        visualGroup.remove(visualGroup.children[0]);
      }
      visualGroup.add(wrap);

      // Subtle glowing taillight/headlight bars tucked cleanly to scaled GLB ends
      const scaledH = size.y * scale;
      const scaledW = size.x * scale;
      const hl = new THREE.Mesh(
        new THREE.BoxGeometry(scaledW * 0.68, 0.09, 0.06),
        sharedMaterials.headlight
      );
      hl.position.set(0, scaledH * 0.44, -variant.length * 0.49);
      const tl = new THREE.Mesh(
        new THREE.BoxGeometry(scaledW * 0.72, 0.10, 0.06),
        brakeMat
      );
      tl.position.set(0, scaledH * 0.52, variant.length * 0.49);
      visualGroup.add(hl, tl);

      if (onLoaded) onLoaded();
    })
    .catch(() => {
      // Keep smooth beveled fallback silhouette if offline/failed
    });
}

/**
 * Creates a realistic traffic vehicle mesh:
 * - 'car' & 'suv' use real cached GLB models from public/models/ (smooth sculpted fallback on frame 0!)
 * - 'truck', 'bus', 'motorcycle' use smooth beveled ExtrudeGeometry coachwork (ZERO boxy blocks!)
 * Forward direction is -Z (matches player car convention).
 */
export function createTrafficVehicleMesh(type, colorIndex = 0) {
  const root = new THREE.Group();
  const visualGroup = new THREE.Group();
  root.add(visualGroup);

  const paintMat = PAINT_MATS[colorIndex % PAINT_MATS.length];
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xff1f1f,
    emissiveIntensity: 0.6,
    roughness: 0.22,
  });
  const signalMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const hlPool = new THREE.Mesh(sharedHeadlightPoolGeo, sharedHeadlightPoolMat);
  hlPool.visible = false;
  root.add(hlPool);

  let wheels = [];
  let length = 4.4;
  let halfWidth = 0.95;
  let halfHeight = 0.75;
  let maxSpeedKmh = 54;

  const addHazardMarkers = () => {
    for (const sx of [-1, 1]) {
      const rearSig = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.08), signalMat);
      rearSig.position.set(sx * (halfWidth * 0.74), 0.72, length * 0.495);
      const frontSig = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), signalMat);
      frontSig.position.set(sx * (halfWidth * 0.74), 0.66, -length * 0.495);
      root.add(rearSig, frontSig);
    }
    hlPool.position.set(0, 0.045, -length * 0.5 - 3.8);
  };

  if (type === 'car' || type === 'suv') {
    const isSuv = type === 'suv';
    const variants = isSuv ? SUV_GLB_VARIANTS : CAR_GLB_VARIANTS;
    const variant = variants[colorIndex % variants.length];
    length = variant.length;
    halfWidth = variant.halfWidth;
    halfHeight = variant.halfHeight;
    maxSpeedKmh = variant.maxSpeedKmh;

    // Frame-0 smooth sculpted aerodynamic silhouette (replaced cleanly by GLB!)
    const shell = new THREE.Mesh(isSuv ? suvProfileGeo : sedProfileGeo, paintMat);
    shell.position.y = isSuv ? 1.0 : 0.80;
    shell.castShadow = true;
    shell.receiveShadow = true;
    visualGroup.add(shell);

    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(isSuv ? 1.84 : 1.62, isSuv ? 0.50 : 0.42, isSuv ? 2.5 : 1.85),
      sharedMaterials.glass
    );
    glassBand.position.set(0, isSuv ? 1.38 : 1.14, isSuv ? 0.32 : 0.14);
    visualGroup.add(glassBand);

    wheels = addAlloyWheels(
      visualGroup,
      isSuv
        ? [[-0.94, 0.46, -1.42], [0.94, 0.46, -1.42], [-0.94, 0.46, 1.42], [0.94, 0.46, 1.42]]
        : [[-0.88, 0.34, -1.32], [0.88, 0.34, -1.32], [-0.88, 0.34, 1.32], [0.88, 0.34, 1.32]],
      isSuv ? sharedGeos.truckWheelCyl : sharedGeos.wheelCyl,
      isSuv ? sharedGeos.truckRimCyl : sharedGeos.rimCyl
    );

    const agentObj = {
      root,
      wheels,
      brakeMat,
      signalMat,
      hlPool,
      length,
      halfWidth,
      halfHeight,
      maxSpeedKmh,
    };
    attachGLBToTrafficAgent(root, visualGroup, variant, brakeMat, length, () => {
      // Single-mesh CC0 GLBs don't expose separate rotating wheel nodes
      agentObj.wheels = [];
    });

    addHazardMarkers();
    const contactQuad = new THREE.Mesh(sharedContactShadowGeo, sharedContactShadowMat);
    contactQuad.position.set(0, 0.035, 0);
    contactQuad.scale.set(halfWidth * 2.55, 1, length * 1.18);
    root.add(contactQuad);
    return agentObj;
  }

  if (type === 'truck') {
    // Aerodynamic beveled highway semi-box truck with windshield fairing, exhaust stacks & fuel tanks
    const cab = new THREE.Mesh(truckCabGeo, paintMat);
    cab.position.set(0, 1.62, -2.05);
    cab.castShadow = true;
    cab.receiveShadow = true;
    visualGroup.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.72, 0.14), sharedMaterials.glass);
    windshield.position.set(0, 1.92, -3.02);
    windshield.rotation.x = -0.34;
    visualGroup.add(windshield);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.62, 0.10), sharedMaterials.chrome);
    grille.position.set(0, 0.96, -3.32);
    visualGroup.add(grille);

    const cargo = new THREE.Mesh(truckCargoGeo, sharedMaterials.cargoWhite);
    cargo.position.set(0, 1.94, 1.72);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    visualGroup.add(cargo);

    // Chrome dual exhaust stacks & side fuel tanks
    for (const s of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8), sharedMaterials.chrome);
      stack.position.set(s * 1.14, 2.05, -0.96);
      visualGroup.add(stack);

      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 1.15, 10).rotateX(Math.PI / 2),
        sharedMaterials.alloy
      );
      tank.position.set(s * 1.0, 0.60, -0.35);
      visualGroup.add(tank);
    }

    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.18, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.80, -3.33);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.20, 0.08), brakeMat);
    tl.position.set(0, 0.88, 4.38);
    visualGroup.add(hl, tl);

    wheels = addAlloyWheels(
      visualGroup,
      [
        [-1.08, 0.46, -2.18], [1.08, 0.46, -2.18],
        [-1.08, 0.46, 1.48], [1.08, 0.46, 1.48],
        [-1.08, 0.46, 2.98], [1.08, 0.46, 2.98],
      ],
      sharedGeos.truckWheelCyl,
      sharedGeos.truckRimCyl
    );
    length = 7.7;
    halfWidth = 1.22;
    halfHeight = 1.56;
    maxSpeedKmh = 46;
  } else if (type === 'bus') {
    // Sleek rounded panoramic coach bus with rooftop AC pods & glowing route marquee
    const body = new THREE.Mesh(busShellGeo, sharedMaterials.busBody);
    body.position.set(0, 1.68, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    visualGroup.add(body);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.84, 8.3), sharedMaterials.glass);
    winBand.position.set(0, 2.02, -0.10);
    visualGroup.add(winBand);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.49, 0.30, 8.95), sharedMaterials.busStripe);
    stripe.position.set(0, 1.10, 0.02);
    visualGroup.add(stripe);

    const marquee = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.26, 0.12), sharedMaterials.marquee);
    marquee.position.set(0, 2.66, -4.46);
    visualGroup.add(marquee);

    // Rooftop HVAC climate units
    for (const az of [-2.0, 1.8]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.28, 1.65), sharedMaterials.cargoWhite);
      ac.position.set(0, 3.06, az);
      visualGroup.add(ac);
    }

    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.18, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.84, -4.66);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 0.08), brakeMat);
    tl.position.set(0, 0.90, 4.68);
    visualGroup.add(hl, tl);

    wheels = addAlloyWheels(
      visualGroup,
      [[-1.14, 0.46, -2.85], [1.14, 0.46, -2.85], [-1.14, 0.46, 2.75], [1.14, 0.46, 2.75]],
      sharedGeos.truckWheelCyl,
      sharedGeos.truckRimCyl
    );
    length = 9.3;
    halfWidth = 1.24;
    halfHeight = 1.48;
    maxSpeedKmh = 44;
  } else {
    // Sculpted fairing sport motorcycle + rider
    const body = new THREE.Mesh(motoBodyGeo, paintMat);
    body.position.set(0, 0.72, 0);
    body.castShadow = true;
    visualGroup.add(body);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.08), sharedMaterials.glass);
    screen.position.set(0, 1.12, -0.58);
    screen.rotation.x = 0.65;
    visualGroup.add(screen);

    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.075, 0.68, 8).rotateX(Math.PI / 2 - 0.32),
      sharedMaterials.chrome
    );
    exhaust.position.set(0.24, 0.48, 0.42);
    visualGroup.add(exhaust);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 6, 8), sharedMaterials.riderJacket);
    torso.position.set(0, 1.22, 0.06);
    torso.rotation.x = -0.42;
    torso.castShadow = true;
    visualGroup.add(torso);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), sharedMaterials.helmet);
    helmet.position.set(0, 1.60, -0.08);
    visualGroup.add(helmet);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.84, -0.86);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.08), brakeMat);
    tl.position.set(0, 0.80, 0.84);
    visualGroup.add(hl, tl);

    wheels = addAlloyWheels(
      visualGroup,
      [[0, 0.31, -0.68], [0, 0.31, 0.68]],
      sharedGeos.motoWheelCyl,
      sharedGeos.motoRimCyl
    );
    length = 2.1;
    halfWidth = 0.42;
    halfHeight = 0.82;
    maxSpeedKmh = 64;
  }

  addHazardMarkers();
  const contactQuad = new THREE.Mesh(sharedContactShadowGeo, sharedContactShadowMat);
  contactQuad.position.set(0, 0.035, 0);
  contactQuad.scale.set(halfWidth * 2.55, 1, length * 1.18);
  root.add(contactQuad);

  return {
    root,
    wheels,
    brakeMat,
    signalMat,
    hlPool,
    length,
    halfWidth,
    halfHeight,
    maxSpeedKmh,
  };
}

export function setTrafficHeadlightPoolIntensity(enabled, isNight = false) {
  sharedHeadlightPoolMat.opacity = enabled ? (isNight ? 0.68 : 0.34) : 0.0;
}
