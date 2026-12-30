import * as THREE from 'three';
import { ATMOSPHERE_UNIFORMS } from './atmosphere.js';

const _sunRight = new THREE.Vector3();
const _sunUp = new THREE.Vector3();
const _snapCenter = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

// Live shared shader uniforms for road puddles, raindrop ripples & analytical dipped-beam headlamp wash
export const ROAD_FX_UNIFORMS = {
  uRoadWetness: { value: 0.0 },
  uRoadTime: { value: 0.0 },
  uHeadlightOn: { value: 0.0 },
  uCarWorldPos: { value: new THREE.Vector3() },
  uCarForwardXZ: { value: new THREE.Vector2(0, -1) },
};

export const WEATHER_STATES = ['CLEAR', 'OVERCAST', 'RAIN'];
const TIME_PRESETS = [
  { hour: 17.85, label: 'GOLDEN' },
  { hour: 22.5, label: 'NIGHT' },
  { hour: 6.25, label: 'DAWN' },
  { hour: 13.0, label: 'NOON' },
];

function lerpColor(c0, c1, t, out) {
  return out.copy(c0).lerp(c1, t);
}

// Carefully art-directed sky/fog/lighting keyframes anchored on the
// Forza Horizon 6 coastal golden-hour sunset (17.85h) reference!
const SKY_KEYS = [
  {
    h: 0,
    top: new THREE.Color(0x091124),
    mid: new THREE.Color(0x182542),
    bot: new THREE.Color(0x28324c),
    fog: new THREE.Color(0x182238),
    sunFog: new THREE.Color(0x2d3f64),
    sun: new THREE.Color(0x9cb9f2),
    cloudLit: new THREE.Color(0x3a4d70),
    cloudDark: new THREE.Color(0x101728),
    hemiTop: new THREE.Color(0x2d416a),
    hemiBot: new THREE.Color(0x181c26),
    sunInt: 0.72,
    hemiInt: 0.62,
    exposure: 1.02,
    cover: 0.34,
  },
  {
    h: 5.7,
    top: new THREE.Color(0x283d70),
    mid: new THREE.Color(0x886b99),
    bot: new THREE.Color(0xf6ab82),
    fog: new THREE.Color(0xa68c9b),
    sunFog: new THREE.Color(0xffbd8a),
    sun: new THREE.Color(0xffbf88),
    cloudLit: new THREE.Color(0xffd0a6),
    cloudDark: new THREE.Color(0x695a7e),
    hemiTop: new THREE.Color(0x9ca4d0),
    hemiBot: new THREE.Color(0x4f4139),
    sunInt: 1.85,
    hemiInt: 0.85,
    exposure: 1.04,
    cover: 0.42,
  },
  {
    h: 8.8,
    top: new THREE.Color(0x2b62a6),
    mid: new THREE.Color(0x89b7df),
    bot: new THREE.Color(0xe9e1d0),
    fog: new THREE.Color(0xc5d6e6),
    sunFog: new THREE.Color(0xfff1d8),
    sun: new THREE.Color(0xfff3de),
    cloudLit: new THREE.Color(0xffffff),
    cloudDark: new THREE.Color(0x9ab0c9),
    hemiTop: new THREE.Color(0xcce2ff),
    hemiBot: new THREE.Color(0x5f5c4a),
    sunInt: 2.55,
    hemiInt: 1.05,
    exposure: 1.02,
    cover: 0.34,
  },
  {
    h: 13.5,
    top: new THREE.Color(0x1f5faa),
    mid: new THREE.Color(0x7ab4ea),
    bot: new THREE.Color(0xdceaf6),
    fog: new THREE.Color(0xc7dcf0),
    sunFog: new THREE.Color(0xf8f6ef),
    sun: new THREE.Color(0xffffff),
    cloudLit: new THREE.Color(0xffffff),
    cloudDark: new THREE.Color(0x9fb3c9),
    hemiTop: new THREE.Color(0xcde4ff),
    hemiBot: new THREE.Color(0x646250),
    sunInt: 2.85,
    hemiInt: 1.12,
    exposure: 1.0,
    cover: 0.30,
  },
  {
    // Hero Forza Horizon 6 Golden-Hour Sunset!
    h: 17.85,
    top: new THREE.Color(0x3a548d),
    mid: new THREE.Color(0x9d8cb2),
    bot: new THREE.Color(0xf5c39f),
    fog: new THREE.Color(0x9fa3bc),
    sunFog: new THREE.Color(0xffd0a0),
    sun: new THREE.Color(0xffd29b),
    cloudLit: new THREE.Color(0xffe0be),
    cloudDark: new THREE.Color(0x6e688c),
    hemiTop: new THREE.Color(0xbac2e6),
    hemiBot: new THREE.Color(0x52463a),
    sunInt: 2.85,
    hemiInt: 0.96,
    exposure: 1.06,
    cover: 0.44,
  },
  {
    h: 19.35,
    top: new THREE.Color(0x1c284e),
    mid: new THREE.Color(0x5f4a75),
    bot: new THREE.Color(0xd17e64),
    fog: new THREE.Color(0x524563),
    sunFog: new THREE.Color(0xe68c64),
    sun: new THREE.Color(0xff9a6b),
    cloudLit: new THREE.Color(0xf29f7c),
    cloudDark: new THREE.Color(0x3b3152),
    hemiTop: new THREE.Color(0x696d9e),
    hemiBot: new THREE.Color(0x2c2429),
    sunInt: 1.15,
    hemiInt: 0.68,
    exposure: 1.04,
    cover: 0.42,
  },
  {
    h: 21.0,
    top: new THREE.Color(0x091124),
    mid: new THREE.Color(0x182542),
    bot: new THREE.Color(0x28324c),
    fog: new THREE.Color(0x182238),
    sunFog: new THREE.Color(0x2d3f64),
    sun: new THREE.Color(0x9cb9f2),
    cloudLit: new THREE.Color(0x3a4d70),
    cloudDark: new THREE.Color(0x101728),
    hemiTop: new THREE.Color(0x2d416a),
    hemiBot: new THREE.Color(0x181c26),
    sunInt: 0.72,
    hemiInt: 0.62,
    exposure: 1.02,
    cover: 0.34,
  },
  {
    h: 24.0,
    top: new THREE.Color(0x091124),
    mid: new THREE.Color(0x182542),
    bot: new THREE.Color(0x28324c),
    fog: new THREE.Color(0x182238),
    sunFog: new THREE.Color(0x2d3f64),
    sun: new THREE.Color(0x9cb9f2),
    cloudLit: new THREE.Color(0x3a4d70),
    cloudDark: new THREE.Color(0x101728),
    hemiTop: new THREE.Color(0x2d416a),
    hemiBot: new THREE.Color(0x181c26),
    sunInt: 0.72,
    hemiInt: 0.62,
    exposure: 1.02,
    cover: 0.34,
  },
];

