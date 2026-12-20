import { GRAVITY } from './motion';
import type { Rng } from '../util/rng';

/*
 * The ball as a body on a spring, which can also be turned round its centre.
 *
 * Dragging the glass pulls it off its rest position; letting go springs it back.
 * Its contents feel the opposite of its acceleration (the push): effective gravity
 * = gravity − ball acceleration, so a jerk to the right throws everything left,
 * and the spring-back sloshes it home. The ball's position is where it is drawn
 * and the push is its true acceleration, so the contents move about as far as the
 * glass you see moves, no more.
 *
 * Dragging the base turns the whole globe. The glass is a perfect circle, so turning
 * it leaves the space inside unchanged: the grid stays upright on screen, gravity
 * stays straight down, and only the drawn glass and base turn. What turning does to
 * the contents is carry them round with it (see turnContents).
 * Pure; no DOM. Distances are in cells (art pixels), time in ticks, angles in
 * radians, clockwise on screen positive.
 */

/**
 * Farthest the ball moves from its place, in art pixels (the ball is 256 across):
 * far enough to swing it most of the way across the screen. It follows the finger
 * 1:1 up to EASE_FROM of this, then eases in, so it never stops dead.
 */
export const MAX_OFFSET = 200;
export const EASE_FROM = 0.6;
/** Share of the way the ball's target moves towards the finger each tick, so jerky pointer events glide. */
export const PULL_SMOOTHING = 0.35;
/** Spring stiffness and damping per tick: soft and just under critically damped, so it glides after the finger. */
export const SPRING = 0.12;
export const DAMPING = 0.6;
/** Ball acceleration to contents acceleration: 1 is what a real glass ball does. */
export const SHAKE_GAIN = 1;
/** Strongest shake push on the contents, in cells per tick² (30 × gravity). */
export const MAX_SHAKE = 30 * GRAVITY;

/** Turning follows the finger on a stiff, critically damped spring, so it is smooth but direct. */
export const TURN_SPRING = 0.3;
export const TURN_DAMPING = 1.0;
/** Let go within this angle of upright (radians, about 6°) and the globe stands upright. */
export const UPRIGHT_SNAP = 0.1;

/** Space bar shake: jerks of SHAKE_HALF ticks, side to side, for SHAKE_TICKS (0.8 s). */
export const SHAKE_TICKS = 48;
const SHAKE_HALF = 12;
const SHAKE_REACH = 40;
/** Fastest the phone's tilt turns gravity, in radians per tick (half a turn in about 0.65 s). */
export const TILT_SPEED = 0.08;
/** How far a dynamite blast rattles the globe on screen (art pixels), and for how long (ticks). */
export const JOLT = 4;
export const RATTLE_TICKS = 24;

/** Eases a pull of length d into the reach of the ball: 1:1 up to the knee, never past MAX_OFFSET. */
export function ease(d: number): number {
  const knee = MAX_OFFSET * EASE_FROM;
  if (d <= knee) return 1;
  const room = MAX_OFFSET - knee;
  return (knee + room * Math.tanh((d - knee) / room)) / d;
}

export class Ball {
  /** Offset from the rest position, velocity and last acceleration of the ball (screen axes). */
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
  /** Where the finger asks the ball to be (eased into reach), otherwise the rest position. */
  private wantX = 0;
  private wantY = 0;
  /** Where the spring pulls the ball: glides towards want each tick. */
  private targetX = 0;
  private targetY = 0;
  /** Acceleration from outside (a shaken phone), screen axes, in cells per tick², set each tick. */
  externalX = 0;
  externalY = 0;

  /** How far the globe is turned on screen, and its turning speed (radians per tick). */
  rotation = 0;
  spin = 0;
  /** How far the globe turned in the last tick: the contents turn with it (see turnContents). */
  turned = 0;
  /** The turn asked for by a drag on the base. */
  rotationTarget = 0;

  /** Gravity's direction on the (phone's) screen, from straight down, positive to the right. */
  tilt = 0;
  /** The tilt the phone reports: tilt turns towards it at TILT_SPEED. */
  tiltTarget = 0;

  private rattleLeft = 0;
  private rattleSize = 0;
  private shakeLeft = 0;
  private shakeX = 1;
  private shakeY = 0;

  /** Pulls the ball towards an offset from its rest position (a drag), eased within MAX_OFFSET. */
  pull(dx: number, dy: number): void {
    const k = ease(Math.hypot(dx, dy));
    this.wantX = dx * k;
    this.wantY = dy * k;
  }

