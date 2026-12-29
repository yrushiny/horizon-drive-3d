import * as THREE from 'three';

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
    new THREE.MeshStandardMaterial({
      color: hex,
      metalness: 0.45,
      roughness: 0.32,
    })
);

const sharedMaterials = {
  glass: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.3 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.85 }),
  darkTrim: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
  headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.5 }),
  cargoWhite: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 }),
  busBody: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.2 }),
  busStripe: new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 }),
  riderJacket: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
  helmet: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.2 }),
};

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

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
  wheelCyl: new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14).rotateZ(Math.PI / 2),
  truckWheelCyl: new THREE.CylinderGeometry(0.46, 0.46, 0.30, 14).rotateZ(Math.PI / 2),
  motoWheelCyl: new THREE.CylinderGeometry(0.31, 0.31, 0.14, 14).rotateZ(Math.PI / 2),
};

function addWheels(root, positions, geo) {
  const wheels = [];
  for (const [x, y, z] of positions) {
    const w = new THREE.Mesh(geo, sharedMaterials.tire);
    w.position.set(x, y, z);
    root.add(w);
    wheels.push(w);
  }
  return wheels;
}

/**
 * Creates a procedural 3D traffic vehicle mesh for:
 * 'car' | 'suv' | 'truck' | 'bus' | 'motorcycle'
 * Forward direction is -Z (matches player car convention).
 */
export function createTrafficVehicleMesh(type, colorIndex = 0) {
  const root = new THREE.Group();
  const paintMat = PAINT_MATS[colorIndex % PAINT_MATS.length];
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xff1f1f,
    emissiveIntensity: 0.6,
    roughness: 0.25,
  });

  let wheels = [];
  let length = 4.4;
  let halfWidth = 0.95;
  let halfHeight = 0.75;
  let maxSpeedKmh = 52;

  if (type === 'car') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.62, 4.3), paintMat);
    body.position.y = 0.60;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.52, 2.05), sharedMaterials.glass);
    cabin.position.set(0, 1.14, 0.12);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.08, 1.45), paintMat);
    roof.position.set(0, 1.42, 0.15);
    root.add(roof);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.64, -2.14);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 0.08), brakeMat);
    tl.position.set(0, 0.68, 2.14);
    root.add(tl);

    wheels = addWheels(
      root,
      [[-0.88, 0.34, -1.32], [0.88, 0.34, -1.32], [-0.88, 0.34, 1.32], [0.88, 0.34, 1.32]],
      sharedGeos.wheelCyl
    );
    length = 4.3;
    halfWidth = 0.94;
    halfHeight = 0.75;
    maxSpeedKmh = 54;
  } else if (type === 'suv') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.78, 4.65), paintMat);
    body.position.y = 0.74;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.64, 2.75), sharedMaterials.glass);
    cabin.position.set(0, 1.42, 0.42);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.10, 2.35), paintMat);
    roof.position.set(0, 1.76, 0.44);
    root.add(roof);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.16, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.80, -2.32);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.16, 0.08), brakeMat);
    tl.position.set(0, 0.84, 2.32);
    root.add(tl);

    wheels = addWheels(
      root,
      [[-0.95, 0.46, -1.42], [0.95, 0.46, -1.42], [-0.95, 0.46, 1.42], [0.95, 0.46, 1.42]],
      sharedGeos.truckWheelCyl
    );
    length = 4.65;
    halfWidth = 1.0;
    halfHeight = 0.92;
    maxSpeedKmh = 50;
  } else if (type === 'truck') {
    // Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.85, 2.1), paintMat);
    cab.position.set(0, 1.38, -2.15);
    cab.castShadow = true;
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 0.1), sharedMaterials.glass);
    windshield.position.set(0, 1.75, -3.18);
    root.add(windshield);

    // Cargo box
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.45, 5.2), sharedMaterials.cargoWhite);
    cargo.position.set(0, 1.78, 1.65);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    root.add(cargo);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.82, -3.21);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 0.08), brakeMat);
    tl.position.set(0, 0.88, 4.25);
    root.add(tl);

    wheels = addWheels(
      root,
      [
        [-1.08, 0.46, -2.15], [1.08, 0.46, -2.15],
        [-1.08, 0.46, 1.45], [1.08, 0.46, 1.45],
        [-1.08, 0.46, 2.95], [1.08, 0.46, 2.95],
      ],
      sharedGeos.truckWheelCyl
    );
    length = 7.5;
    halfWidth = 1.2;
    halfHeight = 1.48;
    maxSpeedKmh = 44;
  } else if (type === 'bus') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.25, 9.2), sharedMaterials.busBody);
    body.position.set(0, 1.56, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.78, 8.2), sharedMaterials.glass);
    winBand.position.set(0, 1.98, -0.15);
    root.add(winBand);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.35, 9.22), sharedMaterials.busStripe);
    stripe.position.set(0, 1.05, 0);
    root.add(stripe);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.85, -4.61);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.08), brakeMat);
    tl.position.set(0, 0.92, 4.61);
    root.add(tl);

    wheels = addWheels(
      root,
      [[-1.12, 0.46, -2.85], [1.12, 0.46, -2.85], [-1.12, 0.46, 2.75], [1.12, 0.46, 2.75]],
      sharedGeos.truckWheelCyl
    );
    length = 9.2;
    halfWidth = 1.22;
    halfHeight = 1.38;
    maxSpeedKmh = 42;
  } else {
    // Motorcycle + Rider
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 1.65), paintMat);
    frame.position.set(0, 0.62, 0);
    frame.castShadow = true;
    root.add(frame);

    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.44, 0.58), paintMat);
    fairing.position.set(0, 0.86, -0.58);
    root.add(fairing);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.32), sharedMaterials.riderJacket);
    torso.position.set(0, 1.18, 0.08);
    torso.rotation.x = -0.35;
    torso.castShadow = true;
    root.add(torso);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), sharedMaterials.helmet);
    helmet.position.set(0, 1.58, -0.06);
    root.add(helmet);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), sharedMaterials.headlight);
    hl.position.set(0, 0.84, -0.88);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), brakeMat);
    tl.position.set(0, 0.80, 0.85);
    root.add(tl);

    wheels = addWheels(
      root,
      [[0, 0.31, -0.68], [0, 0.31, 0.68]],
      sharedGeos.motoWheelCyl
    );
    length = 2.1;
    halfWidth = 0.42;
    halfHeight = 0.82;
    maxSpeedKmh = 62;
  }

  // Vale-style radial contact shadow quad grounds every traffic vehicle onto asphalt!
  const contactQuad = new THREE.Mesh(sharedContactShadowGeo, sharedContactShadowMat);
  contactQuad.position.set(0, 0.035, 0);
  contactQuad.scale.set(halfWidth * 2.55, 1, length * 1.18);
  root.add(contactQuad);

  return {
    root,
    wheels,
    brakeMat,
    length,
    halfWidth,
    halfHeight,
    maxSpeedKmh,
  };
}
