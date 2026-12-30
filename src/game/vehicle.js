import * as THREE from 'three';
import { VEHICLE_SPECS, sampleTorqueCurve } from './vehicleSpecs.js';
import { HandbrakeController } from './handbrakeController.js';
import { SurfaceMaterialSystem } from './surfaceMaterialSystem.js';
import { TirePhysicsController } from './tirePhysicsController.js';
import { DrivingModeController } from './drivingModeController.js';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _worldAccel = new THREE.Vector3();
const _angVel = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _worldAnchor = new THREE.Vector3();
const _contactPoint = new THREE.Vector3();
const _wheelForward = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _pointVel = new THREE.Vector3();
const _relPos = new THREE.Vector3();
const _interpPos = new THREE.Vector3();
const _interpQuat = new THREE.Quaternion();

const GRAVITY = 9.81; // Matches physics.js Earth gravity so hill slopes pull accurately

/**
 * Physically grounded 4-wheel raycast vehicle controller using Rapier.js.
 *
 * Physics features:
 * - Engine RPM driven by wheel speed * active gear ratio * final drive
 * - Torque curve lookup, automatic 6-speed gearbox with shift hysteresis & delay
 * - Per-wheel raycast suspension + anti-roll bars
 * - Dynamic longitudinal & lateral weight transfer from real acceleration
 * - Per-wheel Pacejka-inspired lateral slip-angle forces + combined traction circle
 * - Natural understeer / oversteer yaw generated from wheel forces (no fake yaw override)
 * - Speed-sensitive steering, reverse gear, handbrake rear lock, engine braking
 * - Vehicle condition (impact damage) & fuel consumption
 * - Fixed-timestep physics state interpolation for jitter-free rendering
 */
export class VehicleController {
  constructor(RAPIER, world, carMesh, spec = VEHICLE_SPECS.gt_coupe) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.carMesh = carMesh;
    this.spec = { ...spec };

    this.spawnPos = { x: 0, y: 2.8, z: 540 };
    this.wheelRadius = spec.wheelRadius || carMesh.wheelRadius;

    // Create Rapier dynamic rigid body with Continuous Collision Detection (CCD)
    // so high-speed driving (200+ km/h) never tunnels through barriers, poles, or walls!
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(this.spawnPos.x, this.spawnPos.y, this.spawnPos.z)
      .setLinearDamping(0.03)
      .setAngularDamping(0.45)
      .setCcdEnabled(true)
      .setCanSleep(false);
    this.body = world.createRigidBody(bodyDesc);

    // Main chassis collider matched realistically to vehicle dimensions
    const isSuv = this.spec.id === 'suv' || this.spec.id === 'coupe_suv';
    const chassisCollider = RAPIER.ColliderDesc.cuboid(
      isSuv ? 1.02 : 0.96,
      isSuv ? 0.56 : 0.40,
      isSuv ? 2.34 : 2.22
    )
      .setTranslation(0, isSuv ? 0.78 : 0.58, 0)
      .setMass(this.spec.mass)
      .setFriction(0.32)
      .setRestitution(0.14);
    this.chassisCollider = world.createCollider(chassisCollider, this.body);

    // Wheel mount anchors in body-local space
    this.wheelAnchors = carMesh.wheels.map((w) => ({
      x: w.x,
      y: 0.62,
      z: w.z,
      isFront: w.isFront,
      side: w.x < 0 ? -1 : 1,
    }));

    // Per-wheel runtime state
    this.handbrakeController = new HandbrakeController();
    this.surfaceSystem = new SurfaceMaterialSystem();
    this.tirePhysics = new TirePhysicsController();
    this.tcsEnabled = true;
    this.absEnabled = true;
    this.brakeTemp = 28;
    this.brakeFadeMult = 1.0;
    this.drivingModeController = new DrivingModeController('NORMAL');
    this.tireType = spec.tireType || 'standard'; // 'standard' | 'sport' | 'offroad'
    this.weather = 'CLEAR';
    this.primarySurfaceLabel = 'Asphalt';
    this.wheelStates = this.wheelAnchors.map((a) => ({
      grounded: false,
      compression: 0,
      prevCompression: 0,
      normalLoad: 0,
      slipAngle: 0,
      spinVel: 0,
      wheelAngle: 0,
      locked: false,
      skidIntensity: 0,
      surfaceType: 'asphalt',
      smoothedGrip: 1.0,
      smoothedRollRes: 0.014,
      smoothedBrakeMult: 1.0,
      smoothedCornerScale: 1.0,
      smoothedLoad: 0,
      contactPoint: new THREE.Vector3(),
      visualOffsetY: 0,
      isFront: a.isFront,
      side: a.side,
    }));

