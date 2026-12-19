import { mix, packHex } from './color';

/**
 * Aether's shimmer. Each cell takes its colour from its own state, not from where it
 * is on screen, so the colours travel with the liquid when it sloshes:
 *
 * - its shade (which moves with the cell) gives it a small offset of its own;
 * - its depth under the surface lays bands of colour along the surface, which
 *   follow the surface however it tilts and drift slowly downwards;
 * - deeper down the same colours darken a little, in whole bands (no dithering),
 *   so a full globe of Aether still shimmers all the way down.
 */
export const AETHER_STEPS = 32;
export const AETHER_LEVELS = 4;
/** The sweep moves one step every AETHER_TICKS ticks. */
const AETHER_TICKS = 3;
const SWEEP = ['#8a4ad0', '#d45ac8', '#5ad4e8', '#6a3ab8'];
/** Deep Aether mixes towards this, by DARKEN[level]. */
const DEEP = '#2c1a5c';
const DARKEN = [0, 0.14, 0.27, 0.4];
/** Depth (cells) where each darker level starts. */
const LEVEL_FROM = [0, 14, 22, 30];

/** Colours by level, then step: index = level * AETHER_STEPS + step. */
export function aetherTable(): Uint32Array {
  const table = new Uint32Array(AETHER_STEPS * AETHER_LEVELS);
  const deep = packHex(DEEP);
  for (let k = 0; k < AETHER_STEPS; k++) {
    const pos = (k / AETHER_STEPS) * SWEEP.length;
    const at = Math.floor(pos);
    const c = mix(packHex(SWEEP[at]), packHex(SWEEP[(at + 1) % SWEEP.length]), pos - at);
    for (let level = 0; level < AETHER_LEVELS; level++)
      table[level * AETHER_STEPS + k] = mix(c, deep, DARKEN[level]);
  }
  return table;
}

/** How dark Aether is `d` cells under its surface: 0 (none) to AETHER_LEVELS - 1. */
export function aetherLevel(d: number): number {
  return d >= LEVEL_FROM[3] ? 3 : d >= LEVEL_FROM[2] ? 2 : d >= LEVEL_FROM[1] ? 1 : 0;
}

/** Index into aetherTable() for a cell of this shade, `d` cells deep, at sim tick `tick`. */
export function aetherIndex(shade: number, d: number, tick: number): number {
  const step = ((shade >> 5) + d - ((tick / AETHER_TICKS) | 0)) & (AETHER_STEPS - 1);
  return aetherLevel(d) * AETHER_STEPS + step;
}