const OVERCAST_SKY = new THREE.Color(0x6e7b8b);
const RAIN_SKY = new THREE.Color(0x3d4959);

/**
 * Controls the 24-hour Day/Night cycle, procedural FH6 clouds & sun scattering,
 * dynamic PMREM environment reflections, height-based aerial fog, rain,
 * wet road sheen, building/streetlight dusk glow, and player headlights.
 */
export class EnvironmentController {
  constructor(sceneContext, worldObjects, isMobile = false) {
    this.scene = sceneContext.scene;
    this.skyMat = sceneContext.skyMat;
    this.skyMesh = sceneContext.skyMesh;
    this.rebuildEnvironmentMap = sceneContext.rebuildEnvironmentMap;
    this.resetReflectionProbe = sceneContext.resetReflectionProbe;
    this.sunLight = sceneContext.sunLight;
    this.hemiLight = sceneContext.hemiLight;
    this.rimLight = sceneContext.rimLight;
    this.renderer = sceneContext.renderer;

    this.roadMaterials = worldObjects.roadMaterials || [];
    this.sidewalkMaterials = worldObjects.sidewalkMaterials || [];
    this.catEyeMat = worldObjects.catEyeMat || null;
    this.streetLightHeadMat = worldObjects.streetLightHeadMat || null;
    this.buildingMaterials = worldObjects.buildingMaterials || [];
    this.qualityProfile = 'HIGH';

    this.timeOfDay = 17.85; // Start in FH6 Golden Hour sunset
    this.timeSpeed = 1 / 75; // Slower natural golden-hour drift (1 game-hour / 75s)
    this.weather = 'CLEAR';
    this.autoWeather = false;
    this._weatherTimer = 0;
    this.wetness = 0;
    this.isNight = false;
    this.rainOverlayEl = document.getElementById('rain-lens-overlay');

    this._envTimer = 0;
    this._lastEnvHour = -1;
    this._lastEnvWeather = '';
    this._cloudTime = 0;

    this._createStars();
    this._createRain(isMobile);
    this._createTrafficSpray(isMobile);

    this._cTop = new THREE.Color();
    this._cMid = new THREE.Color();
    this._cBot = new THREE.Color();
    this._cFog = new THREE.Color();
    this._cSunFog = new THREE.Color();
    this._cSun = new THREE.Color();
    this._cCloudLit = new THREE.Color();
    this._cCloudDark = new THREE.Color();
    this._cHemiTop = new THREE.Color();
    this._cHemiBot = new THREE.Color();
    this._sunDir = new THREE.Vector3(-0.72, 0.20, -0.66).normalize();
  }

