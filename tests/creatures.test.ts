import { describe, expect, it } from 'vitest';
import {
  ADULT,
  BABY,
  CAT,
  CHICK,
  DOG,
  DUCK,
  EGG,
  FISH,
  FISH_COLOURS,
  FISH_VARIANTS,
  fishColour,
  fishForm,
  PENGUIN,
  SPECIES_OF_EGG,
  SQUIRREL,
  TURTLE,
  UNICORN,
} from '../src/creatures/species';
import {
  creatureCount,
  layEgg,
  removeCreature,
  S_ACT,
  S_DIZZY,
  S_DYING,
  S_FLY,
  S_SLEEP,
  S_SWIM,
  S_TUMBLE,
  S_WALK,
  S_IDLE,
  spawnCreature,
  type Creatures,
} from '../src/creatures/store';
import { DYING_TICKS, GROW_TICKS, HATCH_TICKS, WING_TICKS } from '../src/creatures/update';
import { dissolveStep, paintDisc, placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { emptyCell, idx } from '../src/sim/grid';
import {
  AETHER,
  CACTUS,
  CAT_EGG,
  DIRT,
  LAVA,
  LEAVES,
  MUSHROOM_CAP,
  SALT_WATER,
  SAND,
  SEAWEED,
  SNOW,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { GRAVITY } from '../src/sim/motion';
import { PLANT_MATURE, SP_OAK, SP_SEAWEED } from '../src/sim/plantTable';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { setWorldGravity, step, type World } from '../src/sim/step';
import { turnContents } from '../src/sim/turn';
import { count, fillRect, floorY, run, world } from './helpers';

/** Every egg and animal is inside the ball, its body clear of the glass. */
function allInside(w: World): boolean {
  const c = w.grid.creatures;
  for (let k = 0; k < c.species.length; k++) {
    if (c.species[k] === 0) continue;
    const i = idx(w.grid, Math.round(c.x[k]), Math.round(c.y[k]));
    if (w.grid.mask[i] === 0) return false;
  }
  return true;
}

function firstSlot(c: Creatures): number {
  return c.species.findIndex((s) => s !== 0);
}

/** Fills rectangles with the cells of one grown oak (plant record 1, full of water). */
function growPlant(w: World): (x0: number, y0: number, x1: number, y1: number, m: number) => void {
  const g = w.grid;
  g.plants.state[1] = PLANT_MATURE;
  g.plants.species[1] = SP_OAK;
  g.plants.water[1] = 1;
  return (x0, y0, x1, y1, m) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(g, x, y);
        placeCell(g, i, m, 1);
        g.aux[i] = 1;
      }
  };
}

/** A flat dirt floor, so animals have room to walk. */
function floor(w: World): void {
  fillRect(w, 4, 50, 60, 61, DIRT);
}

describe('eggs', () => {
  it('fall, come to rest, and hatch 5 seconds after they are laid', () => {
    const w = world();
    floor(w);
    const k = layEgg(w.grid.creatures, CHICK, 32, 20);
    const c = w.grid.creatures;
    run(w, HATCH_TICKS - 1);
    expect(c.stage[k]).toBe(EGG);
    expect(Math.round(c.y[k])).toBe(49); // on the dirt
    step(w);
    expect(c.stage[k]).toBe(BABY);
    expect(c.species[k]).toBe(CHICK);
  });

  it('hatch whatever they lie in: under water, or buried in sand', () => {
    const w = world();
    fillRect(w, 4, 30, 60, 61, WATER);
    const a = layEgg(w.grid.creatures, DUCK, 20, 40);
    const b = layEgg(w.grid.creatures, TURTLE, 44, 10);
    fillRect(w, 40, 2, 48, 20, SAND);
    run(w, HATCH_TICKS);
    expect(w.grid.creatures.stage[a]).toBe(BABY);
    expect(w.grid.creatures.stage[b]).toBe(BABY);
  });

  it('one press drops one egg, and a full ball takes no more', () => {
    const w = world();
    let placed = 0;
    for (let n = 0; n < 40; n++) if (layEgg(w.grid.creatures, CHICK, 32, 32) >= 0) placed++;
    expect(placed).toBe(32);
  });
});

