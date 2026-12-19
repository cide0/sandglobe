import { FLAG_ANCHORED, FLAG_CRACK, swapCells, type Grid } from '../grid';
import {
  DENSITY,
  EMPTY,
  FAMILY,
  FAMILY_LIQUID,
  FAMILY_POWDER,
  FLUID,
  SHATTER,
  WALL,
} from '../materials';
import {
  CELL_BOUNCE,
  FLUID_DRAG,
  LIQUID_SLIDE,
  POWDER_SLIDE,
  LIQUID_SCATTER,
  SCATTER,
  WALL_BOUNCE,
  DIR_X,
  DIR_Y,
  type Gravity,
} from '../motion';
import type { Rng } from '../../util/rng';

/** Speed into the glass (cells per tick) at which a brittle cell may break, and the chance it does. */
export const CRACK_SPEED = 4;
export const CRACK_CHANCE = 0.35;

/** fly() result when the cell did not move this tick. */
const STAYED = -2;

/** Ring index (see DIR_X) of each step (sx, sy), at (sy + 1) * 3 + (sx + 1); -1 for no step. */
const RING = Int8Array.from([3, 4, 5, 2, -1, 6, 1, 0, 7]);

/**
 * Moves a fast cell along its velocity: this tick's displacement is the velocity
 * rounded with the tick's shared dither (so a speed of 1.3 travels 1 or 2 cells and is
 * right on average), walked one cell at a time along a straight line. The cell stops at the
 * first cell in its way and bounces off it (see collide). Plunging into a lighter
 * fluid swaps places with it and slows the cell down.
 * Returns the cell's new index, or -2 if it stayed put.
 */
export function fly(g: Grid, rng: Rng, m: Gravity, i: number, t: number): number {
  const { type, vx, vy, size } = g;
  const tx = Math.floor(vx[i] + m.ditherX);
  const ty = Math.floor(vy[i] + m.ditherY);
  const ax = tx < 0 ? -tx : tx;
  const ay = ty < 0 ? -ty : ty;
  const steps = ax > ay ? ax : ay;
  if (steps === 0) return STAYED;

  const y0 = (i / size) | 0;
  const x0 = i - y0 * size;
  let cur = i;
  let cx = x0;
  let cy = y0;
  for (let k = 1; k <= steps; k++) {
    const nx = x0 + Math.round((tx * k) / steps);
    const ny = y0 + Math.round((ty * k) / steps);
    const j = ny * size + nx;
    const tj = type[j];
    if (tj === EMPTY) {
      cur = j;
      cx = nx;
      cy = ny;
      continue;
    }
    if (FLUID[tj] === 1 && DENSITY[tj] < DENSITY[t]) {
      vx[i] *= FLUID_DRAG;
      vy[i] *= FLUID_DRAG;
      swapCells(g, i, j);
      return j;
    }
    if (cur === i && tj !== WALL) {
      // Blocked by other material on the very first step: glance off along a free
      // diagonal, if there is one. (The glass has its own, rounder bounce.)
      const glanced = glance(g, rng, m, i, t, nx - cx, ny - cy);
      if (glanced !== STAYED) return glanced;
    }
    collide(g, rng, i, t, cx, cy, nx - cx, ny - cy, j, tj);
    break;
  }
  if (cur === i) return STAYED;
  swapCells(g, i, cur);
  return cur;
}

/**
 * A fast cell blocked straight ahead by (sx, sy) turns 45° to whichever side is free
 * (the side its velocity leans to, if both are) and carries on that way at its speed,
 * less friction. This is how a jammed mass pours off itself at speed: a pool shoved
 * sideways runs up the glass instead of creeping one cell per tick.
 * Returns the cell's new index, or STAYED if both sides are blocked.
 */
function glance(
  g: Grid,
  rng: Rng,
  m: Gravity,
  i: number,
  t: number,
  sx: number,
  sy: number,
): number {
  const { type, vx, vy, size } = g;
  const ring = RING[(sy + 1) * 3 + (sx + 1)];
  const a = (ring + 1) & 7;
  const b = (ring + 7) & 7;
  const okA = type[i + DIR_Y[a] * size + DIR_X[a]] === EMPTY;
  const okB = type[i + DIR_Y[b] * size + DIR_X[b]] === EMPTY;
  if (!okA && !okB) return STAYED;

  const ux = vx[i];
  const uy = vy[i];
  let d = okA ? a : b;
  if (okA && okB) {
    const lean = (DIR_X[a] - DIR_X[b]) * ux + (DIR_Y[a] - DIR_Y[b]) * uy;
    d = lean > 0 ? a : lean < 0 ? b : (rng.next() & 1) === 0 ? a : b;
  }
  const dx = DIR_X[d];
  const dy = DIR_Y[d];
  const len = dx !== 0 && dy !== 0 ? Math.SQRT2 : 1;
  const slide = FAMILY[t] === FAMILY_LIQUID ? LIQUID_SLIDE : POWDER_SLIDE;
  const speed = Math.sqrt(ux * ux + uy * uy) * slide;
  vx[i] = (dx / len) * speed;
  vy[i] = (dy / len) * speed;

  const step = dy * size + dx;
  let n = Math.floor(speed / len + m.ditherX);
  if (n < 1) n = 1;
  let cur = i;
  for (let k = 0; k < n && type[cur + step] === EMPTY; k++) cur += step;
  swapCells(g, i, cur);
  return cur;
}

