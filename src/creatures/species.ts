import {
  CHICKEN_EGG,
  DUCK_EGG,
  FISH_ROE,
  FROG_SPAWN,
  MATERIAL_COUNT,
  PENGUIN_EGG,
  SQUIRREL_EGG,
  TURTLE_EGG,
  DOG_EGG,
} from '../sim/materials';

/*
 * The animal species. Each one is a column in these tables (index = species id),
 * a sprite sheet in public/sprites/<name>.png (made by scripts/make-sprites.mjs),
 * and an egg material. To add an animal: a row here, its sheet, its egg material
 * and recipe, and its own move in update.ts.
 */

export const CHICK = 1;
export const DUCK = 2;
export const FROG = 3;
export const TURTLE = 4;
export const PENGUIN = 5;
export const SQUIRREL = 6;
export const FISH = 7;
export const DOG = 8;
export const SPECIES_COUNT = 9;

/** Sprite sheet names, by species (0 is the effects sheet: ghost, sleep, star). */
export const SHEETS = [
  'effects',
  'chick',
  'duck',
  'frog',
  'turtle',
  'penguin',
  'squirrel',
  'fish',
  'wiener-dog',
];

/** Life stages. */
export const EGG = 0;
export const BABY = 1;
export const ADULT = 2;

/** The egg material each species hatches from. */
export const EGG_MATERIAL = Uint8Array.from([
  0,
  CHICKEN_EGG,
  DUCK_EGG,
  FROG_SPAWN,
  TURTLE_EGG,
  PENGUIN_EGG,
  SQUIRREL_EGG,
  FISH_ROE,
  DOG_EGG,
]);

/** The species an egg material hatches into (0 for every other material). */
export const SPECIES_OF_EGG = new Uint8Array(MATERIAL_COUNT);
for (let s = 1; s < SPECIES_COUNT; s++) SPECIES_OF_EGG[EGG_MATERIAL[s]] = s;

/**
 * Body size in cells, by species and stage (index species * 3 + stage): what the
 * animal bumps into and stands on. The sprite art matches it (see make-sprites.mjs).
 */
export const BODY_W = Uint8Array.from([
  0, 0, 0, 4, 4, 6, 4, 4, 6, 5, 3, 5, 4, 4, 7, 4, 4, 5, 4, 4, 6, 5, 4, 5, 4, 8, 12,
]);
export const BODY_H = Uint8Array.from([
  0, 0, 0, 5, 4, 6, 5, 4, 5, 3, 3, 4, 5, 3, 4, 5, 5, 7, 5, 4, 6, 3, 2, 3, 5, 4, 5,
]);

/** Walking (or swimming, for fish) speed in cells per tick, for an adult; babies go 0.75 of it. */
export const SPEED = Float32Array.from([0, 0.28, 0.25, 0.3, 0.08, 0.2, 0.45, 0.3, 0.32]);
/** How many rows of the body sit below the surface when it floats. */
export const FLOAT_DEPTH = Uint8Array.from([0, 2, 1, 2, 2, 2, 2, 0, 2]);
/** Swims on purpose (paddles about in water); the others just float and head for land. */
export const SWIMS = Uint8Array.from([0, 0, 1, 1, 1, 1, 0, 1, 1]);
/** Lives in water (fish): swims all through it, and flops about on land. */
export const AQUATIC = Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 1, 0]);
/** Not hurt by deep cold. */
export const COLD_PROOF = Uint8Array.from([0, 0, 0, 0, 0, 1, 0, 1, 0]);
/** Highest wall (cells) it hops over when walking into it; up to 2 it just steps up. */
export const HOP = Uint8Array.from([0, 4, 4, 5, 3, 3, 5, 0, 3]);
/** Can stand on leaves and needles (frogs sit on them, squirrels run along branches). */
export const PERCHES = Uint8Array.from([0, 0, 0, 1, 0, 0, 1, 0, 0]);

export function bodyW(species: number, stage: number): number {
  return BODY_W[species * 3 + stage];
}

export function bodyH(species: number, stage: number): number {
  return BODY_H[species * 3 + stage];
}
