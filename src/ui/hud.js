/**
 * Driving HUD updater for speed, gear, real RPM, camera mode, fuel & condition.
 */
export class HUD {
  constructor() {
    this.root = document.getElementById('hud');
    this.speedEl = document.getElementById('hud-speed');
    this.gearEl = document.getElementById('hud-gear');
    this.rpmValueEl = document.getElementById('hud-rpm-value');
    this.rpmFillEl = document.getElementById('hud-rpm-fill');
    this.camModeEl = document.getElementById('hud-cam-mode');
    this.zoneEl = document.getElementById('hud-zone');
    this.creditsEl = document.getElementById('hud-credits');
    this.envEl = document.getElementById('hud-env');
    this.surfaceEl = document.getElementById('hud-surface');
    this.modeBadgeEl = document.getElementById('hud-drive-mode');
    this.gfxBadgeEl = document.getElementById('hud-gfx');
    this.dealerBtnEl = document.getElementById('hud-dealer-btn');
    this.trackBtnEl = document.getElementById('hud-track-btn');
    this.timeBtnEl = document.getElementById('hud-time-btn');
    this.weatherBtnEl = document.getElementById('hud-weather-btn');
    this.camBtnEl = document.getElementById('hud-cam-btn');
    this.resetBtnEl = document.getElementById('hud-reset-btn');
    this.audioBtnEl = document.getElementById('hud-audio-btn');
    this.photoBtnEl = document.getElementById('hud-photo-btn');
    this.seasonBtnEl = document.getElementById('hud-season-btn');
    this.autoWeatherBtnEl = document.getElementById('hud-auto-weather-btn');
    this.replayBtnEl = document.getElementById('hud-replay-btn');
    this.tcsBtnEl = document.getElementById('hud-tcs-btn');
    this.absBtnEl = document.getElementById('hud-abs-btn');
    this.menuBtnEl = document.getElementById('hud-menu-btn');
    this.menuPanelEl = document.getElementById('hud-menu-panel');
    this.menuCloseBtnEl = document.getElementById('hud-menu-close');
    this.menuOpen = false;
    this.lapHudEl = document.getElementById('lap-hud');
    this.lapCountEl = document.getElementById('lap-count');
    this.lapTimeEl = document.getElementById('lap-time');
    this.lapBestEl = document.getElementById('lap-best');
    this.lapCpEl = document.getElementById('lap-cp');
    this.modeBtns = document.querySelectorAll('[data-drive-mode]');
    this.interactBtn = document.getElementById('hud-interact-btn');
    this.interactTitleEl = document.getElementById('hud-interact-title');
    this.interactSubEl = document.getElementById('hud-interact-sub');
    this.toastEl = document.getElementById('hud-toast');
    this.fuelPctEl = document.getElementById('hud-fuel-pct');
    this.fuelFillEl = document.getElementById('hud-fuel-fill');
    this.condPctEl = document.getElementById('hud-cond-pct');
    this.condFillEl = document.getElementById('hud-cond-fill');

    this._lastSpeed = -1;
    this._lastGear = '';
    this._lastRpm = -1;
    this._lastFuel = -1;
    this._lastCond = -1;
    this._lastZone = '';
    this._lastCredits = -1;
    this._lastInteractId = null;
    this._lastEnvText = '';
    this._lastSurface = '';
    this._lastDriveMode = '';
    this._toastTimer = null;

    this.menuBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu();
    });
    this.menuCloseBtnEl?.addEventListener('click', () => this.setMenuOpen(false));
    this._onDocPointerDown = (e) => {
      if (!this.menuOpen) return;
      if (
        this.menuPanelEl?.contains(e.target) ||
        this.menuBtnEl?.contains(e.target)
      ) {
        return;
      }
      this.setMenuOpen(false);
    };
    document.addEventListener('pointerdown', this._onDocPointerDown);
  }

  toggleMenu() {
    this.setMenuOpen(!this.menuOpen);
  }

  setMenuOpen(open) {
    this.menuOpen = Boolean(open);
    this.menuPanelEl?.classList.toggle('hidden', !this.menuOpen);
    this.menuBtnEl?.classList.toggle('active', this.menuOpen);
    this.menuBtnEl?.setAttribute('aria-expanded', String(this.menuOpen));
  }

  onTimeClick(cb) {
    this.timeBtnEl?.addEventListener('click', cb);
  }

  onWeatherClick(cb) {
    this.weatherBtnEl?.addEventListener('click', cb);
  }

  onCameraClick(cb) {
    this.camBtnEl?.addEventListener('click', cb);
  }

  onResetClick(cb) {
    this.resetBtnEl?.addEventListener('click', cb);
  }

  onAudioClick(cb) {
    this.audioBtnEl?.addEventListener('click', cb);
  }

  setAudioState(muted) {
    if (this.audioBtnEl) {
      this.audioBtnEl.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
    }
  }

  onPhotoClick(cb) {
    this.photoBtnEl?.addEventListener('click', cb);
  }

  onSeasonClick(cb) { this.seasonBtnEl?.addEventListener('click', cb); }
  setSeasonLabel(label) { if (this.seasonBtnEl) this.seasonBtnEl.textContent = label; }
  onAutoWeatherClick(cb) { this.autoWeatherBtnEl?.addEventListener('click', cb); }
  setAutoWeatherLabel(on) { if (this.autoWeatherBtnEl) this.autoWeatherBtnEl.textContent = on ? 'AUTO SKY: ON' : 'AUTO SKY: OFF'; }
  onReplayClick(cb) { this.replayBtnEl?.addEventListener('click', cb); }
  onTcsClick(cb) { this.tcsBtnEl?.addEventListener('click', cb); }
  setTcsLabel(on) { if (this.tcsBtnEl) this.tcsBtnEl.textContent = on ? 'TCS: ON' : 'TCS: OFF'; }
  onAbsClick(cb) { this.absBtnEl?.addEventListener('click', cb); }
  setAbsLabel(on) { if (this.absBtnEl) this.absBtnEl.textContent = on ? 'ABS: ON' : 'ABS: OFF'; }

  dispose() {
    clearTimeout(this._toastTimer);
    document.removeEventListener('pointerdown', this._onDocPointerDown);
  }

  onDrivingModeClick(cb) {
    this.modeBtns?.forEach((btn) => {
      btn.addEventListener('click', () => cb(btn.dataset.driveMode));
    });
  }

  onGfxClick(cb) {
    this.gfxBadgeEl?.addEventListener('click', cb);
  }

  onDealerClick(cb) {
    this.dealerBtnEl?.addEventListener('click', cb);
  }

  onTrackClick(cb) {
    this.trackBtnEl?.addEventListener('click', cb);
  }

  updateLapHud(state) {
    if (!this.lapHudEl) return;
    if (!state || !state.onTrack) {
      this.lapHudEl.classList.add('hidden');
      return;
    }
    this.lapHudEl.classList.remove('hidden');
    const fmt = (s) => {
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      const d = Math.floor((s % 1) * 10);
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${d}`;
    };
    if (this.lapCountEl) this.lapCountEl.textContent = String(state.lapCount + 1);
    if (this.lapTimeEl) this.lapTimeEl.textContent = fmt(state.lapTime);
    if (this.lapBestEl) this.lapBestEl.textContent = state.bestLap !== null ? fmt(state.bestLap) : '--:--.-';
    if (this.lapCpEl) {
      const done = state.nextCheckpoint === 0 ? state.totalCheckpoints : state.nextCheckpoint;
      this.lapCpEl.textContent = `${done}/${state.totalCheckpoints}`;
    }
  }

  setGraphicsQuality(label) {
    if (this.gfxBadgeEl) {
      this.gfxBadgeEl.textContent = `GFX: ${label}`;
    }
  }

  setDrivingMode(modeId) {
    if (modeId === this._lastDriveMode) return;
    this._lastDriveMode = modeId;
    if (this.modeBadgeEl) {
      this.modeBadgeEl.textContent = `MODE: ${modeId}`;
      this.modeBadgeEl.dataset.mode = modeId;
    }
    this.modeBtns?.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.driveMode === modeId);
    });
  }

  setSurface(label) {
    const up = (label || 'Asphalt').toUpperCase();
    if (up !== this._lastSurface) {
      this._lastSurface = up;
      if (this.surfaceEl) this.surfaceEl.textContent = up;
    }
  }

  setEnvironment(timeStr, weather) {
    const txt = `${timeStr} · ${weather}`;
    if (txt !== this._lastEnvText) {
      this._lastEnvText = txt;
      if (this.envEl) this.envEl.textContent = txt;
    }
  }

  onInteractClick(cb) {
    this.interactBtn?.addEventListener('click', cb);
  }

  setCredits(credits) {
    const val = Math.floor(credits);
    if (val !== this._lastCredits) {
      this._lastCredits = val;
      if (this.creditsEl) this.creditsEl.textContent = `${val.toLocaleString()} CR`;
    }
  }

  setInteractLocation(loc, hidden = false) {
    if (!loc || hidden) {
      if (this._lastInteractId !== null) {
        this._lastInteractId = null;
        this.interactBtn?.classList.add('hidden');
      }
      return;
    }
    if (loc.id !== this._lastInteractId) {
      this._lastInteractId = loc.id;
      if (this.interactTitleEl) this.interactTitleEl.textContent = loc.name;
      if (this.interactSubEl) this.interactSubEl.textContent = loc.actionLabel;
      this.interactBtn?.classList.remove('hidden');
    }
  }

  showToast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl?.classList.add('hidden');
    }, 2600);
  }

  setZone(name) {
    if (name !== this._lastZone) {
      this._lastZone = name;
      if (this.zoneEl) this.zoneEl.textContent = name;
    }
  }

  show() {
    this.root?.classList.remove('hidden');
  }

  hide() {
    this.root?.classList.add('hidden');
  }

  setCameraMode(mode) {
    if (this.camModeEl) {
      this.camModeEl.textContent = `CAM: ${mode}`;
    }
  }

  update(vehicle) {
    const roundedSpeed = Math.round(vehicle.speedKmh);
    if (roundedSpeed !== this._lastSpeed) {
      this._lastSpeed = roundedSpeed;
      if (this.speedEl) this.speedEl.textContent = String(roundedSpeed);
    }

    if (vehicle.gear !== this._lastGear) {
      this._lastGear = vehicle.gear;
      if (this.gearEl) this.gearEl.textContent = vehicle.gear;
    }

    const roundedRpm = Math.round(vehicle.rpm / 25) * 25;
    if (roundedRpm !== this._lastRpm) {
      this._lastRpm = roundedRpm;
      if (this.rpmValueEl) this.rpmValueEl.textContent = String(roundedRpm);
    }

    if (this.rpmFillEl) {
      const pct = Math.round(Math.min(1, Math.max(0, vehicle.rpmNormalized)) * 100);
      this.rpmFillEl.style.width = `${pct}%`;
    }

    const fuelPct = Math.round(vehicle.fuel * 100);
    if (fuelPct !== this._lastFuel) {
      this._lastFuel = fuelPct;
      if (this.fuelPctEl) this.fuelPctEl.textContent = `${fuelPct}%`;
      if (this.fuelFillEl) this.fuelFillEl.style.width = `${fuelPct}%`;
    }

    const condPct = Math.round(vehicle.condition);
    if (condPct !== this._lastCond) {
      this._lastCond = condPct;
      if (this.condPctEl) this.condPctEl.textContent = `${condPct}%`;
      if (this.condFillEl) {
        this.condFillEl.style.width = `${condPct}%`;
        this.condFillEl.style.background =
          condPct > 60 ? '#4ade80' : condPct > 30 ? '#facc15' : '#ef4444';
      }
    }
  }
}
