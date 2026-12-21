import { describe, expect, it } from 'vitest';
import { placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { idx } from '../src/sim/grid';
import {
  ACORN,
  AETHER,
  CHICKEN_EGG,
  FISH_ROE,
  SEAWEED_SPORE,
  ASH,
  BERRIES,
  BERRY_JUICE,
  BERRY_SEED,
  CLAY,
  COAL,
  FLOWER_SEED,
  GLITTER,
  GRAVEL,
  GUNPOWDER,
  LEAVES,
  NECTAR,
  SALT,
  WOOD,
  DIRT,
  FIRE,
  GLASS,
  GRASS_SEED,
  ICE,
  LAVA,
  MOLTEN_GLASS,
  MUD,
  SALT_WATER,
  SAND,
  SNOW,
  STONE,
  SULFUR,
  WATER,
} from '../src/sim/materials';
import { DISCOVERIES, discoveryOfMaterial, isMakeable } from '../src/progress/recipes';
import { step, type World } from '../src/sim/step';
import { CHICK, FISH } from '../src/creatures/species';
import { layEgg } from '../src/creatures/store';
import { HATCH_TICKS } from '../src/creatures/update';
import { fillRect, run, world } from './helpers';

/**
 * Every recipe that can be made by playing really works in the simulation: each
 * scenario starts from an empty globe, pours only the item's own ingredients (its
 * `from` list) and plays until the sim reports the item made. Together with the
 * reachability test this proves every makeable discovery can be reached from the
 * starting six.
 */
type Scenario = { ticks: number; setup: (w: World) => void };

/** Throws a band of cells at the right-hand glass at speed. */
function throwAtGlass(w: World, material: number): void {
  const g = w.grid;
  for (let y = 20; y < 44; y++) {
    for (let x = 30; x < 36; x++) {
      const i = idx(g, x, y);
      placeCell(g, i, material, w.rng.next());
      g.vx[i] = 9;
      g.vy[i] = -1;
    }
  }
}

const SCENARIOS: Record<string, Scenario> = {
  steam: { ticks: 200, setup: (w) => lavaUnderWater(w) },
  stone: { ticks: 200, setup: (w) => lavaUnderWater(w) },
  sulfur: { ticks: 600, setup: (w) => lavaUnderWater(w) },
  mud: {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 10, 48, 54, 60, DIRT);
      fillRect(w, 10, 30, 54, 36, WATER);
    },
  },
  ice: {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 30, 56, 60, SNOW);
      const g = w.grid;
      for (let y = 42; y < 46; y++) {
        for (let x = 30; x < 34; x++) placeCell(g, idx(g, x, y), WATER, w.rng.next());
      }
    },
  },
  'molten-glass': {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 50, 56, 60, LAVA);
      fillRect(w, 20, 40, 44, 44, SAND);
    },
  },
  glass: {
    ticks: 4000,
    setup: (w) => {
      fillRect(w, 8, 54, 56, 60, SAND);
      fillRect(w, 26, 46, 38, 50, MOLTEN_GLASS);
    },
  },
  fire: {
    ticks: 400,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, LAVA);
      fillRect(w, 24, 44, 40, 46, GRASS_SEED);
    },
  },
  smoke: { ticks: 400, setup: (w) => seedsOnFire(w) },
  ash: { ticks: 800, setup: (w) => seedsOnFire(w) },
  obsidian: {
    ticks: 400,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, ICE);
      fillRect(w, 26, 36, 38, 40, LAVA);
    },
  },
  gravel: { ticks: 120, setup: (w) => throwAtGlass(w, STONE) },
  glitter: { ticks: 120, setup: (w) => throwAtGlass(w, GLASS) },
  clay: {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, MUD);
      fillRect(w, 8, 40, 56, 51, SAND);
    },
  },
  brick: {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, LAVA);
      fillRect(w, 24, 44, 40, 46, CLAY);
    },
  },
  'salt-water': {
    ticks: 4000,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, STONE);
      fillRect(w, 8, 40, 56, 48, WATER);
    },
  },
  salt: {
    ticks: 400,
    setup: (w) => {
      fillRect(w, 8, 54, 56, 60, LAVA);
      fillRect(w, 16, 36, 48, 42, SALT_WATER);
    },
  },
  acid: {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 48, 56, 60, WATER);
      fillRect(w, 28, 36, 36, 40, SULFUR);
    },
  },

  // Plants (M6): seeds sprout on their soil; some grow into something new.
  'flower-seeds': {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 50, 56, 60, MUD);
      fillRect(w, 24, 30, 40, 30, GRASS_SEED);
    },
  },
  nectar: { ticks: 4000, setup: (w) => dampDirt(w, FLOWER_SEED) },
  'berry-seeds': {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 50, 56, 60, DIRT);
      fillRect(w, 8, 49, 56, 49, ASH);
      run(w, 120);
      fillRect(w, 24, 30, 40, 30, FLOWER_SEED);
    },
  },
  acorns: {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 50, 56, 60, CLAY);
      fillRect(w, 24, 30, 40, 30, BERRY_SEED);
    },
  },
  wood: { ticks: 8000, setup: (w) => dampDirt(w, ACORN, 1) },
  leaves: { ticks: 8000, setup: (w) => dampDirt(w, ACORN, 1) },
  berries: { ticks: 8000, setup: (w) => dampDirt(w, BERRY_SEED, 1) },
  'pine-cones': {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 50, 56, 60, SNOW);
      fillRect(w, 28, 30, 36, 30, ACORN);
    },
  },
  'cactus-seeds': {
    ticks: 3000,
    setup: (w) => {
      fillRect(w, 8, 56, 56, 60, LAVA);
      fillRect(w, 8, 46, 56, 55, SAND);
      fillRect(w, 24, 30, 40, 30, GRASS_SEED);
    },
  },
  'seaweed-spores': {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 40, 56, 60, SALT_WATER);
      fillRect(w, 24, 20, 40, 20, GRASS_SEED);
    },
  },
  // Eggs (M7): from what plants do, and from where an egg rests or a chick goes.
  'chicken-egg': { ticks: 8000, setup: (w) => dampDirt(w, FLOWER_SEED, 31) },
  'duck-egg': {
    ticks: 900,
    setup: (w) => {
      fillRect(w, 8, 46, 56, 60, WATER);
      egg(w, CHICK, 32, 40);
    },
  },
  'frog-spawn': {
    ticks: 8000,
    setup: (w) => {
      // A mud bank on the left, a pond on the right.
      fillRect(w, 6, 44, 30, 60, MUD);
      fillRect(w, 31, 54, 58, 60, MUD);
      run(w, 300);
      fillRect(w, 34, 46, 56, 53, WATER);
      run(w, 300);
      fillRect(w, 18, 30, 30, 30, FLOWER_SEED);
    },
  },
  'turtle-egg': {
    ticks: 600,
    setup: (w) => {
      // Sand warmed by lava under it, the sea lapping at one side.
      fillRect(w, 4, 56, 60, 61, LAVA);
      fillRect(w, 4, 36, 60, 55, SAND);
      run(w, 600);
      fillRect(w, 44, 30, 56, 33, SALT_WATER);
      run(w, 60);
      egg(w, CHICK, 36, 30);
    },
  },
  'penguin-egg': {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 6, 48, 58, 60, SNOW);
      fillRect(w, 34, 40, 42, 47, ICE);
      egg(w, CHICK, 28, 40);
    },
  },
  'squirrel-egg': { ticks: 8000, setup: (w) => dampDirt(w, ACORN, 1) },
  'dog-egg': {
    ticks: 600,
    setup: (w) => {
      // A chick hatches on the dirt, then is buried deep under more of it.
      fillRect(w, 4, 50, 60, 61, DIRT);
      egg(w, CHICK, 32, 40);
      run(w, HATCH_TICKS + 30);
      fillRect(w, 18, 26, 46, 49, DIRT);
    },
  },
  'fish-roe': {
    ticks: 6000,
    setup: (w) => {
      fillRect(w, 8, 40, 56, 60, SALT_WATER);
      fillRect(w, 24, 20, 40, 20, SEAWEED_SPORE);
    },
  },
  'cat-egg': {
    ticks: HATCH_TICKS + 300,
    setup: (w) => {
      // Roe dropped on dry land: the fry hatches with no water in sight.
      fillRect(w, 4, 50, 60, 61, DIRT);
      egg(w, FISH, 32, 40);
    },
  },
  'mushroom-spores': {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, MUD);
      fillRect(w, 24, 40, 40, 40, GRASS_SEED);
      run(w, 60);
      fillRect(w, 8, 36, 56, 50, MUD);
    },
  },

  // Made from what plants make.
  'berry-juice': {
    ticks: 400,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, BERRIES);
      fillRect(w, 24, 36, 40, 40, GRAVEL);
    },
  },
  honey: {
    ticks: 2000,
    setup: (w) => {
      fillRect(w, 8, 56, 56, 60, LAVA);
      fillRect(w, 8, 53, 56, 55, SAND);
      fillRect(w, 8, 44, 56, 52, NECTAR);
    },
  },
  sugar: {
    ticks: 600,
    setup: (w) => {
      fillRect(w, 8, 54, 56, 60, LAVA);
      fillRect(w, 16, 40, 48, 46, BERRY_JUICE);
    },
  },
  coal: {
    ticks: 3000,
    setup: (w) => {
      fillRect(w, 8, 56, 56, 60, LAVA);
      fillRect(w, 8, 54, 56, 55, SAND);
      fillRect(w, 24, 51, 40, 53, WOOD);
      fillRect(w, 8, 40, 56, 53, SAND);
    },
  },
  oil: {
    ticks: 3000,
    setup: (w) => {
      fillRect(w, 8, 56, 56, 60, LAVA);
      fillRect(w, 8, 54, 56, 55, MUD);
      fillRect(w, 24, 51, 40, 53, LEAVES);
      fillRect(w, 8, 40, 56, 53, MUD);
    },
  },
  slime: {
    ticks: 400,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, MUD);
      fillRect(w, 16, 40, 48, 44, NECTAR);
    },
  },
  gunpowder: {
    ticks: 600,
    setup: (w) => {
      // Side by side in thin stripes, so all three touch.
      for (let x = 8; x <= 56; x++) fillRect(w, x, 50, x, 60, [COAL, SULFUR, SALT][x % 3]);
    },
  },
  aether: {
    ticks: 2000,
    setup: (w) => {
      fillRect(w, 8, 56, 56, 60, LAVA);
      fillRect(w, 8, 52, 56, 55, GLITTER);
      fillRect(w, 8, 44, 56, 51, NECTAR);
    },
  },
  'gold-dust': {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, STONE);
      fillRect(w, 8, 44, 56, 51, AETHER);
    },
  },
  crystal: {
    ticks: 1500,
    setup: (w) => {
      fillRect(w, 8, 52, 56, 60, GLASS);
      fillRect(w, 8, 44, 56, 51, AETHER);
    },
  },
  dynamite: {
    ticks: 600,
    setup: (w) => {
      // A pocket of gunpowder buried in clay, a thin trail of it up to the top, and
      // lava dropped on the trail to light it.
      fillRect(w, 26, 44, 38, 50, GUNPOWDER);
      fillRect(w, 32, 36, 32, 43, GUNPOWDER);
      fillRect(w, 8, 36, 56, 60, CLAY);
      fillRect(w, 30, 30, 34, 34, LAVA);
    },
  },
};

