import * as THREE from 'three';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Generates procedural PBR textures for the prototype road asphalt,
 * lane markings, curbs, and surrounding terrain.
 */
export function createRoadTextures(maxAnisotropy = 4) {
  const width = 1024;
  const height = 1024;

  // Color map
  const colorCanvas = makeCanvas(width, height);
  const ctx = colorCanvas.getContext('2d');

  // Base dark asphalt
  ctx.fillStyle = '#2c3037';
  ctx.fillRect(0, 0, width, height);

  // Subtle tire wear tracks along the 2 lanes
  const wearGradient = (cx) => {
    const g = ctx.createLinearGradient(cx - 110, 0, cx + 110, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(18,20,24,0.38)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 110, 0, 220, height);
  };
  wearGradient(width * 0.27);
  wearGradient(width * 0.73);

  // Asphalt aggregate noise
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 24;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  // Edge solid white shoulder lines
  ctx.fillStyle = 'rgba(235, 238, 242, 0.9)';
  ctx.fillRect(46, 0, 14, height);
  ctx.fillRect(width - 60, 0, 14, height);

  // Subtle red/amber shoulder rumble strip edge hints
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, 0, 42, height);
  ctx.fillRect(width - 42, 0, 42, height);

  // Double amber center line
  ctx.fillStyle = '#e8b339';
  ctx.fillRect(width / 2 - 14, 0, 8, height);
  ctx.fillRect(width / 2 + 6, 0, 8, height);

  // Dashed white inner lane lines (for a wide 4-lane highway look)
  ctx.fillStyle = 'rgba(230, 234, 240, 0.8)';
  const dashCount = 4;
  const step = height / dashCount;
  const dashLen = step * 0.45;
  for (let i = 0; i < dashCount; i++) {
    const y = i * step + step * 0.15;
    ctx.fillRect(width * 0.27 - 4, y, 8, dashLen);
    ctx.fillRect(width * 0.73 - 4, y, 8, dashLen);
  }

  // Roughness map (glossy slightly in tire tracks, rougher aggregate elsewhere)
  const roughCanvas = makeCanvas(512, 512);
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#a0a0a0';
  rctx.fillRect(512 * 0.2, 0, 512 * 0.14, 512);
  rctx.fillRect(512 * 0.66, 0, 512 * 0.14, 512);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(1, 28);
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 28);

  return { colorMap, roughnessMap };
}

/**
 * Generates procedural ground texture (dry golden-green horizon meadow).
 */
