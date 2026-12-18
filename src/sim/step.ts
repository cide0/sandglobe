import { createGrid, type Grid } from './grid';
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
 */
export function step(w: World): void {
  w.tick++;
  w.scanLeftToRight = !w.scanLeftToRight;
}
