import type { Ball } from '../sim/ball';
import { deviceToScreen, screenGravity, tiltAngle } from './orientation';

/**
 * Ball acceleration in cells per tick² for each m/s² the phone accelerates,
 * taking a cell as about 0.8 mm of a 10 cm glass ball: 1 m/s² = 1250 cells/s².
 */
const CELLS_PER_MS2 = 1250 / (60 * 60);
/** Below this share of gravity in the screen's plane the phone is lying flat: keep the last tilt. */
const FLAT = 0.25;
/** Smoothing for the tilt (share of the new reading taken per event). */
const TILT_SMOOTHING = 0.25;

type PermissionFn = () => Promise<'granted' | 'denied'>;

function permissionFn(ctor: unknown): PermissionFn | null {
  const fn = (ctor as { requestPermission?: PermissionFn } | undefined)?.requestPermission;
  return typeof fn === 'function' ? fn.bind(ctor) : null;
}

function screenAngle(): number {
  const angle = screen.orientation?.angle;
  if (typeof angle === 'number') return angle;
  return (window as unknown as { orientation?: number }).orientation ?? 0;
}

/**
 * Real phone motion: shaking the phone shakes the contents (DeviceMotionEvent), and
 * tilting it turns gravity (DeviceOrientationEvent). Off until the player taps
 * "Motion", because iOS Safari only asks for permission from a tap.
 */
export class MotionInput {
  enabled = false;
  /** Sum and count of acceleration readings since the last tick, in screen axes. */
  private sumX = 0;
  private sumY = 0;
  private readings = 0;
  /** Gravity estimate, for phones that only report acceleration including gravity. */
  private gravX = 0;
  private gravY = 0;
  /** Smoothed screen-plane gravity, for the tilt. */
  private tiltX = 0;
  private tiltY = 1;

  constructor(
    private readonly ball: Ball,
    private readonly onTilt: (radians: number) => void,
  ) {}

  /** True on phones and tablets that can report motion. */
  static available(): boolean {
    return (
      typeof window.DeviceMotionEvent !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  /** Asks for permission where needed (call from a tap), then starts listening. */
  async enable(): Promise<boolean> {
    for (const ctor of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) {
      const ask = permissionFn(ctor);
      if (ask && (await ask().catch(() => 'denied')) !== 'granted') return false;
    }
    window.addEventListener('devicemotion', this.onMotion);
    window.addEventListener('deviceorientation', this.onOrientation);
    this.enabled = true;
    return true;
  }

  disable(): void {
    window.removeEventListener('devicemotion', this.onMotion);
    window.removeEventListener('deviceorientation', this.onOrientation);
    this.enabled = false;
    this.readings = 0;
    this.ball.externalX = 0;
    this.ball.externalY = 0;
  }

  /** Hands the readings since the last tick to the ball. Call once per sim tick. */
  tick(): void {
    if (!this.enabled) return;
    if (this.readings > 0) {
      this.ball.externalX = (this.sumX / this.readings) * CELLS_PER_MS2;
      this.ball.externalY = (this.sumY / this.readings) * CELLS_PER_MS2;
      this.sumX = this.sumY = 0;
      this.readings = 0;
    } else {
      // No new reading this tick: let the last push fade rather than hold it.
      this.ball.externalX *= 0.5;
      this.ball.externalY *= 0.5;
    }
  }

  private readonly onMotion = (e: DeviceMotionEvent): void => {
    let ax: number;
    let ay: number;
    const a = e.acceleration;
    if (a && a.x !== null && a.y !== null) {
      ax = a.x;
      ay = a.y;
    } else {
      // No gyroscope: take gravity out of the raw reading with a slow average.
      const ag = e.accelerationIncludingGravity;
      if (!ag || ag.x === null || ag.y === null) return;
      this.gravX += (ag.x - this.gravX) * 0.1;
      this.gravY += (ag.y - this.gravY) * 0.1;
      ax = ag.x - this.gravX;
      ay = ag.y - this.gravY;
    }
    const [sx, sy] = deviceToScreen(ax, ay, screenAngle());
    this.sumX += sx;
    this.sumY += sy;
    this.readings++;
  };

  private readonly onOrientation = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    const [sx, sy] = screenGravity(e.beta, e.gamma, screenAngle());
    if (Math.hypot(sx, sy) < FLAT) return;
    this.tiltX += (sx - this.tiltX) * TILT_SMOOTHING;
    this.tiltY += (sy - this.tiltY) * TILT_SMOOTHING;
    this.onTilt(tiltAngle(this.tiltX, this.tiltY));
  };
}
