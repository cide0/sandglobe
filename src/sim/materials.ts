/**
 * The material table: the single source of truth for every material.
 * A material's id is its index in MATERIALS, and the value stored in grid.type.
 *
 * To add a material: append one entry here, add optional rows in reactions.ts,
 * an unlock recipe and hint in progress/recipes.ts, and one test in tests/.
 */

export type Family = 'empty' | 'static' | 'powder' | 'solid' | 'liquid' | 'gas';

export interface Material {
  readonly id: number;
  readonly name: string;
  readonly family: Family;
  /** Relative density, water = 100. */
  readonly density: number;
  /** 3 to 4 close shades (hex); a cell's shade picks one. Empty and wall are drawn by the renderer. */
  readonly palette: readonly string[];
}

export const EMPTY = 0;
export const WALL = 1;

export const MATERIALS: readonly Material[] = [
  { id: EMPTY, name: 'empty', family: 'empty', density: 0, palette: ['#18223a'] },
  { id: WALL, name: 'wall', family: 'static', density: 10000, palette: ['#2b4566'] },
];