    // Reusable Rapier raycast object (avoids 240 allocations/sec!)
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.prevWorldVel = new THREE.Vector3();

    // Drivetrain & transmission state
    this.gearIndex = 0; // -1 = R, 0 = N, 1..6 = forward gears
    this.gear = 'N';
    this.rpm = this.spec.idleRpm;
    this.rpmNormalized = 0.12;
    this.shiftTimer = 0;
    this.brakeTemp = 28;
    this.brakeFadeMult = 1.0;
    for (const ws of this.wheelStates) {
      ws.tireTemp = 26;
    }
    this.pendingGear = 0;
    this.isShifting = false;

    // Dynamic telemetry
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.speedKmh = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    this.prevForwardSpeed = 0;
    this.prevLateralSpeed = 0;
    this.groundedWheels = 0;
    this.isBraking = false;
    this.isSliding = false;

    // Vehicle status
    this.condition = 100; // 0..100 %
    this.fuel = 1.0; // 0..1 normalized
    this.wetGripMult = 1.0;

    // Physics interpolation caches
    this.prevPos = new THREE.Vector3(this.spawnPos.x, this.spawnPos.y, this.spawnPos.z);
    this.currPos = this.prevPos.clone();
    this.prevQuat = new THREE.Quaternion();
    this.currQuat = new THREE.Quaternion();

    // Public interpolated transform used by camera & lights
    this.position = this.currPos.clone();
    this.quaternion = this.currQuat.clone();

