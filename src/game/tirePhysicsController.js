import * as THREE from 'three';

/**
 * Computes physical longitudinal & lateral tire forces per wheel based on:
 * - Ground surface material beneath that individual wheel
 * - Tire configuration ('standard' | 'sport' | 'offroad')
 * - Vehicle mass, vertical wheel load & load sensitivity
 * - Speed, steering slip angle, braking force & handbrake lockup
 * - Weather conditions
 */
export class TirePhysicsController {
  computeWheelForces({
    wheelState,
    spec,
    tireProfile,
    surface,
    weatherGripMult,
    wheelLoad,
    vLong,
    vLat,
    totalDriveForce,
    driveShare,
    serviceBrake,
    handbrakeEval,
    absForward,
    dt,
  }) {
    // Smooth transitions across surface boundaries (avoids sudden jumps)
    const tireMult = tireProfile.surfaceMultipliers[surface.id] ?? 1.0;
    const targetGrip = surface.baseGrip * tireMult * weatherGripMult;
    const targetRollRes = surface.rollingResistance;
    const targetBrakeMult = surface.brakingMult;

    const blend = Math.min(1, dt * 16);
    wheelState.smoothedGrip = THREE.MathUtils.lerp(wheelState.smoothedGrip, targetGrip, blend);
    wheelState.smoothedRollRes = THREE.MathUtils.lerp(wheelState.smoothedRollRes, targetRollRes, blend);
    wheelState.smoothedBrakeMult = THREE.MathUtils.lerp(wheelState.smoothedBrakeMult, targetBrakeMult, blend);

    // Load-sensitive peak friction coefficient
    const loadDrop = 1 - spec.loadSensitivity * Math.max(0, wheelLoad - 3500);
    const effectiveMu = Math.max(0.18, spec.tireGripMu * wheelState.smoothedGrip * loadDrop);
    const maxTireForce = Math.max(180, wheelLoad * effectiveMu * handbrakeEval.lateralGripMult);

    // 1. Longitudinal Force (Drive + Service Brake + Handbrake + Surface Rolling Resistance)
    let fLong = totalDriveForce * driveShare;

    if (serviceBrake > 0) {
      const bias = wheelState.isFront ? spec.brakeBiasFront * 0.5 : (1 - spec.brakeBiasFront) * 0.5;
      const brakeSign = vLong > 0.05 ? -1 : vLong < -0.05 ? 1 : 0;
      fLong += brakeSign * spec.maxBrakeForce * bias * serviceBrake * wheelState.smoothedBrakeMult;
    }

    if (handbrakeEval.brakeForce !== 0) {
      fLong += handbrakeEval.brakeForce;
    }

    // Rolling resistance scales significantly on sand/grass/dirt vs clean asphalt
    const rollForce = wheelState.smoothedRollRes * wheelLoad * (1 + absForward * 0.012);
    fLong -= Math.sign(vLong) * Math.min(Math.abs(vLong) * 95, rollForce);

    // 2. Slip Angle & Pacejka-inspired Lateral Force
    const slipDenom = Math.max(Math.abs(vLong), 2.2);
    const slipAngle = Math.atan2(vLat, slipDenom);

    const baseCornerStiff = wheelState.isFront
      ? spec.frontCorneringStiffness
      : spec.rearCorneringStiffness;
    const cornerStiff =
      baseCornerStiff * tireProfile.cornerStiffMult * surface.cornerStiffnessScale;

    const normSlip = slipAngle * cornerStiff * 0.28;
    let fLat = -Math.tanh(normSlip) * maxTireForce;

    // Low-speed lateral damping prevents idle jitter on slopes
    if (absForward < 1.2 && Math.abs(vLat) < 1.5) {
      fLat = THREE.MathUtils.clamp(-vLat * wheelLoad * 0.9, -maxTireForce, maxTireForce);
    }

    // 3. Combined Slip Traction Circle (braking/throttle shares grip with cornering)
    const totalMag = Math.hypot(fLong, fLat);
    let wheelSlipExceed = 0;
    if (totalMag > maxTireForce) {
      const scale = maxTireForce / totalMag;
      wheelSlipExceed = Math.min(1, (totalMag - maxTireForce) / maxTireForce);
      fLong *= scale;
      fLat *= scale;
    }

    return {
      fLong,
      fLat,
      slipAngle,
      wheelSlipExceed,
      effectiveMu,
    };
  }
}
