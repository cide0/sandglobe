import { describe, expect, it } from 'vitest';
import { placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { FLAG_BURNING, idx, type Grid } from '../src/sim/grid';
import {
  ACORN,
  ASH,
  BERRIES,
  BERRY_SEED,
  CACTUS,
  CACTUS_SEED,
  COAL,
  DIRT,
  DRY_GRASS,
  EMPTY,
  FAMILY,
  FAMILY_STATIC,
  FIRE,
  FLOWER,
  FLOWER_SEED,
  GRASS,
  GRASS_SEED,
  LAVA,
  LEAVES,
  MATERIALS,
  MUD,
  MUSHROOM,
  MUSHROOM_CAP,
  MUSHROOM_SPORE,
  NEEDLES,
  PINE_CONE,
  ROOT,
  SALT_WATER,
  SAND,
  SEAWEED,
  SEAWEED_SPORE,
  SNOW,
  SPARK,
  STEM,
  STONE,
  WALL,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { packAux, R_FRUIT, R_NONE } from '../src/sim/plants';
import { allocPlant, PLANT_MATURE, SP_OAK, SP_SEAWEED } from '../src/sim/plantTable';
import type { World } from '../src/sim/step';
import { count, fillRect, run, topOf, world } from './helpers';

const SLOW = 30_000;

/** Every part a plant grows (hanging fruit aside). */
const PARTS = [
  GRASS,
  DRY_GRASS,
  STEM,
  FLOWER,
  LEAVES,
  NEEDLES,
  WOOD,
  CACTUS,
  MUSHROOM,
  MUSHROOM_CAP,
  ROOT,
  SEAWEED,
];

/** A full-grown plant's record, for cells placed by hand. */
function plant(w: World, species = SP_OAK): number {
  const p = w.grid.plants;
  const id = allocPlant(p);
  p.species[id] = species;
  p.state[id] = PLANT_MATURE;
  p.water[id] = 0;
  return id;
}

/** A line of grown cells of material m, of plant id, from (x0, y0) to (x1, y1). */
function grown(w: World, id: number, x0: number, y0: number, x1: number, y1: number, m: number) {
  const g = w.grid;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      placeCell(g, idx(g, x, y), m, w.rng.next());
      g.aux[idx(g, x, y)] = packAux(id, R_NONE);
    }
  }
}

/** How many grown cells there are in the ball: anything anchored that is not the glass. */
function parts(g: Grid): number {
  let n = 0;
  for (let i = 0; i < g.type.length; i++)
    if (FAMILY[g.type[i]] === FAMILY_STATIC && g.type[i] !== WALL) n++;
  return n;
}

/** Burning plant cells, and (unless plantsOnly) flames. */
function burning(g: Grid, plantsOnly = false): number {
  let n = 0;
  for (let i = 0; i < g.type.length; i++) {
    if (g.type[i] === FIRE && !plantsOnly) n++;
    else if (FAMILY[g.type[i]] === FAMILY_STATIC && (g.flags[i] & FLAG_BURNING) !== 0) n++;
  }
  return n;
}

/** Keeps a small flame at the empty cells round cell i until a plant catches (or for 3 s). */
function torch(w: World, i: number): void {
  const g = w.grid;
  for (let t = 0; t < 180 && burning(g, true) === 0; t++) {
    for (const j of [i - g.size, i - 1, i + 1])
      if (g.type[j] === EMPTY) placeCell(g, j, FIRE, w.rng.next());
    run(w, 1);
  }
}

/** Lights the topmost grown cell in the ball. */
function lightTop(w: World): void {
  const { type } = w.grid;
  torch(
    w,
    type.findIndex((t) => FAMILY[t] === FAMILY_STATIC && t !== WALL),
  );
}

/** One seed dropped on 13 rows of soil and left to grow. */
function planted(seed: number, soil: number, ticks: number, s: number): World {
  const w = world(64, s);
  fillRect(w, 8, 48, 56, 60, soil);
  if (soil === DIRT) fillRect(w, 8, 45, 20, 47, WATER);
  run(w, 600);
  fillRect(w, 32, 24, 32, 24, seed);
  run(w, ticks);
  return w;
}