export function createGroundTexture(maxAnisotropy = 4) {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4e5d3d';
  ctx.fillRect(0, 0, size, size);

  // Subtle organic patches
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 6 + Math.random() * 28;
    const shade = Math.random() > 0.5 ? 'rgba(96, 108, 66, 0.22)' : 'rgba(56, 68, 42, 0.22)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grain
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates red/white motorsport curb stripes.
 */
export function createCurbTexture(maxAnisotropy = 4) {
  const canvas = makeCanvas(128, 256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#d9382e';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#eceef0';
  ctx.fillRect(0, 128, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 140);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Creates a procedural asphalt texture tailored for city (2/4-lane),
 * highway (4-lane divided), or rural village (narrow 2-lane) roads.
 */
export function createSurfaceRoadTexture(type, lengthMeters, maxAnisotropy = 4) {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Base color varies by road type so City, Highway, and Village feel distinct
  ctx.fillStyle = type === 'village' ? '#414448' : type === 'highway' ? '#252930' : '#2d323a';
  ctx.fillRect(0, 0, w, h);

  // Aggregate grain
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const grain = type === 'village' ? 28 : 20;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * grain;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  if (type === 'highway') {
    // Crisp white shoulders
    ctx.fillStyle = 'rgba(235,240,245,0.92)';
    ctx.fillRect(20, 0, 10, h);
    ctx.fillRect(w - 30, 0, 10, h);
    // Double yellow median line
    ctx.fillStyle = '#eab308';
    ctx.fillRect(w / 2 - 8, 0, 6, h);
    ctx.fillRect(w / 2 + 2, 0, 6, h);
    // Dashed lane dividers
    ctx.fillStyle = 'rgba(235,240,245,0.85)';
    for (let y = 16; y < h; y += 128) {
      ctx.fillRect(w * 0.27 - 3, y, 6, 56);
      ctx.fillRect(w * 0.73 - 3, y, 6, 56);
    }
  } else if (type === 'city') {
    ctx.fillStyle = 'rgba(230,235,242,0.85)';
    ctx.fillRect(16, 0, 8, h);
    ctx.fillRect(w - 24, 0, 8, h);
    ctx.fillStyle = '#eab308';
    for (let y = 18; y < h; y += 128) {
      ctx.fillRect(w / 2 - 4, y, 8, 68);
    }
  } else {
    // Rural village road: subtle dashed center line, worn edges
    ctx.fillStyle = 'rgba(230,224,205,0.58)';
    for (let y = 24; y < h; y += 128) {
      ctx.fillRect(w / 2 - 3, y, 6, 48);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.max(1, Math.round(lengthMeters / 16)));
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates procedural skyscraper / commercial building window facade texture.
 */
export function createBuildingFacadeTexture(variant = 0, maxAnisotropy = 4) {
  const w = 256;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const palettes = [
    { wall: '#3c4858', win: '#88b6d9', lit: '#ffe6a3' },
    { wall: '#555d69', win: '#7294b3', lit: '#ffd98e' },
    { wall: '#c7bdb0', win: '#42586b', lit: '#ffe9b8' },
    { wall: '#9f8776', win: '#3d4f5f', lit: '#ffe3a8' },
  ];
  const p = palettes[variant % palettes.length];

  ctx.fillStyle = p.wall;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal floor bands
  const cols = 6;
  const rows = 14;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, r * cellH, w, 3);
    for (let c = 0; c < cols; c++) {
      const isLit = Math.random() > 0.78;
      ctx.fillStyle = isLit ? p.lit : p.win;
      ctx.fillRect(
        c * cellW + 6,
        r * cellH + 8,
        cellW - 12,
        cellH - 15
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates golden wheat / plowed farmland texture for the Village outskirts.
 */
export function createFarmlandTexture(isWheat = true, maxAnisotropy = 4) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = isWheat ? '#c7a44b' : '#6c5238';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    ctx.fillStyle = isWheat ? 'rgba(155, 118, 32, 0.35)' : 'rgba(65, 46, 28, 0.45)';
    ctx.fillRect(0, y, size, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a crisp green overhead highway directional sign texture.
 */
export function createHighwaySignTexture(topText, bottomText) {
  const canvas = makeCanvas(512, 160);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0e5d3c';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f2f5f7';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
  ctx.fillText(topText, 256, 72);
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
  ctx.fillStyle = '#d8f3dc';
  ctx.fillText(bottomText, 256, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates procedural surface textures for Sand, Gravel, and Dirt Roads.
 */
export function createTerrainSurfaceTexture(surfaceKind, maxAnisotropy = 4) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  if (surfaceKind === 'sand') {
    ctx.fillStyle = '#d9be83';
    ctx.fillRect(0, 0, size, size);
    // Subtle wind ripples
    for (let y = 0; y < size; y += 14) {
      ctx.fillStyle = 'rgba(190, 152, 85, 0.25)';
      ctx.fillRect(0, y, size, 4);
    }
  } else if (surfaceKind === 'gravel') {
    ctx.fillStyle = '#73767b';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(205,210,215,0.35)' : 'rgba(40,42,46,0.35)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
    }
  } else {
    // Dirt road
    ctx.fillStyle = '#6f5338';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(55, 38, 22, 0.24)';
    ctx.fillRect(size * 0.22, 0, size * 0.16, size);
    ctx.fillRect(size * 0.62, 0, size * 0.16, size);
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 20;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
