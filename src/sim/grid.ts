import { EMPTY, WALL } from './materials';

/** Room temperature in °C; the glass slowly pulls the ball back towards it. */
export const ROOM_TEMP = 20;

/** Bits in grid.flags. */
export const FLAG_UPDATED = 1;
export const FLAG_WET = 2;
export const FLAG_BURNING = 4;

/**
 * The world grid as a struct of arrays (one entry per cell, index = y * size + x).
 * Only cells inside the circular mask are live; everything outside is glass wall.
 */
export interface Grid {
  readonly size: number;
  /** Ball centre and radius, in cells. */
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  /** Number of cells inside the ball. */
  readonly liveCount: number;
  readonly type: Uint8Array;
  readonly shade: Uint8Array;
  readonly temp: Int16Array;
  readonly life: Uint8Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly flags: Uint8Array;
  /** 1 inside the ball, 0 outside. Precomputed once. */
  readonly mask: Uint8Array;
  /** Plant species and growth stage, soil moisture, anchored bit. */
  readonly aux: Uint16Array;
}

/** Ball radius for a grid size: a 4-cell margin is left for the glass rim. */
export function ballRadius(size: number): number {
  return size / 2 - 4;
}

export function createGrid(size: number): Grid {
  const n = size * size;
  const cx = size / 2;
  const cy = size / 2;
  const radius = ballRadius(size);
  const mask = new Uint8Array(n);
  const r2 = radius * radius;
  let liveCount = 0;
  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      if (dx * dx + dy * dy < r2) {
        mask[y * size + x] = 1;
        liveCount++;
      }
    }
  }
  const grid: Grid = {
    size,
    cx,
    cy,
    radius,
    liveCount,
    type: new Uint8Array(n),
    shade: new Uint8Array(n),
    temp: new Int16Array(n),
    life: new Uint8Array(n),
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    flags: new Uint8Array(n),
    mask,
    aux: new Uint16Array(n),
  };
  clearGrid(grid);
  return grid;
}

/** Empties the ball: every live cell becomes empty, every other cell wall, all state reset. */
export function clearGrid(g: Grid): void {
  const { type, mask } = g;
  for (let i = 0; i < type.length; i++) type[i] = mask[i] ? EMPTY : WALL;
  g.shade.fill(0);
  g.temp.fill(ROOM_TEMP);
  g.life.fill(0);
  g.vx.fill(0);
  g.vy.fill(0);
  g.flags.fill(0);
  g.aux.fill(0);
}

export function idx(g: Grid, x: number, y: number): number {
  return y * g.size + x;
}

/** True if (x, y) is inside the grid and inside the ball. */
export function isLive(g: Grid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < g.size && y < g.size && g.mask[y * g.size + x] === 1;
}
