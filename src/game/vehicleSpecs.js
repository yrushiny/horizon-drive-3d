/**
 * Physically grounded vehicle specification presets and upgrade modifiers.
 * Changing vehicle or workshop upgrades alters real mass, torque curve,
 * gearing, suspension height/stiffness, tire grip, brake force, and aero downforce.
 */

export const VEHICLE_SPECS = {
  gt_coupe: {
    id: 'gt_coupe',
    name: 'Apex 458 GT',
    category: 'Sports Coupe',
    glbUrl: './models/ferrari.glb',
    glbKind: 'ferrari',
    price: 0,
    horsepower: 460,
    defaultColor: '#d9301c',
    mass: 1420,
    cgHeight: 0.48,
    wheelbase: 2.72,
    trackWidth: 1.94,
    drivetrain: 'RWD',
    frontWeightDist: 0.52,

    idleRpm: 900,
    redlineRpm: 7600,
    upshiftRpm: 6950,
    downshiftRpm: 2900,
    maxRpm: 7900,
    shiftDuration: 0.16,
    torqueCurve: [
      [900, 260],
      [2000, 390],
      [3500, 510],
      [5000, 585],
      [6200, 560],
      [7200, 485],
      [7800, 390],
    ],
    engineBrakeFactor: 0.18,

    gearRatios: [3.62, 2.28, 1.58, 1.21, 0.96, 0.78],
    reverseRatio: 3.35,
    finalDrive: 3.73,
    drivetrainEfficiency: 0.88,

    maxBrakeForce: 22500,
    brakeBiasFront: 0.64,
    handbrakeForce: 14500,

    wheelRadius: 0.36,
    suspensionRestLength: 0.50,
    suspensionStiffness: 34000,
    suspensionDamping: 4800,
    antiRollStiffness: 14500,

    tireGripMu: 1.42,
    frontCorneringStiffness: 11.2,
    rearCorneringStiffness: 15.8,
    handbrakeRearGripMult: 0.24,
    loadSensitivity: 0.00010,

    maxSteerAngleLowSpeed: 0.54,
    maxSteerAngleHighSpeed: 0.14,
    steerRate: 4.8,
    steerReturnRate: 9.5,

    aeroDragArea: 0.72,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.42,
    rollingResistanceCoeff: 0.014,

    fuelCapacityLiters: 65,
    fuelBurnRate: 0.00042,
  },

  drift_rx: {
    id: 'drift_rx',
    name: 'Kurogane Rally RS',
    category: 'Rally Hatchback',
    glbUrl: './models/rally_hatch.glb',
    glbKind: 'mint',
    glbLength: 4.32,
    glbRotateY: Math.PI,
    price: 38000,
    horsepower: 420,
    defaultColor: '#2563eb',
    mass: 1260,
    cgHeight: 0.45,
    wheelbase: 2.60,
    trackWidth: 1.90,
    drivetrain: 'RWD',
    frontWeightDist: 0.53,

    idleRpm: 950,
    redlineRpm: 8200,
    upshiftRpm: 7600,
    downshiftRpm: 3100,
    maxRpm: 8500,
    shiftDuration: 0.14,
    torqueCurve: [
      [950, 230],
      [2500, 360],
      [4200, 495],
      [6000, 540],
      [7400, 515],
      [8400, 420],
    ],
    engineBrakeFactor: 0.20,

    gearRatios: [3.75, 2.38, 1.66, 1.26, 0.99, 0.81],
    reverseRatio: 3.45,
    finalDrive: 3.90,
    drivetrainEfficiency: 0.89,

    maxBrakeForce: 21500,
    brakeBiasFront: 0.65,
    handbrakeForce: 15500,

    wheelRadius: 0.35,
    suspensionRestLength: 0.48,
    suspensionStiffness: 32500,
    suspensionDamping: 4600,
    antiRollStiffness: 15000,

    tireGripMu: 1.38,
    frontCorneringStiffness: 11.8,
    rearCorneringStiffness: 14.2,
    handbrakeRearGripMult: 0.20,
    loadSensitivity: 0.00010,

    maxSteerAngleLowSpeed: 0.58,
    maxSteerAngleHighSpeed: 0.15,
    steerRate: 5.2,
    steerReturnRate: 9.8,

    aeroDragArea: 0.69,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.35,
    rollingResistanceCoeff: 0.013,

    fuelCapacityLiters: 58,
    fuelBurnRate: 0.00040,
  },

  jdm_tuner: {
    id: 'jdm_tuner',
    name: 'Kurogane GT-X',
    category: 'JDM Sports Coupe',
    glbUrl: './models/jdm_tuner.glb',
    glbKind: 'mint',
    glbLength: 4.48,
    glbRotateY: Math.PI,
    price: 48000,
    horsepower: 445,
    defaultColor: '#e2e8f0',
    mass: 1360,
    cgHeight: 0.45,
    wheelbase: 2.66,
    trackWidth: 1.92,
    drivetrain: 'RWD',
    frontWeightDist: 0.53,
    idleRpm: 900,
    redlineRpm: 7900,
    upshiftRpm: 7300,
    downshiftRpm: 3000,
    maxRpm: 8200,
    shiftDuration: 0.14,
    torqueCurve: [[900, 250], [2400, 385], [4200, 515], [6000, 555], [7400, 505], [8100, 410]],
    engineBrakeFactor: 0.19,
    gearRatios: [3.68, 2.32, 1.62, 1.23, 0.97, 0.79],
    reverseRatio: 3.38,
    finalDrive: 3.82,
    drivetrainEfficiency: 0.89,
    maxBrakeForce: 23000,
    brakeBiasFront: 0.65,
    handbrakeForce: 15500,
    wheelRadius: 0.36,
    suspensionRestLength: 0.49,
    suspensionStiffness: 34500,
    suspensionDamping: 4800,
    antiRollStiffness: 15000,
    tireGripMu: 1.44,
    frontCorneringStiffness: 11.6,
    rearCorneringStiffness: 15.6,
    handbrakeRearGripMult: 0.22,
    loadSensitivity: 0.00010,
    maxSteerAngleLowSpeed: 0.56,
    maxSteerAngleHighSpeed: 0.15,
    steerRate: 5.1,
    steerReturnRate: 9.7,
    aeroDragArea: 0.69,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.44,
    rollingResistanceCoeff: 0.013,
    fuelCapacityLiters: 62,
    fuelBurnRate: 0.00041,
  },

  modern_muscle: {
    id: 'modern_muscle',
    name: 'Titan V8 Muscle',
    category: 'Muscle Car',
    glbUrl: './models/muscle_car.glb',
    glbKind: 'mint',
    glbLength: 4.74,
    glbRotateY: Math.PI,
    price: 54000,
    horsepower: 580,
    defaultColor: '#ff5a1f',
    mass: 1710,
    cgHeight: 0.50,
    wheelbase: 2.78,
    trackWidth: 1.98,
    drivetrain: 'RWD',
    frontWeightDist: 0.55,
    idleRpm: 750,
    redlineRpm: 6700,
    upshiftRpm: 6200,
    downshiftRpm: 2500,
    maxRpm: 7000,
    shiftDuration: 0.18,
    torqueCurve: [[750, 410], [2000, 590], [3600, 725], [5000, 740], [6100, 645], [6900, 520]],
    engineBrakeFactor: 0.21,
    gearRatios: [3.55, 2.24, 1.54, 1.18, 0.94, 0.74],
    reverseRatio: 3.30,
    finalDrive: 3.55,
    drivetrainEfficiency: 0.87,
    maxBrakeForce: 24500,
    brakeBiasFront: 0.66,
    handbrakeForce: 16200,
    wheelRadius: 0.37,
    suspensionRestLength: 0.51,
    suspensionStiffness: 35000,
    suspensionDamping: 5000,
    antiRollStiffness: 13800,
    tireGripMu: 1.38,
    frontCorneringStiffness: 10.6,
    rearCorneringStiffness: 14.4,
    handbrakeRearGripMult: 0.20,
    loadSensitivity: 0.00011,
    maxSteerAngleLowSpeed: 0.53,
    maxSteerAngleHighSpeed: 0.13,
    steerRate: 4.4,
    steerReturnRate: 8.6,
    aeroDragArea: 0.80,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.30,
    rollingResistanceCoeff: 0.015,
    fuelCapacityLiters: 72,
    fuelBurnRate: 0.00054,
  },

  coupe_suv: {
    id: 'coupe_suv',
    name: 'Horizon RS Coupe SUV',
    category: 'Sport Coupe SUV',
    glbUrl: './models/coupe_suv.glb',
    glbKind: 'mint',
    glbLength: 4.82,
    glbRotateY: Math.PI,
    price: 64000,
    horsepower: 540,
    defaultColor: '#b91c1c',
    mass: 2040,
    cgHeight: 0.62,
    wheelbase: 2.88,
    trackWidth: 2.02,
    drivetrain: 'RWD',
    frontWeightDist: 0.53,
    idleRpm: 780,
    redlineRpm: 6600,
    upshiftRpm: 6050,
    downshiftRpm: 2400,
    maxRpm: 6900,
    shiftDuration: 0.20,
    torqueCurve: [[780, 380], [2000, 560], [3600, 690], [4900, 675], [6000, 580], [6800, 470]],
    engineBrakeFactor: 0.21,
    gearRatios: [3.85, 2.40, 1.64, 1.22, 0.95, 0.76],
    reverseRatio: 3.45,
    finalDrive: 3.85,
    drivetrainEfficiency: 0.86,
    maxBrakeForce: 26800,
    brakeBiasFront: 0.63,
    handbrakeForce: 16800,
    wheelRadius: 0.41,
    suspensionRestLength: 0.56,
    suspensionStiffness: 38500,
    suspensionDamping: 5500,
    antiRollStiffness: 12800,
    tireGripMu: 1.32,
    frontCorneringStiffness: 10.8,
    rearCorneringStiffness: 14.8,
    handbrakeRearGripMult: 0.26,
    loadSensitivity: 0.00011,
    maxSteerAngleLowSpeed: 0.52,
    maxSteerAngleHighSpeed: 0.13,
    steerRate: 4.3,
    steerReturnRate: 8.4,
    aeroDragArea: 1.04,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.22,
    rollingResistanceCoeff: 0.017,
    fuelCapacityLiters: 85,
    fuelBurnRate: 0.00052,
  },

  suv: {
    id: 'suv',
    name: 'Atlas Trail V8 SUV',
    category: 'Luxury Trail SUV',
    glbUrl: './models/suv.glb',
    glbKind: 'mint',
    glbLength: 4.92,
    glbRotateY: Math.PI,
    price: 62000,
    horsepower: 490,
    defaultColor: '#e2e8f0',
    mass: 2150,
    cgHeight: 0.68,
    wheelbase: 2.95,
    trackWidth: 2.02,
    drivetrain: 'RWD',
    frontWeightDist: 0.54,

    idleRpm: 750,
    redlineRpm: 6200,
    upshiftRpm: 5600,
    downshiftRpm: 2200,
    maxRpm: 6500,
    shiftDuration: 0.24,
    torqueCurve: [
      [750, 340],
      [1800, 510],
      [3200, 640],
      [4500, 620],
      [5600, 530],
      [6400, 420],
    ],
    engineBrakeFactor: 0.22,

    gearRatios: [3.95, 2.46, 1.68, 1.24, 0.96, 0.76],
    reverseRatio: 3.55,
    finalDrive: 3.92,
    drivetrainEfficiency: 0.85,

    maxBrakeForce: 26500,
    brakeBiasFront: 0.62,
    handbrakeForce: 16500,

    wheelRadius: 0.42,
    suspensionRestLength: 0.58,
    suspensionStiffness: 38000,
    suspensionDamping: 5400,
    antiRollStiffness: 11000,

    tireGripMu: 1.24,
    frontCorneringStiffness: 10.2,
    rearCorneringStiffness: 13.8,
    handbrakeRearGripMult: 0.28,
    loadSensitivity: 0.00012,

    maxSteerAngleLowSpeed: 0.52,
    maxSteerAngleHighSpeed: 0.13,
    steerRate: 4.0,
    steerReturnRate: 7.8,

    aeroDragArea: 1.18,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.12,
    rollingResistanceCoeff: 0.018,

    fuelCapacityLiters: 88,
    fuelBurnRate: 0.00055,
  },

  vipera_s8: {
    id: 'vipera_s8',
    name: 'Vipera GT-R Track',
    category: 'Track Hypercar',
    glbUrl: './models/hypercar.glb',
    glbKind: 'mint',
    glbLength: 4.62,
    glbRotateY: Math.PI,
    price: 85000,
    horsepower: 740,
    defaultColor: '#f59e0b',
    mass: 1340,
    cgHeight: 0.43,
    wheelbase: 2.74,
    trackWidth: 1.98,
    drivetrain: 'RWD',
    frontWeightDist: 0.47,

    idleRpm: 1000,
    redlineRpm: 8400,
    upshiftRpm: 7850,
    downshiftRpm: 3200,
    maxRpm: 8700,
    shiftDuration: 0.11,
    torqueCurve: [
      [1000, 320],
      [2500, 480],
      [4200, 635],
      [6000, 710],
      [7500, 680],
      [8500, 560],
    ],
    engineBrakeFactor: 0.19,

    gearRatios: [3.40, 2.18, 1.52, 1.16, 0.92, 0.74],
    reverseRatio: 3.25,
    finalDrive: 3.65,
    drivetrainEfficiency: 0.91,

    maxBrakeForce: 26500,
    brakeBiasFront: 0.65,
    handbrakeForce: 16000,

    wheelRadius: 0.36,
    suspensionRestLength: 0.46,
    suspensionStiffness: 38500,
    suspensionDamping: 5400,
    antiRollStiffness: 16500,

    tireGripMu: 1.54,
    frontCorneringStiffness: 12.0,
    rearCorneringStiffness: 17.0,
    handbrakeRearGripMult: 0.24,
    loadSensitivity: 0.00009,

    maxSteerAngleLowSpeed: 0.52,
    maxSteerAngleHighSpeed: 0.13,
    steerRate: 5.0,
    steerReturnRate: 9.8,

    aeroDragArea: 0.66,
    airDensity: 1.225,
    aeroDownforceCoeff: 0.62,
    rollingResistanceCoeff: 0.013,

    fuelCapacityLiters: 70,
    fuelBurnRate: 0.00048,
  },
};