/** A bed of dirt, wet at one end by a pool of water, with `n` seeds dropped on it (or a row of them). */
function dampDirt(w: World, seed: number, n = 9): void {
  fillRect(w, 8, 48, 56, 60, DIRT);
  fillRect(w, 8, 45, 20, 47, WATER);
  run(w, 600);
  fillRect(w, 32 - (n >> 1), 24, 32 + (n >> 1), 24, seed);
}

/** Drops an egg of a species with its middle at (x, y). */
function egg(w: World, species: number, x: number, y: number): void {
  layEgg(w.grid.creatures, species, x, y);
}

function lavaUnderWater(w: World): void {
  fillRect(w, 8, 50, 56, 60, LAVA);
  fillRect(w, 8, 30, 56, 40, WATER);
}

function seedsOnFire(w: World): void {
  fillRect(w, 16, 52, 48, 60, GRASS_SEED);
  fillRect(w, 30, 48, 34, 50, FIRE);
}

/** Plays until `key` is reported made, or the scenario's ticks run out. Returns the tick it was made, or -1. */
function play(key: string, s: Scenario, seed: number): number {
  const w = world(64, seed);
  s.setup(w);
  drainCreated(w.events, () => {}); // nothing painted counts
  for (let t = 1; t <= s.ticks; t++) {
    step(w);
    let found = false;
    drainCreated(w.events, (m) => {
      if (discoveryOfMaterial(m)?.key === key) found = true;
    });
    if (found) return t;
  }
  return -1;
}

