import { describe, expect, it } from 'vitest';
import {
  ACORN,
  BERRIES,
  BERRY_SEED,
  CACTUS_SEED,
  DIRT,
  EMPTY,
  FLOWER_SEED,
  GRASS_SEED,
  LEAVES,
  MATERIALS,
  MUD,
  MUSHROOM_SPORE,
  PINE_CONE,
  SALT_WATER,
  SAND,
  SEAWEED,
  SEAWEED_SPORE,
  STONE,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { placeCell } from '../src/sim/brush';
import { idx, type Grid } from '../src/sim/grid';
import { GRAVITY } from '../src/sim/motion';
import { MAX_PLANTS, PLANT_FREE, PLANT_MATURE, SP_OAK } from '../src/sim/plantTable';
import { packAux, R_FRUIT, R_STEM } from '../src/sim/plants';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { setWorldGravity, step, type World } from '../src/sim/step';
import { turnContents } from '../src/sim/turn';
import { Rng } from '../src/util/rng';
import { ADULT, SQUIRREL } from '../src/creatures/species';
import { removeCreature, spawnCreature } from '../src/creatures/store';
import { count, fillRect, run, world } from './helpers';

/** A seed that has not sprouted is gone after 20 s; all of a heap within about 1 s more. */
const LIFE = 1200;
const SPREAD = 70;

const SEEDS = [
  GRASS_SEED,
  FLOWER_SEED,
  BERRY_SEED,
  ACORN,
  PINE_CONE,
  CACTUS_SEED,
  SEAWEED_SPORE,
  MUSHROOM_SPORE,
];

/** A bare floor of a material no seed grows on. */
function floor(material = STONE, seed = 5): World {
  const w = world(64, seed);
  fillRect(w, 0, 50, 63, 63, material);
  return w;
}

/** Runs with `before` called ahead of every tick; expects all of the seed to last LIFE, and to be gone soon after. */
function expectGone(w: World, seed: number, label: string, before: (t: number) => void = () => {}) {
  const n = count(w.grid, seed);
  expect(n, label).toBeGreaterThan(0);
  for (let t = 1; t <= LIFE + SPREAD; t++) {
    before(t);
    step(w);
    if (t === LIFE - 1) expect(count(w.grid, seed), `${label} after 20 s`).toBe(n);
  }
  expect(count(w.grid, seed), `${label} in the end`).toBe(0);
}

/** Takes every plant record there is: a cell of wood in the floor for each. */
function fillPlants(g: Grid): void {
  let i = 51 * g.size;
  for (let id = 1; id < MAX_PLANTS; id++) {
    while (g.mask[++i] === 0);
    placeCell(g, i, WOOD, id);
    g.aux[i] = id;
    g.plants.state[id] = PLANT_MATURE;
    g.plants.species[id] = SP_OAK;
    g.plants.water[id] = 0.1; // too dry for fruit
  }
}

describe('seeds that do not sprout', () => {
  it('are gone 20 seconds after they were poured, whatever the kind, not all in one frame', () => {
    for (const seed of SEEDS) {
      const w = floor();
      const stone = count(w.grid, STONE);
      fillRect(w, 28, 42, 36, 49, seed);
      let last = count(w.grid, seed);
      let most = 0;
      expectGone(w, seed, MATERIALS[seed].name, () => {
        const n = count(w.grid, seed);
        most = Math.max(most, last - n);
        last = n;
      });
      expect(most, MATERIALS[seed].name).toBeLessThan(20); // of 72
      expect(count(w.grid, STONE), 'the floor').toBe(stone);
    }
  });

  it('each have their own time: seeds poured later stay longer', () => {
    const w = floor();
    fillRect(w, 20, 49, 24, 49, ACORN);
    run(w, 600);
    fillRect(w, 40, 49, 44, 49, PINE_CONE);
    run(w, 600 + SPREAD);
    expect(count(w.grid, ACORN)).toBe(0);
    expect(count(w.grid, PINE_CONE)).toBe(5);
    run(w, 600);
    expect(count(w.grid, PINE_CONE)).toBe(0);
  });

  it('go in the same time however they are moved: shaken, turned, buried or weightless', () => {
    const shaken = floor();
    fillRect(shaken, 28, 46, 36, 49, FLOWER_SEED);
    expectGone(shaken, FLOWER_SEED, 'shaken', (t) => {
      setWorldGravity(shaken, 0, GRAVITY, ((t >> 2) & 1) === 0 ? 1.5 : -1.5, 0);
    });

    const turned = floor();
    fillRect(turned, 28, 46, 36, 49, FLOWER_SEED);
    expectGone(turned, FLOWER_SEED, 'turned', () => turnContents(turned.grid, turned.rings, 0.05));

    const buried = floor(SAND);
    fillRect(buried, 28, 46, 36, 49, FLOWER_SEED);
    fillRect(buried, 4, 30, 60, 49, SAND);
    expectGone(buried, FLOWER_SEED, 'buried');
    // The sand has closed over where they lay.
    for (let y = 46; y < 50; y++)
      for (let x = 28; x <= 36; x++) expect(buried.grid.type[idx(buried.grid, x, y)]).toBe(SAND);

    const weightless = world(64, 5);
    setWorldGravity(weightless, 0, 0);
    fillRect(weightless, 28, 28, 36, 36, FLOWER_SEED);
    expectGone(weightless, FLOWER_SEED, 'weightless');
  });

  it('go also where they lie too close to a trunk, or no more plants fit in the ball', () => {
    const w = floor(DIRT);
    const g = w.grid;
    fillRect(w, 32, 49, 32, 49, ACORN);
    while (g.plants.state[1] === PLANT_FREE) step(w);
    fillRect(w, 28, 47, 29, 49, ACORN);
    run(w, LIFE + SPREAD);
    let loose = 0;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === ACORN && g.aux[i] === 0) loose++;
    expect(loose).toBe(0);
    let trees = 0;
    for (let id = 1; id < MAX_PLANTS; id++) if (g.plants.state[id] !== PLANT_FREE) trees++;
    expect(trees).toBe(1);

    const full = floor(DIRT);
    fillPlants(full.grid);
    fillRect(full, 20, 48, 44, 49, BERRY_SEED);
    expectGone(full, BERRY_SEED, 'no more plants');
  });

  it('leave no hole in the water', () => {
    for (const water of [WATER, SALT_WATER]) {
      const w = floor();
      const g = w.grid;
      const seed = water === WATER ? ACORN : SEAWEED_SPORE;
      fillRect(w, 28, 46, 36, 49, seed);
      if (water === SALT_WATER) fillPlants(g); // so that none can sprout
      fillRect(w, 0, 30, 63, 49, water);
      run(w, LIFE + SPREAD + 120);
      expect(count(g, seed)).toBe(0);
      let holes = 0;
      for (let y = 34; y < 50; y++)
        for (let x = 0; x < 64; x++)
          if (g.type[idx(g, x, y)] === EMPTY && g.mask[idx(g, x, y)]) holes++;
      expect(holes, MATERIALS[water].name).toBe(0);
    }
  });

  it('leave no hole in a thick bed of seaweed either, where the water could not flow in', () => {
    const w = floor();
    const g = w.grid;
    fillPlants(g); // so that nothing can sprout
    const lying: number[] = [];
    for (const [x, seed] of [
      [28, SEAWEED_SPORE],
      [32, ACORN],
      [36, GRASS_SEED],
    ]) {
      placeCell(g, idx(g, x, 47), seed, x * 37);
      lying.push(idx(g, x, 47));
    }
    fillRect(w, 24, 40, 40, 49, SEAWEED);
    fillRect(w, 0, 30, 63, 49, SALT_WATER);
    run(w, LIFE - 1);
    for (const i of lying) expect([SEAWEED_SPORE, ACORN, GRASS_SEED]).toContain(g.type[i]);
    run(w, SPREAD);
    for (const i of lying) expect(g.type[i]).toBe(SALT_WATER);
  });

  it('may still sprout until the very end', () => {
    for (const seed of [ACORN, FLOWER_SEED, BERRY_SEED]) {
      const w = floor();
      const g = w.grid;
      fillRect(w, 32, 49, 32, 49, seed);
      run(w, LIFE - 30);
      expect(g.type[idx(g, 32, 49)]).toBe(seed);
      // Good soil, at the last moment.
      for (let y = 50; y < 54; y++)
        for (let x = 29; x < 36; x++) placeCell(g, idx(g, x, y), DIRT, x);
      run(w, SPREAD + 40);
      expect(g.plants.state[1], MATERIALS[seed].name).not.toBe(PLANT_FREE);
    }
  });

  it('start afresh in a loaded globe', () => {
    const w = floor();
    fillRect(w, 28, 46, 36, 49, PINE_CONE);
    run(w, 1000);
    const back = world(64, 6);
    expect(decodeGlobe(back.grid, encodeGlobe(w.grid), new Rng(2))).toBe(true);
    expectGone(back, PINE_CONE, 'loaded');
  });

  it('start afresh when a squirrel has carried them off and buried them', () => {
    const w = floor();
    const g = w.grid;
    const c = g.creatures;
    const k = spawnCreature(c, SQUIRREL, ADULT, 32, 49, true);
    c.carry[k] = 1;
    run(w, LIFE + SPREAD); // nowhere to bury it: it keeps it
    expect(c.carry[k]).toBe(1);
    // A thin layer of mud on the stone: soft enough to bury it, too thin to sprout in.
    for (let x = 0; x < 64; x++)
      if (g.type[idx(g, x, 50)] === STONE) placeCell(g, idx(g, x, 50), MUD, x);
    for (let t = 0; t < 40_000 && c.carry[k] === 1; t++) step(w);
    expect(count(g, ACORN)).toBe(1);
    removeCreature(c, k);
    expectGone(w, ACORN, 'buried again');
  });
});

