import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Deterministic pseudo-random helper so procedural details look organic & repeatable
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Converts a 0..255 grayscale height array (w x h) into matching
 * tangent-space Normal map and Ambient Occlusion map.
 */
function buildNormalAndAOFromHeight(heightBuf, w, h, normalStrength = 2.4, maxAnisotropy = 4) {
  const normCanvas = makeCanvas(w, h);
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(w, h);
  const nData = nImg.data;

  const aoCanvas = makeCanvas(w, h);
  const aoCtx = aoCanvas.getContext('2d');
  const aoImg = aoCtx.createImageData(w, h);
  const aoData = aoImg.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heightBuf[wy * w + wx] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hU = sample(x, y - 1);
      const hD = sample(x, y + 1);
      const hC = sample(x, y);

      const dx = (hL - hR) * normalStrength;
      const dy = (hU - hD) * normalStrength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      nData[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;

      // Cavity AO: areas lower than surrounding neighbors darken smoothly
      const avgNeighbor = (hL + hR + hU + hD) * 0.25;
      const cavity = Math.max(0, avgNeighbor - hC);
      const aoVal = Math.max(95, Math.min(255, Math.round((1.0 - cavity * 2.1) * 255)));
      aoData[idx] = aoVal;
      aoData[idx + 1] = aoVal;
      aoData[idx + 2] = aoVal;
      aoData[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.colorSpace = THREE.NoColorSpace;
  aoMap.channel = 0; // Reuse primary UV channel cleanly without duplicating uv1 buffers
  aoMap.wrapS = THREE.RepeatWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.anisotropy = maxAnisotropy;

  return { normalMap, aoMap };
}

/**
 * Injects subtle world-space macro breakup via onBeforeCompile so large
 * terrain, sand, and asphalt surfaces avoid repetitive tiling patterns.
 */
export function applyWorldMacroVariation(material, scale = 0.025, strength = 0.14) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroScale = { value: scale };
    shader.uniforms.uMacroStrength = { value: strength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMacroWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vMacroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMacroWorldPos;
         uniform float uMacroScale;
         uniform float uMacroStrength;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float m1 = sin(vMacroWorldPos.x * uMacroScale) * cos(vMacroWorldPos.z * uMacroScale * 1.17);
         float m2 = sin((vMacroWorldPos.x + vMacroWorldPos.z) * uMacroScale * 0.43);
         float macro = (m1 * 0.6 + m2 * 0.4) * uMacroStrength;
         diffuseColor.rgb *= (1.0 + macro);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = clamp(roughnessFactor + (m1 * 0.08), 0.12, 0.99);`
      );
  };
  material.customProgramCacheKey = () => `macro_${scale}_${strength}`;
}

/**
 * Creates a full PBR road material texture set (albedo + normal + roughness + AO)
 * featuring aggregate grain, cracks, tar repair patches, tire wear tracks,
 * and weathered lane markings.
 */
export function createRoadPBRMaps(type, lengthMeters, maxAnisotropy = 4) {
  const w = 512;
  const h = 512;
  const colorCanvas = makeCanvas(w, h);
  const ctx = colorCanvas.getContext('2d');
  const roughCanvas = makeCanvas(w, h);
  const rCtx = roughCanvas.getContext('2d');
  const heightBuf = new Uint8Array(w * h);

  // Base asphalt tone
  const baseHex = type === 'village' ? '#3d4045' : type === 'highway' ? '#23272e' : '#2b3037';
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  rCtx.fillStyle = type === 'village' ? '#dcdcdc' : '#c6c6c6';
  rCtx.fillRect(0, 0, w, h);

  // Tire wear ruts (darker + smoother roughness in wheel paths)
  const drawWear = (cx, width) => {
    const g = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(14,16,20,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - width, 0, width * 2, h);

    const rg = rCtx.createLinearGradient(cx - width, 0, cx + width, 0);
    rg.addColorStop(0, 'rgba(130,130,130,0)');
    rg.addColorStop(0.5, 'rgba(95,95,95,0.65)');
    rg.addColorStop(1, 'rgba(130,130,130,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(cx - width, 0, width * 2, h);
  };

  if (type === 'highway') {
    drawWear(w * 0.17, 30);
    drawWear(w * 0.36, 30);
    drawWear(w * 0.64, 30);
    drawWear(w * 0.83, 30);
  } else {
    drawWear(w * 0.27, 46);
    drawWear(w * 0.73, 46);
  }

  // Asphalt patches & tar crack seams
  ctx.strokeStyle = 'rgba(16, 18, 22, 0.55)';
  ctx.lineWidth = 2;
  for (let p = 0; p < 5; p++) {
    const sx = hash2(p, 11) * w;
    const sy = hash2(p, 23) * h;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (hash2(p, 31) - 0.5) * 80, sy + hash2(p, 47) * 90);
    ctx.lineTo(sx + (hash2(p, 53) - 0.5) * 95, sy + hash2(p, 61) * 170);
    ctx.stroke();
  }

  // Repair patch
  ctx.fillStyle = 'rgba(28, 31, 36, 0.55)';
  ctx.fillRect(w * 0.62, h * 0.18, 42, 68);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(w * 0.62, h * 0.18, 42, 68);

  // Fine asphalt stone aggregate across albedo, roughness & height buffer
  const img = ctx.getImageData(0, 0, w, h);
  const rImg = rCtx.getImageData(0, 0, w, h);
  const d = img.data;
  const rd = rImg.data;
  const grainAmp = type === 'village' ? 30 : 22;

  for (let i = 0; i < w * h; i++) {
    const n = (Math.random() - 0.5) * grainAmp;
    const p = i * 4;
    d[p] = Math.max(0, Math.min(255, d[p] + n));
    d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + n));
    d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + n));

    const rv = Math.max(50, Math.min(248, rd[p] + n * 1.1));
    rd[p] = rd[p + 1] = rd[p + 2] = rv;

    heightBuf[i] = Math.max(0, Math.min(255, Math.round(128 + n * 3.2)));
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Lane markings (slightly weathered so they feel grounded)
  if (type === 'highway') {
    ctx.fillStyle = 'rgba(236, 240, 245, 0.9)';
    ctx.fillRect(18, 0, 10, h);
    ctx.fillRect(w - 28, 0, 10, h);
    ctx.fillStyle = '#e5ad27';
    ctx.fillRect(w / 2 - 8, 0, 6, h);
    ctx.fillRect(w / 2 + 2, 0, 6, h);
    ctx.fillStyle = 'rgba(235, 240, 245, 0.84)';
    for (let y = 16; y < h; y += 128) {
      ctx.fillRect(w * 0.27 - 3, y, 6, 56);
      ctx.fillRect(w * 0.73 - 3, y, 6, 56);
    }
  } else if (type === 'city') {
    ctx.fillStyle = 'rgba(228, 233, 240, 0.84)';
    ctx.fillRect(16, 0, 8, h);
    ctx.fillRect(w - 24, 0, 8, h);
    ctx.fillStyle = '#e5ad27';
    for (let y = 18; y < h; y += 128) {
      ctx.fillRect(w / 2 - 4, y, 8, 66);
    }
  } else {
    ctx.fillStyle = 'rgba(228, 222, 205, 0.56)';
    for (let y = 24; y < h; y += 128) {
      ctx.fillRect(w / 2 - 3, y, 6, 48);
    }
  }

  const repeatY = Math.max(1, Math.round(lengthMeters / 16));
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, repeatY);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, repeatY);
  roughnessMap.anisotropy = maxAnisotropy;

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(heightBuf, w, h, 2.2, maxAnisotropy);
  normalMap.repeat.set(1, repeatY);
  aoMap.repeat.set(1, repeatY);

  return { map, normalMap, roughnessMap, aoMap };
}

/**
 * Creates PBR maps for terrain ground types ('grass' | 'sand' | 'gravel' | 'dirt').
 */
export function createGroundPBRMaps(kind, repeatX = 12, repeatY = 12, maxAnisotropy = 4) {
  const size = 256;
  const cCanvas = makeCanvas(size, size);
  const ctx = cCanvas.getContext('2d');
  const rCanvas = makeCanvas(size, size);
  const rCtx = rCanvas.getContext('2d');
  const heightBuf = new Uint8Array(size * size);

  if (kind === 'sand') {
    ctx.fillStyle = '#d7ba7d';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e5e5e5';
    rCtx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const wave = Math.sin(y * 0.22 + Math.sin(x * 0.08) * 1.4) * 28;
        const grain = (Math.random() - 0.5) * 16;
        heightBuf[y * size + x] = Math.max(0, Math.min(255, Math.round(128 + wave + grain)));
      }
    }
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const shift = (heightBuf[i] - 128) * 0.38;
      const p = i * 4;
      img.data[p] = Math.max(0, Math.min(255, img.data[p] + shift));
      img.data[p + 1] = Math.max(0, Math.min(255, img.data[p + 1] + shift * 0.9));
      img.data[p + 2] = Math.max(0, Math.min(255, img.data[p + 2] + shift * 0.65));
    }
    ctx.putImageData(img, 0, 0);
  } else if (kind === 'gravel') {
    ctx.fillStyle = '#6f7378';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#dedede';
    rCtx.fillRect(0, 0, size, size);
    heightBuf.fill(118);

    for (let i = 0; i < 1100; i++) {
      const px = Math.floor(Math.random() * size);
      const py = Math.floor(Math.random() * size);
      const rad = 1 + Math.floor(Math.random() * 3);
      const bright = Math.random() > 0.45;
      ctx.fillStyle = bright ? 'rgba(195,200,206,0.45)' : 'rgba(42,45,50,0.45)';
      ctx.fillRect(px, py, rad, rad);
      for (let oy = 0; oy < rad; oy++) {
        for (let ox = 0; ox < rad; ox++) {
          const hx = (px + ox) % size;
          const hy = (py + oy) % size;
          heightBuf[hy * size + hx] = bright ? 195 : 85;
        }
      }
    }
  } else if (kind === 'dirt') {
    ctx.fillStyle = '#6b4f35';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e8e8e8';
    rCtx.fillRect(0, 0, size, size);
    // Compacted wheel ruts
    ctx.fillStyle = 'rgba(48, 33, 20, 0.32)';
    ctx.fillRect(size * 0.20, 0, size * 0.16, size);
    ctx.fillRect(size * 0.64, 0, size * 0.16, size);
    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(size * 0.20, 0, size * 0.16, size);
    rCtx.fillRect(size * 0.64, 0, size * 0.16, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const inRut = (x > size * 0.2 && x < size * 0.36) || (x > size * 0.64 && x < size * 0.80);
        const hVal = (inRut ? 105 : 138) + (Math.random() - 0.5) * 36;
        heightBuf[y * size + x] = Math.max(0, Math.min(255, Math.round(hVal)));
      }
    }
  } else {
    // Meadow grass with organic clover & soil mottling
    ctx.fillStyle = '#475936';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e2e2e2';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 320; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 18;
      ctx.fillStyle =
        Math.random() > 0.5
          ? 'rgba(89, 108, 58, 0.24)'
          : Math.random() > 0.35
            ? 'rgba(52, 66, 38, 0.25)'
            : 'rgba(92, 80, 54, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (Math.random() - 0.5) * 24;
      const p = i * 4;
      img.data[p] = Math.max(0, Math.min(255, img.data[p] + n * 0.8));
      img.data[p + 1] = Math.max(0, Math.min(255, img.data[p + 1] + n));
      img.data[p + 2] = Math.max(0, Math.min(255, img.data[p + 2] + n * 0.6));
      heightBuf[i] = Math.max(0, Math.min(255, Math.round(128 + n * 2.2)));
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = maxAnisotropy;

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(
    heightBuf,
    size,
    size,
    kind === 'sand' ? 2.6 : kind === 'gravel' ? 3.0 : 2.0,
    maxAnisotropy
  );
  normalMap.repeat.set(repeatX, repeatY);
  aoMap.repeat.set(repeatX, repeatY);

  return { map, normalMap, roughnessMap, aoMap };
}

/**
 * Creates PBR building facade textures (albedo + normal + roughness + metalness + emissive)
 * with recessed window frames, reflective glass panes, and warm lit windows.
 */
export function createBuildingPBRMaps(variant = 0, maxAnisotropy = 4) {
  const w = 256;
  const h = 512;
  const cCanvas = makeCanvas(w, h);
  const ctx = cCanvas.getContext('2d');
  const rCanvas = makeCanvas(w, h);
  const rCtx = rCanvas.getContext('2d');
  const mCanvas = makeCanvas(w, h);
  const mCtx = mCanvas.getContext('2d');
  const eCanvas = makeCanvas(w, h);
  const eCtx = eCanvas.getContext('2d');
  const heightBuf = new Uint8Array(w * h);
  heightBuf.fill(185); // Raised masonry / aluminum mullion frame

  const palettes = [
    { wall: '#384554', win: '#6f9ec4', lit: '#ffe399', wallMetal: '#484848', wallRough: '#a8a8a8' },
    { wall: '#4d5663', win: '#5b82a6', lit: '#ffd37a', wallMetal: '#555555', wallRough: '#b2b2b2' },
    { wall: '#bfb4a5', win: '#3a5368', lit: '#ffe6ad', wallMetal: '#141414', wallRough: '#d8d8d8' },
    { wall: '#957564', win: '#34495a', lit: '#ffdfa0', wallMetal: '#121212', wallRough: '#e0e0e0' },
  ];
  const p = palettes[variant % palettes.length];

  ctx.fillStyle = p.wall;
  ctx.fillRect(0, 0, w, h);
  rCtx.fillStyle = p.wallRough;
  rCtx.fillRect(0, 0, w, h);
  mCtx.fillStyle = p.wallMetal;
  mCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Add subtle weathering noise on facade walls
  const wImg = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) {
    const n = (Math.random() - 0.5) * 14;
    const idx = i * 4;
    wImg.data[idx] = Math.max(0, Math.min(255, wImg.data[idx] + n));
    wImg.data[idx + 1] = Math.max(0, Math.min(255, wImg.data[idx + 1] + n));
    wImg.data[idx + 2] = Math.max(0, Math.min(255, wImg.data[idx + 2] + n));
  }
  ctx.putImageData(wImg, 0, 0);

  const cols = 6;
  const rows = 14;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    // Floor slab band
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, r * cellH, w, 4);

    for (let c = 0; c < cols; c++) {
      const wx = Math.round(c * cellW + 6);
      const wy = Math.round(r * cellH + 8);
      const ww = Math.round(cellW - 12);
      const wh = Math.round(cellH - 15);
      const isLit = hash2(c + variant * 7, r * 3 + 5) > 0.74;

      ctx.fillStyle = isLit ? p.lit : p.win;
      ctx.fillRect(wx, wy, ww, wh);

      // Smooth reflective glass roughness & slight metalness
      rCtx.fillStyle = '#181818';
      rCtx.fillRect(wx, wy, ww, wh);
      mCtx.fillStyle = '#404040';
      mCtx.fillRect(wx, wy, ww, wh);

      if (isLit) {
        eCtx.fillStyle = p.lit;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }

      // Recess window panes in height buffer so window frames cast crisp normal bevels
      for (let yy = wy; yy < wy + wh && yy < h; yy++) {
        for (let xx = wx; xx < wx + ww && xx < w; xx++) {
          heightBuf[yy * w + xx] = 90;
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const metalnessMap = new THREE.CanvasTexture(mCanvas);
  metalnessMap.colorSpace = THREE.NoColorSpace;
  metalnessMap.wrapS = metalnessMap.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(heightBuf, w, h, 2.5, maxAnisotropy);

  return { map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap };
}

/**
 * Creates 2x2 twill Carbon Fiber PBR maps for spoilers, splitters, and diffusers.
 */
export function createCarbonFiberPBRMaps(maxAnisotropy = 4) {
  const size = 64;
  const cCanvas = makeCanvas(size, size);
  const ctx = cCanvas.getContext('2d');
  const rCanvas = makeCanvas(size, size);
  const rCtx = rCanvas.getContext('2d');
  const heightBuf = new Uint8Array(size * size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) % 2) === 0;
      ctx.fillStyle = diag ? '#22262e' : '#14171c';
      ctx.fillRect(x, y, cell, cell);
      rCtx.fillStyle = diag ? '#5a5a5a' : '#8e8e8e';
      rCtx.fillRect(x, y, cell, cell);
      const hVal = diag ? 165 : 105;
      for (let yy = y; yy < y + cell; yy++) {
        for (let xx = x; xx < x + cell; xx++) {
          heightBuf[yy * size + xx] = hVal;
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 8);

  const { normalMap } = buildNormalAndAOFromHeight(heightBuf, size, size, 1.8, maxAnisotropy);
  normalMap.repeat.set(8, 8);

  return { map, normalMap, roughnessMap };
}

/**
 * Creates tire tread rubber PBR maps (grooves + normal depth + matte rubber roughness).
 */
export function createTireTreadPBRMaps(maxAnisotropy = 4) {
  const w = 128;
  const h = 128;
  const cCanvas = makeCanvas(w, h);
  const ctx = cCanvas.getContext('2d');
  const heightBuf = new Uint8Array(w * h);
  heightBuf.fill(170);

  ctx.fillStyle = '#181a1e';
  ctx.fillRect(0, 0, w, h);

  // Circumferential & angled chevron tread grooves
  ctx.fillStyle = '#0d0e11';
  for (const gx of [26, 62, 98]) {
    ctx.fillRect(gx, 0, 5, h);
    for (let y = 0; y < h; y++) {
      for (let x = gx; x < gx + 5; x++) {
        heightBuf[y * w + x] = 65;
      }
    }
  }

  ctx.strokeStyle = '#0d0e11';
  ctx.lineWidth = 4;
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(44, y + 10);
    ctx.moveTo(120, y);
    ctx.lineTo(84, y + 10);
    ctx.stroke();
    for (let t = 0; t < 10; t++) {
      const yy = (y + t) % h;
      const x1 = 8 + Math.round(t * 3.6);
      const x2 = 120 - Math.round(t * 3.6);
      heightBuf[yy * w + x1] = 70;
      heightBuf[yy * w + x2] = 70;
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 3);
  map.anisotropy = maxAnisotropy;

  const { normalMap } = buildNormalAndAOFromHeight(heightBuf, w, h, 2.4, maxAnisotropy);
  normalMap.repeat.set(1, 3);

  return { map, normalMap };
}
