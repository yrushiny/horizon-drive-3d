import * as THREE from 'three';

/**
 * Configurable parameters for rear-wheel handbrake lockup,
 * speed/surface/tire-dependent traction loss, and jitter-free parking hold.
 */
export const HANDBRAKE_CONFIG = {
  // Primary rear braking force multiplier fallback relative to vehicle mass * g
  rearBrakeForceFactor: 1.95,
  minDriftSpeedMs: 4.0, // ~14 km/h minimum for sustained skid/drift
  peakDriftSpeedMs: 28.0, // ~100 km/h where handbrake slide peaks smoothly

  // Kinetic longitudinal factor when locked (preserves strong rear deceleration!)
  lockedLongGripMult: 0.80,
  // Rear lateral grip multiplier when locked (lower = easier tail slide)
  baseRearGripLocked: 0.34,
  heavyMassDampening: 0.00016,
  yawDampingLocked: 0.35,
};

/**
 * Computes rear-wheel handbrake braking force, rear lateral/longitudinal grip factors,
 * and wheel lockup state independently of normal service brakes.
 */
export class HandbrakeController {
  constructor(config = HANDBRAKE_CONFIG) {
    this.config = { ...config };
  }

  /**
   * Evaluates handbrake physics for a rear wheel.
   * Returns { brakeForce, longGripMult, lateralGripMult, isLocked, isParkingHold, skidIntensity }.
   */
  evaluateRearWheel({
    engaged,
    vehicleMass,
    specHandbrakeForce = null,
    specRearGripMult = null,
    tireType,
    surfaceGrip,
    wheelLoad,
    vLong,
    vLat,
    absForward,
    dt = 1 / 60,
  }) {
    if (!engaged) {
      return {
        brakeForce: 0,
        longGripMult: 1.0,
        lateralGripMult: 1.0,
        isLocked: false,
        isParkingHold: false,
        skidIntensity: 0,
      };
    }

    const cfg = this.config;

    // Respect per-vehicle handbrake specs when provided
    const rawBrake =
      typeof specHandbrakeForce === 'number' && specHandbrakeForce > 0
        ? specHandbrakeForce * 0.5
        : vehicleMass * 9.81 * cfg.rearBrakeForceFactor * 0.5;
    const baseLockedLat =
      typeof specRearGripMult === 'number' && specRearGripMult > 0
        ? THREE.MathUtils.clamp(specRearGripMult * 1.25, 0.24, 0.45)
        : cfg.baseRearGripLocked;

    // Smoothly eliminate bang-bang oscillation when parked or rolling slowly on hills!
    if (absForward < 1.8 && Math.abs(vLong) < 1.8) {
      const cornerMass = vehicleMass * 0.25;
      const maxHoldForce = Math.max(800, wheelLoad * Math.max(0.5, surfaceGrip) * 1.45);
      const dampForce = (-vLong * cornerMass) / Math.max(0.008, dt) * 0.55;
      return {
        brakeForce: THREE.MathUtils.clamp(dampForce, -maxHoldForce, maxHoldForce),
        longGripMult: 1.0,
        lateralGripMult: 1.0,
        isLocked: true,
        isParkingHold: true,
        skidIntensity: 0,
      };
    }

    // Tire compound affects lockup threshold realistically (offroad resists loose lock slightly)
    const lockResist = tireType === 'offroad' ? 1.12 : tireType === 'sport' ? 0.94 : 1.0;
    const lockThresholdForce = Math.max(300, wheelLoad * surfaceGrip * lockResist);
    // Zero deadband: locked whenever handbrake force exceeds threshold at moving speed (>= 1.8 m/s)
    const isLocked = rawBrake > lockThresholdForce * 0.78;

    // Speed-dependent progressive rear lateral grip drop (controlled low speed, natural tail slide higher)
    const speedBlend = THREE.MathUtils.clamp(
      (absForward - cfg.minDriftSpeedMs) / (cfg.peakDriftSpeedMs - cfg.minDriftSpeedMs),
      0,
      1
    );
    const surfaceBonus = THREE.MathUtils.lerp(
      0.08,
      0.0,
      THREE.MathUtils.clamp((surfaceGrip - 0.5) / 0.9, 0, 1)
    );
    const massBias = THREE.MathUtils.clamp(
      1.0 - (vehicleMass - 1350) * cfg.heavyMassDampening,
      0.84,
      1.06
    );

    const lateralGripMult = isLocked
      ? THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(0.62, baseLockedLat, speedBlend) * massBias + surfaceBonus,
          0.22,
          0.68
        )
      : 0.85;

    // Impulse-limited brake force so sliding stops smoothly without reversing sign
    const cornerMass = vehicleMass * 0.25;
    const maxStopForce = (Math.abs(vLong) * cornerMass) / Math.max(0.008, dt) * 0.9;
    const brakeMag = Math.min(rawBrake, maxStopForce);
    const brakeSign = vLong > 0.01 ? -1 : vLong < -0.01 ? 1 : 0;

    const slipSpeed = Math.hypot(vLong, vLat);
    const skidIntensity = isLocked
      ? THREE.MathUtils.clamp(slipSpeed / 18, 0.25, 1.0)
      : 0;

    return {
      brakeForce: brakeSign * brakeMag,
      longGripMult: isLocked ? cfg.lockedLongGripMult : 1.0,
      lateralGripMult,
      isLocked,
      isParkingHold: false,
      skidIntensity,
    };
  }
}
