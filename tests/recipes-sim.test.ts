import { describe, expect, it } from 'vitest';
import { placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { idx } from '../src/sim/grid';
import {
  CLAY,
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
import { fillRect, world } from './helpers';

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
};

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
