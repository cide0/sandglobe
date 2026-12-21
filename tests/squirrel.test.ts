import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/scenes/build';
import { FOREST } from '../src/scenes/index';
import { ADULT, SQUIRREL } from '../src/creatures/species';
import { S_CLIMB, S_IDLE, S_WALK, spawnCreature } from '../src/creatures/store';
import { stepCreatures } from '../src/creatures/update';
import { placeCell } from '../src/sim/brush';
import { idx } from '../src/sim/grid';
import { DIRT, WOOD } from '../src/sim/materials';
import { PLANT_MATURE, SP_OAK } from '../src/sim/plantTable';
import { GROWN_MARK } from '../src/sim/plants';
import { createWorld, type World } from '../src/sim/step';
import { fillRect, run, world } from './helpers';
import { sceneLayout } from './png';

const GROUND = 100;

/** Moves only the animals: the ground and the trees lie still anyway. */
function live(w: World): void {
  w.tick++;
  stepCreatures(w.grid, w.creatureRng, w.events, w.gravity, w.tick);
}

/** A dirt floor with one trunk of `width` cells on it, from x = 60: grown, a scene's, or poured. */
function trunk(s: number, width: number, height: number, kind: 'grown' | 'scene' | 'poured') {
  const w = world(128, s);
  const g = w.grid;
  fillRect(w, 0, GROUND, 127, 127, DIRT);
  g.plants.state[1] = PLANT_MATURE;
  g.plants.species[1] = SP_OAK;
  for (let y = GROUND - height; y < GROUND; y++)
    for (let x = 60; x < 60 + width; x++) {
      placeCell(g, idx(g, x, y), WOOD, 1);
      g.aux[idx(g, x, y)] = kind === 'grown' ? 1 : kind === 'scene' ? GROWN_MARK : 0;
    }
  return w;
}

/** An adult squirrel on the floor at x, on a walk to the right for `ticks`. */
function squirrel(w: World, x: number, ticks = 400): number {
  const c = w.grid.creatures;
  const k = spawnCreature(c, SQUIRREL, ADULT, x, GROUND - 1, true);
  c.state[k] = S_WALK;
  c.timer[k] = ticks;
  return k;
}

// Far apart: the first random numbers of neighbouring seeds are much alike.
const SEEDS = Array.from({ length: 60 }, (_, s) => (s + 1) * 1000003);