describe('fruit', () => {
  it('hangs as long as it likes; its 20 seconds start when it falls', () => {
    const w = floor();
    const g = w.grid;
    // A bit of a tree (record 1) with an acorn and a pine cone under its leaves.
    g.plants.state[1] = PLANT_MATURE;
    g.plants.species[1] = SP_OAK;
    g.plants.water[1] = 0.1; // too dry for more fruit
    for (const [x, m] of [
      [30, ACORN],
      [34, PINE_CONE],
    ]) {
      placeCell(g, idx(g, x, 30), LEAVES, 1);
      g.aux[idx(g, x, 30)] = packAux(1, 0);
      placeCell(g, idx(g, x, 31), m, x * 37);
      g.aux[idx(g, x, 31)] = packAux(1, R_FRUIT);
    }
    placeCell(g, idx(g, 32, 30), WOOD, 1);
    g.aux[idx(g, 32, 30)] = packAux(1, R_STEM);
    const hanging = (): boolean =>
      g.type[idx(g, 30, 31)] === ACORN && g.type[idx(g, 34, 31)] === PINE_CONE;
    for (let t = 0; t < 2 * LIFE; t++) {
      g.plants.water[1] = 0.1;
      step(w);
    }
    expect(hanging()).toBe(true);
    g.aux[idx(g, 30, 31)] = 0;
    g.aux[idx(g, 34, 31)] = 0;
    run(w, LIFE - 1);
    expect(count(g, ACORN)).toBe(1);
    expect(count(g, PINE_CONE)).toBe(1);
    run(w, SPREAD);
    expect(count(g, ACORN)).toBe(0);
    expect(count(g, PINE_CONE)).toBe(0);
  });

  it('berries are no seeds: they stay', () => {
    const w = floor(DIRT); // (stone would crush them)
    fillRect(w, 28, 46, 36, 49, BERRIES);
    run(w, 2 * LIFE);
    expect(count(w.grid, BERRIES)).toBe(36);
  });
});
