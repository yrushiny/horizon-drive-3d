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

  // Base charcoal crushed-stone asphalt tone (Image 5 highway photo!)
  const baseHex = type === 'village' ? '#3d4046' : type === 'highway' ? '#2c3037' : '#32363d';
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  rCtx.fillStyle = type === 'village' ? '#e2e2e2' : '#d2d2d2';
  rCtx.fillRect(0, 0, w, h);

  // Tire wear ruts (darker + smoother roughness in wheel paths)
  const drawWear = (cx, width) => {
    const g = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(12,14,18,0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - width, 0, width * 2, h);

    const rg = rCtx.createLinearGradient(cx - width, 0, cx + width, 0);
    rg.addColorStop(0, 'rgba(130,130,130,0)');
    rg.addColorStop(0.5, 'rgba(92,92,92,0.72)');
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
  ctx.strokeStyle = 'rgba(14, 16, 20, 0.60)';
  ctx.lineWidth = 2;
  for (let p = 0; p < 6; p++) {
    const sx = hash2(p, 11) * w;
    const sy = hash2(p, 23) * h;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (hash2(p, 31) - 0.5) * 80, sy + hash2(p, 47) * 90);
    ctx.lineTo(sx + (hash2(p, 53) - 0.5) * 95, sy + hash2(p, 61) * 170);
    ctx.stroke();
  }

  // Subtle repair patch
  ctx.fillStyle = 'rgba(26, 29, 34, 0.52)';
  ctx.fillRect(w * 0.62, h * 0.18, 42, 68);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(w * 0.62, h * 0.18, 42, 68);

  // Deterministic multi-scale crushed stone aggregate (zero random shimmer, crisp Image 5 tarmac!)
  const img = ctx.getImageData(0, 0, w, h);
  const rImg = rCtx.getImageData(0, 0, w, h);
  const d = img.data;
  const rd = rImg.data;
  const grainAmp = type === 'village' ? 28 : 24;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const fine = hash2(x * 1.13, y * 1.17) - 0.5;
      const chip = hash2(Math.floor(x * 0.5) * 3.7, Math.floor(y * 0.5) * 5.3) - 0.5;
      const macro = Math.sin(x * 0.049) * Math.cos(y * 0.036) * 0.18;
      const speck = fine > 0.44 ? 14 : fine < -0.44 ? -12 : 0;
      const n = (fine * 0.65 + chip * 0.55 + macro) * grainAmp + speck;
      const p = i * 4;
      d[p] = Math.max(0, Math.min(255, d[p] + n));
      d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + n));
      d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + n * 1.02));

      const rv = Math.max(115, Math.min(250, rd[p] + n * 0.65));
      rd[p] = rd[p + 1] = rd[p + 2] = rv;

      heightBuf[i] = Math.max(0, Math.min(255, Math.round(128 + n * 1.95)));
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Crisp white edge lines, grooved shoulder rumble strips & lane markings (Image 5!)
  if (type === 'highway') {
    ctx.fillStyle = 'rgba(244, 246, 250, 0.94)';
    ctx.fillRect(14, 0, 10, h);
    ctx.fillRect(w - 24, 0, 10, h);
    // Grooved shoulder rumble strips along outer edges
    for (let y = 0; y < h; y += 24) {
      ctx.fillStyle = 'rgba(18, 20, 24, 0.55)';
      ctx.fillRect(28, y + 6, 12, 8);
      ctx.fillRect(w - 40, y + 6, 12, 8);
      rCtx.fillStyle = '#5f5f5f';
      rCtx.fillRect(28, y + 6, 12, 8);
      rCtx.fillRect(w - 40, y + 6, 12, 8);
    }
    // Subtle dark oil-drip center strip down lanes
    ctx.fillStyle = 'rgba(10, 12, 16, 0.16)';
    for (const cx of [0.17, 0.36, 0.64, 0.83]) {
      ctx.fillRect(w * cx - 8, 0, 16, h);
    }
    // Crisp dashed white lane dividers
    for (let y = 16; y < h; y += 128) {
      ctx.fillStyle = 'rgba(244, 246, 250, 0.92)';
      ctx.fillRect(w / 2 - 4, y, 8, 62);
      ctx.fillStyle = 'rgba(235, 240, 246, 0.80)';
      ctx.fillRect(w * 0.27 - 3, y, 6, 52);
      ctx.fillRect(w * 0.73 - 3, y, 6, 52);
    }
  } else if (type === 'city') {
    ctx.fillStyle = 'rgba(242, 245, 248, 0.90)';
    ctx.fillRect(14, 0, 8, h);
    ctx.fillRect(w - 22, 0, 8, h);
    ctx.fillStyle = 'rgba(242, 245, 248, 0.86)';
    for (let y = 18; y < h; y += 128) {
      ctx.fillRect(w / 2 - 4, y, 8, 62);
    }
  } else {
    ctx.fillStyle = 'rgba(236, 234, 224, 0.70)';
    ctx.fillRect(18, 0, 5, h);
    ctx.fillRect(w - 23, 0, 5, h);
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

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(heightBuf, w, h, 1.65, maxAnisotropy);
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
    // Rich sunlit Japanese hillside meadow grass (olive + deep emerald + subtle dry gold tips)
    ctx.fillStyle = '#4e5d32';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#ececec';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 380; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 18;
      const pick = Math.random();
      ctx.fillStyle =
        pick > 0.62
          ? 'rgba(116, 118, 56, 0.24)'
          : pick > 0.30
            ? 'rgba(54, 72, 34, 0.28)'
            : 'rgba(138, 110, 62, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (Math.random() - 0.5) * 20;
      const p = i * 4;
      img.data[p] = Math.max(0, Math.min(255, img.data[p] + n * 0.85));
      img.data[p + 1] = Math.max(0, Math.min(255, img.data[p + 1] + n));
      img.data[p + 2] = Math.max(0, Math.min(255, img.data[p + 2] + n * 0.55));
      heightBuf[i] = Math.max(0, Math.min(255, Math.round(128 + n * 1.9)));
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
 * Creates realistic PBR skyscraper/apartment facade textures:
 * Fine architectural curtain-wall mullions, dark reflective tinted glass,
 * matte stone/metal spandrels, mechanical louver bands, and sparse varied
 * warm/cool lit interior offices (with realistic brightness hierarchy).
 */
export function createBuildingPBRMaps(variant = 0, maxAnisotropy = 4) {
  const w = 512;
  const h = 1024;
  const cCanvas = makeCanvas(w, h);
  const ctx = cCanvas.getContext('2d');
  const rCanvas = makeCanvas(w, h);
  const rCtx = rCanvas.getContext('2d');
  const mCanvas = makeCanvas(w, h);
  const mCtx = mCanvas.getContext('2d');
  const eCanvas = makeCanvas(w, h);
  const eCtx = eCanvas.getContext('2d');
  const heightBuf = new Uint8Array(w * h);
  heightBuf.fill(195); // Raised concrete / aluminum mullion frame

  const palettes = [
    // Variant 0: Sleek teal-blue reflective curtain-wall glass tower (Image 4 right!)
    { wall: '#2f525c', spandrel: '#203b44', winA: '#2d6272', winB: '#214c5a', wallMetal: '#727272', wallRough: '#545454', cols: 12, rows: 26, litChance: 0.82 },
    // Variant 1: Sunlit warm limestone / sandstone Art-Deco skyscraper (Image 4 center!)
    { wall: '#cfc1a8', spandrel: '#b6a588', winA: '#2f3d48', winB: '#232e38', wallMetal: '#181818', wallRough: '#d6d6d6', cols: 10, rows: 28, litChance: 0.83 },
    // Variant 2: Warm terracotta / cream Art-Deco residential block (Image 4 foreground!)
    { wall: '#c39c7a', spandrel: '#a57f5f', winA: '#2a3742', winB: '#1f2933', wallMetal: '#141414', wallRough: '#dedede', cols: 8, rows: 18, litChance: 0.78 },
    // Variant 3: Light sandstone & glass commercial mid-rise (Image 4 foreground!)
    { wall: '#b8b0a1', spandrel: '#968f82', winA: '#2a3d4d', winB: '#21303d', wallMetal: '#1c1c1c', wallRough: '#dcdcdc', cols: 8, rows: 16, litChance: 0.79 },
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

  // Subtle architectural stone / panel weathering
  const wImg = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) {
    const n = (Math.random() - 0.5) * 9;
    const idx = i * 4;
    wImg.data[idx] = Math.max(0, Math.min(255, wImg.data[idx] + n));
    wImg.data[idx + 1] = Math.max(0, Math.min(255, wImg.data[idx + 1] + n));
    wImg.data[idx + 2] = Math.max(0, Math.min(255, wImg.data[idx + 2] + n));
  }
  ctx.putImageData(wImg, 0, 0);

  const cellW = w / p.cols;
  const cellH = h / p.rows;

  for (let r = 0; r < p.rows; r++) {
    const isMechFloor = variant < 2 && (r === 1 || r === Math.floor(p.rows * 0.52));

    // Horizontal architectural floor slab / spandrel band
    ctx.fillStyle = p.spandrel;
    ctx.fillRect(0, Math.round(r * cellH), w, isMechFloor ? Math.round(cellH * 0.85) : 7);

    if (isMechFloor) {
      // Dark louvered mechanical floor adds real skyscraper realism
      ctx.fillStyle = '#181e26';
      for (let ly = Math.round(r * cellH + 4); ly < (r + 1) * cellH - 2; ly += 4) {
        ctx.fillRect(0, ly, w, 2);
      }
      continue;
    }

    const rowCluster = hash2(r * 1.7 + variant * 11, 3.1);

    for (let c = 0; c < p.cols; c++) {
      const padX = variant < 2 ? 3 : 6;
      const padY = variant < 2 ? 7 : 8;
      const wx = Math.round(c * cellW + padX);
      const wy = Math.round(r * cellH + padY);
      const ww = Math.round(cellW - padX * 2);
      const wh = Math.round(cellH - padY - 5);

      const rng = hash2(c * 1.3 + variant * 17, r * 2.7 + 9.2);
      const litScore = rng + (rowCluster > 0.65 ? 0.08 : -0.02);
      const isLit = litScore > p.litChance;

      // Subtle vertical sky-reflection tint variation inside unlit glass
      const winCol = rng > 0.5 ? p.winA : p.winB;
      ctx.fillStyle = winCol;
      ctx.fillRect(wx, wy, ww, wh);

      // Subtle blind/reflection gradient band inside glass panes
      ctx.fillStyle = 'rgba(170, 200, 230, 0.08)';
      ctx.fillRect(wx, wy, ww, Math.round(wh * 0.42));

      // Crisp specular glass roughness & reflection metalness
      rCtx.fillStyle = '#141414';
      rCtx.fillRect(wx, wy, ww, wh);
      mCtx.fillStyle = variant < 2 ? '#a8a8a8' : '#707070';
      mCtx.fillRect(wx, wy, ww, wh);

      if (isLit) {
        // Put interior office lighting ONLY in emissiveMap so daytime skyscrapers
        // stay pure sleek reflective mirror-glass with zero yellow squares at noon!
        const intensity = 0.45 + hash2(c * 3.1, r * 5.7) * 0.45;
        const coolOffice = hash2(c * 7.3 + variant, r * 2.1) > 0.72;
        const lCol = coolOffice
          ? `rgb(${Math.round(195 * intensity)}, ${Math.round(215 * intensity)}, ${Math.round(235 * intensity)})`
          : `rgb(${Math.round(255 * intensity)}, ${Math.round(205 * intensity)}, ${Math.round(135 * intensity)})`;
        const litH = hash2(c * 4.3, r * 1.9) > 0.4 ? wh - 3 : Math.round(wh * 0.62);
        const litY = wy + (wh - litH);
        eCtx.fillStyle = lCol;
        eCtx.fillRect(wx + 2, litY, ww - 4, litH - 1);
      }

      // Recessed window pane height for clean bevel normals
      for (let yy = wy; yy < wy + wh && yy < h; yy++) {
        for (let xx = wx; xx < wx + ww && xx < w; xx++) {
          heightBuf[yy * w + xx] = 105;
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

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(heightBuf, w, h, 1.9, maxAnisotropy);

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

/**
 * Interlocking rectangular stone/brick paver sidewalk PBR maps (matching Image 3!).
 * Recessed dark mortar joints, warm gray-tan stone block variation, strong normal & AO relief.
 */
export function createPaverSidewalkPBRMaps(repeatX = 18, repeatY = 16, maxAnisotropy = 4) {
  const size = 256;
  const cCanvas = makeCanvas(size, size);
  const ctx = cCanvas.getContext('2d');
  const rCanvas = makeCanvas(size, size);
  const rCtx = rCanvas.getContext('2d');
  const heightBuf = new Uint8Array(size * size);
  heightBuf.fill(55); // Dark recessed mortar joints

  ctx.fillStyle = '#4e4c49';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f0f0f0';
  rCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 6;
  const bw = size / cols;
  const bh = size / rows;
  const gap = 2;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = Math.round(c * bw + offset);
      const by = Math.round(r * bh);
      const tone = 132 + Math.round((hash2(c * 3.1 + 7, r * 5.7) - 0.5) * 28);
      const warm = Math.round((hash2(c * 1.9, r * 4.3 + 2) - 0.5) * 14);
      ctx.fillStyle = `rgb(${tone + warm}, ${tone + Math.round(warm * 0.4)}, ${tone - Math.round(warm * 0.4)})`;
      ctx.fillRect(bx + gap, by + gap, Math.round(bw) - gap * 2, Math.round(bh) - gap * 2);

      const rough = 185 + Math.round((hash2(c * 2.3, r * 1.7) - 0.5) * 28);
      rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
      rCtx.fillRect(bx + gap, by + gap, Math.round(bw) - gap * 2, Math.round(bh) - gap * 2);

      const hVal = 185 + Math.round((hash2(c * 4.1, r * 3.3) - 0.5) * 22);
      for (let yy = Math.max(0, by + gap); yy < Math.min(size, by + Math.round(bh) - gap); yy++) {
        for (let xx = Math.max(0, bx + gap); xx < Math.min(size, bx + Math.round(bw) - gap); xx++) {
          heightBuf[yy * size + xx] = hVal;
        }
      }
    }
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

  const { normalMap, aoMap } = buildNormalAndAOFromHeight(heightBuf, size, size, 2.8, maxAnisotropy);
  normalMap.repeat.set(repeatX, repeatY);
  aoMap.repeat.set(repeatX, repeatY);

  return { map, normalMap, roughnessMap, aoMap };
}
