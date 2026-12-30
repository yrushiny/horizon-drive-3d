import * as THREE from 'three';
import { createPhysicsWorld } from './physics.js';
import { createGameScene } from './scene.js';
import { buildOpenWorld } from './openWorld.js';
import { WaterSystem } from './waterSystem.js';
import { GraphicsPipeline } from './graphicsPipeline.js';
import { PROFILE_ORDER, detectDefaultQuality } from './graphicsSettings.js';
import { applyAtmosphericFogToScene } from './atmosphere.js';
import { WorldOptimizer } from './worldOptimizer.js';
import { createSportsCarMesh } from './carMesh.js';
import { VehicleController } from './vehicle.js';
import {
  DEFAULT_CUSTOMIZATION,
  VEHICLE_SPECS,
  buildEffectiveSpec,
} from './vehicleSpecs.js';
import { ChaseCamera } from './camera.js';
import { InputManager } from './input.js';
import { TrafficManager } from './trafficManager.js';
import { LocationManager } from './locations.js';
import { RaceTrackSystem } from './raceTrack.js';
import { EnvironmentController } from './environment.js';
import { TireEffectsSystem } from './tireEffects.js';
import { VehicleRadioController } from './vehicleRadioController.js';
import { ProceduralAudioEngine } from './audioEngine.js';
import { PhotoModeController } from './photoMode.js';
import { LivingWorldSystem } from './livingWorld.js';
import { GPSSystem } from './gpsSystem.js';
import { GamepadInput } from './gamepadInput.js';
import { loadSaveState, writeSaveState } from './saveSystem.js';
import { HUD } from '../ui/hud.js';
import { Minimap } from '../ui/minimap.js';
import { LocationModal } from '../ui/locationModal.js';
import { RadioWidget } from '../ui/radioWidget.js';
import { TouchControls } from '../ui/touchControls.js';
import { getZoneAt, searchRoadSurface } from './worldData.js';
import { getTerrainHeight } from './terrain.js';

const FIXED_DT = 1 / 60;
const _sunDir = new THREE.Vector3();

/**
 * Coordinates the Three.js renderer, GraphicsPipeline (selective bloom & quality profiles),
 * Chunked LOD terrain, WaterSystem (planar reflections & animated normals),
 * Multi-species FoliageSystem, Rapier.js physics, Traffic AI, Radio, and UI.
 */
export class GameEngine {
  constructor(canvas, onProgress) {
    this.canvas = canvas;
    this.onProgress = onProgress || (() => {});
    this.running = false;
    this.rafId = null;
    this.accumulator = 0;
    this.lastTime = 0;

    this.playerState = loadSaveState();
    this._distanceBuffer = 0;
    this._saveTimer = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._currentFps = 60;
    this._perfEl = document.getElementById('hud-perf');
    this._perfVisible = true;
    this._shopCooldowns = new Map();
    if (!Array.isArray(this.playerState.claimedScenics)) {
      this.playerState.claimedScenics = [];
    }
    this._onPerfKey = (e) => {
      if (e.code === 'KeyP' && !e.repeat && !this.locationModal?.isOpen) {
        this._perfVisible = !this._perfVisible;
        this._perfEl?.classList.toggle('hidden', !this._perfVisible);
      }
    };
    this._onPerfClick = () => {
      this._perfVisible = false;
      this._perfEl?.classList.add('hidden');
    };
    window.addEventListener('keydown', this._onPerfKey);
    this._perfEl?.addEventListener('click', this._onPerfClick);

    this._onResize = () => this.resize();
    this._onEscKey = (e) => {
      if (e.code === 'Escape') {
        if (this.locationModal?.isOpen) this.locationModal.close();
        else if (this.minimap?.expanded) this.minimap.toggle();
        else if (this.hud?.menuOpen) this.hud.setMenuOpen(false);
      }
    };
  }

  _getCurrentMods() {
    const id = this.playerState.currentVehicleId;
    if (!this.playerState.vehicleMods[id]) {
      const baseColor = VEHICLE_SPECS[id]?.defaultColor || '#d9301c';
      this.playerState.vehicleMods[id] = { ...DEFAULT_CUSTOMIZATION, paintColor: baseColor };
    }
    return this.playerState.vehicleMods[id];
  }

