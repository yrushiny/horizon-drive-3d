/**
 * Configurable Driving Modes: NORMAL, SPORT, RACE (Track).
 *
 * IMPORTANT: Modes NEVER artificially boost engine peak horsepower/torque.
 * They adjust throttle curve mapping, shift RPM & speed, suspension stiffness/damping,
 * steering rack response, TCS/ESC intervention, and fuel/wear rates.
 */
export const DRIVING_MODES = {
  NORMAL: {
    id: 'NORMAL',
    label: 'NORMAL',
    shortcut: 'M',
    throttleExponent: 1.35, // Smooth, gradual pedal curve
    upshiftRpmMult: 0.74, // Early economical shifts
    downshiftRpmMult: 0.85,
    shiftDurationMult: 1.15,
    steerRateMult: 0.85,
    maxSteerHighMult: 0.92,
    suspensionStiffMult: 0.90,
    suspensionDampMult: 0.92,
    antiRollMult: 0.88,
    tcsStrength: 0.92, // Strong traction control prevents rear wheelspin
    escStrength: 0.88, // Strong stability control checks yaw slides
    yawDampNormal: 2.6,
    fuelBurnMult: 0.82,
    wearRateMult: 0.7,
  },

  SPORT: {
    id: 'SPORT',
    label: 'SPORT',
    shortcut: 'B',
    throttleExponent: 0.84, // Sharper initial throttle bite (still capped at 1.0 peak)
    upshiftRpmMult: 0.94,
    downshiftRpmMult: 1.14,
    shiftDurationMult: 0.85,
    steerRateMult: 1.08,
    maxSteerHighMult: 1.04,
    suspensionStiffMult: 1.12,
    suspensionDampMult: 1.14,
    antiRollMult: 1.15,
    tcsStrength: 0.45,
    escStrength: 0.42,
    yawDampNormal: 1.9,
    fuelBurnMult: 1.18,
    wearRateMult: 1.25,
  },

  RACE: {
    id: 'RACE',
    label: 'RACE',
    shortcut: 'N',
    throttleExponent: 0.68, // Maximum responsiveness (reaches full engine power early in pedal travel)
    upshiftRpmMult: 1.02, // Holds gears all the way to redline
    downshiftRpmMult: 1.34, // Aggressive downshifts into power band
    shiftDurationMult: 0.62,
    steerRateMult: 1.24,
    maxSteerHighMult: 1.10,
    suspensionStiffMult: 1.28,
    suspensionDampMult: 1.28,
    antiRollMult: 1.35,
    tcsStrength: 0.10, // Minimal intervention: allows controlled wheelspin & slides
    escStrength: 0.12,
    yawDampNormal: 1.35,
    fuelBurnMult: 1.42,
    wearRateMult: 1.65,
  },
};

export const DRIVING_MODE_ORDER = ['NORMAL', 'SPORT', 'RACE'];

/**
 * Manages active driving mode state, throttle mapping, TCS/ESC calculations,
 * and smooth runtime switching without altering speed or vehicle position.
 */
export class DrivingModeController {
  constructor(initialMode = 'NORMAL') {
    this.modeId = DRIVING_MODES[initialMode] ? initialMode : 'NORMAL';
  }

  get config() {
    return DRIVING_MODES[this.modeId];
  }

  setMode(modeId) {
    if (!DRIVING_MODES[modeId]) return false;
    this.modeId = modeId;
    return true;
  }

  cycleMode() {
    const idx = DRIVING_MODE_ORDER.indexOf(this.modeId);
    this.modeId = DRIVING_MODE_ORDER[(idx + 1) % DRIVING_MODE_ORDER.length];
    return this.modeId;
  }

  /**
   * Maps raw [0..1] pedal input via the mode's pedal curve.
   * Never exceeds 1.0 (no artificial horsepower gain).
   */
  mapThrottle(rawThrottle) {
    const clamped = Math.max(0, Math.min(1, rawThrottle));
    if (clamped <= 0) return 0;
    return Math.pow(clamped, this.config.throttleExponent);
  }

  /**
   * Traction Control System (TCS): limits excess longitudinal drive torque
   * when rear/driven wheels exceed peak slip threshold (unless handbrake is pulled).
   */
  computeTractionControlFactor(maxRearSlipAngle, handbrakeEngaged) {
    if (handbrakeEngaged) return 1.0;
    const strength = this.config.tcsStrength;
    if (strength <= 0.05 || maxRearSlipAngle < 0.14) return 1.0;
    const excess = Math.min(1, (maxRearSlipAngle - 0.14) / 0.25);
    return Math.max(0.32, 1.0 - excess * strength * 0.65);
  }

  /**
   * Electronic Stability Control (ESC): applies gentle counter-yaw damping
   * when lateral slip grows large and handbrake is NOT actively drifting a moving grounded car.
   */
  computeStabilityYawDamping(maxSlipAngle, handbrakeEngaged, groundedWheels = 4, absForward = 10) {
    if (handbrakeEngaged && groundedWheels > 0 && absForward > 2.5) return 0.35;
    const base = this.config.yawDampNormal;
    if (maxSlipAngle > 0.16) {
      return base + this.config.escStrength * Math.min(1.5, (maxSlipAngle - 0.16) * 5.0);
    }
    return base;
  }
}