describe('animals', () => {
  it('a chick walks about on the ground', () => {
    const w = world(64, 3);
    floor(w);
    const k = spawnCreature(w.grid.creatures, CHICK, BABY, 32, 49, true);
    const c = w.grid.creatures;
    const xs = new Set<number>();
    for (let t = 0; t < 1200; t++) {
      step(w);
      xs.add(Math.round(c.x[k]));
      // On the floor, or a little way up the curve of the glass at its edge.
      expect(Math.round(c.y[k])).toBeGreaterThanOrEqual(42);
      expect(Math.round(c.y[k])).toBeLessThanOrEqual(49);
    }
    expect(xs.size).toBeGreaterThan(5);
  });

  /** Keeps k walking right (no idling, sleeping or turning round) and returns its furthest x. */
  function walkRight(w: World, k: number, ticks: number): number {
    const c = w.grid.creatures;
    let most = c.x[k];
    for (let t = 0; t < ticks; t++) {
      // (A cat's leap over a wall is its own move: it is left to finish.)
      if (c.state[k] !== S_ACT) {
        if (c.state[k] !== S_SWIM) c.state[k] = S_WALK;
        c.timer[k] = 100;
      }
      c.facing[k] = 1;
      step(w);
      most = Math.max(most, c.x[k]);
    }
    return most;
  }

  it('walks up and over a hill as steep as a sand pile', () => {
    const w = world(64, 2);
    floor(w);
    // A wooden hill, one cell up for every cell across, its top at x = 30.
    for (let x = 22; x <= 38; x++) fillRect(w, x, 50 - (8 - Math.abs(x - 30)), x, 49, WOOD);
    for (const sp of [CHICK, TURTLE, PENGUIN]) {
      const k = spawnCreature(w.grid.creatures, sp, ADULT, 14, 49, true);
      expect(walkRight(w, k, 600), `species ${sp}`).toBeGreaterThan(40);
      w.grid.creatures.species[k] = 0;
    }
  });

  it('walks through grown plants: trunks, cactus, mushrooms and leaves', () => {
    const w = world(64, 2);
    floor(w);
    const g = w.grid;
    const grown = growPlant(w);
    grown(22, 34, 23, 49, WOOD); // a trunk far too tall to hop
    grown(30, 38, 31, 49, CACTUS);
    grown(36, 44, 40, 46, MUSHROOM_CAP);
    grown(36, 47, 40, 49, LEAVES);
    for (const sp of [CHICK, TURTLE, DOG]) {
      const k = spawnCreature(g.creatures, sp, ADULT, 14, 49, true);
      expect(walkRight(w, k, 600), `species ${sp}`).toBeGreaterThan(44);
      g.creatures.species[k] = 0;
    }
  });

  it('walks over the foot of a trunk that goes down into the ground', { timeout: 30_000 }, () => {
    // On the flat, and up and down a slope: the trunk in the soil is no pit.
    for (const slope of [0, 0.4]) {
      for (const width of [2, 3, 6]) {
        const w = world(64, 2);
        const g = w.grid;
        for (let x = 4; x <= 60; x++)
          fillRect(w, x, 50 - Math.round((x - 32) * slope), x, 61, DIRT);
        const top = 50 - Math.round((30 - 32) * slope);
        growPlant(w)(30, top - 16, 29 + width, top + 5, WOOD);
        for (const sp of [CHICK, TURTLE, DOG, SQUIRREL]) {
          for (const stage of [BABY, ADULT]) {
            for (const right of [true, false]) {
              const c = g.creatures;
              const x0 = right ? 20 : 46;
              const k = spawnCreature(c, sp, stage, x0, 46 - Math.round((x0 - 32) * slope), right);
              for (let t = 0; t < 600 && (right ? c.x[k] < 42 : c.x[k] > 24); t++) {
                c.state[k] = S_WALK;
                c.timer[k] = 100;
                c.facing[k] = right ? 1 : -1;
                step(w);
              }
              const label = `species ${sp}, stage ${stage}, width ${width}, slope ${slope}`;
              if (right) expect(c.x[k], label).toBeGreaterThanOrEqual(42);
              else expect(c.x[k], label).toBeLessThanOrEqual(24);
              removeCreature(c, k);
            }
          }
        }
      }
    }
  });

  it('is not trapped when a plant grows all round it', () => {
    const w = world(64, 2);
    floor(w);
    const g = w.grid;
    const k = spawnCreature(g.creatures, CHICK, ADULT, 32, 49, true);
    run(w, 10);
    // A bush grows over it: wood and leaves fill every cell round its body.
    const grown = growPlant(w);
    grown(26, 38, 38, 49, LEAVES);
    grown(31, 38, 33, 49, WOOD);
    let highest = 49;
    for (let t = 0; t < 60; t++) {
      step(w);
      highest = Math.min(highest, Math.round(g.creatures.y[k]));
    }
    expect(highest).toBe(49); // not pushed up out of the bush
    expect(walkRight(w, k, 300)).toBeGreaterThan(44);
  });

  it('poured wood is still a wall', () => {
    const w = world(64, 2);
    floor(w);
    fillRect(w, 30, 30, 31, 49, WOOD); // no plant id: a wall too high to hop
    const k = spawnCreature(w.grid.creatures, CHICK, ADULT, 20, 49, true);
    expect(walkRight(w, k, 600)).toBeLessThan(30);
  });

  it('hops out of a pit too deep to step out of', () => {
    const w = world(64, 2);
    floor(w);
    fillRect(w, 20, 46, 24, 49, WOOD); // walls 4 high
    fillRect(w, 38, 46, 42, 49, WOOD);
    const k = spawnCreature(w.grid.creatures, CHICK, ADULT, 30, 49, true);
    expect(walkRight(w, k, 600)).toBeGreaterThan(44);
  });

  it('climbs out of the water onto a bank higher than the water', () => {
    const w = world(64, 2);
    floor(w);
    fillRect(w, 36, 40, 60, 49, WOOD); // the bank's top, 3 rows above the water
    fillRect(w, 4, 43, 35, 49, WATER);
    run(w, 60);
    const k = spawnCreature(w.grid.creatures, CHICK, ADULT, 20, 44, true);
    expect(walkRight(w, k, 900)).toBeGreaterThan(42);
    expect(Math.round(w.grid.creatures.y[k])).toBe(39);
  });

  it('tumbles in a hard shake and lands safely, dizzy for a moment, then carries on', () => {
    const w = world(64, 4);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CHICK, ADULT, 32, 49, true);
    run(w, 30);
    let tumbled = false;
    for (let t = 0; t < 40; t++) {
      // A hard shake, side to side and up.
      const s = Math.floor(t / 6) % 2 === 0 ? 1 : -1;
      setWorldGravity(w, 0, GRAVITY, 2.5 * s, -1.2);
      step(w);
      if (c.state[k] === S_TUMBLE) tumbled = true;
      expect(allInside(w)).toBe(true);
    }
    expect(tumbled).toBe(true);
    setWorldGravity(w, 0, GRAVITY);
    let dizzy = false;
    for (let t = 0; t < 600; t++) {
      step(w);
      if (c.state[k] === S_DIZZY) dizzy = true;
      expect(allInside(w)).toBe(true);
    }
    expect(dizzy).toBe(true);
    expect(c.species[k]).toBe(CHICK); // alive
    expect(c.state[k]).not.toBe(S_TUMBLE);
    expect(c.state[k]).not.toBe(S_DYING);
    expect(Math.round(c.y[k])).toBeGreaterThan(40); // back on the ground
  });

  it('dies touching lava, with its animation, and is then gone', () => {
    const w = world(64, 5);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CHICK, ADULT, 30, 49, true);
    fillRect(w, 32, 46, 36, 49, LAVA);
    let dyingAt = -1;
    for (let t = 0; t < 200 + DYING_TICKS && c.species[k] !== 0; t++) {
      step(w);
      if (dyingAt < 0 && c.state[k] === S_DYING) dyingAt = t;
    }
    expect(dyingAt).toBeGreaterThanOrEqual(0);
    expect(c.species[k]).toBe(0);
  });

  it('runs away from fire it sees coming', () => {
    const w = world(64, 6);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CHICK, ADULT, 32, 49, true);
    run(w, 2);
    fillRect(w, 40, 48, 42, 49, LAVA);
    run(w, 40);
    expect(c.state[k]).not.toBe(S_DYING);
    expect(c.x[k]).toBeLessThan(31);
  });

  it('digs out of sand poured over it', () => {
    const w = world(64, 7);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CHICK, ADULT, 32, 49, true);
    fillRect(w, 26, 38, 38, 49, SAND);
    run(w, 200);
    const sandTop = (() => {
      for (let y = 0; y < 64; y++)
        if (w.grid.type[idx(w.grid, Math.round(c.x[k]), y)] === SAND) return y;
      return 64;
    })();
    expect(c.species[k]).toBe(CHICK);
    expect(Math.round(c.y[k])).toBeLessThan(sandTop);
  });

  it('a duck floats on the surface; a fish stays in the water', () => {
    const w = world(64, 8);
    fillRect(w, 4, 36, 60, 61, WATER);
    const c = w.grid.creatures;
    const duck = spawnCreature(c, DUCK, ADULT, 30, 50, true);
    const fish = spawnCreature(c, FISH, ADULT, 34, 50, true);
    run(w, 600);
    expect(c.state[duck]).toBe(S_SWIM);
    expect(Math.round(c.y[duck])).toBeLessThanOrEqual(38); // up at the top
    expect(Math.round(c.y[duck])).toBeGreaterThanOrEqual(35);
    for (let t = 0; t < 600; t++) {
      step(w);
      expect(c.wet[fish]).toBeGreaterThan(0);
    }
  });

  it('a fish swims freely through a seaweed bed', () => {
    const w = world(64, 8);
    const g = w.grid;
    fillRect(w, 4, 54, 60, 61, SAND);
    fillRect(w, 4, 24, 60, 53, WATER);
    // Grown seaweed (one live plant record), a strand every other column, and side
    // strands across them, so the fish's middle column and the cells ahead are
    // often seaweed, not water.
    g.plants.state[1] = PLANT_MATURE;
    g.plants.species[1] = SP_SEAWEED;
    g.plants.water[1] = 1;
    const weed = (x: number, y: number): void => {
      const i = idx(g, x, y);
      placeCell(g, i, SEAWEED, 1);
      g.aux[i] = 1;
    };
    for (let x = 8; x <= 56; x += 2) for (let y = 32; y <= 53; y++) weed(x, y);
    for (let y = 34; y <= 52; y += 4) for (let x = 8; x <= 56; x++) weed(x, y);
    const c = g.creatures;
    const k = spawnCreature(c, FISH, ADULT, 30, 46, true);
    let dry = 0;
    let lo = 64;
    let hi = 0;
    for (let t = 0; t < 1800; t++) {
      step(w);
      if (c.wet[k] === 0) dry++;
      lo = Math.min(lo, c.x[k]);
      hi = Math.max(hi, c.x[k]);
    }
    expect(dry).toBe(0); // never thinks it is on land
    expect(hi - lo).toBeGreaterThan(20); // roams, doesn't dither in one spot
  });

  it('a fish on dry land flops back to the water', () => {
    const w = world(64, 9);
    fillRect(w, 4, 50, 60, 61, SAND);
    fillRect(w, 4, 44, 26, 49, WATER);
    const c = w.grid.creatures;
    const k = spawnCreature(c, FISH, ADULT, 44, 49, true);
    let wet = false;
    for (let t = 0; t < 1500 && !wet; t++) {
      step(w);
      wet = c.wet[k] > 0;
    }
    expect(wet).toBe(true);
  });

  it('fish roe hatches into many kinds of fish, in all forms and colours', () => {
    const w = world(64, 21);
    fillRect(w, 4, 24, 60, 61, WATER);
    const c = w.grid.creatures;
    for (let j = 0; j < 20; j++) layEgg(c, FISH, 10 + (j % 10) * 4, 30 + ((j / 10) | 0) * 10);
    run(w, HATCH_TICKS + 1);
    const kinds = new Set<number>();
    const forms = new Set<number>();
    const colours = new Set<number>();
    for (let k = 0; k < c.species.length; k++) {
      if (c.species[k] !== FISH) continue;
      expect(c.stage[k]).toBe(BABY);
      expect(c.variant[k]).toBeLessThan(FISH_VARIANTS);
      kinds.add(c.variant[k]);
      forms.add(fishForm(c.variant[k]));
      colours.add(fishColour(c.variant[k]));
    }
    expect(kinds.size).toBeGreaterThanOrEqual(12);
    expect(forms.size).toBeGreaterThanOrEqual(4);
    expect(colours.size).toBeGreaterThanOrEqual(6);
  });

  it("a pair of fish has fry with one parent's form and the other's colours, now and then a new kind", () => {
    const w = world(64, 22);
    fillRect(w, 4, 24, 60, 61, WATER);
    const c = w.grid.creatures;
    const a = spawnCreature(c, FISH, ADULT, 28, 50, true);
    const b = spawnCreature(c, FISH, ADULT, 36, 50, false);
    c.variant[a] = 1 * FISH_COLOURS + 2;
    c.variant[b] = 3 * FISH_COLOURS + 6;
    run(w, 30000);
    let fry = 0;
    let mixed = 0;
    for (let k = 0; k < c.species.length; k++) {
      if (c.species[k] !== FISH || k === a || k === b) continue;
      fry++;
      const v = c.variant[k];
      if ([1, 3].includes(fishForm(v)) && [2, 6].includes(fishColour(v))) mixed++;
    }
    expect(fry).toBeGreaterThan(0);
    expect(mixed * 2).toBeGreaterThanOrEqual(fry);
  }, 30000);

  it('penguins take the cold; a chick shut in snow freezes', () => {
    const w = world(64, 10);
    const c = w.grid.creatures;
    const penguin = spawnCreature(c, PENGUIN, ADULT, 24, 40, true);
    const chick = spawnCreature(c, CHICK, ADULT, 40, 40, true);
    // A ball packed full of snow: no digging out of this one.
    fillRect(w, 0, 0, 63, 63, SNOW);
    run(w, 1200);
    expect(c.species[penguin]).toBe(PENGUIN);
    expect(c.species[chick]).toBe(0);
  });

  it('a squirrel climbs a tree trunk', () => {
    const w = world(64, 18);
    floor(w);
    fillRect(w, 40, 30, 41, 49, WOOD);
    const c = w.grid.creatures;
    const k = spawnCreature(c, SQUIRREL, ADULT, 30, 49, true);
    let highest = 49;
    for (let t = 0; t < 3000; t++) {
      step(w);
      if (c.state[k] === S_WALK || c.state[k] === S_IDLE) c.facing[k] = c.x[k] < 40 ? 1 : -1;
      highest = Math.min(highest, Math.round(c.y[k]));
    }
    expect(highest).toBeLessThan(40);
  });

  it('a squirrel climbs a grown tree trunk it walks up to', () => {
    const w = world(64, 18);
    floor(w);
    growPlant(w)(40, 30, 41, 49, WOOD);
    const c = w.grid.creatures;
    const k = spawnCreature(c, SQUIRREL, ADULT, 30, 49, true);
    let highest = 49;
    for (let t = 0; t < 3000; t++) {
      step(w);
      if (c.state[k] === S_WALK || c.state[k] === S_IDLE) c.facing[k] = c.x[k] < 40 ? 1 : -1;
      highest = Math.min(highest, Math.round(c.y[k]));
    }
    expect(highest).toBeLessThan(40);
  });

  it('a penguin belly-slides on snow', () => {
    // (And on ice, but ice melts in a ball at room temperature.)
    const w = world(64, 19);
    fillRect(w, 4, 50, 60, 61, SNOW);
    const c = w.grid.creatures;
    const k = spawnCreature(c, PENGUIN, ADULT, 32, 49, true);
    let fastest = 0;
    for (let t = 0; t < 3000; t++) {
      step(w);
      if (c.state[k] === S_ACT) fastest = Math.max(fastest, Math.abs(c.vx[k]));
    }
    expect(fastest).toBeGreaterThan(0.5);
  });

  it('a wiener dog digs a hole, throwing the sand back over its tail', () => {
    const w = world(64, 4);
    fillRect(w, 4, 44, 60, 61, SAND);
    run(w, 120);
    const c = w.grid.creatures;
    const k = spawnCreature(c, DOG, ADULT, 32, 43, true);
    const sandBefore = count(w.grid, SAND);
    const surface = (x: number): number => {
      for (let y = 0; y < 64; y++) if (w.grid.type[idx(w.grid, x, y)] === SAND) return y;
      return 64;
    };
    const before = [33, 34, 35].map(surface);
    let dug = 0;
    for (let n = 0; n < 6 && dug === 0; n++) {
      // Each time it stops to think, dig (facing right, in the same spot).
      c.x[k] = 32;
      c.facing[k] = 1;
      c.state[k] = S_IDLE;
      c.timer[k] = 1;
      for (let t = 0; t < 120; t++) {
        if (c.state[k] === S_ACT) dug++;
        if (c.state[k] !== S_ACT && t > 0) c.timer[k] = 1;
        step(w);
      }
    }
    expect(dug).toBeGreaterThan(0);
    // Sand from in front of it is now lower, and none was lost.
    const after = [33, 34, 35].map(surface);
    expect(after.some((y, i) => y > before[i])).toBe(true);
    expect(count(w.grid, SAND)).toBe(sandBefore);
  });

  it('a cat egg hatches into a kitten that grows into a cat, and is saved with the globe', () => {
    expect(SPECIES_OF_EGG[CAT_EGG]).toBe(CAT);
    const w = world(64, 25);
    floor(w);
    const c = w.grid.creatures;
    const k = layEgg(c, SPECIES_OF_EGG[CAT_EGG], 32, 40);
    run(w, HATCH_TICKS + 1);
    expect([c.species[k], c.stage[k]]).toEqual([CAT, BABY]);
    run(w, GROW_TICKS);
    expect([c.species[k], c.stage[k]]).toEqual([CAT, ADULT]);
    const w2 = world(64, 26);
    expect(decodeGlobe(w2.grid, encodeGlobe(w.grid), w2.rng)).toBe(true);
    expect(w2.grid.creatures.species[firstSlot(w2.grid.creatures)]).toBe(CAT);
  });

  it('a cat crouches, then pounces: a leap forward, landing on its feet; it harms nobody', () => {
    const w = world(64, 27);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CAT, ADULT, 32, 49, true);
    const chick = spawnCreature(c, CHICK, ADULT, 40, 49, true);
    let pounces = 0;
    for (let n = 0; n < 200 && pounces < 3; n++) {
      while (c.state[k] !== S_ACT) step(w);
      c.x[k] = 24;
      c.facing[k] = 1;
      let crouched = 0;
      let highest = 49;
      while (c.state[k] === S_ACT) {
        if (c.ground[k] === 1 && c.vx[k] === 0) crouched++;
        highest = Math.min(highest, c.y[k]);
        step(w);
      }
      expect(crouched).toBeGreaterThan(15);
      expect(highest).toBeLessThan(46);
      expect(c.x[k]).toBeGreaterThan(32);
      expect(c.ground[k]).toBe(1);
      pounces++;
    }
    expect(pounces).toBe(3);
    expect(c.species[chick]).toBe(CHICK);
    expect(c.state[chick]).not.toBe(S_DYING);
  });

  it('a cat naps much more than the others', () => {
    const asleep = (sp: number): number => {
      const w = world(64, 28);
      floor(w);
      const c = w.grid.creatures;
      const k = spawnCreature(c, sp, ADULT, 32, 49, true);
      let n = 0;
      for (let t = 0; t < 12000; t++) {
        step(w);
        if (c.state[k] === S_SLEEP) n++;
      }
      return n;
    };
    const cat = asleep(CAT);
    expect(cat).toBeGreaterThan(12000 * 0.3);
    expect(cat).toBeGreaterThan(asleep(SQUIRREL) * 1.5);
  }, 30000);

  it('a cat keeps its paws dry: it neither walks nor pounces into a pool', () => {
    for (const seed of [29, 30]) {
      const w = world(64, seed);
      fillRect(w, 4, 50, 34, 61, DIRT);
      fillRect(w, 35, 56, 60, 61, DIRT);
      fillRect(w, 35, 50, 60, 55, WATER);
      run(w, 60);
      const c = w.grid.creatures;
      const k = spawnCreature(c, CAT, ADULT, 22, 49, true);
      let nearest = 0;
      for (let t = 0; t < 8000; t++) {
        step(w);
        expect(c.wet[k], `tick ${t}`).toBe(0);
        nearest = Math.max(nearest, c.x[k]);
      }
      expect(nearest).toBeGreaterThan(26); // it does go up to the water's edge
    }
  }, 30000);

  it('a cat hops over a wall 5 high', () => {
    const w = world(64, 2);
    floor(w);
    fillRect(w, 34, 45, 36, 49, WOOD);
    for (const stage of [BABY, ADULT]) {
      const k = spawnCreature(w.grid.creatures, CAT, stage, 20, 49, true);
      expect(walkRight(w, k, 400), `stage ${stage}`).toBeGreaterThan(42);
      w.grid.creatures.species[k] = 0;
    }
  });

  it('a cat that falls into the water climbs out onto a bank higher than the water', () => {
    const w = world(64, 2);
    floor(w);
    fillRect(w, 36, 40, 60, 49, WOOD); // the bank's top, 3 rows above the water
    fillRect(w, 4, 43, 35, 49, WATER);
    run(w, 60);
    for (const stage of [BABY, ADULT]) {
      const k = spawnCreature(w.grid.creatures, CAT, stage, 20, 44, true);
      expect(walkRight(w, k, 900), `stage ${stage}`).toBeGreaterThan(42);
      expect(Math.round(w.grid.creatures.y[k])).toBe(39);
      w.grid.creatures.species[k] = 0;
    }
  });

  it('a fish out of the water for a few seconds draws a cat; a quick flop does not', () => {
    const w = world(64, 31);
    floor(w);
    const c = w.grid.creatures;
    const found = (): boolean => {
      let hit = false;
      drainCreated(w.events, (m) => {
        if (m === CAT_EGG) hit = true;
      });
      return hit;
    };
    const k = spawnCreature(c, FISH, ADULT, 32, 49, true);
    run(w, 120);
    expect(found()).toBe(false);
    // A dip in the water, and the wait starts afresh.
    const pool = fillRect(w, 10, 40, 54, 49, WATER);
    expect(pool).toBeGreaterThan(0);
    run(w, 5);
    for (let i = 0; i < w.grid.type.length; i++) if (w.grid.type[i] === WATER) emptyCell(w.grid, i);
    run(w, 120);
    expect(found()).toBe(false);
    run(w, 120);
    expect(found()).toBe(true);
    expect(c.species[k]).toBe(FISH); // the fish is none the worse for it
  });

  it('a duck dives for seaweed and eats it', () => {
    const w = world(64, 20);
    fillRect(w, 4, 30, 60, 61, SALT_WATER);
    const g = w.grid;
    for (let y = 48; y < 60; y++) placeCell(g, idx(g, 32, y), SEAWEED, 1);
    const c = w.grid.creatures;
    spawnCreature(c, DUCK, ADULT, 32, 31, true);
    run(w, 4000);
    expect(count(g, SEAWEED)).toBeLessThan(12);
  });

  it('babies grow up in 30 seconds', () => {
    expect(GROW_TICKS).toBe(30 * 60);
    const w = world(64, 11);
    floor(w);
    const c = w.grid.creatures;
    const k = spawnCreature(c, SQUIRREL, BABY, 32, 49, true);
    run(w, GROW_TICKS - 10);
    expect(c.stage[k]).toBe(BABY);
    run(w, 12);
    expect(c.stage[k]).toBe(ADULT);
  });

  it('touching Aether, an animal grows wings and flies about every which way, then lands', () => {
    const w = world(64, 21);
    floor(w);
    fillRect(w, 26, 47, 38, 49, AETHER);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CHICK, ADULT, 32, 49, true);
    step(w);
    expect(c.state[k]).toBe(S_FLY);
    expect(c.wings[k]).toBeGreaterThan(0);
    // Take the Aether away, so it can't land back in it for fresh wings.
    for (let i = 0; i < w.grid.type.length; i++)
      if (w.grid.type[i] === AETHER) emptyCell(w.grid, i);
    let ups = 0;
    let downs = 0;
    let lefts = 0;
    let rights = 0;
    let highest = 64;
    for (let t = 0; t < WING_TICKS - 80; t++) {
      step(w);
      expect(c.state[k]).toBe(S_FLY);
      if (c.vy[k] < -0.1) ups++;
      if (c.vy[k] > 0.1) downs++;
      if (c.vx[k] < -0.1) lefts++;
      if (c.vx[k] > 0.1) rights++;
      highest = Math.min(highest, c.y[k]);
    }
    // Well up off the floor, and not just straight up: every direction.
    expect(highest).toBeLessThan(40);
    expect(Math.min(ups, downs, lefts, rights)).toBeGreaterThan(5);
    // The wings wear off and it comes down to walk again.
    run(w, 400);
    expect(c.wings[k]).toBe(0);
    expect(c.state[k]).not.toBe(S_FLY);
    expect(c.ground[k] === 1 || c.wet[k] > 0).toBe(true);
    expect(allInside(w)).toBe(true);
  });

  it('Aether gives a cat wings too', () => {
    const w = world(64, 21);
    floor(w);
    fillRect(w, 26, 47, 38, 49, AETHER);
    const c = w.grid.creatures;
    const k = spawnCreature(c, CAT, ADULT, 32, 49, true);
    step(w);
    expect([c.species[k], c.state[k]]).toEqual([CAT, S_FLY]);
  });

  it('a wiener dog touching Aether turns into a unicorn (a puppy into a foal), with no wings', () => {
    const w = world(64, 22);
    floor(w);
    fillRect(w, 14, 48, 50, 49, AETHER);
    const c = w.grid.creatures;
    const a = spawnCreature(c, DOG, ADULT, 22, 47, true);
    const b = spawnCreature(c, DOG, BABY, 42, 47, false);
    run(w, 30);
    expect(c.species[a]).toBe(UNICORN);
    expect(c.stage[a]).toBe(ADULT);
    expect(c.species[b]).toBe(UNICORN);
    expect(c.stage[b]).toBe(BABY);
    run(w, 600);
    for (const k of [a, b]) {
      expect(c.species[k]).toBe(UNICORN);
      expect(c.wings[k]).toBe(0);
      expect(c.state[k]).not.toBe(S_FLY);
    }
    // A unicorn is saved with the globe.
    const w2 = world(64, 23);
    expect(decodeGlobe(w2.grid, encodeGlobe(w.grid), w2.rng)).toBe(true);
    expect(w2.grid.creatures.species.filter((s) => s === UNICORN).length).toBe(2);
  });

  it('hens lay eggs, and two adults together sometimes have a baby', () => {
    const w = world(64, 12);
    floor(w);
    const c = w.grid.creatures;
    spawnCreature(c, CHICK, ADULT, 20, 49, true);
    spawnCreature(c, TURTLE, ADULT, 36, 49, true);
    spawnCreature(c, TURTLE, ADULT, 42, 49, false);
    run(w, 24000);
    const chicks = c.species.filter((s) => s === CHICK).length;
    const turtles = c.species.filter((s) => s === TURTLE).length;
    expect(chicks).toBeGreaterThan(1);
    expect(turtles).toBeGreaterThan(2);
  }, 30000);
});