describe('a grown plant on fire', () => {
  it('every part catches from fire, lava, sparks and heat, and burns away', () => {
    for (const m of PARTS) {
      for (const by of [FIRE, LAVA, SPARK, 0]) {
        const label = `${MATERIALS[m].name} by ${by === 0 ? 'heat' : MATERIALS[by].name}`;
        const w = world(32, 3);
        const g = w.grid;
        fillRect(w, 4, 20, 28, 28, STONE);
        grown(w, plant(w), 14, 19, 18, 19, m);
        if (by === 0) g.temp[idx(g, 14, 19)] = 600;
        if (by === LAVA) fillRect(w, 10, 19, 13, 19, LAVA);
        for (let t = 0; t < 900 && (count(g, m) > 0 || burning(g) > 0); t++) {
          if ((by === FIRE || by === SPARK) && t < 40) fillRect(w, 12, 17, 15, 19, by);
          run(w, 1);
        }
        expect(count(g, m), label).toBe(0);
        expect(burning(g), label).toBe(0);
      }
    }
  });

  it(
    'burns down whole, whatever the species, with nothing left burning',
    () => {
      for (const [seed, soil, ticks, part] of [
        [GRASS_SEED, DIRT, 1500, GRASS],
        [FLOWER_SEED, DIRT, 1000, FLOWER],
        [BERRY_SEED, DIRT, 4000, LEAVES],
        [ACORN, DIRT, 5000, WOOD],
        [PINE_CONE, SNOW, 5000, NEEDLES],
        [CACTUS_SEED, SAND, 4000, CACTUS],
      ]) {
        const label = MATERIALS[seed].name;
        const w = planted(seed, soil, ticks, 3);
        const g = w.grid;
        expect(count(g, part), label).toBeGreaterThan(0);
        if (part !== GRASS) {
          // Only the first plant: its seeds may have grown others, out of reach.
          const mine = (): number => {
            let n = 0;
            for (let i = 0; i < g.type.length; i++) if ((g.aux[i] & 255) === 1) n++;
            return n;
          };
          expect(mine(), label).toBeGreaterThan(8);
          if (soil !== SNOW) expect(count(g, ROOT), label).toBeGreaterThan(2);
          lightTop(w);
          for (let t = 0; t < 2500 && mine() > 0; t++) run(w, 1);
          if (seed === PINE_CONE) expect(mine(), label).toBeLessThan(6);
          else expect(mine(), label).toBe(0);
        } else {
          const before = parts(g);
          lightTop(w);
          run(w, 300);
          expect(parts(g), label).toBeLessThan(before);
        }
        run(w, 1500);
        expect(burning(g), label).toBe(0);
      }
    },
    SLOW,
  );

  it('burns on down into roots shut in the soil, leaving ash there, not fire', () => {
    for (const soil of [DIRT, MUD, SAND]) {
      const w = world(64, 5);
      const g = w.grid;
      fillRect(w, 8, 40, 56, 60, soil);
      run(w, 100);
      const id = plant(w);
      grown(w, id, 32, 30, 32, 39, STEM);
      grown(w, id, 32, 40, 32, 48, ROOT);
      grown(w, id, 30, 45, 30, 45, ROOT); // a side root, joined at its corner
      grown(w, id, 31, 44, 31, 44, ROOT);
      const soilBefore = count(g, soil);
      torch(w, idx(g, 32, 30));
      run(w, 1200);
      const label = MATERIALS[soil].name;
      expect(count(g, STEM), label).toBe(0);
      expect(count(g, ROOT), label).toBe(0);
      expect(burning(g), label).toBe(0);
      expect(count(g, ASH), label).toBeGreaterThan(5);
      if (soil !== MUD) expect(count(g, soil), label).toBe(soilBefore);
    }
  });

  it('does not spread through soil, nor from root to root of another plant', () => {
    const w = world(64, 6);
    const g = w.grid;
    fillRect(w, 8, 40, 56, 60, DIRT);
    run(w, 100);
    const a = plant(w);
    const b = plant(w);
    const c = plant(w);
    grown(w, a, 20, 30, 20, 39, STEM);
    grown(w, a, 20, 40, 20, 45, ROOT);
    grown(w, b, 21, 43, 26, 43, ROOT); // touches a's roots underground
    grown(w, c, 20, 47, 26, 47, ROOT); // a cell of dirt between
    g.temp[idx(g, 20, 30)] = 500;
    run(w, 1200);
    expect(count(g, STEM)).toBe(0);
    expect(count(g, ROOT)).toBe(6 + 7);
  });

  it('burns grown wood through a hill, but poured wood only slowly', () => {
    const left = (own: boolean): number => {
      const w = world(64, 7);
      const g = w.grid;
      fillRect(w, 8, 50, 56, 60, STONE);
      if (own) grown(w, plant(w), 31, 20, 32, 49, WOOD);
      else fillRect(w, 31, 20, 32, 49, WOOD);
      fillRect(w, 26, 40, 30, 49, SAND);
      fillRect(w, 33, 40, 37, 49, SAND);
      fillRect(w, 28, 17, 35, 21, FIRE);
      run(w, 600);
      expect(count(g, COAL)).toBe(0);
      return count(g, WOOD);
    };
    expect(left(true)).toBe(0);
    expect(left(false)).toBeGreaterThan(40);
  });

  it('takes its hanging fruit with it', () => {
    const w = world(64, 8);
    const g = w.grid;
    const id = plant(w);
    grown(w, id, 20, 30, 40, 30, LEAVES);
    for (let x = 20; x <= 40; x += 4) {
      placeCell(g, idx(g, x, 31), BERRIES, 1);
      g.aux[idx(g, x, 31)] = packAux(id, R_FRUIT);
    }
    g.temp[idx(g, 20, 30)] = 500;
    run(w, 400);
    expect(count(g, LEAVES)).toBe(0);
    expect(count(g, BERRIES)).toBeLessThan(3);
  });

  it('reports fire and ash made, for the discoveries', () => {
    const w = world(64, 9);
    const g = w.grid;
    fillRect(w, 8, 40, 56, 60, DIRT);
    const id = plant(w);
    grown(w, id, 32, 36, 32, 39, STEM);
    grown(w, id, 32, 40, 32, 46, ROOT);
    fillRect(w, 33, 39, 34, 39, LAVA);
    const made = new Set<number>();
    for (let t = 0; t < 400; t++) {
      run(w, 1);
      drainCreated(w.events, (m) => made.add(m));
    }
    expect(count(g, ROOT)).toBe(0);
    expect(made.has(FIRE)).toBe(true);
    expect(made.has(ASH)).toBe(true);
  });

  it('is put out by water, and wet parts do not catch', () => {
    const w = world(64, 10);
    const g = w.grid;
    fillRect(w, 8, 50, 56, 60, STONE);
    fillRect(w, 8, 40, 56, 49, WATER);
    run(w, 200);
    const surface = topOf(g, 20, WATER);
    const id = plant(w);
    grown(w, id, 32, 20, 32, 49, WOOD); // a trunk standing in a pond
    grown(w, id, 30, surface - 3, 34, surface - 3, LEAVES);
    g.temp[idx(g, 32, 20)] = 500;
    run(w, 2000);
    expect(burning(g)).toBe(0);
    for (let y = 20; y < surface - 3; y++) expect(g.type[idx(g, 32, y)]).not.toBe(WOOD);
    for (let y = surface + 3; y < 50; y++) expect(g.type[idx(g, 32, y)]).toBe(WOOD);
  });
});

