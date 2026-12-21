import { describe, expect, it } from 'vitest';
import {
  ACORN,
  BERRY_SEED,
  CLAY,
  DIRT,
  DRY_LEAVES,
  EMPTY,
  FAMILY,
  FAMILY_STATIC,
  FIRE,
  FLOWER_SEED,
  GRASS,
  LEAVES,
  MATERIALS,
  MUD,
  ROOT,
  STONE,
  WOOD,
} from '../src/sim/materials';
import { placeCell } from '../src/sim/brush';
import { idx, type Grid } from '../src/sim/grid';
import { PLANT_FREE, PLANT_MATURE, SP_OAK } from '../src/sim/plantTable';
import {
  auxRole,
  ID_MASK,
  isGrown,
  packAux,
  PLANT_EVERY,
  R_FRUIT,
  R_STEM,
  stepPlants,
} from '../src/sim/plants';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { step, type World } from '../src/sim/step';
import { Rng } from '../src/util/rng';
import { ADULT, CHICK } from '../src/creatures/species';
import { spawnCreature } from '../src/creatures/store';
import { count, fillRect, run, world } from './helpers';

/** The game's own grid: a big oak needs the room. */
const SIZE = 256;
const GROUND = 180;
const SLOW = 60_000;

/** The biggest tree of the forest scene (scripts/make-scenes.mjs), crown and all, and its crown's width. */
const SCENE_HEIGHT = 57 + 12;
const SCENE_WIDTH = 2 * 16;
const SCENE_TRUNK = 3;

function ground(soil: number, s: number, top = GROUND): World {
  const w = world(SIZE, s);
  fillRect(w, 0, top, SIZE - 1, SIZE - 1, soil);
  return w;
}

function drop(w: World, x: number, seed = ACORN, top = GROUND): void {
  fillRect(w, x, top - 1, x, top - 1, seed);
}

/** Runs only the plant pass (the ground lies still anyway), which is much quicker. */
function growOnly(w: World, passes: number): void {
  for (let k = 0; k < passes; k++) {
    w.tick += PLANT_EVERY;
    stepPlants(w.grid, w.plantRng, w.events, w.gravity, w.tick);
  }
}

/** The ids of the oaks alive in the ball. */
function oaks(g: Grid): number[] {
  const p = g.plants;
  const out: number[] = [];
  for (let id = 1; id < 256; id++)
    if (p.state[id] !== PLANT_FREE && p.species[id] === SP_OAK) out.push(id);
  return out;
}