describe('animals and the rest of the globe', () => {
  it('turning the globe carries them round', () => {
    const w = world(64, 13);
    const c = w.grid.creatures;
    const k = spawnCreature(c, TURTLE, ADULT, 32, 56, true);
    for (let t = 0; t < 20; t++) turnContents(w.grid, w.rings, Math.PI / 40);
    // A quarter turn of the glass (clockwise), 85 % of it carried: from the bottom
    // round to the left side.
    expect(c.x[k]).toBeLessThan(14);
    expect(c.y[k]).toBeGreaterThan(30);
    expect(c.state[k]).toBe(S_TUMBLE);
  });

  it('the eraser takes them away, and Clear empties the ball of them', () => {
    const w = world(64, 14);
    const c = w.grid.creatures;
    const a = spawnCreature(c, CHICK, ADULT, 20, 40, true);
    spawnCreature(c, CHICK, ADULT, 44, 40, true);
    layEgg(c, DUCK, 32, 20);
    paintDisc(w, 20, 37, 3, 0, 1);
    expect(c.species[a]).toBe(0);
    expect(creatureCount(c)).toBe(2);
    dissolveStep(w, 1);
    expect(creatureCount(c)).toBe(0);
  });

  it('are saved and loaded with the globe', () => {
    const w = world(64, 15);
    floor(w);
    const c = w.grid.creatures;
    spawnCreature(c, SQUIRREL, ADULT, 20, 49, false);
    const e = layEgg(c, PENGUIN, 40, 30);
    run(w, 100);
    const ageBefore = c.age[e];
    const bytes = encodeGlobe(w.grid);
    const w2 = world(64, 16);
    expect(decodeGlobe(w2.grid, bytes, w2.rng)).toBe(true);
    const c2 = w2.grid.creatures;
    expect(creatureCount(c2)).toBe(2);
    const s = firstSlot(c2);
    expect(c2.species[s]).toBe(SQUIRREL);
    expect(c2.facing[s]).toBe(-1);
    expect(c2.x[s]).toBeCloseTo(c.x[0], 0);
    const egg = c2.species.findIndex((x) => x === PENGUIN);
    expect(c2.stage[egg]).toBe(EGG);
    expect(c2.age[egg]).toBe(ageBefore);
  });

  it('a fish keeps its kind through saving and loading', () => {
    const w = world(64, 23);
    fillRect(w, 4, 36, 60, 61, WATER);
    const c = w.grid.creatures;
    c.variant[spawnCreature(c, FISH, ADULT, 20, 50, true)] = FISH_VARIANTS - 1;
    c.variant[spawnCreature(c, FISH, BABY, 40, 50, true)] = 13;
    spawnCreature(c, DUCK, ADULT, 30, 38, true);
    const w2 = world(64, 24);
    expect(decodeGlobe(w2.grid, encodeGlobe(w.grid), w2.rng)).toBe(true);
    const c2 = w2.grid.creatures;
    const kinds = [];
    for (let k = 0; k < c2.species.length; k++)
      if (c2.species[k] !== 0) kinds.push([c2.species[k], c2.variant[k]]);
    expect(kinds).toEqual([
      [FISH, FISH_VARIANTS - 1],
      [FISH, 13],
      [DUCK, 0],
    ]);
  });

  it('leave a globe without animals playing out exactly as before', () => {
    // The animals draw on their own random numbers.
    const a = world(64, 17);
    const b = world(64, 17);
    fillRect(a, 20, 10, 40, 20, SAND);
    fillRect(b, 20, 10, 40, 20, SAND);
    spawnCreature(b.grid.creatures, CHICK, ADULT, 32, floorY(b.grid, 32) - 1, true);
    run(a, 200);
    run(b, 200);
    expect(Array.from(b.grid.type)).toEqual(Array.from(a.grid.type));
  });
});
