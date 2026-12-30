import * as THREE from 'three';
import { ROAD_PATHS, searchRoadSurface } from './worldData.js';
import { getTerrainHeight } from './terrain.js';

function makeCanvasTex(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createContactAOTexture() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.14, w / 2, h / 2, w * 0.5);
    g.addColorStop(0.0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/**
 * Phase 3 — Japan & Harbor City Storytelling Props:
 * - Vertical glowing neon street signs
 * - Overhead pedestrian footbridge spanning Sakura Avenue (high clearance!)
 * - Japanese vending machines, bus shelters, benches & Sakura cast-iron soil grates
 * - Contact AO base skirts anchoring towers & piers firmly to the ground
 * - Iconic vermilion Torii gates & glowing stone lanterns (tōrō)
 * - Expressway ETC / Toll Plaza canopy on express_central + KM distance markers
 * - Lit waterfront Ferris Wheel & slowly rotating Harbor Port cranes
 */
export function buildWorldStoryProps(scene, RAPIER, world, staticBody) {
  const dummy = new THREE.Object3D();
  const lanternGlowMats = [];
  const neonSignMats = [];
  const addBoxCollider = (x, y, z, hx, hy, hz) => {
    if (!RAPIER || !world || !staticBody) return;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setFriction(0.28)
        .setRestitution(0.14),
      staticBody
    );
  };

  // --- 1. Contact AO Base Skirts anchoring major buildings & spires ---
  const aoTex = createContactAOTexture();
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const aoGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aoSpots = [
    [225, 342, 44, 42], // Empire Horizon Tower
    [320, 342, 40, 36], // East Teal Glass Monolith
    [36, 342, 34, 34],  // Harbor Spire
    [-56, 388, 34, 32], // Horizon Hotel
    [56, 388, 34, 32],  // Core Teal Monolith
    [225, 422, 36, 32], // Manhattan Hotel
    [-118, 382, 36, 34],
    [118, 385, 34, 34],
    [-220, 342, 36, 34],
    [320, 500, 36, 34],
  ];
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoSpots.length);
  aoSpots.forEach(([x, z, w, d], i) => {
    const gy = getTerrainHeight(x, z) + 0.12;
    dummy.position.set(x, gy, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, 1, d);
    dummy.updateMatrix();
    aoInst.setMatrixAt(i, dummy.matrix);
  });
  scene.add(aoInst);

  // --- 2. Vertical Glowing Neon Street Signs (Japan / Harbor City aesthetic!) ---
  const neonDefs = [
    { x: -42, z: 388, y: 18, text: '桜', sub: 'SAKURA', bg: '#1e1026', fg: '#f472b6' },
    { x: 42, z: 388, y: 21, text: '港', sub: 'HARBOR', bg: '#0c1f2e', fg: '#38bdf8' },
    { x: -104, z: 382, y: 24, text: '麺', sub: 'RAMEN', bg: '#26140c', fg: '#fb923c' },
    { x: 209, z: 422, y: 22, text: '星', sub: 'HOTEL', bg: '#241212', fg: '#ef4444' },
    { x: 304, z: 342, y: 26, text: '光', sub: 'TOWER', bg: '#092420', fg: '#34d399' },
    { x: -140, z: 344, y: 17, text: '茶', sub: 'MATCHA', bg: '#122216', fg: '#a3e635' },
  ];
  for (const nd of neonDefs) {
    const gy = getTerrainHeight(nd.x, nd.z);
    const tex = makeCanvasTex(96, 288, (ctx, w, h) => {
      ctx.fillStyle = nd.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = nd.fg;
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = nd.fg;
      ctx.textAlign = 'center';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(nd.text, w / 2, 86);
      ctx.font = 'bold 18px sans-serif';
      for (let k = 0; k < nd.sub.length; k++) {
        ctx.fillText(nd.sub[k], w / 2, 132 + k * 24);
      }
    });
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(nd.fg),
      emissiveMap: tex,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    neonSignMats.push(mat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 8.2, 0.45), mat);
    sign.position.set(nd.x, gy + nd.y, nd.z + 10.6);
    scene.add(sign);
  }

  // --- 3. Overhead Pedestrian Footbridge spanning Sakura Ave (clear height 6.4m!) ---
  {
    const fx = -92;
    const fz = 460;
    const fy = getTerrainHeight(fx, fz) + 0.08;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65, roughness: 0.35 });
    const glassRail = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
    });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 25.0), steelMat);
    deck.position.set(fx, fy + 6.4, fz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    scene.add(deck);

    for (const sx of [-2.0, 2.0]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 24.8), glassRail);
      rail.position.set(fx + sx, fy + 7.25, fz);
      scene.add(rail);
    }

    // Stair towers safely outside road edges (city_sakura_ave w=20 → z∈[450,470]!)
    for (const sz of [446.5, 473.5]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.8, 2.8), steelMat);
      tower.position.set(fx, fy + 3.4, sz);
      tower.castShadow = true;
      scene.add(tower);
      addBoxCollider(fx, fy + 3.4, sz, 2.1, 3.4, 1.4);
    }
  }

  // --- 4. Instanced Vending Machines, Bus Shelters, Benches & Sakura Cast-Iron Tree Grates ---
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.85 });
  const shelterMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.35 });
  const grateMat = new THREE.MeshStandardMaterial({ color: 0x20242a, metalness: 0.8, roughness: 0.55 });
  const vendTex = makeCanvasTex(96, 160, (ctx, w, h) => {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DRINK', 48, 22);
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(10, 44, 76, 62);
    const cols = ['#ef4444', '#22c55e', '#3b82f6', '#f59e0b', '#0ea5e9'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.fillStyle = cols[(r + c) % cols.length];
        ctx.fillRect(14 + c * 14, 50 + r * 18, 9, 13);
      }
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 122, 64, 24);
  });
  const vendMat = new THREE.MeshStandardMaterial({
    map: vendTex,
    emissive: 0xfff8e7,
    emissiveMap: vendTex,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  lanternGlowMats.push(vendMat);

  const vendSpots = [
    [-22, 474, 0], [24, 474, 0], [-62, 446, Math.PI], [62, 446, Math.PI],
    [164, 474, -Math.PI / 2], [200, 474, Math.PI / 2], [-22, 608, 0], [24, 608, 0],
    [-514, -352, 0.2], [-634, -472, -0.4],
  ];
  const vendInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 1.95, 0.85), vendMat, vendSpots.length);
  vendSpots.forEach(([x, z, yaw], i) => {
    const gy = getTerrainHeight(x, z);
    dummy.position.set(x, gy + 1.0, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    vendInst.setMatrixAt(i, dummy.matrix);
    addBoxCollider(x, gy + 1.0, z, 0.6, 1.0, 0.45);
  });
  scene.add(vendInst);

  const benchSpots = [
    [-46, 446, Math.PI], [46, 446, Math.PI], [-128, 474, 0], [128, 474, 0],
    [-16, 512, Math.PI / 2], [16, 512, -Math.PI / 2], [-16, 560, Math.PI / 2], [16, 560, -Math.PI / 2],
    [82, 646, 0], [-82, 646, 0],
  ];
  const benchInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.55, 0.68), benchMat, benchSpots.length);
  benchSpots.forEach(([x, z, yaw], i) => {
    const gy = getTerrainHeight(x, z);
    dummy.position.set(x, gy + 0.34, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchInst.setMatrixAt(i, dummy.matrix);
  });
  scene.add(benchInst);

  // Bus shelters cleanly behind avenue curbs
  const busSpots = [[-138, 445, Math.PI], [138, 475, 0], [218, 606, 0], [-112, 606, 0]];
  const roofInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 0.16, 2.0), shelterMat, busSpots.length);
  const backInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 2.4, 0.14), shelterMat, busSpots.length);
  busSpots.forEach(([x, z, yaw], i) => {
    const gy = getTerrainHeight(x, z);
    dummy.position.set(x, gy + 2.55, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    roofInst.setMatrixAt(i, dummy.matrix);

    const dz = Math.cos(yaw) * -0.9;
    dummy.position.set(x, gy + 1.25, z + dz);
    dummy.updateMatrix();
    backInst.setMatrixAt(i, dummy.matrix);
  });
  scene.add(roofInst, backInst);

  // Cast-iron square tree grates grounding Harbor City Sakura avenue trunks
  const grateSpots = [];
  for (let x = -206; x <= 206; x += 16) {
    if (Math.abs(x) < 16 || Math.abs(Math.abs(x) - 180) < 16) continue;
    grateSpots.push([x, 444], [x, 476]);
  }
  const grateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.08, 2.1), grateMat, grateSpots.length);
  grateSpots.forEach(([x, z], i) => {
    dummy.position.set(x, getTerrainHeight(x, z) + 0.08, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    grateInst.setMatrixAt(i, dummy.matrix);
  });
  scene.add(grateInst);

  // --- 5. Iconic Vermilion Torii Gates & Stone Lanterns (tōrō) ---
  const toriiRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.08 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.85 });
  const stoneMoss = new THREE.MeshStandardMaterial({ color: 0x8b8e85, roughness: 0.92 });
  const lanternAmber = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: 0xffa73b,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  lanternGlowMats.push(lanternAmber);

  const addToriiGate = (x, z, yaw = 0, scale = 1.0) => {
    const gy = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);

    for (const sx of [-3.6, 3.6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 7.6, 12), toriiRed);
      col.position.set(sx, 3.8, 0);
      col.castShadow = true;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 1.1, 10), stoneDark);
      base.position.set(sx, 0.55, 0);
      g.add(col, base);
      const wx = x + Math.cos(yaw) * sx * scale;
      const wz = z - Math.sin(yaw) * sx * scale;
      addBoxCollider(wx, gy + 3.8 * scale, wz, 0.45 * scale, 3.8 * scale, 0.45 * scale);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.55, 0.5), toriiRed);
    nuki.position.set(0, 6.2, 0);
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.65, 0.95), toriiRed);
    kasagi.position.set(0, 7.85, 0);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.28, 1.1), stoneDark);
    cap.position.set(0, 8.28, 0);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.25), stoneDark);
    plaque.position.set(0, 7.05, 0);
    g.add(nuki, kasagi, cap, plaque);
    scene.add(g);
  };

  // Sakura Valley Village Shrine Torii + Alpine Summit Overlook Torii!
  addToriiGate(-560, -470, 0.25, 1.0);
  addToriiGate(148, -1988, 0, 1.15);

  const lanternSpots = [
    [-566, -464], [-554, -466], [-568, -456], [-552, -458],
    [142, -1992], [154, -1992], [142, -2000], [154, -2000],
    [-465, -382], [-590, -348],
  ];
  const lPostInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 1.3, 0.42), stoneMoss, lanternSpots.length);
  const lGlowInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.42, 0.46), lanternAmber, lanternSpots.length);
  const lCapInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.55, 0.45, 4).rotateY(Math.PI / 4), stoneMoss, lanternSpots.length);
  lanternSpots.forEach(([x, z], i) => {
    const gy = getTerrainHeight(x, z);
    dummy.position.set(x, gy + 0.65, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lPostInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, gy + 1.48, z);
    dummy.updateMatrix();
    lGlowInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, gy + 1.88, z);
    dummy.updateMatrix();
    lCapInst.setMatrixAt(i, dummy.matrix);
  });
  scene.add(lPostInst, lGlowInst, lCapInst);

  // --- 6. Expressway ETC / Toll Plaza Canopy + KM Distance Markers ---
  const etcRoad = ROAD_PATHS.find((r) => r.id === 'express_central');
  if (etcRoad && etcRoad.points.length > 6) {
    const idx = Math.floor(etcRoad.points.length * 0.34);
    const p = etcRoad.points[idx];
    const prev = etcRoad.points[idx - 1];
    const next = etcRoad.points[idx + 1];
    const tl = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
    const yaw = Math.atan2((next.x - prev.x) / tl, (next.z - prev.z) / tl);
    const ry = (p.y ?? getTerrainHeight(p.x, p.z)) + 0.11;
    const postOff = etcRoad.width * 0.5 + 3.6;

    const grp = new THREE.Group();
    grp.position.set(p.x, ry, p.z);
    grp.rotation.y = yaw;
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.3 });
    const trimBlue = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const etcSignTex = makeCanvasTex(1024, 128, (ctx, w, h) => {
      ctx.fillStyle = '#0f2557';
      ctx.fillRect(0, 0, w, h);
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let lane = 0; lane < 6; lane++) {
        const lx = (lane + 0.5) * (w / 6);
        const isEtc = lane < 4;
        ctx.fillStyle = isEtc ? '#3b82f6' : '#16a34a';
        ctx.fillRect(lx - 72, 16, 144, 96);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(isEtc ? 'ETC' : 'PASS', lx, 64);
      }
    });
    const etcFaceMat = new THREE.MeshStandardMaterial({ map: etcSignTex, emissive: 0x93c5fd, emissiveMap: etcSignTex, emissiveIntensity: 0.45 });
    neonSignMats.push(etcFaceMat);

    for (const s of [-1, 1]) {
      const px = p.x + Math.cos(yaw) * s * postOff;
      const pz = p.z - Math.sin(yaw) * s * postOff;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.6, 5.4), canopyMat);
      leg.position.set(s * postOff, 4.8, 0);
      leg.castShadow = true;
      grp.add(leg);
      addBoxCollider(px, ry + 4.8, pz, 0.75, 4.8, 2.7);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(postOff * 2 + 2.6, 1.35, 8.2), canopyMat);
    roof.position.set(0, 7.6, 0);
    roof.castShadow = true;
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(postOff * 2 + 2.8, 0.45, 8.4), trimBlue);
    fascia.position.set(0, 8.4, 0);
    const boardF = new THREE.Mesh(new THREE.PlaneGeometry(etcRoad.width, 2.2), etcFaceMat);
    boardF.position.set(0, 7.6, 4.16);
    const boardB = boardF.clone();
    boardB.rotation.y = Math.PI;
    boardB.position.set(0, 7.6, -4.16);
    grp.add(roof, fascia, boardF, boardB);
    scene.add(grp);
  }

  // Expressway KM marker posts safely behind guardrails
  const kmPts = [];
  for (const r of ROAD_PATHS) {
    if (r.type !== 'highway' || r.id === 'horizon_circuit') continue;
    for (let i = 4; i < r.points.length - 4; i += 14) {
      const p = r.points[i];
      const nx = -p.tz;
      const nz = p.tx;
      const mx = p.x + nx * (r.width * 0.5 + 2.4);
      const mz = p.z + nz * (r.width * 0.5 + 2.4);
      const chk = searchRoadSurface(mx, mz);
      if (chk.road && chk.dist <= chk.halfW + 1.0) continue;
      kmPts.push({ x: mx, y: p.y ?? getTerrainHeight(mx, mz), z: mz, yaw: Math.atan2(p.tx, p.tz) });
    }
  }
  if (kmPts.length > 0) {
    const kmMat = new THREE.MeshStandardMaterial({ color: 0x0e5d3c, roughness: 0.45 });
    const kmInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 1.3, 0.08), kmMat, kmPts.length);
    kmPts.forEach((kp, i) => {
      dummy.position.set(kp.x, kp.y + 0.65, kp.z);
      dummy.rotation.set(0, kp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      kmInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(kmInst);
  }

  // --- 7. Animated Harbor Waterfront Ferris Wheel & Port Gantry Cranes ---
  const ferrisWheel = new THREE.Group();
  const fwX = 248;
  const fwZ = 785;
  const fwY = getTerrainHeight(fwX, fwZ);
  const fwFrameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.35 });
  const fwGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.5,
  });
  neonSignMats.push(fwGlowMat);

  for (const sx of [-3.6, 3.6]) {
    for (const ang of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 30, 0.8), fwFrameMat);
      leg.position.set(fwX + sx, fwY + 14.5, fwZ + Math.sin(ang) * 7.2);
      leg.rotation.x = ang;
      scene.add(leg);
    }
  }
  ferrisWheel.position.set(fwX, fwY + 28, fwZ);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(22, 0.55, 8, 32), fwGlowMat);
  rim.rotation.y = Math.PI / 2;
  ferrisWheel.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3.2, 12).rotateZ(Math.PI / 2), fwFrameMat);
  ferrisWheel.add(hub);
  const spokeGeo = new THREE.BoxGeometry(0.24, 44, 0.24);
  for (let i = 0; i < 8; i++) {
    const spoke = new THREE.Mesh(spokeGeo, fwFrameMat);
    spoke.rotation.x = (i / 8) * Math.PI;
    ferrisWheel.add(spoke);
  }
  const podMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.65 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 1.8), podMat);
    pod.position.set(0, Math.sin(a) * 22, Math.cos(a) * 22);
    ferrisWheel.add(pod);
  }
  scene.add(ferrisWheel);

  // Slowly rotating Harbor Port Cranes
  const cranes = [];
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.45, roughness: 0.48 });
  for (const [cx, cz, ph] of [[115, 815, 0.4], [285, 850, 2.1]]) {
    const cy = getTerrainHeight(cx, cz);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 24, 2.4), craneMat);
    tower.position.set(cx, cy + 12, cz);
    tower.castShadow = true;
    scene.add(tower);
    const boomPivot = new THREE.Group();
    boomPivot.position.set(cx, cy + 24.5, cz);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 28), craneMat);
    boom.position.set(0, 0, 8);
    boom.castShadow = true;
    boomPivot.add(boom);
    scene.add(boomPivot);
    cranes.push({ pivot: boomPivot, phase: ph });
  }

  let _t = 0;
  return {
    update(dt, isNight) {
      _t += dt;
      ferrisWheel.rotation.x += dt * 0.14;
      for (const c of cranes) {
        c.pivot.rotation.y = Math.sin(_t * 0.12 + c.phase) * 0.65;
      }
      const lInt = isNight ? 2.4 : 0.45;
      for (const m of lanternGlowMats) m.emissiveIntensity = lInt;
      const nInt = isNight ? 1.85 : 0.55;
      for (const m of neonSignMats) m.emissiveIntensity = nInt;
    },
  };
}
