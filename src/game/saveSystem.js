import { DEFAULT_CUSTOMIZATION, VEHICLE_SPECS } from './vehicleSpecs.js';

const SAVE_KEY = 'horizon_drive_save_v1';

export function createDefaultSaveState() {
  return {
    credits: 125000,
    ownedVehicles: ['gt_coupe'],
    currentVehicleId: 'gt_coupe',
    vehicleMods: {
      gt_coupe: { ...DEFAULT_CUSTOMIZATION },
    },
    vehicleStatus: {
      gt_coupe: { condition: 100, fuel: 1.0 },
    },
    timeOfDay: 16.5, // Warm late afternoon golden hour
    weather: 'CLEAR',
    drivingMode: 'NORMAL',
    radioVolume: 0.65,
    radioMuted: false,
    radioTrackIndex: 0,
    graphicsQuality: '',
  };
}

export function loadSaveState() {
  const fallback = createDefaultSaveState();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const owned = Array.isArray(parsed.ownedVehicles)
      ? parsed.ownedVehicles.filter((id) => Boolean(VEHICLE_SPECS[id]))
      : fallback.ownedVehicles;
    if (!owned.includes('gt_coupe')) owned.unshift('gt_coupe');

    const currentVehicleId =
      typeof parsed.currentVehicleId === 'string' && owned.includes(parsed.currentVehicleId)
        ? parsed.currentVehicleId
        : owned[0];

    const vehicleMods = {};
    for (const id of owned) {
      const baseColor = VEHICLE_SPECS[id]?.defaultColor || '#d9301c';
      const savedMods = parsed.vehicleMods?.[id] || {};
      const merged = { ...DEFAULT_CUSTOMIZATION, paintColor: baseColor, ...savedMods };
      if (merged.tireCompound === 'street') merged.tireCompound = 'standard';
      if (merged.tireCompound === 'slick') merged.tireCompound = 'sport';
      vehicleMods[id] = merged;
    }

    const vehicleStatus = {};
    for (const id of owned) {
      const st = parsed.vehicleStatus?.[id] || {};
      vehicleStatus[id] = {
        condition: typeof st.condition === 'number' ? Math.max(0, Math.min(100, st.condition)) : 100,
        fuel: typeof st.fuel === 'number' ? Math.max(0, Math.min(1, st.fuel)) : 1.0,
      };
    }

    return {
      credits: typeof parsed.credits === 'number' && parsed.credits >= 0 ? parsed.credits : fallback.credits,
      ownedVehicles: owned,
      currentVehicleId,
      vehicleMods,
      vehicleStatus,
      timeOfDay: typeof parsed.timeOfDay === 'number' ? ((parsed.timeOfDay % 24) + 24) % 24 : fallback.timeOfDay,
      weather: ['CLEAR', 'OVERCAST', 'RAIN'].includes(parsed.weather) ? parsed.weather : 'CLEAR',
      drivingMode: ['NORMAL', 'SPORT', 'RACE'].includes(parsed.drivingMode) ? parsed.drivingMode : 'NORMAL',
      radioVolume: typeof parsed.radioVolume === 'number' ? Math.max(0, Math.min(1, parsed.radioVolume)) : fallback.radioVolume,
      radioMuted: Boolean(parsed.radioMuted),
      radioTrackIndex: typeof parsed.radioTrackIndex === 'number' ? Math.max(0, Math.floor(parsed.radioTrackIndex)) : 0,
      graphicsQuality: ['HIGH', 'MEDIUM', 'LOW'].includes(parsed.graphicsQuality) ? parsed.graphicsQuality : '',
    };
  } catch {
    return fallback;
  }
}

export function writeSaveState(state) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted/incognito browsers
  }
}
