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
  /** Relative density, water = 100. Heavier powders and liquids sink through lighter fluids. */
  readonly density: number;
  /** Powders: chance per tick that a diagonal slide is refused (0 = flows freely). */
  readonly friction: number;
  /** Liquids: chance per tick that the cell skips its move (0 = rushes, near 1 = oozes). */
  readonly viscosity: number;
  /** Liquids: how many cells it may spread sideways in one tick. */
  readonly dispersion: number;
  /**
   * 3 to 4 close shades (hex); a cell's shade picks one. Empty and wall are drawn by
   * the renderer. Liquids are shaded by depth instead, so they read as one body:
   * their 4 shades are the surface, just below it, the body and the depths.
   */
  readonly palette: readonly string[];
}

export const EMPTY = 0;
export const WALL = 1;
export const SAND = 2;
export const WATER = 3;

const BASE = { friction: 0, viscosity: 0, dispersion: 0 } as const;

export const MATERIALS: readonly Material[] = [
  { ...BASE, id: EMPTY, name: 'empty', family: 'empty', density: 0, palette: ['#18223a'] },
  { ...BASE, id: WALL, name: 'wall', family: 'static', density: 10000, palette: ['#2b4566'] },
  {
    ...BASE,
    id: SAND,
    name: 'sand',
    family: 'powder',
    density: 160,
    friction: 0.1,
    palette: ['#e2bf72', '#d4ad5f', '#ecd08a', '#c99f52'],
  },
  {
    ...BASE,
    id: WATER,
    name: 'water',
    family: 'liquid',
    density: 100,
    dispersion: 5,
    palette: ['#7cb8f0', '#4b91e4', '#3577d6', '#2a62bb'],
  },
];

/*
 * Flat lookup tables built from MATERIALS, indexed by material id, for the hot loops:
 * reading a typed array is much cheaper than reading a field of a Material object.
 */
export const FAMILY_EMPTY = 0;
export const FAMILY_STATIC = 1;
export const FAMILY_POWDER = 2;
export const FAMILY_SOLID = 3;
export const FAMILY_LIQUID = 4;
export const FAMILY_GAS = 5;

const FAMILY_CODES: Record<Family, number> = {
  empty: FAMILY_EMPTY,
  static: FAMILY_STATIC,
  powder: FAMILY_POWDER,
  solid: FAMILY_SOLID,
  liquid: FAMILY_LIQUID,
  gas: FAMILY_GAS,
};

/** Family code per material. */
export const FAMILY = Uint8Array.from(MATERIALS, (m) => FAMILY_CODES[m.family]);
export const DENSITY = Uint16Array.from(MATERIALS, (m) => m.density);
export const FRICTION = Float32Array.from(MATERIALS, (m) => m.friction);
export const VISCOSITY = Float32Array.from(MATERIALS, (m) => m.viscosity);
export const DISPERSION = Uint8Array.from(MATERIALS, (m) => m.dispersion);
/** 1 if a heavier material can sink through this one (liquids and gases). */
export const FLUID = Uint8Array.from(MATERIALS, (m) =>
  m.family === 'liquid' || m.family === 'gas' ? 1 : 0,
);
