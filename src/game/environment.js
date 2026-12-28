import * as THREE from 'three';

export const WEATHER_STATES = ['CLEAR', 'OVERCAST', 'RAIN'];
const TIME_PRESETS = [
  { hour: 6.25, label: 'DAWN' },
  { hour: 13.0, label: 'NOON' },
  { hour: 18.25, label: 'SUNSET' },
  { hour: 22.5, label: 'NIGHT' },
];

function lerpColor(c0, c1, t, out) {
  return out.copy(c0).lerp(c1, t);
}

const SKY_KEYS = [
  { h: 0, top: new THREE.Color(0x050811), mid: new THREE.Color(0x0e1729), bot: new THREE.Color(0x182236), fog: new THREE.Color(0x0d1524), sun: new THREE.Color(0x9bb8ff), sunInt: 0.48, hemiInt: 0.42 },
  { h: 5.5, top: new THREE.Color(0x162447), mid: new THREE.Color(0x6b4c7a), bot: new THREE.Color(0xf4976c), fog: new THREE.Color(0xb88c7d), sun: new THREE.Color(0xffb47a), sunInt: 1.35, hemiInt: 0.72 },
  { h: 8.5, top: new THREE.Color(0x285b96), mid: new THREE.Color(0x88b6de), bot: new THREE.Color(0xe6dcc8), fog: new THREE.Color(0xc9dae9), sun: new THREE.Color(0xfff4de), sunInt: 2.45, hemiInt: 1.05 },
  { h: 13.5, top: new THREE.Color(0x1d5ca8), mid: new THREE.Color(0x78b2e8), bot: new THREE.Color(0xdbeaf7), fog: new THREE.Color(0xcde0f2), sun: new THREE.Color(0xffffff), sunInt: 2.75, hemiInt: 1.15 },
  { h: 17.5, top: new THREE.Color(0x25497d), mid: new THREE.Color(0x9e7fa3), bot: new THREE.Color(0xf6aa68), fog: new THREE.Color(0xd1b39d), sun: new THREE.Color(0xffcf94), sunInt: 2.20, hemiInt: 0.95 },
  { h: 19.5, top: new THREE.Color(0x0f1830), mid: new THREE.Color(0x413254), bot: new THREE.Color(0xbd6142), fog: new THREE.Color(0x3a2f46), sun: new THREE.Color(0xff8c5a), sunInt: 0.75, hemiInt: 0.52 },
  { h: 21.0, top: new THREE.Color(0x050811), mid: new THREE.Color(0x0e1729), bot: new THREE.Color(0x182236), fog: new THREE.Color(0x0d1524), sun: new THREE.Color(0x9bb8ff), sunInt: 0.48, hemiInt: 0.42 },
  { h: 24.0, top: new THREE.Color(0x050811), mid: new THREE.Color(0x0e1729), bot: new THREE.Color(0x182236), fog: new THREE.Color(0x0d1524), sun: new THREE.Color(0x9bb8ff), sunInt: 0.48, hemiInt: 0.42 },
];

const OVERCAST_SKY = new THREE.Color(0x6b7785);
const RAIN_SKY = new THREE.Color(0x3e4b59);

/**
 * Controls the 24-hour Day/Night cycle, starfield, dynamic sun/moon lighting,
 * weather states (CLEAR / OVERCAST / RAIN), GPU-friendly rain particles,
 * wet road sheen, streetlight glow, and player headlight activation.
 */
export class EnvironmentController {
  constructor(sceneContext, worldObjects, isMobile = false) {
    this.scene = sceneContext.scene;
    this.skyMat = sceneContext.skyMat;
    this.sunLight = sceneContext.sunLight;
    this.hemiLight = sceneContext.hemiLight;
    this.rimLight = sceneContext.rimLight;
    this.renderer = sceneContext.renderer;

    this.roadMaterials = worldObjects.roadMaterials || [];
    this.streetLightHeadMat = worldObjects.streetLightHeadMat || null;
    this.buildingMaterials = worldObjects.buildingMaterials || [];

    this.timeOfDay = 16.5; // 0..24 hours
    this.timeSpeed = 1 / 45; // 1 game-hour per 45 real seconds
    this.weather = 'CLEAR';
    this.wetness = 0;
    this.isNight = false;

    this._createStars();
    this._createRain(isMobile);

    this._cTop = new THREE.Color();
    this._cMid = new THREE.Color();
    this._cBot = new THREE.Color();
    this._cFog = new THREE.Color();
    this._cSun = new THREE.Color();
  }

  _createStars() {
    const count = 320;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85); // upper hemisphere
      const r = 680;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 2.2,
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
      opacity: 0.58,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, this.rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  setState(timeOfDay, weather) {
    if (typeof timeOfDay === 'number') {
      this.timeOfDay = ((timeOfDay % 24) + 24) % 24;
    }
    if (WEATHER_STATES.includes(weather)) {
      this.weather = weather;
    }
  }