    // Visual body roll/pitch springs
    this._visRoll = 0;
    this._visPitch = 0;
  }

  /**
   * Apply a new vehicle spec (e.g., after dealership switch or workshop upgrades).
   */
  applySpec(newSpec) {
    this.spec = { ...newSpec };
    this.tireType = newSpec.tireType || (newSpec.id === 'suv' ? 'offroad' : 'standard');
    this.wheelRadius = newSpec.wheelRadius || this.carMesh.wheelRadius;
    this.chassisCollider.setMass(this.spec.mass);
    const isSuv = this.spec.id === 'suv' || this.spec.id === 'coupe_suv';
    if (this.chassisCollider.setHalfExtents) {
      this.chassisCollider.setHalfExtents({
        x: isSuv ? 1.02 : 0.96,
        y: isSuv ? 0.56 : 0.40,
        z: isSuv ? 2.34 : 2.22,
      });
    }
    if (this.chassisCollider.setTranslationWrtParent) {
      this.chassisCollider.setTranslationWrtParent({ x: 0, y: isSuv ? 0.78 : 0.58, z: 0 });
    }
    this.wheelAnchors = this.carMesh.wheels.map((w) => ({
      x: w.x,
      y: 0.62,
      z: w.z,
      isFront: w.isFront,
      side: w.x < 0 ? -1 : 1,
    }));
  }

  reset() {
    this.body.setTranslation(this.spawnPos, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.prevPos.set(this.spawnPos.x, this.spawnPos.y, this.spawnPos.z);
    this.currPos.copy(this.prevPos);
    this.prevQuat.identity();
    this.currQuat.identity();
    this.position.copy(this.currPos);
    this.quaternion.copy(this.currQuat);

    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.prevForwardSpeed = 0;
    this.prevLateralSpeed = 0;
    this.prevWorldVel.set(0, 0, 0);
    this.longAccel = 0;
    this.latAccel = 0;
    this.gearIndex = 0;
    this.gear = 'N';
    this.rpm = this.spec.idleRpm;
    this.rpmNormalized = 0.12;
    this.shiftTimer = 0;
    this.brakeTemp = 28;
    this.brakeFadeMult = 1.0;
    for (const ws of this.wheelStates) {
      ws.tireTemp = 26;
    }
    this.isShifting = false;
    this.condition = 100;
    this.fuel = 1.0;

    for (const ws of this.wheelStates) {
      ws.compression = 0;
      ws.prevCompression = 0;
      ws.normalLoad = 0;
      ws.smoothedLoad = 0;
      ws.slipAngle = 0;
      ws.spinVel = 0;
      ws.skidIntensity = 0;
      ws.locked = false;
    }
  }

  /**
   * Fixed-timestep physics update. Call strictly before world.step().
   */
  stepPhysics(dt, input) {
    if (input.reset) {
      this.reset();
      return;
    }

    const spec = this.spec;

    // Cache previous physics transform for render interpolation
    const t = this.body.translation();
    const r = this.body.rotation();
    if (t.y < -15) {
      this.reset();
      return;
    }
    this.prevPos.set(t.x, t.y, t.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);

    const lv = this.body.linvel();
    const av = this.body.angvel();
    _quat.copy(this.prevQuat);
    _forward.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();
    _vel.set(lv.x, lv.y, lv.z);
    _angVel.set(av.x, av.y, av.z);

    this.forwardSpeed = _vel.dot(_forward);
    this.lateralSpeed = _vel.dot(_right);
    const absForward = Math.abs(this.forwardSpeed);
    this.speedKmh = absForward * 3.6;

    // True world-space acceleration projected into body frame (captures full ω × v centripetal force!)
    _worldAccel.subVectors(_vel, this.prevWorldVel).divideScalar(dt);
    const rawLongAccel = _worldAccel.dot(_forward);
    const rawLatAccel = _worldAccel.dot(_right);
    this.longAccel = THREE.MathUtils.lerp(this.longAccel, THREE.MathUtils.clamp(rawLongAccel, -28, 28), 0.25);
    this.latAccel = THREE.MathUtils.lerp(this.latAccel, THREE.MathUtils.clamp(rawLatAccel, -28, 28), 0.25);

    // Impact / collision condition damage detection
    const accelSpike = Math.hypot(rawLongAccel, rawLatAccel);
    if (accelSpike > 42 && this.speedKmh > 12) {
      const dmg = Math.min(18, (accelSpike - 42) * 0.14);
      this.condition = Math.max(0, this.condition - dmg);
    }

    this.prevForwardSpeed = this.forwardSpeed;
    this.prevLateralSpeed = this.lateralSpeed;
    this.prevWorldVel.copy(_vel);

    // Out-of-fuel check + Driving Mode throttle pedal curve (never increases peak HP)
    const rawThrottle = this.fuel > 0 ? input.throttle : 0;
    const effectiveThrottle = this.drivingModeController.mapThrottle(rawThrottle);
    const modeCfg = this.drivingModeController.config;

    // Interpret throttle/brake depending on current travel direction
    const isReversing = this.gearIndex === -1;
    let serviceBrake = 0;
    let driveThrottle = effectiveThrottle;

    if (isReversing) {
      if (input.throttle > 0 && this.forwardSpeed < -0.5) {
        serviceBrake = input.throttle;
        driveThrottle = 0;
      } else if (input.brake > 0) {
        driveThrottle = this.drivingModeController.mapThrottle(input.brake);
      } else {
        driveThrottle = 0;
      }
    } else if (input.brake > 0 && this.forwardSpeed > 0.05) {
      // ABS modulates heavy high-speed threshold braking; turning ABS off increases hard lock tendency
      serviceBrake = this.absEnabled ? input.brake : Math.min(1.0, input.brake * 1.18);
    }

    // Phase 11 — Progressive Brake Rotor Heat & Fade (cools quickly on straights & in rain)
    const isRain = this.weather === 'RAIN';
    const brakeHeat = serviceBrake * absForward * 1.45;
    const brakeCool = (isRain ? 0.11 : 0.055) + absForward * 0.0022;
    this.brakeTemp = THREE.MathUtils.clamp(
      this.brakeTemp + (brakeHeat - (this.brakeTemp - (isRain ? 20 : 28)) * brakeCool) * dt,
      20,
      680
    );
    this.brakeFadeMult =
      this.brakeTemp > 440
        ? THREE.MathUtils.lerp(1.0, 0.72, THREE.MathUtils.clamp((this.brakeTemp - 440) / 240, 0, 1))
        : 1.0;
    this.isBraking = serviceBrake > 0.05 || input.handbrake;
    const fadedServiceBrake = serviceBrake * this.brakeFadeMult;

    // Smooth speed-sensitive steering modulated by Driving Mode
    const speedNorm = THREE.MathUtils.clamp(absForward / 58, 0, 1);
    const maxSteer = THREE.MathUtils.lerp(
      spec.maxSteerAngleLowSpeed,
      spec.maxSteerAngleHighSpeed * modeCfg.maxSteerHighMult,
      Math.pow(speedNorm, 0.58)
    );
    const targetSteer = input.steer * maxSteer;
    const isReturning =
      Math.abs(targetSteer) < Math.abs(this.steerAngle) ||
      Math.sign(targetSteer) !== Math.sign(this.steerAngle);
    const activeSteerRate =
      (isReturning ? spec.steerReturnRate || spec.steerRate * 1.6 : spec.steerRate) *
      modeCfg.steerRateMult;
    const maxStep = activeSteerRate * dt;
    this.steerAngle += THREE.MathUtils.clamp(targetSteer - this.steerAngle, -maxStep, maxStep);

    // --- 1. Suspension Raycasts (4 corners) ---
    const maxRayDist = spec.suspensionRestLength + this.wheelRadius + 0.12;
    const rayDir = { x: -_up.x, y: -_up.y, z: -_up.z };
    this.groundedWheels = 0;

    for (let i = 0; i < this.wheelAnchors.length; i++) {
      const anchor = this.wheelAnchors[i];
      const ws = this.wheelStates[i];
      ws.prevCompression = ws.compression;

      _worldAnchor
        .set(anchor.x, anchor.y, anchor.z)
        .applyQuaternion(_quat)
        .add(this.prevPos);

      this._ray.origin.x = _worldAnchor.x;
      this._ray.origin.y = _worldAnchor.y;
      this._ray.origin.z = _worldAnchor.z;
      this._ray.dir.x = rayDir.x;
      this._ray.dir.y = rayDir.y;
      this._ray.dir.z = rayDir.z;

      const hit = this.world.castRay(
        this._ray,
        maxRayDist,
        true,
        undefined,
        undefined,
        this.chassisCollider
      );

      if (hit) {
        this.groundedWheels++;
        ws.grounded = true;
        const dist = hit.timeOfImpact;
        const compression = Math.max(0, spec.suspensionRestLength + this.wheelRadius - dist);
        ws.compression = compression;

        const compressionVel = (compression - ws.prevCompression) / dt;
        const springF = compression * spec.suspensionStiffness * modeCfg.suspensionStiffMult;
        const damperF = compressionVel * spec.suspensionDamping * modeCfg.suspensionDampMult;
        ws.normalLoad = Math.max(0, Math.min(springF + damperF, spec.mass * GRAVITY * 1.6));

        // Store EXACT raycast contact point (never overwritten by recessed terrain height!)
        ws.contactPoint.set(
          _worldAnchor.x + rayDir.x * dist,
          _worldAnchor.y + rayDir.y * dist,
          _worldAnchor.z + rayDir.z * dist
        );

        ws.visualOffsetY = anchor.y - (dist - this.wheelRadius);
      } else {
        ws.grounded = false;
        ws.compression = 0;
        ws.normalLoad = 0;
        ws.smoothedLoad = THREE.MathUtils.lerp(ws.smoothedLoad, 0, Math.min(1, dt * 18));
        ws.visualOffsetY = THREE.MathUtils.lerp(ws.visualOffsetY, this.wheelRadius - 0.12, dt * 8);
      }
    }

    // Anti-roll bars (front axle: 0-1, rear axle: 2-3)
    const applyAntiRoll = (idxL, idxR) => {
      const wl = this.wheelStates[idxL];
      const wr = this.wheelStates[idxR];
      if (!wl.grounded && !wr.grounded) return;
      const diff = wl.compression - wr.compression;
      const antiRollForce = diff * spec.antiRollStiffness * modeCfg.antiRollMult;
      if (wl.grounded) wl.normalLoad = Math.max(0, wl.normalLoad + antiRollForce);
      if (wr.grounded) wr.normalLoad = Math.max(0, wr.normalLoad - antiRollForce);
    };
    applyAntiRoll(0, 1);
    applyAntiRoll(2, 3);

    // Apply vertical suspension impulses at each wheel anchor
    for (let i = 0; i < this.wheelAnchors.length; i++) {
      const ws = this.wheelStates[i];
      if (!ws.grounded) continue;
      const anchor = this.wheelAnchors[i];
      _worldAnchor
        .set(anchor.x, anchor.y, anchor.z)
        .applyQuaternion(_quat)
        .add(this.prevPos);

      const j = ws.normalLoad * dt;
      this.body.applyImpulseAtPoint(
        { x: _up.x * j, y: _up.y * j, z: _up.z * j },
        { x: _worldAnchor.x, y: _worldAnchor.y, z: _worldAnchor.z },
        true
      );
    }

    // --- 2. Dynamic Weight Transfer (Longitudinal & Lateral — corrected sign!) ---
    const staticWeight = spec.mass * GRAVITY;
    const aeroDownforce = 0.5 * spec.airDensity * spec.aeroDownforceCoeff * absForward * absForward;
    const totalVertical = staticWeight + aeroDownforce;

    // Longitudinal transfer: positive longAccel pushes weight rearward
    const dFzLong = (spec.mass * this.longAccel * spec.cgHeight) / spec.wheelbase;
    const frontAxleLoad = THREE.MathUtils.clamp(
      totalVertical * spec.frontWeightDist - dFzLong,
      totalVertical * 0.22,
      totalVertical * 0.78
    );
    const rearAxleLoad = Math.max(totalVertical * 0.22, totalVertical - frontAxleLoad);

    // Lateral transfer: turning LEFT (latAccel < 0) loads OUTSIDE RIGHT (FR/RR) & unloads LEFT (FL/RL)!
    const dFzLatFront = (frontAxleLoad / GRAVITY * this.latAccel * spec.cgHeight) / spec.trackWidth;
    const dFzLatRear = (rearAxleLoad / GRAVITY * this.latAccel * spec.cgHeight) / spec.trackWidth;

    const wheelDynamicLoad = [
      Math.max(0, frontAxleLoad * 0.5 + dFzLatFront), // FL
      Math.max(0, frontAxleLoad * 0.5 - dFzLatFront), // FR
      Math.max(0, rearAxleLoad * 0.5 + dFzLatRear),   // RL
      Math.max(0, rearAxleLoad * 0.5 - dFzLatRear),   // RR
    ];

    // --- 3. Engine, RPM, Torque Curve & Gearbox ---
    this._updateDrivetrain(dt, input, driveThrottle, absForward);

    // Total drive force at the wheels (zero during gear shift torque cut; modulated by TCS)
    const maxRearSlip = Math.max(
      Math.abs(this.wheelStates[2]?.slipAngle || 0),
      Math.abs(this.wheelStates[3]?.slipAngle || 0)
    );
    const tcsFactor = this.tcsEnabled
      ? this.drivingModeController.computeTractionControlFactor(maxRearSlip, input.handbrake)
      : 1.0;

    let totalDriveForce = 0;
    if (!this.isShifting && this.gearIndex !== 0) {
      const ratio =
        this.gearIndex === -1
          ? -spec.reverseRatio
          : spec.gearRatios[this.gearIndex - 1];
      const engineTorque = sampleTorqueCurve(spec, this.rpm);
      const activeThrottle = driveThrottle;

      if (activeThrottle > 0.01) {
        const wheelTorque =
          engineTorque * activeThrottle * tcsFactor * ratio * spec.finalDrive * spec.drivetrainEfficiency;
        totalDriveForce = wheelTorque / this.wheelRadius;
      } else if (absForward > 1.5) {
        // Engine braking in proper Newtons: (engineTorque * gearRatio * finalDrive) / wheelRadius
        const rpmFrac = (this.rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm);
        const ebSign = this.forwardSpeed > 0 ? -1 : 1;
        const ebTorque =
          spec.engineBrakeFactor * Math.max(0, rpmFrac) * engineTorque * Math.abs(ratio) * spec.finalDrive;
        totalDriveForce = ebSign * (ebTorque / Math.max(0.2, this.wheelRadius)) * 0.11;
      }
    }

    // Fuel consumption & gradual mechanical wear scaled by Driving Mode
    if (this.fuel > 0) {
      const burn =
        spec.fuelBurnRate *
        modeCfg.fuelBurnMult *
        (0.08 + driveThrottle * 0.92) *
        (this.rpm / spec.redlineRpm) *
        dt;
      this.fuel = Math.max(0, this.fuel - burn / (spec.fuelCapacityLiters / 65));
    }
    if (this.isSliding || this.rpmNormalized > 0.92) {
      this.condition = Math.max(0, this.condition - 0.015 * modeCfg.wearRateMult * dt);
    }

    // Distribute drive force based on drivetrain layout (RWD pushes strictly from rear wheels)
    const driveShares =
      spec.drivetrain === 'FWD'
        ? [0.5, 0.5, 0, 0]
        : spec.drivetrain === 'AWD'
          ? [0.22, 0.22, 0.28, 0.28]
          : [0, 0, 0.5, 0.5]; // RWD: 100% rear wheels

    // --- 4. Per-Wheel Surface Detection & Tire Physics ---
    let maxSlip = 0;
    const tireProfile = this.surfaceSystem.getTireProfile(this.tireType);
    const surfaceCounts = new Map();
    let bestSurfaceLabel = this.groundedWheels === 0 ? 'Airborne' : this.primarySurfaceLabel;
    let bestSurfaceCount = 0;

    for (let i = 0; i < this.wheelAnchors.length; i++) {
      const ws = this.wheelStates[i];
      if (!ws.grounded) {
        ws.slipAngle = 0;
        ws.skidIntensity = 0;
        continue;
      }

      // Use exact raycast contact point & exact lever arm from rigid body origin
      _contactPoint.copy(ws.contactPoint);
      _relPos.subVectors(_contactPoint, this.prevPos);

      // Detect ground surface independently beneath THIS wheel
      const surface = this.surfaceSystem.getSurfaceAt(_contactPoint.x, _contactPoint.z, this.weather);
      ws.surfaceType = surface.id;
      const sc = (surfaceCounts.get(surface.label) || 0) + 1;
      surfaceCounts.set(surface.label, sc);
      if (sc > bestSurfaceCount) {
        bestSurfaceCount = sc;
        bestSurfaceLabel = surface.label;
      }

      // Single rain penalty: wet_asphalt already models rain grip drop (no double-scaling!)
      const weatherGripMult =
        this.weather === 'RAIN' && surface.id !== 'wet_asphalt' ? 0.92 : 1.0;

      // Velocity of the chassis at this wheel's contact patch: v + w × r
      _pointVel.crossVectors(_angVel, _relPos).add(_vel);

      const steer = ws.isFront ? this.steerAngle : 0;
      _wheelForward.copy(_forward).applyAxisAngle(_up, steer).normalize();
      _wheelRight.copy(_right).applyAxisAngle(_up, steer).normalize();

      const vLong = _pointVel.dot(_wheelForward);
      const vLat = _pointVel.dot(_wheelRight);

      // Couple real suspension normalLoad (includes ARBs & airborne unloading) into tire load fz
      const suspLoad = THREE.MathUtils.clamp(ws.normalLoad, 0, totalVertical * 0.72);
      const targetFz = THREE.MathUtils.lerp(wheelDynamicLoad[i], suspLoad, 0.65);
      ws.smoothedLoad = ws.smoothedLoad > 0 ? THREE.MathUtils.lerp(ws.smoothedLoad, targetFz, Math.min(1, dt * 18)) : targetFz;
      const fz = Math.max(0, ws.smoothedLoad);
      const tireSurfaceGrip = spec.tireGripMu * surface.baseGrip * (tireProfile.surfaceMultipliers[surface.id] ?? 1.0);

      // Evaluate rear-wheel handbrake independently of service brakes
      const hb = !ws.isFront
        ? this.handbrakeController.evaluateRearWheel({
            engaged: input.handbrake,
            vehicleMass: spec.mass,
            specHandbrakeForce: spec.handbrakeForce,
            specRearGripMult: spec.handbrakeRearGripMult,
            tireType: this.tireType,
            surfaceGrip: tireSurfaceGrip,
            wheelLoad: fz,
            vLong,
            vLat,
            absForward,
            dt,
          })
        : { brakeForce: 0, longGripMult: 1.0, lateralGripMult: 1.0, isLocked: false, isParkingHold: false, skidIntensity: 0 };

      ws.locked = hb.isLocked;

      const forces = this.tirePhysics.computeWheelForces({
        wheelState: ws,
        spec,
        tireProfile,
        surface,
        weatherGripMult,
        wheelLoad: fz,
        vLong,
        vLat,
        totalDriveForce,
        driveShare: driveShares[i],
        serviceBrake: fadedServiceBrake,
        handbrakeEval: hb,
        absForward,
        dt,
      });

      ws.slipAngle = forces.slipAngle;
      maxSlip = Math.max(maxSlip, Math.abs(forces.slipAngle));

      // Per-wheel angular spin velocity (locked rear wheels drop to 0 rad/s!)
      const freeSpinVel = vLong / Math.max(0.2, this.wheelRadius);
      ws.spinVel = ws.locked ? 0 : freeSpinVel;

      // Compute skid intensity from wheel lockup, high lateral slip, or traction breakaway
      const slipSkid =
        Math.abs(forces.slipAngle) > 0.21 && absForward > 5.0
          ? THREE.MathUtils.clamp((Math.abs(forces.slipAngle) - 0.21) * 2.3, 0, 1)
          : 0;
      ws.skidIntensity = Math.max(hb.skidIntensity, slipSkid, forces.wheelSlipExceed * 0.7);

      const fx = _wheelForward.x * forces.fLong + _wheelRight.x * forces.fLat;
      const fyWorld = _wheelForward.y * forces.fLong + _wheelRight.y * forces.fLat;
      const fzWorld = _wheelForward.z * forces.fLong + _wheelRight.z * forces.fLat;

      this.body.applyImpulseAtPoint(
        { x: fx * dt, y: fyWorld * dt, z: fzWorld * dt },
        { x: _contactPoint.x, y: _contactPoint.y, z: _contactPoint.z },
        true
      );
    }

    this.primarySurfaceLabel = bestSurfaceLabel;
    this.isSliding = maxSlip > 0.24 && absForward > 6.5;

    // --- 5. Aerodynamic Drag, Front/Rear Downforce & ESC Yaw Assistance ---
    if (absForward > 0.2) {
      const dragMag = 0.5 * spec.airDensity * spec.aeroDragArea * absForward * absForward;
      const dragSign = this.forwardSpeed > 0 ? -1 : 1;
      this.body.applyImpulse(
        {
          x: _forward.x * dragSign * dragMag * dt,
          y: 0,
          z: _forward.z * dragSign * dragMag * dt,
        },
        true
      );

      // Apply aero downforce along -_up split 40% front / 60% rear so springs genuinely compress!
      if (aeroDownforce > 5) {
        const dfF = aeroDownforce * 0.4 * dt;
        const dfR = aeroDownforce * 0.6 * dt;
        _worldAnchor.set(0, 0.35, -spec.wheelbase * 0.5).applyQuaternion(_quat).add(this.prevPos);
        this.body.applyImpulseAtPoint(
          { x: -_up.x * dfF, y: -_up.y * dfF, z: -_up.z * dfF },
          { x: _worldAnchor.x, y: _worldAnchor.y, z: _worldAnchor.z },
          true
        );
        _worldAnchor.set(0, 0.35, spec.wheelbase * 0.5).applyQuaternion(_quat).add(this.prevPos);
        this.body.applyImpulseAtPoint(
          { x: -_up.x * dfR, y: -_up.y * dfR, z: -_up.z * dfR },
          { x: _worldAnchor.x, y: _worldAnchor.y, z: _worldAnchor.z },
          true
        );
      }
    }

    // ESC stability yaw damping modulated by Driving Mode (let suspension handle pitch/roll naturally!)
    const curAv = this.body.angvel();
    const yawDamp = this.drivingModeController.computeStabilityYawDamping(
      maxSlip,
      input.handbrake,
      this.groundedWheels,
      absForward
    );
    this.body.setAngvel(
      {
        x: curAv.x,
        y: curAv.y * Math.max(0, 1 - dt * yawDamp),
        z: curAv.z,
      },
      true
    );
  }

  _updateDrivetrain(dt, input, driveThrottle, absForward) {
    const spec = this.spec;

    // Handle active shift timer (brief torque cut)
    if (this.isShifting) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) {
        this.isShifting = false;
        this.gearIndex = this.pendingGear;
      }
    } else {
      // Shift logic between R / N / 1..6 (require near-stop before Reverse!)
      if (this.forwardSpeed < 0.3 && input.brake > 0 && input.throttle === 0) {
        this.gearIndex = -1; // Engage Reverse
      } else if (this.forwardSpeed > -0.3 && input.throttle > 0 && this.gearIndex <= 0) {
        this.gearIndex = 1; // Engage 1st gear
      } else if (absForward < 0.5 && input.throttle === 0 && input.brake === 0) {
        this.gearIndex = 0; // Neutral at rest
      }

      // Automatic upshift & downshift with Driving Mode shift RPM & speed
      if (this.gearIndex >= 1) {
        const modeCfg = this.drivingModeController.config;
        const baseUpshift = spec.upshiftRpm * modeCfg.upshiftRpmMult;
        const dynamicUpshiftRpm = THREE.MathUtils.lerp(
          baseUpshift * 0.68,
          Math.min(spec.redlineRpm, baseUpshift),
          THREE.MathUtils.clamp(driveThrottle, 0, 1)
        );
        const dynamicDownshiftRpm = spec.downshiftRpm * modeCfg.downshiftRpmMult;

        if (this.rpm >= dynamicUpshiftRpm && this.gearIndex < spec.gearRatios.length && driveThrottle > 0.2) {
          this.isShifting = true;
          this.shiftTimer = spec.shiftDuration * modeCfg.shiftDurationMult;
          this.pendingGear = this.gearIndex + 1;
        } else if (this.rpm <= dynamicDownshiftRpm && this.gearIndex > 1) {
          this.isShifting = true;
          this.shiftTimer = spec.shiftDuration * 0.8 * modeCfg.shiftDurationMult;
          this.pendingGear = this.gearIndex - 1;
        }
      }
    }

    // Calculate physical engine RPM from driven wheel speed
    const wheelOmega = absForward / Math.max(0.2, this.wheelRadius);
    let targetRpm = spec.idleRpm + driveThrottle * 1800;

    if (this.gearIndex !== 0) {
      const ratio =
        this.gearIndex === -1
          ? spec.reverseRatio
          : spec.gearRatios[this.gearIndex - 1];
      const coupledRpm = (wheelOmega * ratio * spec.finalDrive * 60) / (Math.PI * 2);

      // Clutch slip at launch so engine doesn't stall below idle
      const clutchBlend = THREE.MathUtils.clamp(absForward / 6.5, 0, 1);
      const launchRpm = spec.idleRpm + driveThrottle * 2400;
      targetRpm = Math.max(spec.idleRpm, THREE.MathUtils.lerp(launchRpm, coupledRpm, clutchBlend));
    }

    targetRpm = THREE.MathUtils.clamp(targetRpm, spec.idleRpm, spec.maxRpm);
    const rpmResp = this.isShifting ? 9.0 : 14.0;
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, dt * rpmResp));
    this.rpmNormalized = THREE.MathUtils.clamp(
      (this.rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm),
      0,
      1.04
    );

    // Update formatted gear string
    this.gear = this.gearIndex === -1 ? 'R' : this.gearIndex === 0 ? 'N' : String(this.gearIndex);
  }

  /**
   * Call after world.step() to record the latest physics transform.
   */
  capturePostPhysicsState() {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
  }

  /**
   * Interpolates the visual car mesh between previous & current physics states
   * for silky-smooth rendering on 60Hz, 120Hz, and 144Hz screens.
   */
  syncVisual(alpha, frameDt) {
    _interpPos.lerpVectors(this.prevPos, this.currPos, alpha);
    _interpQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    this.position.copy(_interpPos);
    this.quaternion.copy(_interpQuat);

    this.carMesh.root.position.copy(_interpPos);
    this.carMesh.root.quaternion.copy(_interpQuat);

    // Subtle additive visual roll & pitch (corrected pitch sign! Reduced since Rapier pitches/rolls body)
    const targetRoll = THREE.MathUtils.clamp(this.latAccel * 0.0022, -0.04, 0.04);
    const targetPitch = THREE.MathUtils.clamp(this.longAccel * 0.0018, -0.032, 0.036);
    const smooth = Math.min(1, frameDt * 12);
    this._visRoll = THREE.MathUtils.lerp(this._visRoll, targetRoll, smooth);
    this._visPitch = THREE.MathUtils.lerp(this._visPitch, targetPitch, smooth);

    this.carMesh.bodyGroup.rotation.z = this._visRoll;
    this.carMesh.bodyGroup.rotation.x = this._visPitch;

    // Spin & steer individual visual wheels (locked rear wheels stop spinning!) + suspension travel
    for (let i = 0; i < this.carMesh.wheels.length; i++) {
      const wheel = this.carMesh.wheels[i];
      const ws = this.wheelStates[i];
      if (wheel.isFront) {
        wheel.pivot.rotation.y = this.steerAngle;
      }
      ws.wheelAngle += ws.spinVel * frameDt;
      wheel.spinGroup.rotation.x = -ws.wheelAngle;
      const targetY = Math.max(wheel.restY - 0.14, Math.min(wheel.restY + 0.14, ws.visualOffsetY));
      wheel.pivot.position.y = THREE.MathUtils.lerp(wheel.pivot.position.y, targetY, Math.min(1, frameDt * 18));
    }

    // Dynamic brake light bar & live cockpit steering wheel rotation
    this.carMesh.tailLightMat.emissiveIntensity = this.isBraking ? 4.4 : 1.1;
    if (this.carMesh.steeringWheel) {
      this.carMesh.steeringWheel.rotation.z = this.steerAngle * 2.2;
    }
  }
}