describe('seaweed and fire', () => {
  /** A sea with a dense bed of seaweed right up to its surface, and strands beside it. */
  function sea(water: number): World {
    const w = world(64, 11);
    fillRect(w, 8, 54, 56, 60, SAND);
    fillRect(w, 8, 34, 56, 53, water);
    run(w, 300);
    const top = topOf(w.grid, 32, water);
    const id = plant(w, SP_SEAWEED);
    grown(w, id, 24, top + 1, 34, 53, SEAWEED);
    grown(w, id, 40, top + 1, 40, 53, SEAWEED);
    grown(w, id, 44, 46, 46, 47, SEAWEED_SPORE);
    for (let y = 46; y <= 47; y++) for (let x = 44; x <= 46; x++) w.grid.aux[idx(w.grid, x, y)] = 0;
    return w;
  }

  it('under water it survives fire, sparks and lava, at the surface and under it', () => {
    for (const water of [SALT_WATER, WATER]) {
      const w = sea(water);
      const g = w.grid;
      const weed = count(g, SEAWEED);
      const spores = count(g, SEAWEED_SPORE);
      for (let k = 0; k < 20; k++) {
        const top = topOf(g, 28, water);
        fillRect(w, 20, top - 4, 44, top - 1, k % 2 === 0 ? FIRE : SPARK);
        run(w, 10);
      }
      // Flames right in the middle of the bed, and heat.
      placeCell(g, idx(g, 29, 47), FIRE, 1);
      g.temp[idx(g, 29, 44)] = 900;
      g.temp[idx(g, 24, 46)] = 900;
      run(w, 30);
      expect(count(g, SEAWEED), MATERIALS[water].name).toBeGreaterThanOrEqual(weed - 1);
      const top = topOf(g, 40, water);
      fillRect(w, 38, top - 4, 42, top - 2, LAVA);
      run(w, 600);
      expect(count(g, SEAWEED), MATERIALS[water].name).toBeGreaterThanOrEqual(weed - 1);
      expect(count(g, SEAWEED_SPORE), MATERIALS[water].name).toBeGreaterThanOrEqual(spores);
    }
  });

  it('a wide, dense bed that sticks out of the sea burns down to the water, no further', () => {
    const w = world(128, 14);
    const g = w.grid;
    fillRect(w, 8, 100, 120, 124, SAND);
    fillRect(w, 8, 70, 120, 99, SALT_WATER);
    run(w, 300);
    const top = topOf(g, 64, SALT_WATER);
    const id = plant(w, SP_SEAWEED);
    // Solid, with open sea on both sides.
    grown(w, id, 24, top - 8, 104, 99, SEAWEED);
    const under = (99 - top) * 81;
    lightTop(w);
    run(w, 1200);
    expect(burning(g)).toBe(0);
    expect(count(g, SEAWEED)).toBeGreaterThan(under * 0.9);
    expect(count(g, SEAWEED)).toBeLessThan(under * 1.15); // 8 rows stood out: 28 % more
  });

  it('stranded on dry ground it burns like other plants, spores too', () => {
    const w = sea(SALT_WATER);
    const g = w.grid;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === SALT_WATER) g.type[i] = EMPTY;
    run(w, 50);
    expect(count(g, SEAWEED)).toBeGreaterThan(100);
    lightTop(w);
    run(w, 300);
    if (count(g, SEAWEED) > 0) lightTop(w); // the strand that stands apart
    run(w, 300);
    expect(count(g, SEAWEED)).toBe(0);
    const y = topOf(g, 45, SEAWEED_SPORE);
    expect(y).toBeGreaterThan(0);
    for (let t = 0; t < 20; t++) {
      fillRect(w, 42, y - 2, 48, y, FIRE);
      run(w, 1);
    }
    run(w, 300);
    expect(count(g, SEAWEED_SPORE)).toBe(0);
    expect(burning(g)).toBe(0);
  });
});

describe('poured seeds and berries', () => {
  it('fruit and mushroom spores still burn as they did', () => {
    for (const m of [BERRIES, MUSHROOM_SPORE]) {
      const w = world(64, 12);
      const n = fillRect(w, 16, 50, 48, 60, m);
      fillRect(w, 30, 46, 34, 49, FIRE);
      run(w, 60);
      expect(count(w.grid, m)).toBeLessThan(n);
    }
  });
});
