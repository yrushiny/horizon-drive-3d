import * as THREE from 'three';
import { SEA_LEVEL, searchRoadSurface } from './worldData.js';
import { getTerrainHeight } from './terrain.js';

function cellHash(ix, iz, salt = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Checks whether (wx, wz) sits on Harbor City's paved sidewalk/building blocks
 * so grass strands stay crisp off stone pavers & asphalt while covering every
 * non-road verge, field, circuit infield, valley, and mountain slope!
 */
function isOnCitySidewalkOrPad(x, z) {
  // Core city blocks + expanded Midtown East/West & South Downtown pads
  if (z >= 306 && z <= 688) {
    if (x >= -252 && x <= -188) return true;
    if (x >= -170 && x <= -12) return true;
    if (x >= 12 && x <= 170) return true;
    if (x >= 188 && x <= 262) return true;
    if (x >= 280 && x <= 360) return true;
  }
  return false;
}

/**
 * Builds one real sculpted 3D grass-strand clump (5 arched, tapering 3D blades
 * with vertex colors from dark earthy root to sunlit golden-olive tip!).
 * ZERO alphaTest mipmap vanishing — blades stay razor-sharp from 0m to horizon fade!
 */
function buildGrassClumpGeo() {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];

  const rootCol = new THREE.Color(0x4c6834);
  const midCol = new THREE.Color(0x9ec068);
  const tipCol = new THREE.Color(0xf4f0b8);

  const bladeCount = 5;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.25;
    const rad = b === 0 ? 0.0 : 0.14 + (b % 3) * 0.06;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -dz;
    const pz = dx;

    const h = 0.56 + (b % 3) * 0.17;
    const halfWBase = 0.058;
    const halfWMid = 0.036;
    const leanMid = 0.08 + (b % 2) * 0.05;
    const leanTip = 0.22 + (b % 3) * 0.08;

    const baseV = positions.length / 3;

    // Row 0: root pair
    positions.push(bx - px * halfWBase, -0.02, bz - pz * halfWBase);
    positions.push(bx + px * halfWBase, -0.02, bz + pz * halfWBase);
    // Row 1: mid arched pair
    positions.push(bx + dx * leanMid - px * halfWMid, h * 0.54, bz + dz * leanMid - pz * halfWMid);
    positions.push(bx + dx * leanMid + px * halfWMid, h * 0.54, bz + dz * leanMid + pz * halfWMid);
    // Row 2: sharp pointed tip
    positions.push(bx + dx * leanTip, h, bz + dz * leanTip);

    // Upward-biased normals give soft sunlit meadow shading with no harsh dark backfaces
    for (let k = 0; k < 5; k++) {
      normals.push(dx * 0.25, 0.94, dz * 0.25);
    }

    colors.push(rootCol.r, rootCol.g, rootCol.b, rootCol.r, rootCol.g, rootCol.b);
    colors.push(midCol.r, midCol.g, midCol.b, midCol.r, midCol.g, midCol.b);
    colors.push(tipCol.r, tipCol.g, tipCol.b);

    // Base quad + pointed tip triangle
    indices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
    indices.push(baseV + 2, baseV + 3, baseV + 4);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * World-locked Toroidal 3D Grass Strand Field following the player smoothly!
 * Guarantees dense crisp swaying grass strands right beside the wheels and across
 * EVERY non-road valley, hill, meadow, circuit verge, and mountain slope in the
 * 23 km² world — using only 1 SINGLE InstancedMesh draw call!
 */
export class GrassFieldSystem {
  constructor(scene) {
    this.scene = scene;
    this.maxDim = 84; // 84 × 84 = 7,056 live 3D grass clumps around player!
    this.spacing = 1.85;
    this.activeDim = 84;
    this.radius = (this.activeDim * 0.5) * this.spacing;
    this._lastCellX = 999999;
    this._lastCellZ = 999999;

    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    const geo = buildGrassClumpGeo();
    this.uniforms = {
      uWindTime: { value: 0 },
      uCenterXZ: { value: new THREE.Vector2(0, 0) },
      uFadeStart: { value: this.radius * 0.70 },
      uFadeEnd: { value: this.radius * 0.98 },
      uSunDir: { value: new THREE.Vector3(-0.7, 0.25, -0.6).normalize() },
    };

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWindTime;
           uniform vec2 uCenterXZ;
           uniform float uFadeStart;
           uniform float uFadeEnd;
           varying vec3 vGrassWPos;
           varying float vGrassTip;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 instOrig = vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             instOrig = instanceMatrix * instOrig;
           #endif
           float distXZ = length(instOrig.xz - uCenterXZ);
           float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, distXZ);
           float tipMask = clamp(position.y / 0.82, 0.0, 1.0);
           vGrassTip = tipMask;
           transformed.y *= fade;
           float gust = sin(uWindTime * 2.1 + instOrig.x * 0.14 + instOrig.z * 0.11)
                      + cos(uWindTime * 3.1 + instOrig.x * 0.37 - instOrig.z * 0.29) * 0.45;
           transformed.x += gust * 0.13 * tipMask * tipMask;
           transformed.z += sin(uWindTime * 1.65 + instOrig.z * 0.18) * 0.08 * tipMask * tipMask;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vGrassWPos = worldPosition.xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uSunDir;
           varying vec3 vGrassWPos;
           varying float vGrassTip;`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
           vec3 vDir = normalize(cameraPosition - vGrassWPos);
           float backLit = pow(clamp(dot(-vDir, normalize(uSunDir)), 0.0, 1.0), 2.0);
           reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.88, 0.48) * backLit * (0.25 + 0.65 * vGrassTip);`
        );
    };
    mat.customProgramCacheKey = () => 'grass_strand_field_v1';

    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxDim * this.maxDim);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.count = this.activeDim * this.activeDim;
    scene.add(this.mesh);
  }

  setSeason(seasonId) {
    const mat = this.mesh?.material;
    if (!mat) return;
    if (seasonId === 'AUTUMN') mat.color.setHex(0xdca85b);
    else if (seasonId === 'WINTER') mat.color.setHex(0xcbd5df);
    else if (seasonId === 'SUMMER') mat.color.setHex(0x88b86a);
    else mat.color.setHex(0xffffff);
  }

  setQuality(profile) {
    if (profile === 'LOW') {
      this.activeDim = 44;
      this.spacing = 2.05;
    } else if (profile === 'MEDIUM') {
      this.activeDim = 64;
      this.spacing = 1.95;
    } else {
      this.activeDim = this.maxDim;
      this.spacing = 1.85;
    }
    this.radius = (this.activeDim * 0.5) * this.spacing;
    this.uniforms.uFadeStart.value = this.radius * 0.70;
    this.uniforms.uFadeEnd.value = this.radius * 0.98;
    this.mesh.count = this.activeDim * this.activeDim;
    // Force clean rebuild of active toroidal cells
    this._lastCellX = 999999;
  }

  _updateCell(wxIdx, wzIdx) {
    const dim = this.activeDim;
    const slotX = ((wxIdx % dim) + dim) % dim;
    const slotZ = ((wzIdx % dim) + dim) % dim;
    const instanceIdx = slotZ * dim + slotX;

    const jitterX = (cellHash(wxIdx, wzIdx, 1) - 0.5) * this.spacing * 0.9;
    const jitterZ = (cellHash(wxIdx, wzIdx, 2) - 0.5) * this.spacing * 0.9;
    const wx = wxIdx * this.spacing + jitterX;
    const wz = wzIdx * this.spacing + jitterZ;

    // Exclude city paved blocks, ocean/shore, high pure-snow peaks & ALL roads/roundabouts!
    const hide = () => {
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.set(0, 0, 0);
      this._dummy.updateMatrix();
      this.mesh.setMatrixAt(instanceIdx, this._dummy.matrix);
    };

    if (isOnCitySidewalkOrPad(wx, wz)) {
      hide();
      return;
    }
    const rs = searchRoadSurface(wx, wz);
    if (rs.road && rs.dist <= rs.halfW + 1.55) {
      hide();
      return;
    }
    const wy = getTerrainHeight(wx, wz);
    if (wy < SEA_LEVEL + 0.55 || wy > 124) {
      hide();
      return;
    }

    const scaleXZ = 0.85 + cellHash(wxIdx, wzIdx, 3) * 0.75;
    // Taller lush golden grass on dry meadows / slightly lower hardy turf along steep alpine ridges
    const maxH = wy > 55 ? 0.95 : 1.38;
    const scaleY = (0.72 + cellHash(wxIdx, wzIdx, 4) * 0.85) * maxH;
    const yaw = cellHash(wxIdx, wzIdx, 5) * Math.PI * 2;

    this._dummy.position.set(wx, wy, wz);
    this._dummy.rotation.set(0, yaw, 0);
    this._dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    this._dummy.updateMatrix();
    this.mesh.setMatrixAt(instanceIdx, this._dummy.matrix);

    // Rich organic patch blending: emerald hills ↔ golden-ochre meadow streaks (Reference Images 1 & 2!)
    const dryPatch = Math.sin(wx * 0.024) * Math.cos(wz * 0.028) * 0.5 + 0.5;
    const hue = 0.14 + (1 - dryPatch) * 0.10 + (cellHash(wxIdx, wzIdx, 6) - 0.5) * 0.03;
    const sat = 0.42 + cellHash(wxIdx, wzIdx, 7) * 0.18;
    const lit = 0.34 + dryPatch * 0.14 + cellHash(wxIdx, wzIdx, 8) * 0.10;
    this._color.setHSL(hue, sat, lit);
    this.mesh.setColorAt(instanceIdx, this._color);
  }

  update(dt, playerPos, sunDir) {
    this.uniforms.uWindTime.value += dt;
    if (sunDir) this.uniforms.uSunDir.value.copy(sunDir);
    if (!playerPos) return;

    this.uniforms.uCenterXZ.value.set(playerPos.x, playerPos.z);

    const cx = Math.floor(playerPos.x / this.spacing);
    const cz = Math.floor(playerPos.z / this.spacing);
    if (cx === this._lastCellX && cz === this._lastCellZ) return;

    const half = Math.floor(this.activeDim / 2);
    const fullRebuild = Math.abs(cx - this._lastCellX) > half || Math.abs(cz - this._lastCellZ) > half;

    if (fullRebuild) {
      for (let dz = -half; dz < this.activeDim - half; dz++) {
        for (let dx = -half; dx < this.activeDim - half; dx++) {
          this._updateCell(cx + dx, cz + dz);
        }
      }
    } else {
      // Only update the newly entered outer edge strips (ultra-fast during 250 km/h driving!)
      for (let dz = -half; dz < this.activeDim - half; dz++) {
        const wz = cz + dz;
        if (cx > this._lastCellX) {
          for (let k = this._lastCellX + (this.activeDim - half); k < cx + (this.activeDim - half); k++) {
            this._updateCell(k, wz);
          }
        } else if (cx < this._lastCellX) {
          for (let k = cx - half; k < this._lastCellX - half; k++) {
            this._updateCell(k, wz);
          }
        }
      }
      for (let dx = -half; dx < this.activeDim - half; dx++) {
        const wx = cx + dx;
        if (cz > this._lastCellZ) {
          for (let k = this._lastCellZ + (this.activeDim - half); k < cz + (this.activeDim - half); k++) {
            this._updateCell(wx, k);
          }
        } else if (cz < this._lastCellZ) {
          for (let k = cz - half; k < this._lastCellZ - half; k++) {
            this._updateCell(wx, k);
          }
        }
      }
    }

    this._lastCellX = cx;
    this._lastCellZ = cz;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
