/**
 * Keyboard (WASD + Arrows + Space + R + C) and virtual touch input handler.
 * Supports edge-triggered camera switching and continuous driving controls.
 */
export class InputManager {
  constructor() {
    this.keys = new Set();
    this._resetQueued = false;
    this._cameraListeners = [];
    this._mapListeners = [];
    this._interactListeners = [];
    this._timeListeners = [];
    this._weatherListeners = [];
    this._modeListeners = [];

    // Virtual input overrides for mobile touchscreen controls
    this.virtual = {
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: false,
      reset: false,
    };

    this._onKeyDown = (e) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)
      ) {
        e.preventDefault();
      }
      if (e.code === 'KeyC' && !e.repeat) {
        this.triggerCameraSwitch();
      }
      if (e.code === 'Tab' && !e.repeat) {
        this.triggerMapToggle();
      }
      if (e.code === 'KeyM' && !e.repeat) {
        for (const cb of this._modeListeners) cb('NORMAL');
      }
      if (e.code === 'KeyB' && !e.repeat) {
        for (const cb of this._modeListeners) cb('SPORT');
      }
      if (e.code === 'KeyN' && !e.repeat) {
        for (const cb of this._modeListeners) cb('RACE');
      }
      if (e.code === 'KeyE' && !e.repeat) {
        this.triggerInteract();
      }
      if (e.code === 'KeyT' && !e.repeat) {
        for (const cb of this._timeListeners) cb();
      }
      if (e.code === 'KeyV' && !e.repeat) {
        for (const cb of this._weatherListeners) cb();
      }
      if (e.code === 'KeyR' && !e.repeat) {
        this._resetQueued = true;
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.keys.clear();
      this._resetQueued = false;
      this.virtual.throttle = 0;
      this.virtual.brake = 0;
      this.virtual.steer = 0;
      this.virtual.handbrake = false;
      this.virtual.reset = false;
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  onCameraSwitch(cb) {
    this._cameraListeners.push(cb);
  }

  onMapToggle(cb) {
    this._mapListeners.push(cb);
  }

  onInteract(cb) {
    this._interactListeners.push(cb);
  }

  onTimeToggle(cb) {
    this._timeListeners.push(cb);
  }

  onWeatherToggle(cb) {
    this._weatherListeners.push(cb);
  }

  onDrivingModeSelect(cb) {
    this._modeListeners.push(cb);
  }

  triggerCameraSwitch() {
    for (const cb of this._cameraListeners) cb();
  }

  triggerMapToggle() {
    for (const cb of this._mapListeners) cb();
  }

  triggerInteract() {
    for (const cb of this._interactListeners) cb();
  }

  getState() {
    const forward =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const backward =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;

    const handbrake = this.keys.has('Space') || this.virtual.handbrake;
    const reset = this._resetQueued || this.virtual.reset;
    this._resetQueued = false;

    const throttle = Math.min(1, Math.max(forward, this.virtual.throttle));
    const brake = Math.min(1, Math.max(backward, this.virtual.brake));
    const rawSteer = left - right + this.virtual.steer;
    const steer = Math.max(-1, Math.min(1, rawSteer));

    return { throttle, brake, steer, handbrake, reset };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this._cameraListeners = [];
    this._mapListeners = [];
    this._interactListeners = [];
    this._timeListeners = [];
    this._weatherListeners = [];
    this._modeListeners = [];
  }
}
