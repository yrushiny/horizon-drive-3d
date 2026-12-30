/**
 * Phase 10 — Plug-and-Play Hardware Gamepad / Steering Wheel Input (Gamepad API):
 * - Left stick X / wheel axis 0 -> analog steering with tunable deadzone
 * - RT (button 7) -> analog throttle
 * - LT (button 6) -> analog brake / reverse
 * - A (0) -> handbrake | Y (3) -> camera | X (2) -> driving mode | B (1) -> reset
 * - Dual-motor rumble feedback helper on off-road / collisions
 */
export class GamepadInput {
  constructor() {
    this.deadzone = 0.08;
    this._prevButtons = {};
  }

  poll(onCamera, onMode, onReset) {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return null;

    const rawSteer = pad.axes[0] || 0;
    const absS = Math.abs(rawSteer);
    const steer =
      absS < this.deadzone
        ? 0
        : -Math.sign(rawSteer) * Math.pow((absS - this.deadzone) / (1 - this.deadzone), 1.25);

    const throttle = pad.buttons[7]?.value || 0;
    const brake = pad.buttons[6]?.value || 0;
    const handbrake = Boolean(pad.buttons[0]?.pressed);

    const edge = (idx, cb) => {
      const pressed = Boolean(pad.buttons[idx]?.pressed);
      if (pressed && !this._prevButtons[idx]) cb?.();
      this._prevButtons[idx] = pressed;
    };
    edge(3, onCamera);
    edge(2, onMode);
    edge(1, onReset);

    return { throttle, brake, steer, handbrake, pad };
  }

  rumble(pad, strength = 0.4, ms = 120) {
    try {
      pad?.vibrationActuator?.playEffect?.('dual-rumble', {
        startDelay: 0,
        duration: ms,
        weakMagnitude: strength * 0.65,
        strongMagnitude: strength,
      });
    } catch {
      // Unsupported browser/controller
    }
  }
}