  _saveCurrentVehicleStatus() {
    if (!this.vehicle) return;
    const id = this.playerState.currentVehicleId;
    this.playerState.vehicleStatus[id] = {
      condition: this.vehicle.condition,
      fuel: this.vehicle.fuel,
    };
  }

  _persistSave() {
    this._saveCurrentVehicleStatus();
    if (this.environment) {
      this.playerState.timeOfDay = this.environment.timeOfDay;
      this.playerState.weather = this.environment.weather;
    }
    if (this.radio) {
      this.playerState.radioVolume = this.radio.volume;
      this.playerState.radioMuted = this.radio.muted;
      this.playerState.radioTrackIndex = this.radio.currentIndex;
    }
    writeSaveState(this.playerState);
  }

  _applyCurrentVehicleConfig() {
    const id = this.playerState.currentVehicleId;
    const mods = this._getCurrentMods();
    this.carMesh.applyCustomization(id, mods);
    const effectiveSpec = buildEffectiveSpec(id, mods);
    this.vehicle.applySpec(effectiveSpec);
    this.audioEngine?.setVehicle(id);

    const status = this.playerState.vehicleStatus[id] || { condition: 100, fuel: 1.0 };
    this.vehicle.condition = status.condition;
    this.vehicle.fuel = status.fuel;
  }

  _applyGraphicsProfile(profileId) {
    const cfg = this.graphicsPipeline.applyProfile(profileId);
    this.playerState.graphicsQuality = cfg.id;
    this.waterSystem?.setQuality(cfg.id, cfg.planarReflections);
    this.worldObjects?.foliageSystem?.setQuality(cfg.id);
    this.environment?.setQuality(cfg.id);
    this.livingWorld?.setQuality(cfg.id);
    this.hud?.setGraphicsQuality(cfg.label);
  }

