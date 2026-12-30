/**
 * Procedural Web Audio Engine & Environmental Soundscape (zero external files!):
 * - Per-car RPM harmonics (inline-4, JDM turbo + spool/BOV flutter, V8 muscle, flat-plane exotic, SUV)
 * - Shift cut/pop + lift-off exhaust crackle in SPORT/RACE mode
 * - Surface-aware tire screech, gravel/sand/grass crunch, wet asphalt hiss
 * - Speed-scaled wind rush, ambient rain patter, and traffic pass-by Doppler whoosh!
 * - Safe autoplay unlock on first user interaction; independent mute/volume from Radio.
 */

const ENGINE_PROFILES = {
  rally_hatch: { f0: 46, fTop: 185, osc2Ratio: 2.0, type1: 'sawtooth', type2: 'triangle', filterQ: 2.4, turbo: 0.45, crackle: 0.65 },
  jdm_tuner: { f0: 42, fTop: 215, osc2Ratio: 1.5, type1: 'sawtooth', type2: 'sawtooth', filterQ: 3.1, turbo: 1.0, crackle: 0.85 },
  muscle_car: { f0: 28, fTop: 138, osc2Ratio: 1.25, type1: 'sawtooth', type2: 'square', filterQ: 1.8, turbo: 0.0, crackle: 0.9 },
  ferrari: { f0: 54, fTop: 285, osc2Ratio: 2.0, type1: 'sawtooth', type2: 'triangle', filterQ: 3.5, turbo: 0.0, crackle: 0.95 },
  hypercar: { f0: 58, fTop: 310, osc2Ratio: 2.5, type1: 'sawtooth', type2: 'sawtooth', filterQ: 3.8, turbo: 0.75, crackle: 1.0 },
  suv: { f0: 30, fTop: 122, osc2Ratio: 1.5, type1: 'triangle', type2: 'sawtooth', filterQ: 1.4, turbo: 0.2, crackle: 0.25 },
  coupe_suv: { f0: 34, fTop: 150, osc2Ratio: 1.5, type1: 'sawtooth', type2: 'triangle', filterQ: 2.0, turbo: 0.4, crackle: 0.55 },
  drift_rx: { f0: 52, fTop: 245, osc2Ratio: 2.0, type1: 'sawtooth', type2: 'sawtooth', filterQ: 3.2, turbo: 0.85, crackle: 0.95 },
};

