import * as THREE from 'three';

/**
 * Interactive Freeze-Frame Photo Mode (O key or ☰ MENU -> PHOTO):
 * - Freezes physics, traffic & time drift
 * - Free-orbit mouse/touch camera around the car + scroll zoom + WASD/QE pan
 * - Live FOV, Exposure & Time-of-Day sliders
 * - One-click clean PNG screenshot export (automatically hides HUD!)
 */
export class PhotoModeController {
  constructor(camera, renderer, environment, onRenderOnce, onExit) {
    this.camera = camera;
    this.renderer = renderer;
    this.environment = environment;
    this.onRenderOnce = onRenderOnce;
    this.onExit = onExit;

    this.active = false;
    this.uiHidden = false;
    this.yaw = 0.55;
    this.pitch = 0.22;
    this.dist = 7.2;
    this.target = new THREE.Vector3();
    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._savedFov = 58;
    this._savedExposure = 1.05;
    this._savedSpeed = 1 / 75;

    this.panel = document.getElementById('photo-mode-panel');
    this.fovInput = document.getElementById('pm-fov');
    this.expInput = document.getElementById('pm-exposure');
    this.timeInput = document.getElementById('pm-time');
    this.snapBtn = document.getElementById('pm-snap');
    this.hideBtn = document.getElementById('pm-hide');
    this.exitBtn = document.getElementById('pm-exit');

    this._onPointerDown = (e) => {
      if (!this.active || this.panel?.contains(e.target)) return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    };
    this._onPointerMove = (e) => {
      if (!this.active || !this._dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.yaw -= dx * 0.007;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, -0.08, 1.38);
      this._applyCamera();
    };
    this._onPointerUp = () => {
      this._dragging = false;
    };
    this._onWheel = (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.dist = THREE.MathUtils.clamp(this.dist + e.deltaY * 0.008, 2.8, 36.0);
      this._applyCamera();
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('wheel', this._onWheel, { passive: false });

    this.fovInput?.addEventListener('input', () => {
      this.camera.fov = Number(this.fovInput.value);
      this.camera.updateProjectionMatrix();
    });
    this.expInput?.addEventListener('input', () => {
      this.renderer.toneMappingExposure = Number(this.expInput.value);
    });
    this.timeInput?.addEventListener('input', () => {
      if (this.environment) {
        this.environment.setState(Number(this.timeInput.value), this.environment.weather);
      }
    });
    this.hideBtn?.addEventListener('click', () => {
      this.uiHidden = !this.uiHidden;
      this.panel?.classList.toggle('pm-minimized', this.uiHidden);
      if (this.hideBtn) this.hideBtn.textContent = this.uiHidden ? 'SHOW UI' : 'HIDE UI';
    });
    this.snapBtn?.addEventListener('click', () => this.capturePNG());
    this.exitBtn?.addEventListener('click', () => this.exit());
  }

  enter(carPos, carQuat) {
    if (this.active) return;
    this.active = true;
    this.uiHidden = false;
    this._savedFov = this.camera.fov;
    this._savedExposure = this.renderer.toneMappingExposure;
    if (this.environment) {
      this._savedSpeed = this.environment.timeSpeed;
      this.environment.timeSpeed = 0; // Freeze sun & cloud drift!
    }

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(carQuat);
    this.target.copy(carPos).add(new THREE.Vector3(0, 0.85, 0));
    this.yaw = Math.atan2(-fwd.x, -fwd.z) + 0.52;
    this.pitch = 0.22;
    this.dist = 6.8;

    if (this.fovInput) this.fovInput.value = String(Math.round(this.camera.fov));
    if (this.expInput) this.expInput.value = String(this.renderer.toneMappingExposure.toFixed(2));
    if (this.timeInput && this.environment) this.timeInput.value = String(this.environment.timeOfDay.toFixed(2));

    document.body.classList.add('photo-mode-active');
    this.panel?.classList.remove('hidden', 'pm-minimized');
    this._applyCamera();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this._dragging = false;
    this.camera.fov = this._savedFov;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = this._savedExposure;
    if (this.environment) {
      this.environment.timeSpeed = this._savedSpeed;
    }
    document.body.classList.remove('photo-mode-active');
    this.panel?.classList.add('hidden');
    if (this.onExit) this.onExit();
  }

  toggle(carPos, carQuat) {
    if (this.active) this.exit();
    else this.enter(carPos, carQuat);
    return this.active;
  }

  _applyCamera() {
    const cx = this.target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist;
    const cy = Math.max(0.45, this.target.y + Math.sin(this.pitch) * this.dist);
    const cz = this.target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
  }

  capturePNG() {
    const wasHidden = this.panel?.classList.contains('hidden');
    if (this.panel) this.panel.classList.add('hidden');
    try {
      this.onRenderOnce?.();
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `horizon-drive-${Date.now()}.png`;
      a.click();
    } catch {
      // Ignore canvas security/context errors
    } finally {
      if (this.panel && !wasHidden) this.panel.classList.remove('hidden');
    }
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('wheel', this._onWheel);
  }
}