  _teleportVehicle(x, z, yawRad = 0, explicitY = null) {
    let gy = explicitY;
    if (gy === null) {
      const s = searchRoadSurface(x, z);
      const roadTop = s.road && s.dist <= s.halfW + 3 ? s.roadY + 0.14 : -Infinity;
      gy = Math.max(getTerrainHeight(x, z), roadTop) + 0.72;
    }
    this.vehicle.body.setTranslation({ x, y: gy, z }, true);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawRad, 0, 'YXZ'));
    this.vehicle.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.vehicle.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.vehicle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.vehicle.gearIndex = 0;
    this.vehicle.gear = 'N';
    this.vehicle.rpm = this.vehicle.spec.idleRpm;
    this.vehicle.rpmNormalized = 0.12;
    this.vehicle.steerAngle = 0;
    this.vehicle.wheelSpin = 0;
    this.vehicle.forwardSpeed = 0;
    this.vehicle.lateralSpeed = 0;
    this.vehicle.prevForwardSpeed = 0;
    this.vehicle.prevLateralSpeed = 0;
    this.vehicle.prevWorldVel?.set(0, 0, 0);
    this.vehicle.longAccel = 0;
    this.vehicle.latAccel = 0;
    this.vehicle.shiftTimer = 0;
    this.vehicle.isShifting = false;
    for (const ws of this.vehicle.wheelStates) {
      ws.compression = 0;
      ws.prevCompression = 0;
      ws.normalLoad = 0;
      ws.smoothedLoad = 0;
      ws.slipAngle = 0;
      ws.spinVel = 0;
      ws.skidIntensity = 0;
      ws.locked = false;
    }
    this.vehicle.prevPos.set(x, gy, z);
    this.vehicle.currPos.set(x, gy, z);
    this.vehicle.prevQuat.copy(q);
    this.vehicle.currQuat.copy(q);
    this.vehicle.position.set(x, gy, z);
    this.vehicle.quaternion.copy(q);
    this.vehicle.syncVisual(1, FIXED_DT);
    this.chaseCamera.snapTo(this.vehicle);
  }

  _handleInteract() {
    if (this.locationModal.isOpen) return;
    const loc = this.locationManager.activeLocation;
    if (!loc) return;

    if (loc.type === 'fuel') {
      this.vehicle.fuel = 1.0;
      this.vehicle.condition = Math.min(100, Math.max(this.vehicle.condition, 85));
      this._persistSave();
      this.hud.showToast(`${loc.name}: Refueled to 100%!`);
      return;
    }

    if (loc.type === 'shop') {
      const now = performance.now();
      const readyAt = this._shopCooldowns.get(loc.id) || 0;
      if (now < readyAt) {
        const secs = Math.ceil((readyAt - now) / 1000);
        this.hud.showToast(`${loc.name}: Restocking (${secs}s)`);
        return;
      }
      this._shopCooldowns.set(loc.id, now + 60000);
      this.playerState.credits += 500;
      this.vehicle.condition = Math.min(100, this.vehicle.condition + 15);
      this._persistSave();
      this.hud.showToast(`${loc.name}: +500 CR & Refresh!`);
      return;
    }

    if (loc.type === 'scenic') {
      if (this.playerState.claimedScenics.includes(loc.id)) {
        this.hud.showToast(`${loc.name}: Already discovered!`);
        return;
      }
      this.playerState.claimedScenics.push(loc.id);
      this.playerState.credits += 1000;
      this._persistSave();
      this.hud.showToast(`${loc.name}: +1,000 CR Scenic Bonus!`);
      return;
    }

    if (loc.type === 'dealership' || loc.type === 'workshop' || loc.type === 'exchange') {
      this.vehicle.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.vehicle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.chaseCamera.setWorkshopPreview(true);
      this.locationModal.open(loc.type);
    }
  }

  async init() {
    this.onProgress(20, 'Loading Rapier.js physics engine…');
    const { RAPIER, world } = await createPhysicsWorld();
    world.timestep = FIXED_DT;
    this.RAPIER = RAPIER;
    this.world = world;

    this.onProgress(40, 'Initializing 3D renderer, shaders & bloom…');
    const sceneContext = createGameScene(this.canvas);
    this.sceneContext = sceneContext;
    this.renderer = sceneContext.renderer;
    this.scene = sceneContext.scene;
    this.camera = sceneContext.camera;
    this.sunLight = sceneContext.sunLight;

    this.onProgress(58, 'Generating peninsula terrain, mountains, city & forests…');
    this.worldObjects = buildOpenWorld(
      this.scene,
      RAPIER,
      world,
      sceneContext.maxAnisotropy
    );
    this.waterSystem = new WaterSystem(this.scene, sceneContext.isMobile);

    this.onProgress(76, 'Initializing atmosphere, traffic AI & locations…');
    this.environment = new EnvironmentController(
      sceneContext,
      this.worldObjects,
      sceneContext.isMobile
    );
    this.environment.setState(this.playerState.timeOfDay, this.playerState.weather);

    this.trafficManager = new TrafficManager(
      this.scene,
      RAPIER,
      world,
      this.worldObjects.trafficLights,
      sceneContext.isMobile
    );
    this.locationManager = new LocationManager(this.scene);
    this.raceTrack = new RaceTrackSystem(
      this.scene,
      RAPIER,
      world,
      sceneContext.maxAnisotropy
    );
    this.tireEffects = new TireEffectsSystem(this.scene, sceneContext.isMobile);
    this.audioEngine = new ProceduralAudioEngine();
    this.audioEngine.setVehicle(this.playerState.currentVehicleId);
    this.photoMode = new PhotoModeController(
      this.camera,
      this.renderer,
      this.environment,
      () => this.graphicsPipeline.render(),
      () => this.chaseCamera.snapTo(this.vehicle)
    );
    this._prevGearForFlash = 'N';
    this.livingWorld = new LivingWorldSystem(this.scene, sceneContext.isMobile);
    this.gpsSystem = new GPSSystem(this.scene, (msg) => this.hud?.showToast(msg));
    this.gamepadInput = new GamepadInput();
    this.environment.autoWeather = Boolean(this.playerState.autoWeather);
    this.worldObjects.foliageSystem?.setSeason(this.playerState.season || 'SPRING');

    this.onProgress(88, 'Loading 3D vehicle model & audio radio…');
    const mods = this._getCurrentMods();
    this.carMesh = createSportsCarMesh(this.playerState.currentVehicleId, mods);
    this.scene.add(this.carMesh.root);
    await this.carMesh.ready;

    this.vehicle = new VehicleController(
      RAPIER,
      world,
      this.carMesh,
      buildEffectiveSpec(this.playerState.currentVehicleId, mods)
    );
    const savedStatus = this.playerState.vehicleStatus[this.playerState.currentVehicleId];
    if (savedStatus) {
      this.vehicle.condition = savedStatus.condition;
      this.vehicle.fuel = savedStatus.fuel;
    }
    this.vehicle.drivingModeController.setMode(this.playerState.drivingMode || 'NORMAL');

    this.chaseCamera = new ChaseCamera(this.camera, RAPIER, world);
    this.input = new InputManager();
    this.touchControls = new TouchControls(this.input);
    this.hud = new HUD();
    this.minimap = new Minimap();
    this.radio = new VehicleRadioController(this.playerState, () => {
      this.radioWidget?.render();
    });
    this.radioWidget = new RadioWidget(this.radio);
    this.radio.loadLibrary();

    const defaultQuality =
      this.playerState.graphicsQuality || detectDefaultQuality(sceneContext.isMobile);
    this.graphicsPipeline = new GraphicsPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.sunLight,
      defaultQuality,
      sceneContext.isMobile
    );
    this._applyGraphicsProfile(defaultQuality);

    // Upgrade all fogged world/vehicle/traffic materials to height-based directional Mie aerial fog
    applyAtmosphericFogToScene(this.scene);

    // Initialize Open-World Rendering Optimizer (Frustum, Occlusion, LOD, Distance & Chunk Streaming)
    this.worldOptimizer = new WorldOptimizer(this.camera);
    this.worldOptimizer.registerTerrainChunks(this.worldObjects.chunkedTerrain?.chunks || []);
    this.worldOptimizer.registerFoliageChunks(this.worldObjects.foliageSystem?.chunks || []);
    for (const b of this.worldObjects.buildingRegistry || []) {
      this.worldOptimizer.registerBuilding(b);
    }

    this.locationModal = new LocationModal({
      getState: () => ({
        credits: this.playerState.credits,
        ownedVehicles: this.playerState.ownedVehicles,
        currentVehicleId: this.playerState.currentVehicleId,
        mods: this._getCurrentMods(),
        condition: this.vehicle.condition,
      }),
      onBuyOrSelectVehicle: (vehicleId) => {
        const spec = VEHICLE_SPECS[vehicleId];
        if (!spec) return;
        this._saveCurrentVehicleStatus();

        const owned = this.playerState.ownedVehicles.includes(vehicleId);
        if (!owned) {
          if (this.playerState.credits < spec.price) return;
          this.playerState.credits -= spec.price;
          this.playerState.ownedVehicles.push(vehicleId);
          this.playerState.vehicleStatus[vehicleId] = { condition: 100, fuel: 1.0 };
          this.hud.showToast(`Purchased & saved ${spec.name}!`);
        } else {
          this.hud.showToast(`Switched to ${spec.name}`);
        }
        this.playerState.currentVehicleId = vehicleId;
        this._applyCurrentVehicleConfig();
        this._persistSave();
      },
      onApplyMod: (key, val, cost) => {
        if (this.playerState.credits < cost) return;
        const modsObj = this._getCurrentMods();
        if (modsObj[key] === val) return;
        this.playerState.credits -= cost;
        modsObj[key] = val;
        this._applyCurrentVehicleConfig();
        this._persistSave();
        this.hud.showToast('Workshop upgrade saved!');
      },
      onRepair: (cost) => {
        if (this.playerState.credits < cost) return;
        this.playerState.credits -= cost;
        this.vehicle.condition = 100;
        this._persistSave();
        this.hud.showToast('Vehicle repaired & saved!');
      },
      onClose: () => {
        this.chaseCamera.setWorkshopPreview(false);
        this._persistSave();
      },
    });

    this.input.onCameraSwitch(() => {
      if (this.locationModal.isOpen) return;
      const mode = this.chaseCamera.cycleMode();
      this.hud.setCameraMode(mode);
    });

    this.input.onMapToggle(() => {
      if (this.locationModal.isOpen) return;
      this.minimap.toggle();
    });

    this.input.onInteract(() => this._handleInteract());
    this.hud.onInteractClick(() => this._handleInteract());

    this.hud.onGfxClick(() => {
      const idx = PROFILE_ORDER.indexOf(this.graphicsPipeline.profileId);
      const next = PROFILE_ORDER[(idx + 1) % PROFILE_ORDER.length];
      this._applyGraphicsProfile(next);
      this.hud.showToast(`Graphics: ${next}`);
      this._persistSave();
    });

    this.hud.onDealerClick(() => {
      this.hud.setMenuOpen(false);
      if (this.minimap?.expanded) this.minimap.toggle();
      if (this.locationModal.isOpen) {
        this.locationModal.close();
        return;
      }
      // Spawn cleanly forward of the showroom display plinth at (75, 534)
      this._teleportVehicle(75, 551, 0);
      this.chaseCamera.setWorkshopPreview(true);
      this.locationModal.open('dealership');
      this.hud.showToast('Horizon Motors Showroom');
    });

    this.hud.onTrackClick(() => {
      this.hud.setMenuOpen(false);
      if (this.minimap?.expanded) this.minimap.toggle();
      if (this.locationModal.isOpen) this.locationModal.close();
      const s = this.raceTrack.startPos;
      this._teleportVehicle(s.x, s.z, s.yaw, s.y);
      this.raceTrack.resetTimer();
      this.hud.showToast('Horizon Circuit · Drive forward to start lap!');
    });

    const cycleTime = () => {
      const label = this.environment.cycleTimePreset();
      this.hud.showToast(`Time: ${label} (${this.environment.getFormattedTime()})`);
      this._persistSave();
    };
    const cycleWeather = () => {
      const w = this.environment.cycleWeather();
      this.hud.showToast(`Weather: ${w}`);
      this._persistSave();
    };
    this.input.onTimeToggle(cycleTime);
    this.input.onWeatherToggle(cycleWeather);
    this.hud.onTimeClick(cycleTime);
    this.hud.onWeatherClick(cycleWeather);
    this.hud.onCameraClick(() => {
      if (this.locationModal.isOpen) return;
      const mode = this.chaseCamera.cycleMode();
      this.hud.setCameraMode(mode);
    });
    this.hud.onResetClick(() => {
      if (this.locationModal.isOpen) return;
      this.input.virtual.reset = true;
      this.hud.setMenuOpen(false);
    });
    this.hud.onAudioClick(() => {
      this.audioEngine.unlock();
      const muted = this.audioEngine.toggleMute();
      this.hud.setAudioState(muted);
      this.hud.showToast(muted ? 'Engine Audio Muted' : 'Engine Audio On');
    });
    const togglePhoto = () => {
      if (this.locationModal.isOpen) return;
      this.hud.setMenuOpen(false);
      this.photoMode.toggle(this.vehicle.position, this.vehicle.quaternion);
    };
    this.hud.onPhotoClick(togglePhoto);
    this._onPhotoKey = (e) => {
      if (e.code === 'KeyO' && !e.repeat && !this.locationModal.isOpen) {
        togglePhoto();
      } else if (e.code === 'Escape' && this.photoMode.active) {
        this.photoMode.exit();
      } else if (e.code === 'KeyL' && !e.repeat && !this.locationModal.isOpen && !this.photoMode.active) {
        this._toggleReplay();
      }
    };
    window.addEventListener('keydown', this._onPhotoKey);

    // Phase 7 — Seasons & Dynamic Weather Cycle
    const SEASONS = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];
    this.hud.setSeasonLabel(this.playerState.season || 'SPRING');
    this.hud.setAutoWeatherLabel(Boolean(this.playerState.autoWeather));
    this.hud.onSeasonClick(() => {
      const idx = SEASONS.indexOf(this.playerState.season || 'SPRING');
      const next = SEASONS[(idx + 1) % SEASONS.length];
      this.playerState.season = next;
      this.worldObjects.foliageSystem?.setSeason(next);
      this.hud.setSeasonLabel(next);
      this.hud.showToast(`Season: ${next}`);
      this._persistSave();
    });
    this.hud.onAutoWeatherClick(() => {
      this.playerState.autoWeather = !this.playerState.autoWeather;
      this.environment.autoWeather = this.playerState.autoWeather;
      this.hud.setAutoWeatherLabel(this.playerState.autoWeather);
      this.hud.showToast(this.playerState.autoWeather ? 'Auto Weather: ON' : 'Auto Weather: OFF');
      this._persistSave();
    });

    // Phase 9 — Expanded Map Click-to-Waypoint GPS & 30s Instant Replay
    this.minimap.onWaypointSelect((wx, wz) => {
      const wp = this.gpsSystem.setWaypoint(wx, wz, this.vehicle.position.x, this.vehicle.position.z);
      this.minimap.setWaypointData(wp);
      this.hud.showToast('GPS Waypoint Set!');
    });
    this._toggleReplay = () => {
      if (this.gpsSystem.isReplaying) {
        this.gpsSystem.stopReplay();
        this.chaseCamera.snapTo(this.vehicle);
        this.hud.showToast('Replay Ended');
      } else if (this.gpsSystem.startReplay()) {
        this.hud.setMenuOpen(false);
        this.hud.showToast('Instant Replay (L to exit)');
      } else {
        this.hud.showToast('Drive a moment to record replay');
      }
    };
    this.hud.onReplayClick(() => this._toggleReplay());

    // Phase 10 — TCS & ABS Assist Toggles (persisted in saveSystem.js)
    this.hud.setTcsLabel(this.playerState.tcsEnabled !== false);
    this.hud.setAbsLabel(this.playerState.absEnabled !== false);
    this.hud.onTcsClick(() => {
      this.playerState.tcsEnabled = !this.playerState.tcsEnabled;
      this.hud.setTcsLabel(this.playerState.tcsEnabled);
      this.hud.showToast(`Traction Control: ${this.playerState.tcsEnabled ? 'ON' : 'OFF'}`);
      this._persistSave();
    });
    this.hud.onAbsClick(() => {
      this.playerState.absEnabled = !this.playerState.absEnabled;
      this.hud.setAbsLabel(this.playerState.absEnabled);
      this.hud.showToast(`ABS: ${this.playerState.absEnabled ? 'ON' : 'OFF'}`);
      this._persistSave();
    });

    const selectDrivingMode = (modeId) => {
      if (this.vehicle.drivingModeController.setMode(modeId)) {
        this.playerState.drivingMode = modeId;
        this.hud.setDrivingMode(modeId);
        this.hud.showToast(`Driving Mode: ${modeId}`);
        this._persistSave();
      }
    };
    this.input.onDrivingModeSelect(selectDrivingMode);
    this.hud.onDrivingModeClick(selectDrivingMode);

    this.world.step();
    this.vehicle.capturePostPhysicsState();
    this.vehicle.syncVisual(1, FIXED_DT);
    this.environment.update(0, this.vehicle.position, this.carMesh);
    this.worldObjects.chunkedTerrain?.updateLOD(this.vehicle.position, this.graphicsPipeline.profileId);
    this.chaseCamera.snapTo(this.vehicle);
    this.hud.setCameraMode(this.chaseCamera.mode);
    this.hud.setCredits(this.playerState.credits);
    this.hud.setEnvironment(this.environment.getFormattedTime(), this.environment.weather);
    this.hud.setDrivingMode(this.vehicle.drivingModeController.modeId);

    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onEscKey);

    this.onProgress(100, 'Ready to drive');
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.hud.show();
    this.lastTime = performance.now();

    const tick = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);

      const frameDt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.accumulator += frameDt;

      const modalOpen = this.locationModal.isOpen;
      this.touchControls?.syncOverlayState(modalOpen || this.minimap.expanded);
      const kbInput = modalOpen
        ? { throttle: 0, brake: 1, steer: 0, handbrake: true, reset: false }
        : this.input.getState();
      const padInput = modalOpen
        ? null
        : this.gamepadInput?.poll(
            () => this.hud.setCameraMode(this.chaseCamera.cycleMode()),
            () => {
              const mode = this.vehicle.drivingModeController?.cycleMode?.();
              if (mode) {
                this.playerState.drivingMode = mode;
                this.hud.setDrivingMode(mode);
                this.hud.showToast(`Mode: ${mode}`);
              }
            },
            () => { this.input.virtual.reset = true; }
          );
      const inputState = padInput
        ? {
            throttle: Math.max(kbInput.throttle, padInput.throttle),
            brake: Math.max(kbInput.brake, padInput.brake),
            steer: Math.abs(padInput.steer) > Math.abs(kbInput.steer) ? padInput.steer : kbInput.steer,
            handbrake: kbInput.handbrake || padInput.handbrake,
            reset: kbInput.reset,
          }
        : kbInput;
      this.input.virtual.reset = false;
      this.vehicle.tcsEnabled = this.playerState.tcsEnabled !== false;
      this.vehicle.absEnabled = this.playerState.absEnabled !== false;

      this.vehicle.wetGripMult = this.environment.getWetGripMultiplier();
      this.vehicle.weather = this.environment.weather;

      const photoActive = Boolean(this.photoMode?.active);
      const replaying = Boolean(this.gpsSystem?.isReplaying);
      if (!photoActive && !replaying) {
        while (this.accumulator >= FIXED_DT) {
          this.trafficManager.stepPhysics(FIXED_DT, this.vehicle);
          this.vehicle.stepPhysics(FIXED_DT, inputState);
          this.world.step();
          this.vehicle.capturePostPhysicsState();

          if (!modalOpen && this.vehicle.speedKmh > 5) {
            this._distanceBuffer += Math.abs(this.vehicle.forwardSpeed) * FIXED_DT;
            if (this._distanceBuffer >= 100) {
              this._distanceBuffer -= 100;
              this.playerState.credits += 25;
            }
          }
          this.accumulator -= FIXED_DT;
        }
      }

      const alpha = photoActive || replaying ? 1.0 : this.accumulator / FIXED_DT;
      if (replaying) {
        if (!this.gpsSystem.sampleReplayFrame(frameDt, this.carMesh, this.camera)) {
          this.chaseCamera.snapTo(this.vehicle);
          this.hud.showToast('Replay Ended');
        }
      } else if (!photoActive) {
        this.vehicle.syncVisual(alpha, frameDt);
        this.tireEffects.update(frameDt, this.vehicle);
        const showTrafficLights = this.environment.isNight || this.environment.weather === 'RAIN';
        this.trafficManager.syncVisuals(frameDt, this.vehicle.position, showTrafficLights, this.environment.isNight);
        this.chaseCamera.update(frameDt, this.vehicle);

        // Exhaust backfire flame pop on SPORT/RACE high-RPM shifts
        if (this.vehicle.gear !== this._prevGearForFlash) {
          if (
            this.playerState.drivingMode !== 'NORMAL' &&
            this.vehicle.rpmNormalized > 0.56 &&
            this._prevGearForFlash !== 'N' &&
            this.vehicle.gear !== 'N'
          ) {
            this.carMesh.triggerExhaustPop?.();
          }
          this._prevGearForFlash = this.vehicle.gear;
        }
        const isOffroad =
          this.vehicle.primarySurfaceLabel !== 'Asphalt' &&
          this.vehicle.primarySurfaceLabel !== 'Wet Asphalt';
        this.carMesh.updateEffects?.(
          frameDt,
          isOffroad,
          Math.abs(this.vehicle.forwardSpeed || 0),
          this.environment.weather === 'RAIN'
        );
      }
      this.environment.update(photoActive ? 0 : frameDt, this.vehicle.position, this.carMesh);
      if (!photoActive) {
        this.environment.updateTrafficSpray(frameDt, this.vehicle.position, this.trafficManager.agents);
        this.worldObjects.storyProps?.update(frameDt, this.environment.isNight);
        this.livingWorld?.update(frameDt);
        this.gpsSystem?.update(frameDt, this.vehicle, this.playerState.speedTrapBests, () => this._persistSave());
        this.minimap?.setWaypointData(this.gpsSystem?.waypoint || null);
        this.audioEngine?.update(
          frameDt,
          this.vehicle,
          inputState,
          this.environment.weather,
          this.playerState.drivingMode,
          this.trafficManager.agents
        );
      }

      const sunDir = this.environment.getSunDirection();
      _sunDir.copy(sunDir);
      this.worldObjects.foliageSystem?.update(photoActive ? 0 : frameDt, _sunDir, this.vehicle.position);
      this.waterSystem?.update(photoActive ? 0 : frameDt, this.environment.isNight, _sunDir, this.sunLight.color);
      this.graphicsPipeline.updateAtmosphere(
        _sunDir,
        this.environment.isNight,
        this.environment.weather,
        this.vehicle.speedKmh,
        photoActive
      );
      // Staggered live CubeCamera reflection probe (real skyline, sakura & asphalt on car paint!)
      this.sceneContext?.updateReflectionProbe?.(
        this.vehicle.position,
        this.carMesh?.root,
        this.graphicsPipeline.profileId
      );
      // Run Frustum + Occlusion + Distance + LOD + Chunk Streaming right before render!
      this.worldOptimizer?.update(
        this.vehicle.position,
        this.graphicsPipeline.profileId,
        this.waterSystem,
        this.trafficManager.agents,
        this.sceneContext?.isMobile
      );

      const activeLoc = this.locationManager.update(frameDt, this.vehicle.position);
      this.hud.setInteractLocation(activeLoc, modalOpen);

      const lapState = this.raceTrack.update(frameDt, this.vehicle.position);
      this.hud.updateLapHud(lapState);
      if (lapState.completedEvent) {
        const ev = lapState.completedEvent;
        this.playerState.credits += 2500;
        const m = Math.floor(ev.time / 60);
        const sec = (ev.time % 60).toFixed(1).padStart(4, '0');
        this.hud.showToast(
          `Lap ${ev.lap} · ${m}:${sec}${ev.isBest ? ' (NEW BEST!)' : ''} · +2,500 CR`
        );
      }

      const zone = getZoneAt(this.vehicle.position.x, this.vehicle.position.z);
      this.hud.setZone(zone.name);
      this.hud.setSurface(this.vehicle.primarySurfaceLabel);
      this.hud.setCredits(this.playerState.credits);
      this.hud.setEnvironment(this.environment.getFormattedTime(), this.environment.weather);
      this.hud.update(this.vehicle);
      this.minimap.update(
        this.vehicle,
        this.trafficManager.agents,
        frameDt,
        this.sceneContext?.isMobile
      );

      this._saveTimer += frameDt;
      if (this._saveTimer >= 5.0) {
        this._saveTimer = 0;
        this._persistSave();
      }

      this.graphicsPipeline.render();

      this._fpsFrames++;
      this._fpsAccum += frameDt;
      if (this._fpsAccum >= 0.5) {
        this._currentFps = Math.round(this._fpsFrames / this._fpsAccum);
        this._fpsFrames = 0;
        this._fpsAccum = 0;
        const heapMb =
          performance?.memory?.usedJSHeapSize
            ? Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))
            : null;
        const m = {
          fps: this._currentFps,
          quality: this.graphicsPipeline.profileId,
          drawCalls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
          textures: this.renderer.info.memory.textures,
          geometries: this.renderer.info.memory.geometries,
          programs: this.renderer.info.programs?.length || 0,
          heapMb,
          culling: this.worldOptimizer?.stats || null,
        };
        window.__HORIZON_METRICS__ = m;
        if (this._perfEl && this._perfVisible) {
          const triK = (m.triangles / 1000).toFixed(1);
          const cullTxt = m.culling
            ? ` · F:${m.culling.frustumCulled} O:${m.culling.occluded} D:${m.culling.distCulled} C:${m.culling.activeChunks}/${m.culling.totalChunks}`
            : '';
          const memTxt = heapMb !== null ? ` · ${heapMb}MB` : '';
          this._perfEl.textContent = `${m.fps} FPS · ${m.drawCalls} DC · ${triK}k TRI · ${m.geometries}G ${m.textures}T${memTxt}${cullTxt}`;
        }
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.graphicsPipeline?.resize(width, height);
  }

  dispose() {
    this._persistSave();
    this.running = false;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onEscKey);
    window.removeEventListener('keydown', this._onPerfKey);
    window.removeEventListener('keydown', this._onPhotoKey);
    this.photoMode?.dispose?.();
    this._perfEl?.removeEventListener('click', this._onPerfClick);
    this.input?.dispose();
    this.hud?.dispose?.();
    this.radio?.dispose();
    this.audioEngine?.dispose();
    this.waterSystem?.dispose();
    this.sceneContext?.cubeRT?.dispose?.();
    this.sceneContext?.pmrem?.dispose?.();
    this.sceneContext?.currentEnvRT?.dispose?.();
    this.graphicsPipeline?.dispose();
    if (this.renderer) {
      this.renderer.info.autoReset = true;
      this.renderer.dispose();
    }
    this.world?.free?.();
  }
}
