import * as THREE from 'three';

/**
 * Computes physical longitudinal & lateral tire forces per wheel based on:
 * - Ground surface material beneath that individual wheel
 * - Tire configuration ('standard' | 'sport' | 'offroad')
 * - Vehicle mass, dynamic corner load & load sensitivity
 * - Speed, steering slip angle, braking force & elliptical handbrake traction limit
 * - Weather conditions (applied once without double-penalizing wet_asphalt)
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
    // Smooth transitions across surface boundaries (including corner stiffness!)
    const tireMult = tireProfile.surfaceMultipliers[surface.id] ?? 1.0;
    const targetGrip = surface.baseGrip * tireMult * weatherGripMult;
    const targetRollRes = surface.rollingResistance * (tireProfile.rollResMult ?? 1.0);
    const targetBrakeMult = surface.brakingMult;
    const targetCornerScale = surface.cornerStiffnessScale;

    const blend = Math.min(1, dt * 16);
    wheelState.smoothedGrip = THREE.MathUtils.lerp(wheelState.smoothedGrip, targetGrip, blend);
    wheelState.smoothedRollRes = THREE.MathUtils.lerp(wheelState.smoothedRollRes, targetRollRes, blend);
    wheelState.smoothedBrakeMult = THREE.MathUtils.lerp(wheelState.smoothedBrakeMult, targetBrakeMult, blend);
    wheelState.smoothedCornerScale = THREE.MathUtils.lerp(
      wheelState.smoothedCornerScale ?? targetCornerScale,
      targetCornerScale,
      blend
    );

    // Load-sensitive peak friction coefficient referenced to THIS vehicle's static corner load
    const axleDist = wheelState.isFront ? spec.frontWeightDist : 1 - spec.frontWeightDist;
    const staticCornerLoad = spec.mass * 9.81 * axleDist * 0.5;
    const loadDrop = 1 - spec.loadSensitivity * Math.max(0, wheelLoad - staticCornerLoad);
    const effectiveMu = THREE.MathUtils.clamp(
      spec.tireGripMu * wheelState.smoothedGrip * loadDrop,
      0.18,
      1.52
    );

    const maxLongForce = Math.max(
      180,
      wheelLoad * effectiveMu * (handbrakeEval.longGripMult ?? 1.0)
    );
    const maxLatForce = Math.max(
      140,
      wheelLoad * effectiveMu * (handbrakeEval.lateralGripMult ?? 1.0)
    );

    // 1. Longitudinal Force (Drive + Impulse-clamped Service Brake + Handbrake + Rolling Resistance)
    let fLong = totalDriveForce * driveShare;
    const cornerMass = spec.mass * 0.25;
    const maxZeroStop = (Math.abs(vLong) * cornerMass) / Math.max(0.008, dt) * 0.85;

    if (serviceBrake > 0 && Math.abs(vLong) > 0.01) {
      const bias = wheelState.isFront ? spec.brakeBiasFront * 0.5 : (1 - spec.brakeBiasFront) * 0.5;
      const reqBrake = spec.maxBrakeForce * bias * serviceBrake * wheelState.smoothedBrakeMult;
      const clampedBrake = Math.min(reqBrake, maxZeroStop);
      fLong += (vLong > 0 ? -1 : 1) * clampedBrake;
    }

    if (handbrakeEval.brakeForce !== 0) {
      fLong += handbrakeEval.brakeForce;
    }

    // Rolling resistance scales significantly on sand/grass/dirt/snow & off-road tires
    const rollForce = wheelState.smoothedRollRes * wheelLoad * (1 + absForward * 0.012);
    fLong -= Math.sign(vLong) * Math.min(Math.abs(vLong) * 95, rollForce);

    // 2. Slip Angle & Pacejka-inspired Lateral Force with smooth low-speed blend
    const slipDenom = Math.max(Math.abs(vLong), 1.6);
    const slipAngle = Math.atan2(vLat, slipDenom);

    const baseCornerStiff = wheelState.isFront
      ? spec.frontCorneringStiffness
      : spec.rearCorneringStiffness;
    const cornerStiff =
      baseCornerStiff * tireProfile.cornerStiffMult * wheelState.smoothedCornerScale;

    const normSlip = slipAngle * cornerStiff * 0.28;
    const pacejkaLat = -Math.tanh(normSlip) * maxLatForce;
    const dampLat = THREE.MathUtils.clamp(-vLat * wheelLoad * 0.9, -maxLatForce, maxLatForce);
    const speedBlend = THREE.MathUtils.smoothstep(absForward, 0.6, 1.6);
    const fLat = THREE.MathUtils.lerp(dampLat, pacejkaLat, speedBlend);

    // 3. Elliptical Combined-Slip Traction Limit
    // Preserves rear longitudinal braking during handbrake lockup while limiting lateral grip cleanly!
    const nx = fLong / maxLongForce;
    const ny = fLat / maxLatForce;
    const ellipMag = Math.hypot(nx, ny);
    let wheelSlipExceed = 0;
    let outLong = fLong;
    let outLat = fLat;

    if (ellipMag > 1.0) {
      const inv = 1.0 / ellipMag;
      wheelSlipExceed = Math.min(1, ellipMag - 1.0);
      outLong *= inv;
      outLat *= inv;
    }

    return {
      fLong: outLong,
      fLat: outLat,
      slipAngle,
      wheelSlipExceed,
      effectiveMu,
    };
  }
}
