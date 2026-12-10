import { FlightInput } from '../physics/flightModel';
import { DEFAULT_KEY_BINDINGS, KeyBindings } from '../services/saveService';

export interface EdgeActions {
  rewind: boolean;
  camera: boolean;
  photo: boolean;
  pause: boolean;
  dropCrate: boolean;
  start: boolean;
}

export interface MobileInputState {
  pitch: number; // -1..1
  roll: number; // -1..1
  yaw: number; // -1..1
  throttle: number | null; // 0..1 when user drags throttle slider
  boost: boolean;
  airbrake: boolean;
}

/**
 * Unified Keyboard + Mouse + Gamepad + Mobile Touch & Gyroscope input hub.
 * Separates continuous `held` flight axes from edge-triggered `justPressed` actions,
 * and clears all held keys on blur / visibilitychange so controls never stick.
 */
export class InputManager {
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();
  private bindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  private invertY = false;
  private gyroEnabled = false;
  private gyroPitch = 0;
  private gyroRoll = 0;

  // Optional mouse flight steering (when left button dragged on canvas)
  private mouseSteerActive = false;
  private mousePitch = 0;
  private mouseRoll = 0;

  public mobile: MobileInputState = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: null,
    boost: false,
    airbrake: false,
  };

  private prevGamepadButtons: boolean[] = [];
  private attached = false;

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearHeld);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearHeld);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
  }

  public setConfig(bindings: KeyBindings, invertY: boolean, gyroEnabled: boolean): void {
    this.bindings = { ...bindings };
    this.invertY = invertY;
    this.gyroEnabled = gyroEnabled;
  }

  public setMouseSteer(active: boolean, normX = 0, normY = 0): void {
    this.mouseSteerActive = active;
    if (!active) {
      this.mousePitch = 0;
      this.mouseRoll = 0;
    } else {
      this.mouseRoll = Math.max(-1, Math.min(1, normX));
      this.mousePitch = Math.max(-1, Math.min(1, normY));
    }
  }

  public clearHeld = (): void => {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.mouseSteerActive = false;
    this.mousePitch = 0;
    this.mouseRoll = 0;
    this.mobile.boost = false;
    this.mobile.airbrake = false;
  };

  private onVisibility = (): void => {
    if (document.hidden) this.clearHeld();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (!this.keysHeld.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysHeld.add(e.code);

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled) return;
    const beta = e.beta ?? 0;
    const gamma = e.gamma ?? 0;
    // Landscape-friendly tilt mapping
    this.gyroRoll = Math.max(-1, Math.min(1, beta / 35));
    this.gyroPitch = Math.max(-1, Math.min(1, (gamma + 35) / 35));
  };

  private readGamepad(): {
    pitch: number;
    roll: number;
    yaw: number;
    throttleDelta: number;
    boost: boolean;
    airbrake: boolean;
    justRewind: boolean;
    justCamera: boolean;
    justPause: boolean;
    justDrop: boolean;
  } {
    const res = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttleDelta: 0,
      boost: false,
      airbrake: false,
      justRewind: false,
      justCamera: false,
      justPause: false,
      justDrop: false,
    };
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return res;
    const pads = navigator.getGamepads();
    const gp = pads?.[0];
    if (!gp) return res;

    const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
    res.roll = dz(gp.axes[0] ?? 0);
    res.pitch = dz(gp.axes[1] ?? 0); // pull stick back = pitch up
    res.yaw = dz(gp.axes[2] ?? 0);

    const rt = gp.buttons[7]?.value ?? 0;
    const lt = gp.buttons[6]?.value ?? 0;
    res.throttleDelta = rt - lt;
    res.boost = Boolean(gp.buttons[0]?.pressed); // A / Cross
    res.airbrake = Boolean(gp.buttons[1]?.pressed); // B / Circle

    const edge = (idx: number) => {
      const cur = Boolean(gp.buttons[idx]?.pressed);
      const prev = this.prevGamepadButtons[idx] ?? false;
      this.prevGamepadButtons[idx] = cur;
      return cur && !prev;
    };
    res.justRewind = edge(2); // X / Square
    res.justCamera = edge(3); // Y / Triangle
    res.justDrop = edge(5); // RB
    res.justPause = edge(9); // Start

    return res;
  }

  public poll(): { flight: FlightInput; actions: EdgeActions } {
    const b = this.bindings;
    const held = (code: string) => this.keysHeld.has(code);
    const just = (code: string) => this.keysJustPressed.has(code);
    const gp = this.readGamepad();

    // Pitch: W pitches nose down (classic flight) or nose up if invertY is true; ArrowUp/Down mirror
    const keyPitchUp = held(b.pitchUp) || held('ArrowDown') ? 1 : 0;
    const keyPitchDown = held(b.pitchDown) || held('ArrowUp') ? 1 : 0;
    let rawPitch = keyPitchUp - keyPitchDown + gp.pitch + this.mobile.pitch;
    if (this.mouseSteerActive) rawPitch += this.mousePitch;
    if (this.gyroEnabled) rawPitch += this.gyroPitch;
    if (this.invertY) rawPitch = -rawPitch;

    const keyRollRight = held(b.rollRight) || held('ArrowRight') ? 1 : 0;
    const keyRollLeft = held(b.rollLeft) || held('ArrowLeft') ? 1 : 0;
    let rawRoll = keyRollRight - keyRollLeft + gp.roll + this.mobile.roll;
    if (this.mouseSteerActive) rawRoll += this.mouseRoll;
    if (this.gyroEnabled) rawRoll += this.gyroRoll;

    const keyYawRight = held(b.yawRight) ? 1 : 0;
    const keyYawLeft = held(b.yawLeft) ? 1 : 0;
    const rawYaw = keyYawRight - keyYawLeft + gp.yaw + this.mobile.yaw;

    const throttleUp = held(b.throttleUp) || held('ShiftRight') ? 1 : 0;
    const throttleDown = held(b.throttleDown) || held('ControlRight') ? 1 : 0;

    const flight: FlightInput = {
      pitch: Math.max(-1, Math.min(1, rawPitch)),
      roll: Math.max(-1, Math.min(1, rawRoll)),
      yaw: Math.max(-1, Math.min(1, rawYaw)),
      throttleDelta: throttleUp - throttleDown + gp.throttleDelta,
      throttleTarget: this.mobile.throttle ?? undefined,
      boost: held(b.boost) || gp.boost || this.mobile.boost,
      airbrake: held(b.airbrake) || gp.airbrake || this.mobile.airbrake,
    };

    const actions: EdgeActions = {
      rewind: just(b.rewind) || gp.justRewind,
      camera: just(b.camera) || gp.justCamera,
      photo: just(b.photo),
      pause: just('Escape') || gp.justPause,
      dropCrate: just(b.dropCrate) || gp.justDrop,
      start: just('Enter') || just('Space'),
    };

    this.keysJustPressed.clear();
    return { flight, actions };
  }
}
