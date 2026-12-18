import { idx, type Grid } from '../src/sim/grid';
import { placeCell } from '../src/sim/brush';
import { EMPTY } from '../src/sim/materials';
import { createWorld, step, type World } from '../src/sim/step';

export function world(size = 64, seed = 1): World {
  return createWorld(size, seed);
}

export function run(w: World, ticks: number): void {
  for (let t = 0; t < ticks; t++) step(w);
}

/** Fills the live, empty cells of a rectangle with a material. */
export function fillRect(
  w: World,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  material: number,
): number {
  const g = w.grid;
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = idx(g, x, y);
      if (g.mask[i] && g.type[i] === EMPTY) {
        placeCell(g, i, material, w.rng.next());
        n++;
      }
    }
  }
  return n;
}

export function count(g: Grid, material: number): number {
  let n = 0;
  for (let i = 0; i < g.type.length; i++) if (g.type[i] === material) n++;
  return n;
}

/** The lowest live y in column x (the floor of the ball there). */
export function floorY(g: Grid, x: number): number {
  for (let y = g.size - 1; y >= 0; y--) if (g.mask[idx(g, x, y)]) return y;
  return -1;
}

/** Topmost y in column x holding the material, or -1. */
export function topOf(g: Grid, x: number, material: number): number {
  for (let y = 0; y < g.size; y++) if (g.type[idx(g, x, y)] === material) return y;
  return -1;
}