/**
 * Cell i (material t, about to stand at (x, y)) ran into cell j while stepping by
 * (sx, sy). The speed along the contact normal is mostly lost: off the glass it
 * bounces back along the ball's curve, so material rolls round the inside; off other
 * material it is shared with the cell it hit (equal masses), which can set that one
 * moving too. The sideways speed is kept, less friction, plus a small random kick.
 */
function collide(
  g: Grid,
  rng: Rng,
  i: number,
  t: number,
  x: number,
  y: number,
  sx: number,
  sy: number,
  j: number,
  tj: number,
): void {
  const { type, vx, vy, size } = g;
  let nx: number;
  let ny: number;
  let bounce: number;
  let movable = false;
  if (tj === WALL) {
    // The glass's normal at the cell we hit: straight out from the centre.
    nx = x + sx + 0.5 - g.cx;
    ny = y + sy + 0.5 - g.cy;
    const len = Math.sqrt(nx * nx + ny * ny);
    nx /= len;
    ny /= len;
    bounce = WALL_BOUNCE;
    // A hard knock breaks brittle things: stone to gravel, glass to glitter, berries to juice.
    if (SHATTER[t] !== 0) {
      const into = vx[i] * nx + vy[i] * ny;
      if (into > CRACK_SPEED && rng.chance(CRACK_CHANCE)) g.flags[i] |= FLAG_CRACK;
    }
  } else {
    nx = sx;
    ny = sy;
    if (sx !== 0 && sy !== 0) {
      // A diagonal step: if only one axis is blocked, that is the surface we hit.
      const freeX = canEnter(type, t, y * size + x + sx);
      const freeY = canEnter(type, t, (y + sy) * size + x);
      if (freeX && !freeY) nx = 0;
      else if (freeY && !freeX) ny = 0;
      else {
        nx *= Math.SQRT1_2;
        ny *= Math.SQRT1_2;
      }
    }
    bounce = CELL_BOUNCE;
    const f = FAMILY[tj];
    // A cell that is itself held up from behind (a pile, a pool) takes the hit as
    // if it were solid ground; only one with room to go is shoved along.
    movable =
      (f === FAMILY_POWDER || f === FAMILY_LIQUID) &&
      (g.flags[j] & FLAG_ANCHORED) === 0 &&
      canEnter(type, tj, j + sy * size + sx);
  }

  let ux = vx[i];
  let uy = vy[i];
  const ox = movable ? vx[j] : 0;
  const oy = movable ? vy[j] : 0;
  const rel = (ux - ox) * nx + (uy - oy) * ny;
  if (rel <= 0) return; // what we hit is moving away at least as fast: just wait

  if (movable) {
    const impulse = (rel * (1 + bounce)) / 2;
    vx[j] = ox + impulse * nx;
    vy[j] = oy + impulse * ny;
    ux -= impulse * nx;
    uy -= impulse * ny;
  } else {
    const impulse = rel * (1 + bounce);
    ux -= impulse * nx;
    uy -= impulse * ny;
  }

  // Friction on the sideways part, and a random sideways kick so impacts splash.
  const un = ux * nx + uy * ny;
  const liquid = FAMILY[t] === FAMILY_LIQUID;
  const slide = liquid ? LIQUID_SLIDE : POWDER_SLIDE;
  const kick = (rng.float() * 2 - 1) * (liquid ? LIQUID_SCATTER : SCATTER) * rel;
  vx[i] = un * nx + (ux - un * nx) * slide - ny * kick;
  vy[i] = un * ny + (uy - un * ny) * slide + nx * kick;
}

/** True if a cell of material t may move into cell j: it is empty, or a lighter fluid. */
export function canEnter(type: Uint8Array, t: number, j: number): boolean {
  const tj = type[j];
  return tj === EMPTY || (FLUID[tj] === 1 && DENSITY[tj] < DENSITY[t]);
}