  _createStars() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88);
      const r = 2400;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe6eeff,
      size: 2.8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.scene.add(this.stars);
  }

  _createRain(isMobile) {
    const count = isMobile ? 450 : 900;
    this.rainCount = count;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * 22;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainGeo = geo;
    this.rainMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.22,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, this.rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  _createTrafficSpray(isMobile) {
    const count = isMobile ? 96 : 180;
    this._sprayMax = count;
    this._sprayPos = new Float32Array(count * 3);
    this._sprayVel = new Float32Array(count * 3);
    this._sprayLife = new Float32Array(count);
    this._sprayCursor = 0;
    this._sprayGeo = new THREE.BufferGeometry();
    this._sprayGeo.setAttribute('position', new THREE.BufferAttribute(this._sprayPos, 3).setUsage(THREE.DynamicDrawUsage));
    this._sprayMat = new THREE.PointsMaterial({
      color: 0xdbe4ee,
      size: 1.55,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this._sprayPoints = new THREE.Points(this._sprayGeo, this._sprayMat);
    this._sprayPoints.frustumCulled = false;
    this._sprayPoints.visible = false;
    this.scene.add(this._sprayPoints);
  }

  setQuality(profileId) {
    this.qualityProfile = profileId || 'HIGH';
    ATMOSPHERE_UNIFORMS.uAtmoQuality.value =
      profileId === 'LOW' ? 0.0 : profileId === 'MEDIUM' ? 0.65 : 1.0;
  }

  updateTrafficSpray(dt, playerPos, agents) {
    if (!this._sprayPoints) return;
    const active = this.weather === 'RAIN' && this.qualityProfile !== 'LOW' && agents?.length > 0;
    this._sprayPoints.visible = active;
    if (!active) return;

    const pos = this._sprayPos;
    const vel = this._sprayVel;
    const life = this._sprayLife;

    // Emit faint tire mist wakes behind moving nearby AI traffic cars
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.speed < 7.0) continue;
      const dx = a.x - playerPos.x;
      const dz = a.z - playerPos.z;
      if (dx * dx + dz * dz > 9025) continue; // > 95m
      if (Math.random() > dt * 22) continue;

      const idx = this._sprayCursor;
      this._sprayCursor = (idx + 1) % this._sprayMax;
      const i3 = idx * 3;
      const rearDist = (a.meshInfo?.length || 4.4) * 0.45;
      const side = (Math.random() > 0.5 ? 1 : -1) * ((a.meshInfo?.halfWidth || 0.9) * 0.72);
      const rx = -a.fz;
      const rz = a.fx;
      pos[i3] = a.x - a.fx * rearDist + rx * side;
      pos[i3 + 1] = a.y + 0.25 + Math.random() * 0.25;
      pos[i3 + 2] = a.z - a.fz * rearDist + rz * side;
      vel[i3] = (Math.random() - 0.5) * 1.4 - a.fx * 1.6;
      vel[i3 + 1] = 0.8 + Math.random() * 1.1;
      vel[i3 + 2] = (Math.random() - 0.5) * 1.4 - a.fz * 1.6;
      life[idx] = 0.55 + Math.random() * 0.35;
    }

    for (let i = 0; i < this._sprayMax; i++) {
      const i3 = i * 3;
      if (life[i] > 0) {
        life[i] -= dt;
        pos[i3] += vel[i3] * dt;
        pos[i3 + 1] += vel[i3 + 1] * dt;
        pos[i3 + 2] += vel[i3 + 2] * dt;
      } else {
        pos[i3 + 1] = -999;
      }
    }
    this._sprayGeo.attributes.position.needsUpdate = true;
  }

  setState(timeOfDay, weather) {
    if (typeof timeOfDay === 'number') {
      this.timeOfDay = ((timeOfDay % 24) + 24) % 24;
    }
    if (WEATHER_STATES.includes(weather)) {
      this.weather = weather;
    }
    this._lastEnvHour = -1; // Force PMREM + CubeCamera refresh on next update
    this.resetReflectionProbe?.();
  }

  cycleTimePreset() {
    for (const p of TIME_PRESETS) {
      if (Math.abs(p.hour - this.timeOfDay) < 0.75) {
        const nextIdx = (TIME_PRESETS.indexOf(p) + 1) % TIME_PRESETS.length;
        this.timeOfDay = TIME_PRESETS[nextIdx].hour;
        this._lastEnvHour = -1;
        this.resetReflectionProbe?.();
        return TIME_PRESETS[nextIdx].label;
      }
    }
    // Snap cleanly to GOLDEN first if user was drifted in random night/afternoon hour
    this.timeOfDay = TIME_PRESETS[0].hour;
    this._lastEnvHour = -1;
    this.resetReflectionProbe?.();
    return TIME_PRESETS[0].label;
  }

  cycleWeather() {
    const idx = WEATHER_STATES.indexOf(this.weather);
    this.weather = WEATHER_STATES[(idx + 1) % WEATHER_STATES.length];
    this._lastEnvWeather = '';
    this.resetReflectionProbe?.();
    return this.weather;
  }

  getFormattedTime() {
    const h = Math.floor(this.timeOfDay);
    const m = Math.floor((this.timeOfDay - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  getWetGripMultiplier() {
    if (this.weather === 'RAIN') return 0.86;
    if (this.weather === 'OVERCAST') return 0.95;
    return 1.0;
  }

  getSunDirection() {
    return this._sunDir;
  }

  update(dt, playerPos, carMesh) {
    this.timeOfDay = (this.timeOfDay + dt * this.timeSpeed) % 24;
    this._cloudTime += dt;

    // Optional smooth dynamic weather cycling every ~105 seconds
    if (this.autoWeather && dt > 0) {
      this._weatherTimer += dt;
      if (this._weatherTimer > 105) {
        this._weatherTimer = 0;
        this.cycleWeather();
      }
    }
    if (this.rainOverlayEl) {
      this.rainOverlayEl.classList.toggle(
        'active',
        this.weather === 'RAIN' && this.qualityProfile !== 'LOW' && !document.body.classList.contains('photo-mode-active')
      );
    }

    // Sample sky keyframe curve
    let k0 = SKY_KEYS[0];
    let k1 = SKY_KEYS[1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (this.timeOfDay >= SKY_KEYS[i].h && this.timeOfDay <= SKY_KEYS[i + 1].h) {
        k0 = SKY_KEYS[i];
        k1 = SKY_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1.h - k0.h);
    const alpha = (this.timeOfDay - k0.h) / span;

    lerpColor(k0.top, k1.top, alpha, this._cTop);
    lerpColor(k0.mid, k1.mid, alpha, this._cMid);
    lerpColor(k0.bot, k1.bot, alpha, this._cBot);
    lerpColor(k0.fog, k1.fog, alpha, this._cFog);
    lerpColor(k0.sunFog, k1.sunFog, alpha, this._cSunFog);
    lerpColor(k0.sun, k1.sun, alpha, this._cSun);
    lerpColor(k0.cloudLit, k1.cloudLit, alpha, this._cCloudLit);
    lerpColor(k0.cloudDark, k1.cloudDark, alpha, this._cCloudDark);
    lerpColor(k0.hemiTop, k1.hemiTop, alpha, this._cHemiTop);
    lerpColor(k0.hemiBot, k1.hemiBot, alpha, this._cHemiBot);

    let sunInt = THREE.MathUtils.lerp(k0.sunInt, k1.sunInt, alpha);
    let hemiInt = THREE.MathUtils.lerp(k0.hemiInt, k1.hemiInt, alpha);
    let exposure = THREE.MathUtils.lerp(k0.exposure, k1.exposure, alpha);
    let cloudCover = THREE.MathUtils.lerp(k0.cover, k1.cover, alpha);

    // Blend weather tint & cloud thickness
    const targetWet = this.weather === 'RAIN' ? 1.0 : 0.0;
    this.wetness = THREE.MathUtils.lerp(this.wetness, targetWet, Math.min(1, dt * 1.2));

    if (this.weather === 'OVERCAST' || this.weather === 'RAIN') {
      const tint = this.weather === 'RAIN' ? RAIN_SKY : OVERCAST_SKY;
      const blend = this.weather === 'RAIN' ? 0.68 : 0.50;
      this._cTop.lerp(tint, blend);
      this._cMid.lerp(tint, blend);
      this._cBot.lerp(tint, blend * 0.85);
      this._cFog.lerp(tint, blend);
      this._cSunFog.lerp(tint, blend * 0.72);
      this._cCloudLit.lerp(tint, blend * 0.8);
      this._cCloudDark.lerp(tint, blend * 0.6);
      sunInt *= this.weather === 'RAIN' ? 0.42 : 0.62;
      cloudCover = this.weather === 'RAIN' ? 0.96 : 0.82;
    }

    // Night amount (0 = day/golden hour, 1 = full night)
    const nightFactor =
      this.timeOfDay < 5.2
        ? 1.0
        : this.timeOfDay < 6.8
          ? 1.0 - (this.timeOfDay - 5.2) / 1.6
          : this.timeOfDay > 20.5
            ? 1.0
            : this.timeOfDay > 18.7
              ? (this.timeOfDay - 18.7) / 1.8
              : 0.0;

    // Directional Sun/Moon arc (at 17.85h Golden Hour, sun sits gracefully low over NW bay-city horizon!)
    const isDay = this.timeOfDay >= 5.5 && this.timeOfDay <= 19.6;
    const sunProgress = THREE.MathUtils.clamp((this.timeOfDay - 5.5) / 14.1, 0, 1);
    const sunAzimuth = THREE.MathUtils.lerp(Math.PI * 0.25, -Math.PI * 0.82, sunProgress);
    const sunElev = isDay
      ? Math.max(0.11, Math.sin(sunProgress * Math.PI) * 0.92)
      : 0.56;

    this._sunDir.set(
      Math.cos(sunAzimuth) * Math.cos(sunElev),
      Math.sin(sunElev),
      Math.sin(sunAzimuth) * Math.cos(sunElev)
    ).normalize();

    // Update Sky Dome Shader + keep sky centered on player so horizon never clips
    if (this.skyMesh) {
      this.skyMesh.position.set(playerPos.x, 0, playerPos.z);
    }
    this.skyMat.uniforms.topColor.value.copy(this._cTop);
    this.skyMat.uniforms.midColor.value.copy(this._cMid);
    this.skyMat.uniforms.bottomColor.value.copy(this._cBot);
    this.skyMat.uniforms.sunGlowColor.value.copy(this._cSunFog);
    this.skyMat.uniforms.sunDir.value.copy(this._sunDir);
    this.skyMat.uniforms.cloudColorLit.value.copy(this._cCloudLit);
    this.skyMat.uniforms.cloudColorDark.value.copy(this._cCloudDark);
    this.skyMat.uniforms.cloudCover.value = cloudCover;
    this.skyMat.uniforms.cloudTime.value = this._cloudTime;
    this.skyMat.uniforms.nightAmount.value = nightFactor;
    if (this.skyMat.uniforms.sunsetPink) {
      const duskAmt =
        Math.max(
          Math.max(0, 1.0 - Math.abs(this.timeOfDay - 18.0) / 1.4),
          Math.max(0, 1.0 - Math.abs(this.timeOfDay - 6.0) / 1.1)
        ) * (this.weather === 'CLEAR' ? 1.0 : 0.3);
      this.skyMat.uniforms.sunsetPink.value = duskAmt;
    }

    // Update shared Height & Valley Mist Aerial Perspective Fog uniforms (tuned for crisp 4.8km vistas!)
    this.scene.fog.color.copy(this._cFog);
    const clearDensity = THREE.MathUtils.lerp(0.00044, 0.00062, 1.0 - Math.abs(this._sunDir.y - 0.22));
    const baseDensity = this.weather === 'RAIN' ? 0.00145 : this.weather === 'OVERCAST' ? 0.00095 : clearDensity;
    const dawnGold = Math.max(
      Math.max(0, 1.0 - Math.abs(this.timeOfDay - 6.2) / 1.8),
      Math.max(0, 1.0 - Math.abs(this.timeOfDay - 17.85) / 1.6)
    );
    ATMOSPHERE_UNIFORMS.uAtmoFogColor.value.copy(this._cFog);
    ATMOSPHERE_UNIFORMS.uAtmoSunFogColor.value.copy(this._cSunFog);
    ATMOSPHERE_UNIFORMS.uAtmoSunDir.value.copy(this._sunDir);
    ATMOSPHERE_UNIFORMS.uAtmoDensity.value = baseDensity;
    ATMOSPHERE_UNIFORMS.uAtmoMistDensity.value =
      this.weather === 'RAIN' ? 0.0014 : this.weather === 'OVERCAST' ? 0.00095 : 0.00038 + dawnGold * 0.00045;
    ATMOSPHERE_UNIFORMS.uAtmoMistHeight.value = this.weather === 'RAIN' ? 38.0 : 22.0 + dawnGold * 10.0;
    ATMOSPHERE_UNIFORMS.uAtmoSunScatter.value =
      this.weather === 'CLEAR' ? THREE.MathUtils.lerp(0.92, 0.25, nightFactor) : 0.20;
    ATMOSPHERE_UNIFORMS.uAtmoTime.value = this._cloudTime;

    // Texel-snapped Directional Sun/Moon shadow camera (Vale-style: eliminates shadow swimming!)
    const sc = this.sunLight.shadow.camera;
    const mapSize = this.sunLight.shadow.mapSize.x || 2048;
    const texelUnit = (sc.right - sc.left) / mapSize;
    _sunRight.crossVectors(_worldUp, this._sunDir).normalize();
    _sunUp.crossVectors(this._sunDir, _sunRight).normalize();
    _snapCenter.set(playerPos.x, Math.round(playerPos.y * 4) * 0.25, playerPos.z);
    const sx = _snapCenter.dot(_sunRight);
    const sy = _snapCenter.dot(_sunUp);
    _snapCenter.addScaledVector(_sunRight, Math.round(sx / texelUnit) * texelUnit - sx);
    _snapCenter.addScaledVector(_sunUp, Math.round(sy / texelUnit) * texelUnit - sy);
    this.sunLight.target.position.copy(_snapCenter);
    this.sunLight.position.set(
      _snapCenter.x + this._sunDir.x * 115,
      _snapCenter.y + this._sunDir.y * 115,
      _snapCenter.z + this._sunDir.z * 115
    );
    this.sunLight.color.copy(this._cSun);
    this.sunLight.intensity = sunInt;

    this.hemiLight.color.copy(this._cHemiTop);
    this.hemiLight.groundColor.copy(this._cHemiBot);
    this.hemiLight.intensity = hemiInt;

    this.rimLight.intensity = isDay ? 0.68 : 0.45;
    this.rimLight.position.set(
      playerPos.x - this._sunDir.x * 60,
      playerPos.y + 32,
      playerPos.z - this._sunDir.z * 60
    );

    if (this.renderer) {
      this.renderer.toneMappingExposure = exposure;
    }

    // Periodically refresh PMREM environment map so car clearcoat & glass always reflect live sky!
    this._envTimer += dt;
    const hourDelta = Math.abs(this.timeOfDay - this._lastEnvHour);
    const needEnvUpdate =
      this._lastEnvHour < 0 ||
      this._lastEnvWeather !== this.weather ||
      (hourDelta > 0.14 && this._envTimer > 2.5);
    if (needEnvUpdate && this.rebuildEnvironmentMap) {
      this._envTimer = 0;
      this._lastEnvHour = this.timeOfDay;
      this._lastEnvWeather = this.weather;
      this.rebuildEnvironmentMap();
    }

    // Starfield visibility at night (hidden during overcast/rain)
    const weatherClear = this.weather === 'CLEAR' ? 1.0 : 0.12;
    this.starMat.opacity = nightFactor * weatherClear * 0.85;
    this.stars.position.set(playerPos.x, 0, playerPos.z);

    // Night, dusk & headlight state
    this.isNight = this.timeOfDay < 6.4 || this.timeOfDay > 18.6;
    const duskLights = this.timeOfDay > 17.5 || this.timeOfDay < 6.8 || this.weather === 'RAIN';

    if (this.streetLightHeadMat) {
      this.streetLightHeadMat.emissiveIntensity = this.isNight ? 2.4 : duskLights ? 1.55 : 0.35;
    }

    // Pure reflective mirror-glass skyscrapers in daylight; tasteful warm glow at dusk/night!
    const winEmissive = this.isNight ? 0.92 : duskLights ? 0.42 : 0.0;
    for (const bMat of this.buildingMaterials) {
      bMat.emissiveIntensity = winEmissive;
    }

    if (carMesh?.setHeadlights) {
      carMesh.setHeadlights(duskLights);
    }

    // Reflective cat's-eye road studs catch headlights vividly at dusk/night/rain
    if (this.catEyeMat) {
      this.catEyeMat.emissiveIntensity = this.isNight ? 3.2 : duskLights ? 1.85 : 0.22;
    }

    // Natural dry asphalt roughness (no plastic glitter!) turning glossy during rain
    for (const rMat of this.roadMaterials) {
      rMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, this.wetness);
      rMat.metalness = THREE.MathUtils.lerp(0.02, 0.26, this.wetness);
    }

    // Darker glossy wet sheen on stone sidewalks & granite curbs during rain
    for (let i = 0; i < this.sidewalkMaterials.length; i++) {
      const sm = this.sidewalkMaterials[i];
      sm.roughness = THREE.MathUtils.lerp(i === 0 ? 0.94 : 0.88, 0.34, this.wetness);
      const tone = THREE.MathUtils.lerp(1.0, 0.68, this.wetness);
      if (i === 0) sm.color.setRGB(0.847 * tone, 0.824 * tone, 0.784 * tone);
      else sm.color.setRGB(0.612 * tone, 0.627 * tone, 0.643 * tone);
    }

    // Update live road puddle, raindrop ripples & dipped-beam headlamp wash uniforms
    ROAD_FX_UNIFORMS.uRoadWetness.value = this.wetness;
    ROAD_FX_UNIFORMS.uRoadTime.value = this._cloudTime;
    ROAD_FX_UNIFORMS.uHeadlightOn.value = duskLights ? (this.isNight ? 1.0 : 0.62) : 0.0;
    ROAD_FX_UNIFORMS.uCarWorldPos.value.copy(playerPos);
    if (carMesh?.root) {
      _snapCenter.set(0, 0, -1).applyQuaternion(carMesh.root.quaternion);
      const fl = Math.hypot(_snapCenter.x, _snapCenter.z) || 1;
      ROAD_FX_UNIFORMS.uCarForwardXZ.value.set(_snapCenter.x / fl, _snapCenter.z / fl);
    }

    // Update rain particles around player
    this.rainPoints.visible = this.weather === 'RAIN';
    if (this.rainPoints.visible) {
      this.rainPoints.position.set(playerPos.x, playerPos.y, playerPos.z);
      const posArr = this.rainGeo.attributes.position.array;
      for (let i = 1; i < posArr.length; i += 3) {
        posArr[i] -= 26 * dt;
        if (posArr[i] < -2) posArr[i] = 20;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }
  }
}