  /** Lets go: the spring brings the ball back to rest. */
  release(): void {
    this.wantX = 0;
    this.wantY = 0;
  }

  /** Lets go of the base: near upright, the globe settles exactly upright. */
  releaseTurn(): void {
    const turns = Math.round(this.rotationTarget / (2 * Math.PI));
    const rest = this.rotationTarget - turns * 2 * Math.PI;
    if (Math.abs(rest) < UPRIGHT_SNAP) this.rotationTarget = turns * 2 * Math.PI;
  }

  /** A short side-to-side shake in a random direction (the Space bar). */
  shake(rng: Rng): void {
    const angle = (rng.float() - 0.5) * 1.2; // within about ±35° of horizontal
    this.shakeX = Math.cos(angle);
    this.shakeY = Math.sin(angle);
    this.shakeLeft = SHAKE_TICKS;
  }

  /**
   * A dynamite blast (`n` at once) rattles the globe on screen for a moment. Only the
   * drawing moves: the contents feel no push, so the rest of the globe stays put.
   */
  jolt(n: number): void {
    this.rattleLeft = RATTLE_TICKS;
    this.rattleSize = Math.min(n, 3) * JOLT;
  }

  get shaking(): boolean {
    return this.shakeLeft > 0;
  }

  /** Advances the tilt, the turn and the spring by one tick. */
  tick(): void {
    let turn = this.tiltTarget - this.tilt;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; // the short way round
    this.tilt += Math.max(-TILT_SPEED, Math.min(TILT_SPEED, turn));

    const before = this.rotation;
    this.spin += TURN_SPRING * (this.rotationTarget - this.rotation) - TURN_DAMPING * this.spin;
    this.rotation += this.spin;
    if (Math.abs(this.rotationTarget - this.rotation) < 1e-4 && Math.abs(this.spin) < 1e-4) {
      // Arrived: stop exactly, so a still globe is drawn exactly upright.
      this.rotation = this.rotationTarget;
      this.spin = 0;
    }
    this.turned = this.rotation - before;

    if (this.rattleLeft > 0) this.rattleLeft--;
    if (this.shakeLeft > 0) {
      this.shakeLeft--;
      const jerk = ((SHAKE_TICKS - 1 - this.shakeLeft) / SHAKE_HALF) | 0;
      const side = jerk % 2 === 0 ? 1 : -1;
      const reach = this.shakeLeft === 0 ? 0 : SHAKE_REACH * side;
      this.pull(this.shakeX * reach, this.shakeY * reach);
    }
    this.targetX += (this.wantX - this.targetX) * PULL_SMOOTHING;
    this.targetY += (this.wantY - this.targetY) * PULL_SMOOTHING;
    this.ax = SPRING * (this.targetX - this.x) - DAMPING * this.vx;
    this.ay = SPRING * (this.targetY - this.y) - DAMPING * this.vy;
    this.vx += this.ax;
    this.vy += this.ay;
    this.x += this.vx;
    this.y += this.vy;
  }

  /** Gravity on the contents, in cells per tick: straight down, unless a phone is tilted. */
  gravityX(): number {
    return GRAVITY * Math.sin(this.tilt);
  }

  gravityY(): number {
    return GRAVITY * Math.cos(this.tilt);
  }

  /** The shake push on the contents: the opposite of the ball's acceleration, in cells per tick². */
  pushX(): number {
    return this.push()[0];
  }

  pushY(): number {
    return this.push()[1];
  }

  /** Where to draw the ball, in art pixels (the renderer snaps it to device pixels). */
  offsetX(): number {
    return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, this.x + this.rattle()));
  }

  offsetY(): number {
    return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, this.y - Math.abs(this.rattle()) * 0.5));
  }

  /** The blast rattle's sideways offset now: side to side every 2 ticks, dying away. */
  private rattle(): number {
    if (this.rattleLeft === 0) return 0;
    const a = (this.rattleSize * this.rattleLeft) / RATTLE_TICKS;
    return (this.rattleLeft & 2) === 0 ? a : -a;
  }

  /** The push: the acceleration scaled by the gain, clamped to MAX_SHAKE. */
  private push(): [number, number] {
    const sx = -(this.ax + this.externalX) * SHAKE_GAIN;
    const sy = -(this.ay + this.externalY) * SHAKE_GAIN;
    const len = Math.hypot(sx, sy);
    return len > MAX_SHAKE ? [(sx * MAX_SHAKE) / len, (sy * MAX_SHAKE) / len] : [sx, sy];
  }
}
