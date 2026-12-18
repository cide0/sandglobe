import { swapCells, type Grid } from '../grid';
import { DENSITY, EMPTY, FLUID } from '../materials';
import { GRAVITY, MAX_FALL, SINK_CHANCE } from '../motion';
import type { Rng } from '../../util/rng';

/** fall() result: the cell could not fall at all (it rests on something solid or as heavy). */
export const FALL_BLOCKED = -1;
/** fall() result: the cell is sinking through a lighter fluid but held back this tick. */
export const FALL_HELD = -2;

/**
 * Moves cell i (of material t) down. Through empty space it speeds up and travels
 * up to its whole speed in one tick, stopping above the first cell in the way;
 * through a lighter fluid it sinks one step at a time by swapping places.
 * Returns the cell's new index, FALL_HELD or FALL_BLOCKED.
 */
export function fall(g: Grid, rng: Rng, i: number, t: number): number {
  const type = g.type;
  const vy = g.vy;
  const size = g.size;
  const below = i + size;
  const tb = type[below];

  if (tb === EMPTY) {
    let v = vy[i] + GRAVITY;
    if (v > MAX_FALL) v = MAX_FALL;
    vy[i] = v;
    const steps = v < 1 ? 1 : v | 0;
    let dest = below;
    for (let k = 1; k < steps; k++) {
      const next = dest + size;
      if (type[next] !== EMPTY) break;
      dest = next;
    }
    swapCells(g, i, dest);
    return dest;
  }

  if (FLUID[tb] === 1 && DENSITY[tb] < DENSITY[t]) {
    vy[i] = 0; // the fluid's drag stops a fast fall
    if (!rng.chance(SINK_CHANCE)) return FALL_HELD;
    swapCells(g, i, below);
    return below;
  }

  vy[i] = 0;
  return FALL_BLOCKED;
}

/** True if a cell of material t may move into cell j: it is empty, or a lighter fluid. */
export function canEnter(type: Uint8Array, t: number, j: number): boolean {
  const tj = type[j];
  return tj === EMPTY || (FLUID[tj] === 1 && DENSITY[tj] < DENSITY[t]);
}
