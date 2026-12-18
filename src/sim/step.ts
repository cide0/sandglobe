import { createGrid, FLAG_UPDATED, type Grid } from './grid';
import { FAMILY, FAMILY_LIQUID, FAMILY_POWDER, WALL } from './materials';
import { updateLiquid } from './behaviours/liquid';
import { updatePowder } from './behaviours/powder';
import { Rng } from '../util/rng';

/** Everything the simulation needs between ticks. Pure data; no DOM. */
export interface World {
  readonly grid: Grid;
  readonly rng: Rng;
  tick: number;
  /** Horizontal scan direction, alternated every tick to avoid a sideways bias. */
  scanLeftToRight: boolean;
}

export function createWorld(size: number, seed: number): World {
  return { grid: createGrid(size), rng: new Rng(seed), tick: 0, scanLeftToRight: true };
}

/**
 * One simulation tick. Order (filled in by later milestones): apply motion,
 * move cells, run reactions, diffuse heat, grow plants, update animals.
 *
 * Cells are scanned from the bottom up, so a falling column moves as one, and
 * every cell is updated at most once per tick (FLAG_UPDATED travels with it).
 */
export function step(w: World): void {
  w.tick++;
  w.scanLeftToRight = !w.scanLeftToRight;

  const g = w.grid;
  const rng = w.rng;
  const { type, flags, rowMin, rowMax, size } = g;
  const notUpdated = ~FLAG_UPDATED & 0xff;
  for (let i = 0; i < flags.length; i++) flags[i] &= notUpdated;

  const ltr = w.scanLeftToRight;
  for (let y = size - 1; y >= 0; y--) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    if (x0 > x1) continue;
    const rowStart = y * size;
    const first = ltr ? x0 : x1;
    const dx = ltr ? 1 : -1;
    const count = x1 - x0 + 1;
    for (let n = 0, x = first; n < count; n++, x += dx) {
      const i = rowStart + x;
      const t = type[i];
      if (t <= WALL || (flags[i] & FLAG_UPDATED) !== 0) continue; // empty, wall or already moved
      flags[i] |= FLAG_UPDATED;
      const family = FAMILY[t];
      if (family === FAMILY_POWDER) updatePowder(g, rng, i, t);
      else if (family === FAMILY_LIQUID) updateLiquid(g, rng, i, t);
    }
  }
}
