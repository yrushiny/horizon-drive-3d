import * as THREE from 'three';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

export const CAMERA_MODES = ['CHASE', 'HOOD', 'COCKPIT'];

/**
 * Multi-mode, collision-aware camera controller.
 * Modes (cycled with C):
 * - CHASE: Smooth third-person follow with speed-sensitive distance/FOV & wall raycast avoidance
 * - HOOD: Low forward first-person driving view over the hood
 * - COCKPIT: Driver-eye interior perspective
 */
export class ChaseCamera {
  constructor(camera, RAPIER = null, world = null) {
    this.camera = camera;
    this.RAPIER = RAPIER;
    this.world = world;

    this.modeIndex = 0;
    this.mode = CAMERA_MODES[0];

    this.currentPos = new THREE.Vector3(0, 4.2, 24);
    this.currentLook = new THREE.Vector3(0, 1.0, 12);
    this.baseFov = 58;
    this.maxFov = 76;

    this.distance = 7.4;
    this.height = 2.85;
    this.workshopPreview = false;
    this.orbitAngle = 0.6;
    this._rollSmooth = 0;
    this._pitchSmooth = 0;
    this._shakeTime = 0;
  }

  setWorkshopPreview(enabled) {
    this.workshopPreview = enabled;
    if (enabled) this.orbitAngle = 0.55;
  }

  cycleMode() {
    this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length;
    this.mode = CAMERA_MODES[this.modeIndex];
    return this.mode;
  }

  snapTo(vehicle) {
    _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion).normalize();
    this.currentPos
      .copy(vehicle.position)
      .addScaledVector(_forward, -this.distance);
    this.currentPos.y = vehicle.position.y + this.height;

    this.currentLook
      .copy(vehicle.position)
      .addScaledVector(_forward, 6.5);
    this.currentLook.y = vehicle.position.y + 1.1;

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  update(dt, vehicle) {
    const speedRatio = THREE.MathUtils.clamp(vehicle.speedKmh / 240, 0, 1);

    if (this.workshopPreview) {
      this.orbitAngle += dt * 0.42;
      const radius = 5.4;
      _desiredPos.set(
        vehicle.position.x + Math.cos(this.orbitAngle) * radius,
        vehicle.position.y + 1.85,
        vehicle.position.z + Math.sin(this.orbitAngle) * radius
      );
      _desiredLook.set(vehicle.position.x, vehicle.position.y + 0.72, vehicle.position.z);
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-7 * dt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-10 * dt));
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      this._updateFov(dt, 48);
      return;
    }

    if (this.mode === 'HOOD') {
      _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion).normalize();
      _desiredPos.set(0, 1.08, -0.95).applyQuaternion(vehicle.quaternion).add(vehicle.position);
      _desiredLook.copy(_desiredPos).addScaledVector(_forward, 25);
      _desiredLook.y -= 0.4;

      this.currentPos.copy(_desiredPos);
      this.currentLook.copy(_desiredLook);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      this._updateFov(dt, THREE.MathUtils.lerp(66, 80, speedRatio));
      return;
    }

    if (this.mode === 'COCKPIT') {
      _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion).normalize();
      _right.set(1, 0, 0).applyQuaternion(vehicle.quaternion).normalize();
      const seatY = vehicle.spec.id === 'suv' ? 1.46 : 1.09;
      _desiredPos.set(-0.34, seatY, 0.14).applyQuaternion(vehicle.quaternion).add(vehicle.position);
      _desiredLook.copy(_desiredPos).addScaledVector(_forward, 26);
      _desiredLook.y -= 0.45;

      this.currentPos.copy(_desiredPos);
      this.currentLook.copy(_desiredLook);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      this._updateFov(dt, THREE.MathUtils.lerp(66, 76, speedRatio));
      return;
    }

    // --- Default CHASE mode ---
    _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion);
    _forward.y = 0;
    if (_forward.lengthSq() > 0.0001) {
      _forward.normalize();
    } else {
      _forward.set(0, 0, -1);
    }

    const dynamicDist = this.distance + speedRatio * 1.55;
    const dynamicHeight = this.height - speedRatio * 0.22;

    _desiredPos
      .copy(vehicle.position)
      .addScaledVector(_forward, -dynamicDist);
    _desiredPos.y = Math.max(1.25, vehicle.position.y + dynamicHeight);

    // Collision-aware raycast from car roof toward desired camera position
    if (this.RAPIER && this.world) {
      _rayOrigin.set(vehicle.position.x, vehicle.position.y + 1.35, vehicle.position.z);
      _rayDir.subVectors(_desiredPos, _rayOrigin);
      const targetLen = _rayDir.length();
      if (targetLen > 0.5) {
        _rayDir.divideScalar(targetLen);
        const ray = new this.RAPIER.Ray(
          { x: _rayOrigin.x, y: _rayOrigin.y, z: _rayOrigin.z },
          { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z }
        );
        const hit = this.world.castRay(
          ray,
          targetLen,
          true,
          undefined,
          undefined,
          vehicle.chassisCollider
        );
        if (hit && hit.timeOfImpact > 1.2) {
          const safeDist = Math.max(2.2, hit.timeOfImpact - 0.55);
          _desiredPos.copy(_rayOrigin).addScaledVector(_rayDir, safeDist);
        }
      }
    }

    _desiredLook
      .copy(vehicle.position)
      .addScaledVector(_forward, 7.5 + speedRatio * 4.5);
    _desiredLook.y = vehicle.position.y + 1.15;

    const posAlpha = 1 - Math.exp(-8.0 * dt);
    const lookAlpha = 1 - Math.exp(-11.0 * dt);

    // Subtle off-road gravel/grass rumble vibration scaled by speed
    this._shakeTime += dt * 36.0;
    const isOffroad = vehicle.primarySurfaceLabel && vehicle.primarySurfaceLabel !== 'Asphalt' && vehicle.primarySurfaceLabel !== 'Wet Asphalt';
    const rumbleAmt = isOffroad ? Math.min(0.065, speedRatio * 0.085) : 0;
    _desiredPos.x += Math.sin(this._shakeTime * 1.13) * rumbleAmt;
    _desiredPos.y += Math.cos(this._shakeTime * 1.71) * rumbleAmt * 0.7;

    // G-force braking nose-dive / launch squat & subtle corner roll
    const targetPitch = THREE.MathUtils.clamp(-(vehicle.longAccel || 0) * 0.008, -0.055, 0.055);
    const targetRoll = THREE.MathUtils.clamp(-(vehicle.latAccel || 0) * 0.0028, -0.042, 0.042);
    this._pitchSmooth = THREE.MathUtils.lerp(this._pitchSmooth, targetPitch, Math.min(1, dt * 6));
    this._rollSmooth = THREE.MathUtils.lerp(this._rollSmooth, targetRoll, Math.min(1, dt * 6));

    this.currentPos.lerp(_desiredPos, posAlpha);
    this.currentLook.lerp(_desiredLook, lookAlpha);
    this.currentLook.y += this._pitchSmooth * 2.2;

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.camera.rotateZ(this._rollSmooth);

    this._updateFov(dt, THREE.MathUtils.lerp(this.baseFov, this.maxFov, speedRatio));
  }

  _updateFov(dt, targetFov) {
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }
  }
}