describe('a squirrel at a trunk', { timeout: 60_000 }, () => {
  for (const kind of ['grown', 'scene'] as const) {
    for (const width of [2, 3, 6]) {
      it(`climbs it or walks past, as it likes (${kind}, ${width} wide)`, () => {
        let climbed = 0;
        let passed = 0;
        for (const s of SEEDS) {
          const w = trunk(s, width, 50, kind);
          const c = w.grid.creatures;
          const k = squirrel(w, 50);
          for (let t = 0; t < 400; t++) {
            live(w);
            if (c.y[k] < GROUND - 9) {
              climbed++;
              break;
            }
            if (c.x[k] > 60 + width + 6) {
              passed++;
              break;
            }
          }
        }
        expect(climbed + passed).toBe(SEEDS.length);
        expect(climbed).toBeGreaterThan(SEEDS.length * 0.25);
        expect(passed).toBeGreaterThan(SEEDS.length * 0.25);
      });
    }
  }

  it('may also start to climb while it is passing in front of the trunk, or sitting there', () => {
    for (const state of [S_WALK, S_IDLE]) {
      let climbed = 0;
      for (const s of SEEDS) {
        const w = trunk(s, 6, 50, 'scene');
        const c = w.grid.creatures;
        const k = squirrel(w, 50);
        // On its way past: it has walked up to the trunk and did not climb.
        for (let t = 0; t < 60 && c.x[k] < 60 && c.state[k] !== S_CLIMB; t++) live(w);
        if (c.state[k] === S_CLIMB) continue;
        c.state[k] = state;
        c.timer[k] = 100;
        for (let t = 0; t < 100 && climbed < SEEDS.length; t++) {
          live(w);
          if (c.state[k] === S_CLIMB) {
            climbed++;
            break;
          }
        }
      }
      expect(climbed, `state ${state}`).toBeGreaterThan(2);
      expect(climbed, `state ${state}`).toBeLessThan(SEEDS.length * 0.5);
    }
  });

  it('climbs to the top, or lets go anywhere on the way and comes down', () => {
    let top = 0;
    let low = 0;
    let half = 0;
    for (const s of SEEDS) {
      const w = trunk(s, 3, 60, 'scene');
      const c = w.grid.creatures;
      const k = squirrel(w, 61);
      c.state[k] = S_CLIMB;
      c.timer[k] = 0;
      // Whatever it was at, it starts one climb of its own from the ground.
      let started = false;
      let highest: number = GROUND;
      for (let t = 0; t < 4000; t++) {
        live(w);
        if (c.state[k] === S_CLIMB) started = true;
        if (!started) continue;
        highest = Math.min(highest, c.y[k]);
        if (c.state[k] !== S_CLIMB) break;
      }
      if (!started) continue;
      const height = GROUND - 1 - highest;
      if (height >= 58) top++;
      else if (height < 20) low++;
      else half++;
      for (let t = 0; t < 200 && c.ground[k] === 0; t++) live(w);
      expect(c.y[k], `seed ${s}`).toBeGreaterThan(GROUND - 3);
    }
    expect(top).toBeGreaterThan(5);
    expect(low).toBeGreaterThan(2);
    expect(half).toBeGreaterThan(5);
  });

  it('never dithers there, and is seen on both sides', () => {
    for (const width of [2, 3, 6]) {
      let left = 0;
      let right = 0;
      for (let s = 1; s <= 8; s++) {
        const w = trunk(SEEDS[s], width, 50, s % 2 === 0 ? 'grown' : 'scene');
        const c = w.grid.creatures;
        const k = squirrel(w, 50);
        let turns = 0;
        let climbs = 0;
        let sides = 0;
        let side = -1;
        for (let t = 0; t < 12000; t++) {
          const f = c.facing[k];
          const climbing = c.state[k] === S_CLIMB;
          live(w);
          if (c.facing[k] !== f) turns++;
          if (!climbing && c.state[k] === S_CLIMB) climbs++;
          const now = c.x[k] < 56 ? -1 : c.x[k] > 60 + width + 4 ? 1 : side;
          if (now !== side) sides++;
          side = now;
          if (now < 0) left++;
          else right++;
        }
        const label = `width ${width}, seed ${s}`;
        expect(turns, label).toBeLessThan(200);
        expect(climbs, label).toBeGreaterThan(1);
        expect(climbs, label).toBeLessThan(80);
        expect(sides, label).toBeGreaterThan(1);
      }
      expect(Math.min(left, right) / (left + right), `width ${width}`).toBeGreaterThan(0.2);
    }
  });

  it('climbs poured wood or turns back, but never walks through it', () => {
    let climbed = 0;
    let turned = 0;
    for (const s of SEEDS) {
      const w = trunk(s, 3, 50, 'poured');
      const c = w.grid.creatures;
      const k = squirrel(w, 50);
      for (let t = 0; t < 100; t++) {
        live(w);
        if (c.y[k] > GROUND - 50) expect(c.x[k]).toBeLessThan(59);
        if (c.state[k] === S_CLIMB) {
          climbed++;
          break;
        }
        if (c.facing[k] < 0) {
          turned++;
          break;
        }
      }
    }
    expect(climbed).toBeGreaterThan(SEEDS.length * 0.25);
    expect(turned).toBeGreaterThan(SEEDS.length * 0.25);
  });

  it('gets about the whole forest scene, up the trees and past them', async () => {
    const layout = await sceneLayout(FOREST.key);
    // The three trees on its side of the pond, by the middle of their trunks.
    const trees = [40, 70, 100];
    let passed = 0;
    for (let s = 1; s <= 6; s++) {
      const w = createWorld(256, s * 1000003);
      buildScene(w, FOREST, layout);
      run(w, 200); // the pond's banks settle
      const c = w.grid.creatures;
      const k = c.species.indexOf(SQUIRREL);
      const seen = new Set<number>();
      let climbs = 0;
      let low = 0;
      for (let t = 0; t < 36000; t++) {
        const was = c.state[k];
        const from = c.x[k];
        live(w);
        if (was !== S_CLIMB && c.state[k] === S_CLIMB) climbs++;
        const onGround = c.y[k] > 165;
        if (onGround) low++;
        seen.add(trees.filter((x) => c.x[k] > x).length);
        // Past a trunk on foot, on the ground.
        for (const x of trees)
          if (onGround && c.ground[k] === 1 && from < x !== c.x[k] < x) passed++;
      }
      expect(c.species[k], `seed ${s}`).toBe(SQUIRREL);
      expect(climbs, `seed ${s}`).toBeGreaterThan(5);
      expect(low, `seed ${s}`).toBeGreaterThan(3000);
      expect(seen.size, `seed ${s}`).toBe(4); // on both sides of every tree
    }
    expect(passed).toBeGreaterThan(40);
  });
});