function makeNoiseBuffer(ctx, seconds = 2.0) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function makeDistortionCurve(amount = 14) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class ProceduralAudioEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
    this.volume = 0.55;
    this.profile = ENGINE_PROFILES.jdm_tuner;

    this._prevGear = 'N';
    this._prevThrottle = 0;
    this._boost = 0;
    this._popCooldown = 0;
    this._whooshCooldown = 0;
    this._lastClosestAgent = -1;
    this._onUnlockBound = () => this.unlock();
    window.addEventListener('pointerdown', this._onUnlockBound, { once: true, passive: true });
    window.addEventListener('keydown', this._onUnlockBound, { once: true, passive: true });
    window.addEventListener('touchstart', this._onUnlockBound, { once: true, passive: true });
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(ctx.destination);

      // Engine harmonic synth chain
      this.osc1 = ctx.createOscillator();
      this.osc2 = ctx.createOscillator();
      this.subOsc = ctx.createOscillator();
      this.subOsc.type = 'triangle';
      this.osc1Gain = ctx.createGain();
      this.osc2Gain = ctx.createGain();
      this.subGain = ctx.createGain();
      this.osc1Gain.gain.value = 0.24;
      this.osc2Gain.gain.value = 0.14;
      this.subGain.gain.value = 0.18;

      this.engineShaper = ctx.createWaveShaper();
      this.engineShaper.curve = makeDistortionCurve(12);
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 340;
      this.engineFilter.Q.value = 2.5;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.osc1.connect(this.osc1Gain).connect(this.engineShaper);
      this.osc2.connect(this.osc2Gain).connect(this.engineShaper);
      this.subOsc.connect(this.subGain).connect(this.engineShaper);
      this.engineShaper.connect(this.engineFilter).connect(this.engineGain).connect(this.masterGain);

      // Turbo spool whistle oscillator
      this.turboOsc = ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboGain = ctx.createGain();
      this.turboGain.gain.value = 0.0;
      this.turboOsc.connect(this.turboGain).connect(this.masterGain);

      // Shared white noise buffer for tires, off-road gravel, rain, wind & pops
      this.noiseBuf = makeNoiseBuffer(ctx, 2.0);

      const makeLoopNoise = (type, freq, Q) => {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        const filt = ctx.createBiquadFilter();
        filt.type = type;
        filt.frequency.value = freq;
        filt.Q.value = Q;
        const gain = ctx.createGain();
        gain.gain.value = 0.0;
        src.connect(filt).connect(gain).connect(this.masterGain);
        src.start();
        return { filt, gain };
      };

      this.tireNoise = makeLoopNoise('bandpass', 1550, 4.2);
      this.gravelNoise = makeLoopNoise('bandpass', 760, 1.4);
      this.windNoise = makeLoopNoise('bandpass', 380, 0.8);
      this.rainNoise = makeLoopNoise('highpass', 2400, 0.7);

      this.osc1.start();
      this.osc2.start();
      this.subOsc.start();
      this.turboOsc.start();
      this._applyProfileOscs();
      this.unlocked = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {
      this.unlocked = false;
    }
  }

  _applyProfileOscs() {
    if (!this.osc1) return;
    this.osc1.type = this.profile.type1;
    this.osc2.type = this.profile.type2;
    this.engineFilter.Q.value = this.profile.filterQ;
  }

  setVehicle(vehicleId) {
    this.profile = ENGINE_PROFILES[vehicleId] || ENGINE_PROFILES.jdm_tuner;
    this._applyProfileOscs();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  _triggerExhaustPop(intensity = 0.6) {
    if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(220 + Math.random() * 140, now);
    filt.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095 + Math.random() * 0.05);
    src.connect(filt).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  _triggerBlowOff(intensity = 0.7) {
    if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(3400, now);
    filt.frequency.exponentialRampToValueAtTime(1100, now + 0.24);
    filt.Q.value = 2.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11 * intensity, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(filt).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  _triggerDopplerWhoosh(relSpeedMs) {
    if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(680 + relSpeedMs * 10, now);
    filt.frequency.exponentialRampToValueAtTime(180, now + 0.42);
    filt.Q.value = 1.3;
    const g = this.ctx.createGain();
    const peak = Math.min(0.18, relSpeedMs * 0.0038);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    src.connect(filt).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.46);
  }

  update(dt, vehicle, input, weather = 'CLEAR', driveMode = 'NORMAL', trafficAgents = null) {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running' || !vehicle) return;
    const now = this.ctx.currentTime;
    const p = this.profile;
    const throttle = input?.throttle || 0;
    const rpmNorm = Math.max(0.08, Math.min(1.05, vehicle.rpmNormalized ?? 0.12));
    const speedAbs = Math.abs(vehicle.forwardSpeed || 0);

    // 1. Engine pitch & harmonics scaled smoothly by RPM
    const baseFreq = p.f0 + (p.fTop - p.f0) * Math.pow(rpmNorm, 1.08);
    const shiftDip = vehicle.isShifting ? 0.72 : 1.0;
    this.osc1.frequency.setTargetAtTime(baseFreq * shiftDip, now, 0.025);
    this.osc2.frequency.setTargetAtTime(baseFreq * p.osc2Ratio * shiftDip, now, 0.025);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5 * shiftDip, now, 0.03);

    const engVol = (0.10 + throttle * 0.16 + rpmNorm * 0.12) * (vehicle.isShifting ? 0.52 : 1.0);
    this.engineGain.gain.setTargetAtTime(engVol, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(280 + rpmNorm * 1450 + throttle * 650, now, 0.04);

    // 2. Turbo spool whistle & blow-off flutter on lift-off!
    const targetBoost = p.turbo > 0 ? Math.max(0, throttle * (rpmNorm - 0.30) * 1.45) : 0;
    const boostDrop = this._boost - targetBoost;
    this._boost += (targetBoost - this._boost) * Math.min(1, dt * 4.5);
    this.turboOsc.frequency.setTargetAtTime(1400 + this._boost * 2400, now, 0.04);
    this.turboGain.gain.setTargetAtTime(this._boost * 0.022 * p.turbo, now, 0.04);

    if (p.turbo > 0.25 && this._prevThrottle > 0.55 && throttle < 0.15 && boostDrop > 0.15) {
      this._triggerBlowOff(p.turbo * Math.min(1, this._boost + 0.35));
    }

    // 3. Shift cuts & SPORT/RACE lift-off exhaust crackle pops
    this._popCooldown = Math.max(0, this._popCooldown - dt);
    if (vehicle.gear !== this._prevGear && vehicle.gear !== 'N' && this._prevGear !== 'N') {
      if (driveMode !== 'NORMAL' && rpmNorm > 0.55) {
        this._triggerExhaustPop(p.crackle * (driveMode === 'RACE' ? 1.0 : 0.65));
      }
      this._prevGear = vehicle.gear;
    } else if (vehicle.gear !== this._prevGear) {
      this._prevGear = vehicle.gear;
    }
    if (
      driveMode !== 'NORMAL' &&
      this._prevThrottle > 0.5 &&
      throttle < 0.1 &&
      rpmNorm > 0.48 &&
      this._popCooldown <= 0
    ) {
      this._triggerExhaustPop(p.crackle * (driveMode === 'RACE' ? 0.85 : 0.5));
      this._popCooldown = 0.22 + Math.random() * 0.26;
    }
    this._prevThrottle = throttle;

    // 4. Tire screech + off-road gravel/grass crunch + rain hiss
    let maxSkid = 0;
    let offroadCount = 0;
    const wheels = vehicle.wheelStates || [];
    for (let i = 0; i < wheels.length; i++) {
      const ws = wheels[i];
      if (!ws.grounded) continue;
      if (ws.skidIntensity > maxSkid) maxSkid = ws.skidIntensity;
      if (ws.surfaceType !== 'asphalt' && ws.surfaceType !== 'wet_asphalt') offroadCount++;
    }
    const isOffroad = offroadCount >= 2;
    const screechGain = speedAbs > 2.5 && !isOffroad ? Math.min(0.16, maxSkid * 0.18) : 0;
    this.tireNoise.gain.gain.setTargetAtTime(screechGain, now, 0.04);
    this.tireNoise.filt.frequency.setTargetAtTime(1250 + Math.min(1, maxSkid) * 650, now, 0.04);

    const gravGain = isOffroad && speedAbs > 1.0 ? Math.min(0.16, speedAbs * 0.008) : 0;
    this.gravelNoise.gain.gain.setTargetAtTime(gravGain, now, 0.05);
    this.gravelNoise.filt.frequency.setTargetAtTime(520 + Math.min(1400, speedAbs * 30), now, 0.05);

    // 5. Speed-scaled wind rush + ambient rain patter
    const windAmt = Math.min(0.12, Math.pow(speedAbs / 55, 1.5) * 0.11);
    this.windNoise.gain.gain.setTargetAtTime(windAmt, now, 0.06);
    this.windNoise.filt.frequency.setTargetAtTime(260 + speedAbs * 14, now, 0.06);

    const rainAmt = weather === 'RAIN' ? 0.055 + Math.min(0.05, speedAbs * 0.0016) : 0;
    this.rainNoise.gain.gain.setTargetAtTime(rainAmt, now, 0.15);

    // 6. Traffic pass-by Doppler whoosh!
    this._whooshCooldown = Math.max(0, this._whooshCooldown - dt);
    if (trafficAgents && speedAbs > 10 && this._whooshCooldown <= 0) {
      const pPos = vehicle.position;
      for (let i = 0; i < trafficAgents.length; i++) {
        const a = trafficAgents[i];
        const dx = a.x - pPos.x;
        const dz = a.z - pPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 121 && i !== this._lastClosestAgent) { // < 11m pass-by
          this._triggerDopplerWhoosh(speedAbs + (a.speed || 0) * 0.5);
          this._lastClosestAgent = i;
          this._whooshCooldown = 0.65;
          break;
        }
      }
    }
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onUnlockBound);
    window.removeEventListener('keydown', this._onUnlockBound);
    window.removeEventListener('touchstart', this._onUnlockBound);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
