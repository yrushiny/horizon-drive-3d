import * as THREE from 'three';

/**
 * Configurable parameters for rear-wheel handbrake lockup,
 * speed/surface/tire-dependent traction loss, and parking hold.
 */
export const HANDBRAKE_CONFIG = {
  // Primary rear braking force multiplier relative to vehicle mass * g
  rearBrakeForceFactor: 1.95, // ~27,000 N on a 1,420 kg car (strong lockup)
  parkingHoldFrictionBoost: 2.8, // Extra hold force below 1.5 m/s (hill parking brake)
  minDriftSpeedMs: 4.5, // ~16 km/h minimum for sustained skid/drift
  peakDriftSpeedMs: 28.0, // ~100 km/h where handbrake slide peaks smoothly

  // Rear lateral grip multiplier when locked (lower = easier tail slide)
  baseRearGripLocked: 0.24,
  heavyMassDampening: 0.00018, // Heavier vehicles (SUV) carry more angular momentum
  yawDampingLocked: 0.35, // Lower angular damping lets rear swing smoothly
  yawDampingNormal: 2.2,
};

/**
 * Computes rear-wheel handbrake braking force, rear lateral grip reduction,
 * and wheel lockup state independently of normal service brakes.
 */
export class HandbrakeController {
  constructor(config = HANDBRAKE_CONFIG) {
    this.config = { ...config };
  }

  /**
   * Evaluates handbrake physics for a rear wheel.
   * Returns { brakeForce, lateralGripMult, isLocked, skidIntensity }.
   */
  evaluateRearWheel({
    engaged,
    vehicleMass,
    tireType,
    surfaceGrip,
    wheelLoad,
    vLong,
    vLat,
    absForward,
  }) {
    if (!engaged) {
      return {
        brakeForce: 0,
        lateralGripMult: 1.0,
        isLocked: false,
        skidIntensity: 0,
      };
    }

    const cfg = this.config;

    // Tire compound affects how abruptly a wheel breaks away under handbrake:
    // Sports/slick tires bite sharply then snap; offroad resists loose-surface lock slightly more
    const tireSlipFactor =
      tireType === 'offroad' ? 1.15 : tireType === 'sport' || tireType === 'slick' ? 0.88 : 1.0;

    // Strong rear braking force scaled by vehicle mass so heavy SUVs & light tuners both lock reliably
    const rawBrake = vehicleMass * 9.81 * cfg.rearBrakeForceFactor * 0.5;
    const lockThresholdForce = Math.max(300, wheelLoad * surfaceGrip * tireSlipFactor);

    // Parking-brake hold when nearly stationary (prevents rolling on hills!)
    if (absForward < 1.8 && Math.abs(vLong) < 1.8) {
      const holdSign = vLong > 0.02 ? -1 : vLong < -0.02 ? 1 : 0;
      return {
        brakeForce: holdSign * rawBrake * cfg.parkingHoldFrictionBoost,
        lateralGripMult: 0.95,
        isLocked: true,
        skidIntensity: 0,
      };
    }

    // Rear wheel locks up whenever requested handbrake torque exceeds tire longitudinal capacity
    const isLocked = rawBrake > lockThresholdForce * 0.82 && absForward > 2.0;

    // Speed-dependent progressive rear grip drop:
    // Low speeds stay controlled; mid/high speeds allow believable tail-out slides
    const speedBlend = THREE.MathUtils.clamp(
      (absForward - cfg.minDriftSpeedMs) / (cfg.peakDriftSpeedMs - cfg.minDriftSpeedMs),
      0,
      1
    );
    const surfaceBonus = THREE.MathUtils.lerp(0.08, 0.0, THREE.MathUtils.clamp((surfaceGrip - 0.5) / 0.9, 0, 1));
    const massBias = THREE.MathUtils.clamp(1.0 - (vehicleMass - 1350) * cfg.heavyMassDampening, 0.82, 1.06);

    const lateralGripMult = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(0.55, cfg.baseRearGripLocked, speedBlend) * tireSlipFactor * massBias + surfaceBonus,
      0.16,
      0.65
    );

    const brakeSign = vLong > 0.05 ? -1 : vLong < -0.05 ? 1 : 0;
    const slipSpeed = Math.hypot(vLong, vLat);
    const skidIntensity = isLocked
      ? THREE.MathUtils.clamp(slipSpeed / 18, 0.25, 1.0)
      : 0;

    return {
      brakeForce: brakeSign * rawBrake,
      lateralGripMult,
      isLocked,
      skidIntensity,
    };
  }
}
