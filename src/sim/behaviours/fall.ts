import { swapCells, type Grid } from '../grid';
import { DENSITY, EMPTY, FAMILY, FAMILY_LIQUID, FAMILY_POWDER, FLUID, STEADY } from '../materials';
import { MAX_SPEED, SINK_CHANCE, type Down, type Gravity } from '../motion';
import type { Rng } from '../../util/rng';
import { canEnter, fly } from './fly';

export { canEnter };

/** Top falling speed of a steady material (cells per tick): just short of flying. */
const STEADY_FALL = 0.9;

/** move() result: the cell could not fall (it rests on something solid or as heavy). */
export const FALL_BLOCKED = -1;
/** move() result: the cell did not move but needs nothing more this tick. */
export const FALL_HELD = -2;

/**
 * The shared first half of every movable cell's update. A cell moving at a cell or
 * more per tick flies along its velocity (see fly.ts). A slower cell steps one cell
 * "down" if it can, picking up speed, or sinks through a lighter fluid; otherwise it
 * comes to rest and its own behaviour (slide, spread) takes over.
 * Returns the cell's new index, FALL_HELD or FALL_BLOCKED.
 */
export function move(g: Grid, rng: Rng, m: Gravity, d: Down, i: number, t: number): number {
  const type = g.type;
  const vx = g.vx;
  const vy = g.vy;
  const below = i + d.down;
  const tb = type[below];
  const v0x = vx[i];
  const v0y = vy[i];
  // The shake push acts on every cell, resting or not; but a cell resting on
  // something it cannot sink into is held there (powder grips, liquid hangs together),
  // and feels only the push past its hold.
  let px = m.px;
  let py = m.py;
  if (
    d.dir >= 0 &&
    v0x * v0x + v0y * v0y < 1 &&
    tb !== EMPTY &&
    !(FLUID[tb] === 1 && DENSITY[tb] < DENSITY[t])
  ) {
    const family = FAMILY[t];
    if (family === FAMILY_POWDER) {
      px = m.rpx;
      py = m.rpy;
    } else if (family === FAMILY_LIQUID) {
      px = m.lpx;
      py = m.lpy;
    }
  }
  let ux = v0x + px;
  let uy = v0y + py;

  if (ux * ux + uy * uy >= 1) {
    ux += m.gx;
    uy += m.gy;
    const speed2 = ux * ux + uy * uy;
    if (speed2 > MAX_SPEED * MAX_SPEED) {
      const k = MAX_SPEED / Math.sqrt(speed2);
      ux *= k;
      uy *= k;
    }
    vx[i] = ux;
    vy[i] = uy;
    const flown = fly(g, rng, m, i, t);
    if (flown >= 0) return flown;
    // Boxed in (inside a pile or a pool being pushed): fall back to sliding and
    // spreading, so a shaken pool still runs up the glass.
    return d.dir >= 0 && !canEnter(type, t, below) ? FALL_BLOCKED : FALL_HELD;
  }

  if (d.dir < 0) {
    // Weightless: drift, gathering whatever force there is.
    vx[i] = ux + m.gx;
    vy[i] = uy + m.gy;
    return FALL_HELD;
  }

  if (tb === EMPTY) {
    let nx = ux + m.gx;
    let ny = uy + m.gy;
    if (STEADY[t] === 1) {
      const s2 = nx * nx + ny * ny;
      if (s2 > STEADY_FALL * STEADY_FALL) {
        const k = STEADY_FALL / Math.sqrt(s2);
        nx *= k;
        ny *= k;
      }
    }
    vx[i] = nx;
    vy[i] = ny;
    swapCells(g, i, below);
    return below;
  }

  // Resting: gravity is held up by what is below. While the ball shakes, the push
  // still builds up speed until the cell flies and the collision sorts it out.
  vx[i] = ux;
  vy[i] = uy;
  if (px === 0 && py === 0) {
    vx[i] = 0;
    vy[i] = 0;
  }
  if (FLUID[tb] === 1 && DENSITY[tb] < DENSITY[t]) {
    vx[i] = 0; // the fluid's drag
    vy[i] = 0;
    if (!rng.chance(SINK_CHANCE)) return FALL_HELD;
    swapCells(g, i, below);
    return below;
  }
  return FALL_BLOCKED;
}
