/**
 * Multi-touch mobile driving controls wired to InputManager.virtual.
 * Auto-enables on touch-capable / narrow viewports and can be toggled manually.
 */
export class TouchControls {
  constructor(inputManager) {
    this.input = inputManager;
    this.hud = document.getElementById('hud');
    this.container = document.getElementById('touch-controls');
    this.toggleBtn = document.getElementById('touch-toggle-btn');

    this.leftBtn = document.getElementById('touch-left');
    this.rightBtn = document.getElementById('touch-right');
    this.gasBtn = document.getElementById('touch-gas');
    this.brakeBtn = document.getElementById('touch-brake');
    this.handbrakeBtn = document.getElementById('touch-handbrake');
    this.cameraBtn = document.getElementById('touch-camera');
    this.resetBtn = document.getElementById('touch-reset');

    this._activePointers = {
      left: new Set(),
      right: new Set(),
      gas: new Set(),
      brake: new Set(),
      handbrake: new Set(),
    };

    this._overlayOpen = false;
    this.enabled = this._detectDefaultTouch();

    this._bindHoldButton(this.leftBtn, 'left');
    this._bindHoldButton(this.rightBtn, 'right');
    this._bindHoldButton(this.gasBtn, 'gas');
    this._bindHoldButton(this.brakeBtn, 'brake');
    this._bindHoldButton(this.handbrakeBtn, 'handbrake');

    this._bindTapButton(this.cameraBtn, () => {
      this.input.triggerCameraSwitch();
    });

    this._bindTapButton(this.resetBtn, () => {
      this.input.virtual.reset = true;
    });

    if (this.toggleBtn) {
      this.toggleBtn.addEventListener('click', () => {
        this.setEnabled(!this.enabled);
      });
    }

    // Clear stuck virtual inputs if window loses focus or orientation changes
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });

    this._applyState();
  }

  _detectDefaultTouch() {
    const coarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const hasTouch =
      'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    const narrowViewport = window.innerWidth <= 900;
    return coarsePointer || hasTouch || narrowViewport;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.releaseAll();
    }
    this._applyState();
  }

  syncOverlayState(isOverlayOpen) {
    const next = Boolean(isOverlayOpen);
    if (next === this._overlayOpen) return;
    this._overlayOpen = next;
    if (this._overlayOpen) {
      this.releaseAll();
    }
    this._applyState();
  }

  _applyState() {
    const visible = this.enabled && !this._overlayOpen;
    if (this.container) {
      this.container.classList.toggle('visible', visible);
      this.container.setAttribute('aria-hidden', String(!visible));
    }
    if (this.hud) {
      this.hud.classList.toggle('touch-active', this.enabled);
    }
    if (this.toggleBtn) {
      this.toggleBtn.classList.toggle('active', this.enabled);
      this.toggleBtn.textContent = this.enabled ? 'TOUCH: ON' : 'TOUCH: OFF';
      this.toggleBtn.setAttribute('aria-pressed', String(this.enabled));
    }
  }

  _bindHoldButton(el, key) {
    if (!el) return;

    const addPointer = (e) => {
      if (!this.enabled || this._overlayOpen) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try {
        el.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture target
      }
      this._activePointers[key].add(e.pointerId);
      el.classList.add('pressed');
      this._syncVirtualInputs();
    };

    const removePointer = (e) => {
      if (!this._activePointers[key].has(e.pointerId)) return;
      e.preventDefault();
      this._activePointers[key].delete(e.pointerId);
      if (this._activePointers[key].size === 0) {
        el.classList.remove('pressed');
      }
      this._syncVirtualInputs();
    };

    el.addEventListener('pointerdown', addPointer, { passive: false });
    el.addEventListener('pointerup', removePointer, { passive: false });
    el.addEventListener('pointercancel', removePointer, { passive: false });
    el.addEventListener('lostpointercapture', removePointer, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _bindTapButton(el, action) {
    if (!el) return;

    el.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.enabled || this._overlayOpen) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        el.classList.add('pressed');
        action();
      },
      { passive: false }
    );

    const clearPressed = () => el.classList.remove('pressed');
    el.addEventListener('pointerup', clearPressed);
    el.addEventListener('pointercancel', clearPressed);
    el.addEventListener('pointerleave', clearPressed);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _syncVirtualInputs() {
    const leftHeld = this._activePointers.left.size > 0;
    const rightHeld = this._activePointers.right.size > 0;

    this.input.virtual.steer = (leftHeld ? 1 : 0) - (rightHeld ? 1 : 0);
    this.input.virtual.throttle = this._activePointers.gas.size > 0 ? 1 : 0;
    this.input.virtual.brake = this._activePointers.brake.size > 0 ? 1 : 0;
    this.input.virtual.handbrake = this._activePointers.handbrake.size > 0;
  }

  releaseAll() {
    for (const set of Object.values(this._activePointers)) {
      set.clear();
    }
    [
      this.leftBtn,
      this.rightBtn,
      this.gasBtn,
      this.brakeBtn,
      this.handbrakeBtn,
      this.cameraBtn,
      this.resetBtn,
    ].forEach((btn) => btn?.classList.remove('pressed'));

    this.input.virtual.steer = 0;
    this.input.virtual.throttle = 0;
    this.input.virtual.brake = 0;
    this.input.virtual.handbrake = false;
    this.input.virtual.reset = false;
  }
}