/** The size of one tree above ground, its trunk's width at a quarter of its height, and its cells. */
function measure(g: Grid, id: number) {
  let x0 = SIZE;
  let x1 = -1;
  let y0 = SIZE;
  let y1 = -1;
  let cells = 0;
  let roots = 0;
  let leaves = 0;
  let acorns = 0;
  for (let i = 0; i < g.type.length; i++) {
    if ((g.aux[i] & ID_MASK) !== id) continue;
    cells++;
    if (g.type[i] === ROOT) {
      roots++;
      continue;
    }
    if (g.type[i] === LEAVES) leaves++;
    if (auxRole(g.aux[i]) === R_FRUIT) acorns++;
    const x = i % SIZE;
    const y = (i / SIZE) | 0;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const at = Math.round(y1 - (y1 - y0) / 4);
  let trunk = 0;
  for (let x = 0; x < SIZE; x++) {
    const i = idx(g, x, at);
    if (g.type[i] === WOOD && (g.aux[i] & ID_MASK) === id) trunk++;
  }
  return { height: y1 - y0 + 1, width: x1 - x0 + 1, trunk, cells, roots, leaves, acorns };
}

/** True if leaves are straight above the ground at x. */
function leavesAbove(g: Grid, x: number): boolean {
  for (let y = 0; y < GROUND; y++) if (g.type[idx(g, x, y)] === LEAVES) return true;
  return false;
}

describe('a big oak', () => {
  it(
    'grows from an acorn on dry dirt or mud, at least as big as the trees of the forest scene',
    () => {
      const heights = new Set<number>();
      for (const [soil, s] of [
        [DIRT, 1],
        [DIRT, 2],
        [DIRT, 3],
        [MUD, 4],
        [MUD, 5],
      ]) {
        const label = `on ${MATERIALS[soil].name}, seed ${s}`;
        const w = ground(soil, s);
        const g = w.grid;
        drop(w, 128);
        growOnly(w, 2500);
        expect(oaks(g), label).toEqual([1]);
        expect(g.plants.state[1], label).toBe(PLANT_MATURE);
        const m = measure(g, 1);
        expect(m.height, label).toBeGreaterThanOrEqual(SCENE_HEIGHT);
        expect(m.width, label).toBeGreaterThanOrEqual(SCENE_WIDTH);
        expect(m.trunk, label).toBeGreaterThan(SCENE_TRUNK);
        expect(m.roots, label).toBeGreaterThan(15);
        heights.add(m.height);
      }
      expect(heights.size).toBeGreaterThan(2);
    },
    SLOW,
  );

  it(
    'stays green on dry dirt and bears acorns there',
    () => {
      const w = ground(DIRT, 6);
      const g = w.grid;
      drop(w, 128);
      growOnly(w, 2500);
      const { leaves } = measure(g, 1);
      growOnly(w, 6000); // over three minutes
      const later = measure(g, 1);
      expect(g.plants.state[1]).toBe(PLANT_MATURE);
      expect(later.leaves).toBeGreaterThanOrEqual(leaves);
      expect(later.acorns).toBeGreaterThan(3);
      expect(count(g, DRY_LEAVES)).toBe(0);
      // Its acorns hang where they can fall: nothing of the tree is under them.
      for (let i = 0; i < g.type.length; i++) {
        if (auxRole(g.aux[i]) !== R_FRUIT) continue;
        for (let j = i + SIZE; g.type[j] !== DIRT; j += SIZE)
          expect([EMPTY, ACORN], `under the acorn at ${i}`).toContain(g.type[j]);
      }
    },
    SLOW,
  );

  it('sprouts on ground overgrown with grass, and through the plants round it', () => {
    const w = ground(DIRT, 7);
    const g = w.grid;
    for (let x = 100; x <= 156; x += 4) drop(w, x, FLOWER_SEED);
    growOnly(w, 400);
    for (let x = 90; x <= 166; x++) {
      for (let y = GROUND - 2; y < GROUND; y++) {
        const i = idx(g, x, y);
        if (g.type[i] === EMPTY) placeCell(g, i, GRASS, 1);
      }
    }
    // Dropped on the plants, whatever stands there.
    let y = GROUND - 12;
    while (g.type[idx(g, 130, y + 1)] === EMPTY) y++;
    expect(y).toBeLessThan(GROUND - 1);
    placeCell(g, idx(g, 130, y), ACORN, 1);
    growOnly(w, 2500);
    const [id] = oaks(g);
    expect(id).toBeGreaterThan(0);
    // It stands on the dirt, not on the grass, and is as big as any other.
    const base = g.aux[idx(g, 130, GROUND - 1)];
    expect(g.type[idx(g, 130, GROUND - 1)]).toBe(WOOD);
    expect(base & ID_MASK).toBe(id);
    expect(measure(g, id).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);
  });

  it(
    'grows smaller where there is little room, but still into a tree with a crown',
    () => {
      for (const [x, top] of [
        [128, 40], // the ball nearly full
        [128, 24],
        [12, 150], // right beside the glass
        [246, 150],
      ]) {
        const label = `at ${x}, ${top}`;
        const w = ground(DIRT, 8, top);
        const g = w.grid;
        let y = top - 1;
        while (g.type[idx(g, x, y)] !== EMPTY) y--;
        placeCell(g, idx(g, x, y), ACORN, 1);
        growOnly(w, 3000);
        expect(oaks(g), label).toEqual([1]);
        expect(g.plants.state[1], label).toBe(PLANT_MATURE);
        expect(measure(g, 1).leaves, label).toBeGreaterThan(20);
        for (let i = 0; i < g.type.length; i++)
          if (g.mask[i] === 0) expect(g.aux[i], label).toBe(0);
      }
      // Under a stone ledge.
      const w = ground(DIRT, 9);
      fillRect(w, 100, 140, 156, 142, STONE);
      const stones = count(w.grid, STONE);
      drop(w, 128);
      growOnly(w, 3000);
      expect(w.grid.plants.state[1]).toBe(PLANT_MATURE);
      expect(measure(w.grid, 1).leaves).toBeGreaterThan(60);
      expect(count(w.grid, STONE)).toBe(stones);
    },
    SLOW,
  );

  it(
    'needs a little ground to itself: a handful of acorns grows one tree, not a wall of trunks',
    () => {
      const w = ground(DIRT, 10);
      const g = w.grid;
      fillRect(w, 122, GROUND - 6, 134, GROUND - 1, ACORN);
      growOnly(w, 2500);
      expect(oaks(g).length).toBe(1);
      expect(measure(g, oaks(g)[0]).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);
      // One planted under its crown, a little further off, does grow, right through the leaves.
      drop(w, 128 + 26);
      growOnly(w, 2500);
      const last = oaks(g).at(-1)!;
      expect(oaks(g).length).toBeGreaterThan(1);
      expect(measure(g, last).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);
    },
    SLOW,
  );

  it(
    'does not fill the ball by itself: in a wood of six, acorns sprout only in the open',
    () => {
      const w = ground(DIRT, 17);
      const g = w.grid;
      for (const x of [30, 64, 98, 132, 166, 200]) drop(w, x);
      growOnly(w, 2500);
      expect(oaks(g).length).toBe(6);
      // Between the trunks, under the crowns.
      for (const x of [47, 81, 115, 149, 183]) {
        drop(w, x);
        expect(leavesAbove(g, x), `over ${x}`).toBe(true);
      }
      growOnly(w, 300);
      expect(oaks(g).length).toBe(6);
      expect(leavesAbove(g, 234)).toBe(false);
      drop(w, 234);
      growOnly(w, 300);
      expect(oaks(g).length).toBe(7);
    },
    SLOW,
  );

  it('still grows from a berry seed in clay', () => {
    const w = ground(CLAY, 11);
    drop(w, 128, BERRY_SEED);
    growOnly(w, 2500);
    expect(measure(w.grid, 1).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);
  });

  it(
    'goes on growing after a save and load, also from a globe saved when oaks were small',
    () => {
      const w = ground(DIRT, 12);
      const g = w.grid;
      drop(w, 128);
      growOnly(w, 150);
      expect(g.plants.state[1]).not.toBe(PLANT_MATURE);
      const back = world(SIZE, 13);
      expect(decodeGlobe(back.grid, encodeGlobe(g), new Rng(2))).toBe(true);
      growOnly(back, 2500);
      expect(back.grid.plants.state[1]).toBe(PLANT_MATURE);
      expect(measure(back.grid, 1).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);

      // An old trunk's tip, 20 steps to go; its record's colour was any number.
      for (const colour of [0, 71]) {
        const old = ground(MUD, 14);
        const p = old.grid.plants;
        p.species[1] = SP_OAK;
        p.state[1] = 1;
        p.up[1] = 4;
        p.water[1] = 0.5;
        p.colour[1] = colour;
        const i = idx(old.grid, 128, GROUND - 1);
        placeCell(old.grid, i, WOOD, 1);
        old.grid.aux[i] = packAux(1, R_STEM, 4, 20);
        for (let y = GROUND; y < GROUND + 6; y++) {
          placeCell(old.grid, idx(old.grid, 128, y), ROOT, 1);
          old.grid.aux[idx(old.grid, 128, y)] = 1;
        }
        growOnly(old, 2500);
        expect(p.state[1]).toBe(PLANT_MATURE);
        expect(measure(old.grid, 1).height).toBeGreaterThan(20);
        expect(measure(old.grid, 1).leaves).toBeGreaterThan(60);
      }
    },
    SLOW,
  );

  it(
    'is walked past by animals, trunk, branches and all',
    () => {
      const w = ground(DIRT, 15);
      const g = w.grid;
      drop(w, 128);
      growOnly(w, 2500);
      for (let i = 0; i < g.type.length; i++)
        if (g.type[i] === WOOD || g.type[i] === LEAVES) expect(isGrown(g, i)).toBe(true);
      expect(measure(g, 1).height).toBeGreaterThanOrEqual(SCENE_HEIGHT);
      const c = g.creatures;
      const k = spawnCreature(c, CHICK, ADULT, 110, GROUND - 1, true);
      let furthest = 0;
      for (let t = 0; t < 3000 && furthest < 146; t++) {
        c.facing[k] = 1;
        step(w);
        furthest = Math.max(furthest, c.x[k]);
      }
      expect(furthest).toBeGreaterThanOrEqual(146);
      expect(c.y[k]).toBeGreaterThan(GROUND - 8); // on the ground, not over the tree
    },
    SLOW,
  );

  it(
    'burns down whole once lit, roots and all',
    () => {
      const w = ground(DIRT, 16);
      const g = w.grid;
      drop(w, 128);
      growOnly(w, 2500);
      expect(measure(g, 1).cells).toBeGreaterThan(1000);
      // A flame at the edge of its crown.
      const i = g.type.indexOf(LEAVES);
      for (let t = 0; t < 60; t++) {
        if (g.type[i - SIZE] === EMPTY) placeCell(g, i - SIZE, FIRE, 1);
        run(w, 1);
      }
      for (let t = 0; t < 3000 && measure(g, 1).cells > 0; t += 50) {
        run(w, 50);
        // Acorns that fell would soon sprout in the ashes: a new tree, not this one.
        for (let j = 0; j < g.type.length; j++)
          if (g.type[j] === ACORN && g.aux[j] === 0) placeCell(g, j, EMPTY, 1);
      }
      expect(measure(g, 1).cells).toBe(0);
      let left = 0;
      for (let j = 0; j < g.type.length; j++)
        if (g.mask[j] === 1 && FAMILY[g.type[j]] === FAMILY_STATIC) left++;
      expect(left).toBe(0);
    },
    SLOW,
  );
});