  cycleTimePreset() {
    for (const p of TIME_PRESETS) {
      if (p.hour > this.timeOfDay + 0.4) {
        this.timeOfDay = p.hour;
        return p.label;
      }
    }
    this.timeOfDay = TIME_PRESETS[0].hour;
    return TIME_PRESETS[0].label;
  }

  cycleWeather() {
    const idx = WEATHER_STATES.indexOf(this.weather);
    this.weather = WEATHER_STATES[(idx + 1) % WEATHER_STATES.length];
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

  update(dt, playerPos, carMesh) {
    this.timeOfDay = (this.timeOfDay + dt * this.timeSpeed) % 24;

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
    lerpColor(k0.sun, k1.sun, alpha, this._cSun);

    let sunInt = THREE.MathUtils.lerp(k0.sunInt, k1.sunInt, alpha);
    let hemiInt = THREE.MathUtils.lerp(k0.hemiInt, k1.hemiInt, alpha);

    // Blend weather tint
    const targetWet = this.weather === 'RAIN' ? 1.0 : 0.0;
    this.wetness = THREE.MathUtils.lerp(this.wetness, targetWet, Math.min(1, dt * 1.2));

    if (this.weather === 'OVERCAST' || this.weather === 'RAIN') {
      const tint = this.weather === 'RAIN' ? RAIN_SKY : OVERCAST_SKY;
      const blend = this.weather === 'RAIN' ? 0.65 : 0.48;
      this._cTop.lerp(tint, blend);
      this._cMid.lerp(tint, blend);
      this._cBot.lerp(tint, blend * 0.85);
      this._cFog.lerp(tint, blend);
      sunInt *= this.weather === 'RAIN' ? 0.45 : 0.65;
    }

    // Update sky shader & fog
    this.skyMat.uniforms.topColor.value.copy(this._cTop);
    this.skyMat.uniforms.midColor.value.copy(this._cMid);
    this.skyMat.uniforms.bottomColor.value.copy(this._cBot);
    this.scene.fog.color.copy(this._cFog);
    this.scene.fog.density = this.weather === 'RAIN' ? 0.0044 : this.weather === 'OVERCAST' ? 0.0032 : 0.0022;

    // Directional Sun/Moon arc
    const sunAngle = ((this.timeOfDay - 6) / 12) * Math.PI;
    const isDay = this.timeOfDay >= 5.5 && this.timeOfDay <= 19.5;
    const arcY = isDay ? Math.max(12, Math.sin(sunAngle) * 75) : 52;
    const arcX = isDay ? Math.cos(sunAngle) * 65 : -45;

    this.sunLight.position.set(playerPos.x + arcX, playerPos.y + arcY, playerPos.z + 34);
    this.sunLight.target.position.copy(playerPos);
    this.sunLight.color.copy(this._cSun);
    this.sunLight.intensity = sunInt;
    this.hemiLight.intensity = hemiInt;
    this.rimLight.intensity = isDay ? 0.65 : 0.38;

    // Starfield visibility at night (hidden during overcast/rain)
    const nightFactor =
      this.timeOfDay < 5.5
        ? 1.0
        : this.timeOfDay < 7.0
          ? 1.0 - (this.timeOfDay - 5.5) / 1.5
          : this.timeOfDay > 20.5
            ? 1.0
            : this.timeOfDay > 19.0
              ? (this.timeOfDay - 19.0) / 1.5
              : 0.0;
    const weatherClear = this.weather === 'CLEAR' ? 1.0 : 0.15;
    this.starMat.opacity = nightFactor * weatherClear * 0.85;
    this.stars.position.set(playerPos.x, 0, playerPos.z);

    // Night & headlight state
    this.isNight = this.timeOfDay < 6.4 || this.timeOfDay > 18.6;
    const lightsOn = this.isNight || this.weather === 'RAIN';

    if (this.streetLightHeadMat) {
      this.streetLightHeadMat.emissiveIntensity = this.isNight ? 2.6 : 0.55;
    }

    const winEmissive = this.isNight ? 1.15 : this.timeOfDay > 17.5 || this.timeOfDay < 6.5 ? 0.65 : 0.16;
    for (const bMat of this.buildingMaterials) {
      bMat.emissiveIntensity = winEmissive;
    }

    if (carMesh?.setHeadlights) {
      carMesh.setHeadlights(lightsOn);
    }

    // Wet road sheen during rain
    for (const rMat of this.roadMaterials) {
      rMat.roughness = THREE.MathUtils.lerp(0.86, 0.26, this.wetness);
      rMat.metalness = THREE.MathUtils.lerp(0.04, 0.28, this.wetness);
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