export const DEFAULT_CUSTOMIZATION = {
  paintColor: '#d9301c',
  wheelDesign: 'sport_5', // 'sport_5' | 'mesh_10' | 'track_dish' | 'offroad'
  tireCompound: 'standard', // 'standard' | 'sport' | 'offroad'
  spoiler: 'stock',       // 'stock' | 'carbon_gt' | 'ducktail' | 'none'
  bodyKit: 'stock',       // 'stock' | 'wide'
  rideHeight: 'stock',    // 'lowered' | 'stock' | 'lifted'
  engineStage: 0,         // 0..3
  brakeStage: 0,          // 0..2
};

export const PAINT_OPTIONS = [
  { name: 'Crimson', hex: '#d9301c' },
  { name: 'Cobalt', hex: '#2563eb' },
  { name: 'Solar Gold', hex: '#f59e0b' },
  { name: 'Pearl White', hex: '#e2e8f0' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Obsidian', hex: '#1e293b' },
  { name: 'Horizon Orange', hex: '#ff5a1f' },
  { name: 'Royal Violet', hex: '#7c3aed' },
];

export const TIRE_COMPOUNDS = {
  standard: { label: 'Standard Tires', gripMult: 1.0, price: 0 },
  sport: { label: 'Sports Tires', gripMult: 1.0, price: 4500 },
  offroad: { label: 'Off-Road Tires', gripMult: 1.0, price: 6200 },
};

export const SPOILER_OPTIONS = {
  stock: { label: 'Stock Wing', aeroMult: 1.0, price: 0 },
  carbon_gt: { label: 'Carbon GT Wing', aeroMult: 1.38, price: 6500 },
  ducktail: { label: 'Ducktail Lip', aeroMult: 0.85, price: 3200 },
  none: { label: 'Spoiler Delete', aeroMult: 0.55, price: 1000 },
};

export const BODYKIT_OPTIONS = {
  stock: { label: 'Stock Aero', price: 0 },
  wide: { label: 'Widebody & Splitter', price: 8500 },
};

export const WHEEL_OPTIONS = {
  sport_5: { label: '5-Spoke Sport', price: 0 },
  mesh_10: { label: '10-Spoke Mesh', price: 3800 },
  track_dish: { label: 'Deep-Dish Track', price: 5500 },
  offroad: { label: '6-Spoke Trail', price: 4200 },
};

export const RIDE_HEIGHT_OPTIONS = {
  lowered: { label: 'Lowered (-6 cm)', restDelta: -0.06, stiffMult: 1.14, price: 3500 },
  stock: { label: 'Stock Suspension', restDelta: 0.0, stiffMult: 1.0, price: 0 },
  lifted: { label: 'Lifted (+8 cm)', restDelta: 0.08, stiffMult: 0.92, price: 3800 },
};

export const ENGINE_STAGES = [
  { stage: 0, label: 'Stock Engine', torqueMult: 1.0, price: 0 },
  { stage: 1, label: 'Stage 1 ECU (+12%)', torqueMult: 1.12, price: 6000 },
  { stage: 2, label: 'Stage 2 Twin-Turbo (+24%)', torqueMult: 1.24, price: 14000 },
  { stage: 3, label: 'Stage 3 Race Build (+38%)', torqueMult: 1.38, price: 24000 },
];

export const BRAKE_STAGES = [
  { stage: 0, label: 'Stock Brakes', brakeMult: 1.0, price: 0 },
  { stage: 1, label: 'Slotted Sport (+18%)', brakeMult: 1.18, price: 4200 },
  { stage: 2, label: 'Carbon Ceramic (+35%)', brakeMult: 1.35, price: 10500 },
];

/**
 * Merges base vehicle spec with active workshop customization & performance upgrades.
 */
export function buildEffectiveSpec(vehicleId, mods = DEFAULT_CUSTOMIZATION) {
  const base = VEHICLE_SPECS[vehicleId] || VEHICLE_SPECS.gt_coupe;
  const tireId =
    mods.tireCompound === 'street'
      ? 'standard'
      : mods.tireCompound === 'slick'
        ? 'sport'
        : mods.tireCompound || 'standard';
  const spoiler = SPOILER_OPTIONS[mods.spoiler] || SPOILER_OPTIONS.stock;
  const height = RIDE_HEIGHT_OPTIONS[mods.rideHeight] || RIDE_HEIGHT_OPTIONS.stock;
  const eng = ENGINE_STAGES[mods.engineStage] || ENGINE_STAGES[0];
  const brk = BRAKE_STAGES[mods.brakeStage] || BRAKE_STAGES[0];

  return {
    ...base,
    tireType: tireId,
    horsepower: Math.round(base.horsepower * eng.torqueMult),
    torqueCurve: base.torqueCurve.map(([r, t]) => [r, t * eng.torqueMult]),
    maxBrakeForce: base.maxBrakeForce * brk.brakeMult,
    aeroDownforceCoeff: base.aeroDownforceCoeff * spoiler.aeroMult,
    suspensionRestLength: base.suspensionRestLength + height.restDelta,
    suspensionStiffness: base.suspensionStiffness * height.stiffMult,
  };
}

/**
 * Evaluates engine torque (Nm) at a given RPM using linear interpolation
 * along the vehicle's torque curve.
 */
export function sampleTorqueCurve(spec, rpm) {
  const curve = spec.torqueCurve;
  if (rpm <= curve[0][0]) return curve[0][1];
  const last = curve[curve.length - 1];
  if (rpm >= last[0]) return last[1];

  for (let i = 0; i < curve.length - 1; i++) {
    const [r0, t0] = curve[i];
    const [r1, t1] = curve[i + 1];
    if (rpm >= r0 && rpm <= r1) {
      const alpha = (rpm - r0) / (r1 - r0);
      return t0 + (t1 - t0) * alpha;
    }
  }
  return last[1];
}
