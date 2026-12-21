import { describe, expect, it } from 'vitest';
import {
  ADULT,
  BABY,
  bodyH,
  bodyW,
  CAT,
  CHICK,
  DOG,
  FISH,
  FROG,
  SPECIES_COUNT,
  SQUIRREL,
  TURTLE,
} from '../src/creatures/species';
import { grab } from '../src/creatures/hold';
import {
  layEgg,
  removeCreature,
  S_HELD,
  S_IDLE,
  S_WALK,
  spawnCreature,
} from '../src/creatures/store';
import { buildScene } from '../src/scenes/build';
import { BEACH, FOREST, HOUSE, SCENES, WINTER } from '../src/scenes/index';
import type { SceneDef } from '../src/scenes/scene';
import { paintDisc, placeCell } from '../src/sim/brush';
import { idx, type Grid } from '../src/sim/grid';
import {
  ACORN,
  CACTUS,
  DIRT,
  EMPTY,
  LEAVES,
  NEEDLES,
  ROOT,
  SAND,
  SNOW,
  WALL,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { GROWN_MARK, ID_MASK, isGrown, LEFTOVER } from '../src/sim/plants';
import { PLANT_DEAD, PLANT_FREE, PLANT_MATURE, SP_OAK } from '../src/sim/plantTable';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { createWorld, step, type World } from '../src/sim/step';
import { fillRect, run, world } from './helpers';
import { sceneLayout } from './png';

/** Puts cells of a tree's part there: of plant `id` (a living oak), or marked as a scene's. */
function tree(w: World, x0: number, y0: number, x1: number, y1: number, m: number, id = 0): void {
  const g = w.grid;
  if (id !== 0) {
    g.plants.state[id] = PLANT_MATURE;
    g.plants.species[id] = SP_OAK;
    g.plants.water[id] = 1;
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = idx(g, x, y);
      if (g.mask[i] === 0) continue;
      placeCell(g, i, m, 1);
      g.aux[i] = id === 0 ? GROWN_MARK : id;
    }
}

function floor(w: World): void {
  fillRect(w, 4, 50, 60, 61, DIRT);
}

/** Keeps k walking to one side for up to `ticks`; true once it is past x. */
function walks(w: World, k: number, dir: 1 | -1, x: number, ticks: number): boolean {
  const c = w.grid.creatures;
  for (let t = 0; t < ticks; t++) {
    c.state[k] = S_WALK;
    c.timer[k] = 100;
    c.facing[k] = dir;
    step(w);
    if ((c.x[k] - x) * dir >= 0) return true;
  }
  return false;
}

/** True if nothing solid is inside k's body (poured or built: no plant's cells are looked at). */
function clear(g: Grid, k: number): boolean {
  const c = g.creatures;
  const bw = bodyW(c.species[k], c.stage[k]);
  const bh = bodyH(c.species[k], c.stage[k]);
  const x0 = Math.round(c.x[k]) - (bw >> 1);
  const yb = Math.round(c.y[k]);
  for (let y = yb - bh + 1; y <= yb; y++)
    for (let x = x0; x < x0 + bw; x++) {
      const i = idx(g, x, y);
      if (g.type[i] !== EMPTY && g.type[i] !== WATER && !isGrown(g, i)) return false;
    }
  return true;
}

describe('plants are the background of animals', () => {
  it('leaves the player poured are solid; leaves that grew or came with a scene are not', () => {
    for (const kind of ['poured', 'grown', 'scene']) {
      for (const sp of [CHICK, TURTLE, DOG, CAT, FROG, SQUIRREL]) {
        const w = world(64, 2);
        floor(w);
        if (kind === 'poured') fillRect(w, 30, 30, 33, 49, LEAVES);
        else tree(w, 30, 30, 33, 49, LEAVES, kind === 'grown' ? 1 : 0);
        const k = spawnCreature(w.grid.creatures, sp, ADULT, 18, 49, true);
        expect(walks(w, k, 1, 42, 900), `${kind}, species ${sp}`).toBe(kind !== 'poured');
      }
    }
  });

  it('every animal, and an egg, stands on poured leaves; only perchers on a tree’s', () => {
    for (const poured of [true, false]) {
      const w = world(64, 3);
      floor(w);
      if (poured) fillRect(w, 10, 30, 54, 32, LEAVES);
      else tree(w, 10, 30, 54, 32, LEAVES);
      const c = w.grid.creatures;
      for (const sp of [CHICK, FROG, SQUIRREL]) {
        const k = spawnCreature(c, sp, ADULT, 32, 22, true);
        for (let t = 0; t < 60; t++) {
          c.state[k] = S_IDLE;
          c.timer[k] = 100;
          step(w);
        }
        expect(Math.round(c.y[k]), `species ${sp}`).toBe(poured || sp !== CHICK ? 29 : 49);
        removeCreature(c, k);
      }
      const e = layEgg(c, CHICK, 32, 22);
      run(w, 100);
      expect(Math.round(c.y[e]) < 30).toBe(poured);
    }
  });

  it('what is left when a plant’s record is gone stays grown, saved and loaded too', () => {
    const w = world(64, 4);
    floor(w);
    const g = w.grid;
    tree(w, 30, 30, 32, 52, WOOD, 7);
    tree(w, 24, 24, 38, 29, LEAVES, 7);
    g.plants.state[7] = PLANT_FREE;
    run(w, 4);
    const back = world(64, 5);
    expect(decodeGlobe(back.grid, encodeGlobe(g), back.rng)).toBe(true);
    for (const v of [w, back]) {
      run(v, 4);
      for (let i = 0; i < g.type.length; i++)
        if (g.type[i] === WOOD || g.type[i] === LEAVES) {
          expect(isGrown(v.grid, i)).toBe(true);
          expect(v.grid.aux[i] & ID_MASK).toBe(0); // not a new plant's by chance
        }
      const k = spawnCreature(v.grid.creatures, CHICK, ADULT, 18, 49, true);
      expect(walks(v, k, 1, 42, 600)).toBe(true);
    }
  });

  it('a dead trunk does not keep a new oak away; a scene’s tree does', () => {
    for (const mark of [GROWN_MARK | LEFTOVER, GROWN_MARK]) {
      const w = world(128, 6);
      const g = w.grid;
      fillRect(w, 0, 80, 127, 127, DIRT);
      tree(w, 56, 60, 58, 79, WOOD);
      for (let i = 0; i < g.type.length; i++) if (g.type[i] === WOOD) g.aux[i] = mark;
      fillRect(w, 66, 79, 66, 79, ACORN);
      run(w, 300);
      expect(g.plants.species[1] === SP_OAK).toBe(mark !== GROWN_MARK);
    }
  });

  it('a frozen tree’s trunk is still walked past', () => {
    const w = world(64, 7);
    floor(w);
    tree(w, 30, 30, 32, 52, WOOD, 1);
    w.grid.plants.state[1] = PLANT_DEAD;
    run(w, 700);
    const k = spawnCreature(w.grid.creatures, CHICK, ADULT, 18, 49, true);
    expect(walks(w, k, 1, 42, 600)).toBe(true);
  });
});

describe('roots', () => {
  /** Roots all through the top of the soil. */
  function rooted(w: World): void {
    for (let x = 10; x <= 54; x++)
      for (let y = 50; y <= 56; y++) if ((x * 7 + y * 3) % 5 < 2) tree(w, x, y, x, y, ROOT, 1);
    tree(w, 28, 50, 34, 55, ROOT, 1); // a thick clump
  }

  it('in the ground they carry animals as the soil does', () => {
    for (const sp of [CHICK, TURTLE, DOG, SQUIRREL, CAT]) {
      for (const stage of [BABY, ADULT]) {
        const w = world(64, 8);
        floor(w);
        rooted(w);
        const k = spawnCreature(w.grid.creatures, sp, stage, 14, 49, true);
        let lowest = 0;
        for (let t = 0; t < 40; t++) {
          walks(w, k, 1, 50, 30);
          lowest = Math.max(lowest, Math.round(w.grid.creatures.y[k]));
        }
        expect(w.grid.creatures.x[k], `species ${sp}, stage ${stage}`).toBeGreaterThan(48);
        expect(lowest, `species ${sp}, stage ${stage}`).toBe(49);
      }
    }
  });

  it('laid bare above the ground they are in nobody’s way', () => {
    const w = world(64, 9);
    floor(w);
    tree(w, 30, 38, 31, 49, ROOT, 1); // the soil round them has been dug away
    tree(w, 26, 46, 36, 46, ROOT, 1);
    for (const sp of [CHICK, TURTLE, DOG]) {
      const k = spawnCreature(w.grid.creatures, sp, ADULT, 18, 49, true);
      expect(walks(w, k, 1, 44, 900), `species ${sp}`).toBe(true);
      expect(walks(w, k, -1, 18, 900), `species ${sp}`).toBe(true);
      expect(Math.round(w.grid.creatures.y[k])).toBe(49);
      removeCreature(w.grid.creatures, k);
    }
  });

  it('never hold an animal fast where the soil has been washed out between them', () => {
    // A hollow full of roots, its sides no steeper than an animal can walk.
    const w = world(64, 10);
    for (let x = 4; x <= 60; x++)
      fillRect(w, x, 50 + Math.max(0, 6 - Math.abs(x - 32)), x, 61, DIRT);
    for (let y = 44; y <= 56; y++)
      for (let x = 24; x <= 40; x++)
        if (w.grid.type[idx(w.grid, x, y)] === EMPTY && (x + y * 2) % 3 !== 0)
          tree(w, x, y, x, y, ROOT, 1);
    for (const sp of [CHICK, TURTLE, DOG, SQUIRREL]) {
      for (const stage of [BABY, ADULT]) {
        const k = spawnCreature(w.grid.creatures, sp, stage, 32, 48, true);
        run(w, 60);
        expect(walks(w, k, 1, 46, 1500), `species ${sp}, stage ${stage}`).toBe(true);
        expect(walks(w, k, -1, 18, 1500), `species ${sp}, stage ${stage}`).toBe(true);
        removeCreature(w.grid.creatures, k);
      }
    }
  });
});

describe('painting over an animal', { timeout: 30_000 }, () => {
  it('with leaves or wood, it gets out, wherever it is', () => {
    const places = [
      [64, 99, 10], // on the ground
      [64, 40, 10], // in mid-air
      [64, 12, 14], // right under the top of the glass: no way out upwards
      [24, 40, 14], // up against the side
      [104, 40, 14],
      [14, 74, 10],
    ];
    for (const m of [LEAVES, WOOD]) {
      for (let sp = 1; sp < SPECIES_COUNT; sp++) {
        for (const [x, y, r] of places) {
          const w = world(128, 11);
          fillRect(w, 0, 100, 127, 127, DIRT);
          const c = w.grid.creatures;
          const k = spawnCreature(c, sp, ADULT, x, y, true);
          paintDisc(w, x, y - 2, r, m, 1);
          expect(clear(w.grid, k)).toBe(false);
          const label = `material ${m}, species ${sp}, at ${x}, ${y}`;
          let out = 0;
          for (let t = 0; t < 400 && out === 0; t++) {
            step(w);
            const mid = idx(w.grid, Math.round(c.x[k]), Math.round(c.y[k]));
            expect(w.grid.type[mid], label).not.toBe(WALL);
            if (clear(w.grid, k)) out = t + 1;
          }
          expect(out, label).toBeGreaterThan(0);
          run(w, 60);
          expect(clear(w.grid, k), label).toBe(true); // and stays out
        }
      }
    }
  });

  it('while it is held: it comes out in the player’s hand and follows on', () => {
    for (const m of [LEAVES, WOOD]) {
      const w = world(128, 12);
      fillRect(w, 0, 100, 127, 127, DIRT);
      const c = w.grid.creatures;
      const k = spawnCreature(c, CHICK, ADULT, 64, 60, true);
      grab(c, k, 64, 60);
      paintDisc(w, 64, 58, 9, m, 1);
      run(w, 120);
      expect(c.state[k]).toBe(S_HELD);
      expect(clear(w.grid, k)).toBe(true);
      c.hold.x = 90;
      c.hold.y = 40;
      run(w, 5);
      expect([Math.round(c.x[k]), Math.round(c.y[k])]).toEqual([90, 40]);
    }
  });

  it('a ball full to the glass keeps the animal inside it', () => {
    const w = world(64, 13);
    const k = spawnCreature(w.grid.creatures, CHICK, ADULT, 20, 20, true);
    fillRect(w, 0, 0, 63, 63, WOOD);
    run(w, 400);
    const c = w.grid.creatures;
    expect(w.grid.type[idx(w.grid, Math.round(c.x[k]), Math.round(c.y[k]))]).toBe(WOOD);
  });

  it('a tree’s crown over an animal does not become a trap when sand or snow covers it', () => {
    for (const m of [SAND, SNOW]) {
      for (const sp of [CHICK, DOG, FROG]) {
        const w = world(128, 14);
        fillRect(w, 0, 100, 127, 127, DIRT);
        tree(w, 56, 90, 72, 99, LEAVES, 1); // a bush down to the ground
        const c = w.grid.creatures;
        const k = spawnCreature(c, sp, ADULT, 64, 99, true);
        fillRect(w, 30, 70, 98, 99, m);
        run(w, 1500);
        const top = Math.round(c.y[k]) - bodyH(sp, ADULT);
        // Out under the open sky (through leaves at most).
        for (let y = top; y > 0; y--) {
          const i = idx(w.grid, Math.round(c.x[k]), y);
          if (w.grid.mask[i] === 0) break; // the glass
          expect(w.grid.type[i] === EMPTY || isGrown(w.grid, i), `species ${sp}`).toBe(true);
        }
      }
    }
  });
});

describe('materials and a grown tree', () => {
  it('meet just as they do poured wood and leaves: sand piles up, water is held back', () => {
    const make = (grown: boolean): World => {
      const w = world(128, 15);
      fillRect(w, 0, 97, 127, 127, WOOD); // (a floor that does not turn to mud)
      fillRect(w, 60, 61, 63, 96, WOOD);
      fillRect(w, 50, 50, 73, 60, LEAVES);
      const { type, aux } = w.grid;
      if (grown)
        for (let i = 0; i < type.length; i++)
          if (type[i] === LEAVES || type[i] === WOOD) aux[i] = GROWN_MARK;
      fillRect(w, 20, 80, 59, 96, WATER);
      fillRect(w, 55, 30, 68, 45, SAND);
      run(w, 400);
      return w;
    };
    const g = make(true).grid;
    expect(Array.from(g.type)).toEqual(Array.from(make(false).grid.type));
    let sandOnCrown = 0;
    let left = 0;
    let past = 0;
    for (let i = 0; i < g.type.length; i++) {
      const x = i % 128;
      if (g.type[i] === SAND && i < 50 * 128) sandOnCrown++;
      if (g.type[i] !== WATER) continue;
      if (x < 60) left++;
      else past++;
    }
    expect(sandOnCrown).toBeGreaterThan(60);
    expect(left).toBeGreaterThan(300);
    expect(past).toBe(0);
  });
});

describe('globes saved before trees were marked', { timeout: 30_000 }, () => {
  /** A globe as it was saved then: no marks, format byte 4. */
  function old(w: World): Uint8Array {
    const { aux } = w.grid;
    for (let i = 0; i < aux.length; i++) aux[i] &= ~(GROWN_MARK | LEFTOVER);
    const bytes = encodeGlobe(w.grid);
    expect(bytes[0]).toBe(5);
    bytes[0] = 4;
    return bytes;
  }

  async function scene(s: SceneDef): Promise<World> {
    const w = createWorld(256, 3);
    buildScene(w, s, await sceneLayout(s.key));
    return w;
  }

  it('get their scene’s trees marked, and nothing that was built', async () => {
    for (const s of SCENES) {
      const w = await scene(s);
      const before = Array.from(w.grid.aux);
      const back = createWorld(256, 9);
      expect(decodeGlobe(back.grid, old(w), back.rng), s.key).toBe(true);
      expect(Array.from(back.grid.aux), s.key).toEqual(before);
    }
    // The house's door and roof, the snowman's arms.
    for (const s of [HOUSE, WINTER]) {
      const back = createWorld(256, 9);
      decodeGlobe(back.grid, old(await scene(s)), back.rng);
      const g = back.grid;
      expect(
        g.type.some((t, i) => t === WOOD && !isGrown(g, i)),
        s.key,
      ).toBe(true);
    }
  });

  it('let animals through the trees, and leaves that were poured, as they did then', async () => {
    for (const s of [FOREST, BEACH]) {
      const w = await scene(s);
      fillRect(w, 120, 60, 130, 64, LEAVES);
      const back = createWorld(256, 9);
      decodeGlobe(back.grid, old(w), back.rng);
      const g = back.grid;
      for (let i = 0; i < g.type.length; i++)
        if (g.type[i] === LEAVES || g.type[i] === NEEDLES) expect(isGrown(g, i)).toBe(true);
    }
  });

  it('keep poured wood solid where there is no tree scene, and every old format loads', () => {
    const w = world(64, 16);
    floor(w);
    fillRect(w, 30, 40, 31, 49, WOOD);
    fillRect(w, 26, 36, 35, 39, LEAVES);
    fillRect(w, 50, 46, 50, 49, CACTUS);
    const bytes = old(w);
    // Format 1 ends after the materials; 2 after the plants; 3 after the animals.
    let runs = 3;
    for (let live = 0; live < w.grid.liveCount;) {
      runs++;
      let n = 0;
      for (let scale = 1; ; scale *= 128) {
        n += (bytes[runs] & 127) * scale;
        if (bytes[runs++] < 128) break;
      }
      live += n;
    }
    for (const format of [1, 2, 3, 4]) {
      const cut = format === 1 ? bytes.slice(0, runs) : bytes.slice();
      cut[0] = format;
      const g = world(64, 17).grid;
      expect(decodeGlobe(g, cut, w.rng), `format ${format}`).toBe(true);
      expect(isGrown(g, idx(g, 30, 45)), `format ${format}`).toBe(false);
      expect(isGrown(g, idx(g, 28, 38)), `format ${format}`).toBe(true);
    }
  });

  it('new ones are loaded just as they are: poured leaves stay solid', async () => {
    const w = await scene(FOREST);
    fillRect(w, 120, 60, 130, 64, LEAVES);
    fillRect(w, 120, 65, 121, 80, WOOD);
    const back = createWorld(256, 9);
    expect(decodeGlobe(back.grid, encodeGlobe(w.grid), back.rng)).toBe(true);
    expect(Array.from(back.grid.aux)).toEqual(Array.from(w.grid.aux));
    expect(isGrown(back.grid, 62 * 256 + 125)).toBe(false);
  });
});

it('a fish swims past in front of a trunk that stands in a pond', () => {
  const w = world(64, 18);
  floor(w);
  fillRect(w, 8, 36, 56, 49, WATER);
  tree(w, 31, 20, 33, 52, WOOD);
  const c = w.grid.creatures;
  const k = spawnCreature(c, FISH, ADULT, 20, 44, true);
  let lo = 64;
  let hi = 0;
  for (let t = 0; t < 4000; t++) {
    step(w);
    lo = Math.min(lo, c.x[k]);
    hi = Math.max(hi, c.x[k]);
  }
  expect(lo).toBeLessThan(26);
  expect(hi).toBeGreaterThan(38);
});