describe('every makeable recipe works in the simulation', () => {
  const makeable = DISCOVERIES.filter((d) => d.tier > 0 && isMakeable(d));

  it('has a scenario for each makeable discovery', () => {
    expect(Object.keys(SCENARIOS).sort()).toEqual(makeable.map((d) => d.key).sort());
  });

  for (const d of makeable) {
    it(`makes ${d.name} from ${d.from.join(' + ')}`, () => {
      const s = SCENARIOS[d.key];
      // Two seeds, so a recipe is not passing by luck.
      for (const seed of [1, 2]) expect(play(d.key, s, seed), `seed ${seed}`).toBeGreaterThan(0);
    });
  }

  it('uses only ingredients from each recipe (plus empty space)', () => {
    // A guard on the scenarios themselves: the materials poured must be the recipe's own.
    const poured: Record<string, number[]> = {
      steam: [LAVA, WATER],
      stone: [LAVA, WATER],
      sulfur: [LAVA, WATER],
      mud: [DIRT, WATER],
      ice: [SNOW, WATER],
      'molten-glass': [LAVA, SAND],
      glass: [SAND, MOLTEN_GLASS],
      fire: [LAVA, GRASS_SEED],
      smoke: [GRASS_SEED, FIRE],
      ash: [GRASS_SEED, FIRE],
      obsidian: [ICE, LAVA],
      gravel: [STONE],
      glitter: [GLASS],
      clay: [MUD, SAND],
      brick: [LAVA, CLAY],
      'salt-water': [STONE, WATER],
      salt: [LAVA, SALT_WATER],
      acid: [WATER, SULFUR],
      'flower-seeds': [MUD, GRASS_SEED],
      nectar: [DIRT, WATER, FLOWER_SEED],
      'berry-seeds': [DIRT, ASH, FLOWER_SEED],
      acorns: [CLAY, BERRY_SEED],
      wood: [DIRT, WATER, ACORN],
      leaves: [DIRT, WATER, ACORN],
      berries: [DIRT, WATER, BERRY_SEED],
      'pine-cones': [SNOW, ACORN],
      'cactus-seeds': [LAVA, SAND, GRASS_SEED],
      'seaweed-spores': [SALT_WATER, GRASS_SEED],
      'mushroom-spores': [MUD, GRASS_SEED],
      'berry-juice': [BERRIES, GRAVEL],
      honey: [LAVA, SAND, NECTAR],
      sugar: [LAVA, BERRY_JUICE],
      coal: [LAVA, SAND, WOOD],
      oil: [LAVA, MUD, LEAVES],
      slime: [MUD, NECTAR],
      gunpowder: [COAL, SULFUR, SALT],
      aether: [LAVA, GLITTER, NECTAR],
      'gold-dust': [STONE, AETHER],
      crystal: [GLASS, AETHER],
      'chicken-egg': [DIRT, WATER, FLOWER_SEED],
      'duck-egg': [WATER, CHICKEN_EGG],
      'frog-spawn': [MUD, WATER, FLOWER_SEED],
      'turtle-egg': [LAVA, SAND, SALT_WATER, CHICKEN_EGG],
      'penguin-egg': [SNOW, ICE, CHICKEN_EGG],
      'squirrel-egg': [DIRT, WATER, ACORN],
      'fish-roe': [SALT_WATER, SEAWEED_SPORE],
      'dog-egg': [DIRT, CHICKEN_EGG],
      'cat-egg': [DIRT, FISH_ROE],
      dynamite: [GUNPOWDER, CLAY, LAVA],
    };
    const starting = new Set(['sand', 'water', 'dirt', 'snow', 'lava', 'grass-seeds']);
    for (const d of makeable) {
      for (const m of poured[d.key]) {
        const k = discoveryOfMaterial(m)!.key;
        expect(d.from.includes(k) || starting.has(k), `${d.key} pours ${k}`).toBe(true);
      }
    }
  });
});
