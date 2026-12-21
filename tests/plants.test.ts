import { describe, expect, it } from 'vitest';
import { drainCreated } from '../src/sim/events';
import {
  ACORN,
  ASH,
  BERRIES,
  BERRY_SEED,
  CACTUS,
  CACTUS_SEED,
  CLAY,
  DIRT,
  DRY_GRASS,
  DRY_LEAVES,
  EMPTY,
  FIRE,
  FLOWER,
  FLOWER_SEED,
  GRASS,
  GRASS_SEED,
  GRAVEL,
  LEAVES,
  MATERIALS,
  MUD,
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
  STEM,
  STONE,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { placeCell } from '../src/sim/brush';
import { idx } from '../src/sim/grid';
import { GRAVITY } from '../src/sim/motion';
import {
  PLANT_DEAD,
  PLANT_FREE,
  PLANT_MATURE,
  SP_BUSH,
  SP_MUSHROOM,
  SP_OAK,
  SP_PINE,
} from '../src/sim/plantTable';
import { auxRole, packAux, PLANT_EVERY, R_FRUIT, stepPlants } from '../src/sim/plants';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { setWorldGravity, step, type World } from '../src/sim/step';
import { Rng } from '../src/util/rng';
import { count, fillRect, run, world } from './helpers';

/** Dirt wet by a small pool that soaks in, and one seed dropped in the middle. */
function planted(seed: number, ticks: number, s = 1): World {
  const w = world(64, s);
  fillRect(w, 8, 48, 56, 60, DIRT);
  fillRect(w, 8, 45, 20, 47, WATER);
  run(w, 600);
  fillRect(w, 32, 24, 32, 24, seed);
  run(w, ticks);
  return w;
}

/** Hanging fruit of a material, and the same fruit lying loose. */
function fruit(w: World, m: number): { hanging: number; loose: number } {
  const g = w.grid;
  let hanging = 0;
  let loose = 0;
  for (let i = 0; i < g.type.length; i++) {
    if (g.type[i] !== m) continue;
    if (auxRole(g.aux[i]) === R_FRUIT) hanging++;
    else loose++;
  }
  return { hanging, loose };
}

/** Leaves of one plant. */
function leavesOf(w: World, id: number): number {
  const g = w.grid;
  let n = 0;
  for (let i = 0; i < g.type.length; i++) if (g.type[i] === LEAVES && (g.aux[i] & 255) === id) n++;
  return n;
}

function species(w: World): number[] {
  const p = w.grid.plants;
  const out: number[] = [];
  for (let id = 1; id < 256; id++) if (p.state[id] !== PLANT_FREE) out.push(p.species[id]);
  return out;
}

/** Shakes the ball side to side, hard, for `ticks`. */
function shake(w: World, ticks: number, strength = 1.5): void {
  for (let t = 0; t < ticks; t++) {
    const s = ((t >> 2) & 1) === 0 ? strength : -strength;
    setWorldGravity(w, 0, GRAVITY, s, 0);
    step(w);
  }
  setWorldGravity(w, 0, GRAVITY);
}

describe('an oak', () => {
  const oak = planted(ACORN, 5000, 3);

  it('grows from an acorn on damp dirt into a tree with a trunk and a crown', () => {
    const g = oak.grid;
    expect(species(oak)).toEqual([SP_OAK]);
    expect(g.plants.state[1]).toBe(PLANT_MATURE);
    expect(count(g, WOOD)).toBeGreaterThan(30);
    expect(count(g, LEAVES)).toBeGreaterThan(60);
    // Over 22 cells tall: from the dirt (y 48) up past y 26.
    let top = 64;
    for (let i = 0; i < g.type.length; i++) {
      if (g.type[i] === LEAVES) top = Math.min(top, (i / 64) | 0);
    }
    expect(top).toBeLessThan(26);
  });

  it('hangs acorns in its crown, which stay there while the globe is still', () => {
    const before = fruit(oak, ACORN).hanging;
    expect(before).toBeGreaterThan(0);
    run(oak, 300);
    expect(fruit(oak, ACORN).hanging).toBeGreaterThanOrEqual(before);
  });

  it('drops its acorns when the globe is shaken, and the tree itself stays put', () => {
    const g = oak.grid;
    const wood = Array.from(g.type, (t, i) => (t === WOOD ? i : -1)).filter((i) => i >= 0);
    const leaves = count(g, LEAVES);
    const { hanging } = fruit(oak, ACORN);
    shake(oak, 60);
    const after = fruit(oak, ACORN);
    expect(after.hanging).toBe(0);
    expect(after.loose).toBeGreaterThanOrEqual(hanging);
    // Anchored: every wood cell is where it was, and no leaf fell off.
    for (const i of wood) expect(g.type[i]).toBe(WOOD);
    expect(count(g, LEAVES)).toBeGreaterThanOrEqual(leaves);
  });
});

/** Growing plants takes thousands of ticks, and Vitest runs the sim slowly. */
const SLOW = 30_000;

describe('plants', () => {
  it(
    'report wood and leaves when the first tree finishes growing',
    () => {
      const w = world(64, 3);
      fillRect(w, 8, 48, 56, 60, DIRT);
      fillRect(w, 8, 45, 20, 47, WATER);
      run(w, 600);
      fillRect(w, 32, 24, 32, 24, ACORN);
      drainCreated(w.events, () => {});
      const made = new Set<string>();
      for (let t = 0; t < 5000 && !made.has('wood'); t++) {
        step(w);
        drainCreated(w.events, (m) => made.add(MATERIALS[m].name));
      }
      expect(made.has('wood')).toBe(true);
      expect(made.has('leaves')).toBe(true);
      expect(w.grid.plants.state[1]).toBe(PLANT_MATURE);
    },
    SLOW,
  );

  it(
    'sprout only on the right soil',
    () => {
      const cases: [string, (w: World) => void, number, number][] = [
        ['grass seeds on damp dirt', (w) => dampDirt(w), GRASS_SEED, GRASS],
        ['grass seeds on dry dirt', (w) => fillRect(w, 8, 48, 56, 60, DIRT), GRASS_SEED, GRASS],
        ['grass seeds in mud', (w) => fillRect(w, 8, 48, 56, 60, MUD), GRASS_SEED, GRASS],
        ['flower seeds in mud', (w) => fillRect(w, 8, 48, 56, 60, MUD), FLOWER_SEED, FLOWER],
        ['flower seeds on dry dirt', (w) => fillRect(w, 8, 48, 56, 60, DIRT), FLOWER_SEED, FLOWER],
        ['berry seeds in mud', (w) => fillRect(w, 8, 48, 56, 60, MUD), BERRY_SEED, LEAVES],
        ['berry seeds on dry dirt', (w) => fillRect(w, 8, 48, 56, 60, DIRT), BERRY_SEED, LEAVES],
        ['acorns in mud', (w) => fillRect(w, 8, 48, 56, 60, MUD), ACORN, WOOD],
        ['acorns on dry dirt', (w) => fillRect(w, 8, 48, 56, 60, DIRT), ACORN, WOOD],
        ['acorns in snow (a pine)', (w) => fillRect(w, 8, 48, 56, 60, SNOW), ACORN, NEEDLES],
        ['pine cones in snow', (w) => fillRect(w, 8, 48, 56, 60, SNOW), PINE_CONE, NEEDLES],
        ['cactus seeds in dry sand', (w) => fillRect(w, 8, 48, 56, 60, SAND), CACTUS_SEED, CACTUS],
        ['seaweed spores under salt water', (w) => sea(w), SEAWEED_SPORE, SEAWEED],
      ];
      for (const [name, soil, seed, grown] of cases) {
        const w = world(64, 4);
        soil(w);
        run(w, 400);
        fillRect(w, 28, 20, 36, 20, seed);
        run(w, 3000);
        expect(count(w.grid, grown), name).toBeGreaterThan(0);
      }
    },
    SLOW,
  );

  it(
    'do not sprout on stone, and pine cones not on dirt that is not cold',
    () => {
      for (const [soil, seed] of [
        [STONE, ACORN],
        [STONE, GRASS_SEED],
        [STONE, FLOWER_SEED],
        [STONE, BERRY_SEED],
        [DIRT, PINE_CONE],
      ]) {
        const w = world(64, 5);
        fillRect(w, 8, 48, 56, 60, soil);
        fillRect(w, 28, 30, 36, 30, seed);
        // (After 20 s they vanish: tests/seedlife.test.ts.)
        run(w, 1190);
        expect(species(w), `${MATERIALS[seed].name} on ${MATERIALS[soil].name}`).toEqual([]);
        expect(count(w.grid, seed)).toBe(9);
        run(w, 800);
        expect(species(w), `${MATERIALS[seed].name} on ${MATERIALS[soil].name}`).toEqual([]);
      }
    },
    SLOW,
  );

  it(
    'grow mushrooms from spores buried deep in mud, with a glowing cap above ground',
    () => {
      const w = world(64, 6);
      fillRect(w, 8, 52, 56, 60, MUD);
      fillRect(w, 26, 40, 38, 40, MUSHROOM_SPORE);
      run(w, 40);
      fillRect(w, 8, 40, 56, 51, MUD);
      run(w, 2000);
      expect(count(w.grid, MUSHROOM_CAP)).toBeGreaterThan(5);
    },
    SLOW,
  );

  it(
    'are killed by frost, except pines',
    () => {
      const oak = planted(ACORN, 5000);
      const pine = world(64, 2);
      fillRect(pine, 8, 48, 56, 60, SNOW);
      run(pine, 200);
      fillRect(pine, 32, 30, 32, 30, PINE_CONE);
      run(pine, 5000);
      expect(species(pine)).toContain(SP_PINE);
      const needles = count(pine.grid, NEEDLES);
      expect(needles).toBeGreaterThan(20);
      for (const w of [oak, pine]) {
        const g = w.grid;
        for (let i = 0; i < g.type.length; i++) if (g.mask[i]) g.temp[i] = -10;
        run(w, 40);
      }
      expect(oak.grid.plants.state[1]).toBe(PLANT_DEAD);
      run(oak, 600);
      // (A fallen acorn may have sprouted a new oak since: only the first one counts.)
      expect(leavesOf(oak, 1)).toBe(0);
      expect(count(oak.grid, DRY_LEAVES)).toBeGreaterThan(20);
      expect(count(pine.grid, NEEDLES)).toBe(needles);
    },
    SLOW,
  );

  it(
    'wilt in a long drought and grow their leaves back once watered',
    () => {
      const w = planted(ACORN, 5000, 2);
      const g = w.grid;
      const leaves = count(g, LEAVES);
      // Dry the ground out (to gravel: on plain dirt an oak lives on).
      for (let i = 0; i < g.type.length; i++) {
        if (g.type[i] === MUD || g.type[i] === WATER || g.type[i] === DIRT) g.type[i] = GRAVEL;
      }
      g.plants.water[1] = 0;
      run(w, 3000);
      const dry = count(g, LEAVES);
      expect(dry).toBeLessThan(leaves * 0.7);
      expect(count(g, DRY_LEAVES)).toBeGreaterThan(0);
      // Rain: wet the ground again.
      for (let i = 0; i < g.type.length; i++) if (g.type[i] === GRAVEL) g.type[i] = MUD;
      run(w, 4000);
      expect(count(g, LEAVES)).toBeGreaterThan(dry + 10);
    },
    SLOW,
  );

  it(
    'burn',
    () => {
      const w = planted(BERRY_SEED, 5000);
      const leaves = leavesOf(w, 1);
      expect(leaves).toBeGreaterThan(10);
      // Light it from below.
      const g = w.grid;
      for (let i = 64; i < g.type.length; i++) {
        if (g.type[i] === 0 && g.type[i - 64] === LEAVES) g.type[i] = FIRE;
      }
      run(w, 600);
      // (A dropped berry seed may have grown a new bush since: only the first one counts.)
      expect(leavesOf(w, 1)).toBeLessThan(leaves / 2);
    },
    SLOW,
  );

  it(
    'keep growing after a save and load',
    () => {
      const w = planted(ACORN, 600, 3);
      const g = w.grid;
      expect(g.plants.state[1]).not.toBe(PLANT_MATURE);
      const back = world(64, 9);
      expect(decodeGlobe(back.grid, encodeGlobe(g), new Rng(2))).toBe(true);
      expect(Array.from(back.grid.aux)).toEqual(Array.from(g.aux));
      expect(back.grid.plants.species[1]).toBe(SP_OAK);
      run(back, 5000);
      expect(back.grid.plants.state[1]).toBe(PLANT_MATURE);
      expect(count(back.grid, LEAVES)).toBeGreaterThan(60);
    },
    SLOW,
  );

  it(
    'keep a flower’s colour through a save and load',
    () => {
      const w = world(64, 8);
      fillRect(w, 8, 48, 56, 60, MUD);
      run(w, 100);
      fillRect(w, 28, 30, 36, 30, FLOWER_SEED);
      run(w, 2000);
      const g = w.grid;
      expect(count(g, FLOWER)).toBeGreaterThan(0);
      const back = world(64, 1);
      decodeGlobe(back.grid, encodeGlobe(g), new Rng(5));
      for (let i = 0; i < g.type.length; i++) {
        if (g.type[i] === FLOWER) expect(back.grid.shade[i]).toBe(g.shade[i]);
      }
    },
    SLOW,
  );
});

describe('flowers', () => {
  it(
    'live on dry dirt, come in several forms and colours, and spread their seeds',
    () => {
      const w = world(64, 11);
      fillRect(w, 6, 48, 58, 60, DIRT);
      run(w, 100);
      for (let x = 12; x <= 52; x += 8) fillRect(w, x, 30, x, 30, FLOWER_SEED);
      run(w, 600);
      const first = species(w).length;
      expect(first).toBeGreaterThanOrEqual(5);
      run(w, 2000);
      const g = w.grid;
      const p = g.plants;
      const forms = new Set<number>();
      const colours = new Set<number>();
      for (let id = 1; id < 256; id++) {
        if (p.state[id] === PLANT_FREE) continue;
        forms.add(p.colour[id] >> 4);
        colours.add(p.colour[id] & 7);
      }
      expect(forms.size).toBeGreaterThan(2);
      expect(colours.size).toBeGreaterThan(3);
      // Their seeds land a few cells away and sprout there.
      expect(species(w).length).toBeGreaterThan(first + 8);
      run(w, 12000);
      // Still alive after more than three minutes without water.
      for (let id = 1; id < 256; id++)
        if (p.state[id] !== PLANT_FREE) expect(p.state[id], `plant ${id}`).not.toBe(PLANT_DEAD);
      expect(count(g, FLOWER)).toBeGreaterThan(0);
    },
    SLOW,
  );
});

describe('a berry bush', () => {
  it(
    'grows from a seed on plain dirt or mud: full size, evergreen and full of berries',
    () => {
      for (const soil of [DIRT, MUD]) {
        const w = world(64, 11);
        const g = w.grid;
        const p = g.plants;
        const label = MATERIALS[soil].name;
        fillRect(w, 6, 48, 58, 60, soil);
        run(w, 100);
        fillRect(w, 32, 47, 32, 47, BERRY_SEED);
        run(w, 200);
        expect(species(w), label).toEqual([SP_BUSH]);
        run(w, 1500);
        expect(p.state[1], label).toBe(PLANT_MATURE);
        const grown = leavesOf(w, 1);
        expect(grown, label).toBeGreaterThan(25);
        run(w, 1500);
        expect(fruit(w, BERRIES).hanging, label).toBeGreaterThan(3);
        run(w, 12000);
        // Four minutes on: not a leaf lost, and new berries for the ones that fell.
        expect(p.state[1], label).toBe(PLANT_MATURE);
        expect(leavesOf(w, 1), label).toBeGreaterThanOrEqual(grown);
        expect(count(g, DRY_LEAVES), label).toBe(0);
        expect(fruit(w, BERRIES).hanging, label).toBeGreaterThan(3);
        expect(fruit(w, BERRIES).loose, label).toBeGreaterThan(0);
      }
    },
    SLOW,
  );

  it(
    'that wilted grows its leaves back on plain dirt',
    () => {
      const w = world(64, 11);
      const p = w.grid.plants;
      fillRect(w, 6, 48, 58, 60, DIRT);
      fillRect(w, 32, 47, 32, 47, BERRY_SEED);
      growOnly(w, 900);
      const grown = leavesOf(w, 1);
      // As in a globe saved when bushes still dried out on dirt.
      p.water[1] = 0;
      p.dry[1] = 5000;
      for (let i = 0, n = 0; i < w.grid.type.length; i++)
        if (w.grid.type[i] === LEAVES && n++ % 2 === 0) placeCell(w.grid, i, EMPTY, 0);
      const left = leavesOf(w, 1);
      expect(left).toBeLessThan(grown * 0.6);
      growOnly(w, 3000);
      expect(p.dry[1]).toBe(0);
      // (Only the leaves right beside its branches come back, on mud too.)
      expect(leavesOf(w, 1)).toBeGreaterThan(left + 5);
    },
    SLOW,
  );

  it('grows in ashy dirt from berry and flower seeds; berry seeds in clay grow an oak', () => {
    for (const [seed, ash, soil, sp] of [
      [BERRY_SEED, ASH, DIRT, SP_BUSH],
      [FLOWER_SEED, ASH, DIRT, SP_BUSH],
      [BERRY_SEED, CLAY, CLAY, SP_OAK],
    ]) {
      const w = world(64, 11);
      fillRect(w, 6, 48, 58, 48, ash);
      fillRect(w, 6, 49, 58, 60, soil);
      fillRect(w, 32, 47, 32, 47, seed);
      growOnly(w, 100);
      expect(species(w), `${MATERIALS[seed].name} on ${MATERIALS[ash].name}`).toEqual([sp]);
    }
  });

  it('does not grow from seeds buried deep in mud: those become mushrooms', () => {
    const w = world(64, 11);
    fillRect(w, 32, 54, 32, 54, BERRY_SEED);
    fillRect(w, 6, 48, 58, 60, MUD);
    growOnly(w, 100);
    expect(species(w)).toEqual([SP_MUSHROOM]);
  });
});

describe('grass', () => {
  it(
    'spreads over dry dirt and mud and stays green',
    () => {
      const w = world(64, 12);
      fillRect(w, 6, 48, 31, 60, DIRT);
      fillRect(w, 32, 48, 58, 60, MUD);
      run(w, 100);
      fillRect(w, 20, 30, 20, 30, GRASS_SEED);
      fillRect(w, 44, 30, 44, 30, GRASS_SEED);
      run(w, 600);
      const early = count(w.grid, GRASS);
      expect(early).toBeGreaterThan(0);
      run(w, 6000);
      expect(count(w.grid, GRASS)).toBeGreaterThan(early * 3);
      expect(count(w.grid, DRY_GRASS)).toBe(0);
    },
    SLOW,
  );
});

describe('seaweed', () => {
  it(
    'spreads through the sea from one clump',
    () => {
      const w = world(64, 13);
      sea(w);
      run(w, 200);
      fillRect(w, 32, 30, 32, 30, SEAWEED_SPORE);
      run(w, 400);
      const p = w.grid.plants;
      const clumps = (): number => {
        let n = 0;
        for (let id = 1; id < 256; id++) if (p.state[id] !== PLANT_FREE) n++;
        return n;
      };
      expect(clumps()).toBe(1);
      run(w, 6000);
      expect(clumps()).toBeGreaterThan(3);
    },
    SLOW,
  );

  it(
    'grows up close to the surface, however deep the sea',
    () => {
      const w = world(64, 13);
      fillRect(w, 8, 52, 56, 60, SAND);
      fillRect(w, 8, 14, 56, 51, SALT_WATER); // 38 deep
      run(w, 200);
      // The highest water anywhere: ripples lift the surface a cell here and there.
      const surface = (w.grid.type.indexOf(SALT_WATER) / 64) | 0;
      placeCell(w.grid, idx(w.grid, 32, 30), SEAWEED_SPORE, 1); // dropped into the sea
      run(w, 5000);
      let top = 64;
      for (let i = 0; i < w.grid.type.length && top === 64; i++)
        if (w.grid.type[i] === SEAWEED) top = (i / 64) | 0;
      expect(52 - top).toBeGreaterThan(25); // taller than a strand used to grow
      expect(top - surface).toBeLessThanOrEqual(5); // at most a few cells under the surface
      expect(top).toBeGreaterThan(surface); // but always under it
    },
    SLOW,
  );

  it(
    'grows from spores in fresh water too, but other seeds only turn to seaweed in salt water',
    () => {
      const w = world(64, 13);
      fillRect(w, 8, 52, 56, 60, SAND);
      fillRect(w, 8, 24, 56, 51, WATER);
      run(w, 200);
      placeCell(w.grid, idx(w.grid, 24, 40), SEAWEED_SPORE, 1);
      run(w, 3000);
      let top = 64;
      for (let i = 0; i < w.grid.type.length && top === 64; i++)
        if (w.grid.type[i] === SEAWEED) top = (i / 64) | 0;
      expect(52 - top).toBeGreaterThan(15); // a tall strand
      // A grass seed lies on the bottom, unsprouted (in a pond of its own: spreading
      // seaweed would grow over it).
      const pond = world(64, 13);
      fillRect(pond, 8, 52, 56, 60, SAND);
      fillRect(pond, 8, 24, 56, 51, WATER);
      placeCell(pond.grid, idx(pond.grid, 44, 40), GRASS_SEED, 1);
      run(pond, 1190); // (after 20 s it vanishes)
      expect(count(pond.grid, GRASS_SEED)).toBe(1);
      run(pond, 1800);
      expect(count(pond.grid, SEAWEED)).toBe(0);
    },
    SLOW,
  );
});

/** Runs only the plant pass, so loose seeds hang where the test put them. */
function growOnly(w: World, passes: number): void {
  for (let k = 0; k < passes; k++) {
    w.tick += PLANT_EVERY;
    stepPlants(w.grid, w.plantRng, w.events, w.gravity, w.tick);
  }
}

/** Every seed and spore, loose or hanging. */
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

describe('loose seeds in the way', () => {
  it(
    'do not stop a plant: with no room beside them it grows straight through',
    () => {
      const cases: [string, number, number, number, number][] = [
        // name, soil, seed, what grows, what fills the shaft
        ['grass', DIRT, GRASS_SEED, GRASS, 0],
        ['a flower', DIRT, FLOWER_SEED, STEM, 0],
        ['an oak', MUD, ACORN, WOOD, 0],
        ['a pine', SNOW, PINE_CONE, WOOD, 0],
        ['a cactus', SAND, CACTUS_SEED, CACTUS, 0],
        ['seaweed', SAND, SEAWEED_SPORE, SEAWEED, SALT_WATER],
      ];
      for (const [name, soil, seed, grown, around] of cases) {
        for (const over of SEEDS) {
          const w = world(64, 7);
          const g = w.grid;
          fillRect(w, 8, 48, 56, 60, soil);
          // A shaft one cell wide: the seed at the bottom, 6 others on top of it.
          fillRect(w, 31, 30, 31, 47, STONE);
          fillRect(w, 33, 30, 33, 47, STONE);
          fillRect(w, 32, 47, 32, 47, seed);
          fillRect(w, 32, 41, 32, 46, over);
          if (around !== 0) fillRect(w, 32, 20, 32, 40, around);
          growOnly(w, 1200);
          const label = `${name} under ${MATERIALS[over].name}`;
          // (Acorns on top of the grass take root under it: an oak in its place.)
          const base = grown === GRASS && over === ACORN ? WOOD : grown;
          expect(g.type[idx(g, 32, 47)], label).toBe(base);
          // (Only the tallest blade of grass is 3 cells; it may be just one.)
          if (grown !== GRASS) expect(g.type[idx(g, 32, 44)], label).toBe(grown);
        }
      }
    },
    SLOW,
  );

  it('are pushed aside into free room, not lost', () => {
    for (const seed of [GRASS_SEED, FLOWER_SEED, ACORN]) {
      const w = world(64, 7);
      fillRect(w, 8, 48, 56, 60, MUD);
      fillRect(w, 32, 47, 32, 47, seed);
      // Two lone seeds hang over it, with air on every side.
      fillRect(w, 32, 46, 32, 46, PINE_CONE);
      fillRect(w, 32, 44, 32, 44, PINE_CONE);
      growOnly(w, 300);
      expect(w.grid.type[idx(w.grid, 32, 47)], MATERIALS[seed].name).not.toBe(seed);
      expect(fruit(w, PINE_CONE), MATERIALS[seed].name).toEqual({ hanging: 0, loose: 2 });
    }
  });

  it('are pushed aside in water too, by seaweed', () => {
    const w = world(64, 7);
    fillRect(w, 8, 52, 56, 60, SAND);
    fillRect(w, 32, 51, 32, 51, SEAWEED_SPORE);
    fillRect(w, 32, 50, 32, 50, PINE_CONE);
    fillRect(w, 8, 30, 56, 51, WATER);
    growOnly(w, 600);
    let top = 64;
    for (let y = 0; y < 64 && top === 64; y++)
      for (let x = 30; x <= 34; x++) if (w.grid.type[idx(w.grid, x, y)] === SEAWEED) top = y;
    expect(top).toBeLessThan(40);
    expect(count(w.grid, PINE_CONE)).toBe(1);
  });

  it('are not the same as hanging fruit, which stays in its place', () => {
    const w = world(64, 7);
    const g = w.grid;
    fillRect(w, 8, 48, 56, 60, MUD);
    fillRect(w, 32, 47, 32, 47, FLOWER_SEED);
    while (g.plants.state[1] === PLANT_FREE) growOnly(w, 1);
    const above = idx(g, 32, 46);
    expect(g.type[above]).not.toBe(STEM); // it has only just sprouted
    placeCell(g, above, ACORN, 1);
    g.aux[above] = packAux(1, R_FRUIT);
    growOnly(w, 300);
    expect(g.type[above]).toBe(ACORN);
    expect(auxRole(g.aux[above])).toBe(R_FRUIT);
  });

  it('do not stop roots', () => {
    const w = world(64, 7);
    fillRect(w, 8, 49, 56, 52, ACORN);
    fillRect(w, 8, 48, 56, 48, DIRT);
    fillRect(w, 8, 53, 56, 60, DIRT);
    fillRect(w, 32, 47, 32, 47, FLOWER_SEED);
    growOnly(w, 300);
    let deepest = 0;
    for (let i = 0; i < w.grid.type.length; i++)
      if (w.grid.type[i] === ROOT) deepest = (i / 64) | 0;
    expect(deepest).toBe(50); // two steps below the first one
  });

  it('are overgrown by spreading grass on the ground, but left alone in it', () => {
    const w = world(64, 7);
    const g = w.grid;
    fillRect(w, 28, 50, 36, 50, MUSHROOM_SPORE); // buried
    fillRect(w, 8, 49, 56, 60, DIRT);
    fillRect(w, 32, 48, 32, 48, GRASS_SEED);
    fillRect(w, 8, 48, 56, 48, PINE_CONE); // a layer all over the ground
    for (let k = 0; k < 60; k++) {
      growOnly(w, 100);
      // Kept young: they would vanish 20 s after they were poured.
      for (let i = 0; i < g.type.length; i++)
        if (g.type[i] === PINE_CONE || g.type[i] === MUSHROOM_SPORE) g.life[i] = 0;
    }
    let grass = 0;
    for (let x = 8; x <= 56; x++) if (g.type[idx(g, x, 48)] === GRASS) grass++;
    expect(grass).toBeGreaterThan(30);
    for (let x = 28; x <= 36; x++) expect(g.type[idx(g, x, 50)]).toBe(MUSHROOM_SPORE);
  });

  it(
    'grow into plants when a whole heap is poured on the ground',
    () => {
      const cases: [string, number, number, number][] = [
        ['flower seeds', DIRT, FLOWER_SEED, STEM],
        ['grass seeds', DIRT, GRASS_SEED, GRASS],
        ['berry seeds', DIRT, BERRY_SEED, LEAVES],
        ['acorns', MUD, ACORN, WOOD],
        ['cactus seeds', SAND, CACTUS_SEED, CACTUS],
      ];
      for (const [name, soil, seed, grown] of cases) {
        const w = world(64, 7);
        fillRect(w, 4, 48, 60, 60, soil);
        fillRect(w, 28, 38, 36, 47, seed);
        run(w, 3000);
        const g = w.grid;
        // Under the heap every seed on the ground has sprouted, but for any a trunk covers
        // (and but for acorns: oaks keep their distance, see tests/oak.test.ts).
        let bare = 0;
        for (let x = 24; x <= 40; x++) {
          let y = 47;
          if (g.type[idx(g, x, y)] !== seed || g.type[idx(g, x, 48)] !== soil) continue;
          while (g.type[idx(g, x, y)] === seed) y--;
          if (g.type[idx(g, x, y)] === EMPTY) bare++;
        }
        if (seed !== ACORN) expect(bare, `bare ${name}`).toBe(0);
        expect(count(g, grown), name).toBeGreaterThan(15);
        // Seeds left under the trunks are not buried: no mushrooms.
        expect(count(g, MUSHROOM_CAP), `mushrooms from ${name}`).toBe(0);
        // Grass takes in the whole heap, and stays at most 3 cells tall.
        if (seed === GRASS_SEED) {
          expect(count(g, GRASS_SEED)).toBe(0);
          expect((g.type.indexOf(GRASS) / 64) | 0).toBeGreaterThanOrEqual(45);
        }
      }
    },
    SLOW,
  );

  it(
    'grow into seaweed when a heap of spores lies under water',
    () => {
      for (const water of [WATER, SALT_WATER]) {
        const w = world(64, 7);
        fillRect(w, 8, 52, 56, 60, SAND);
        fillRect(w, 30, 47, 34, 51, SEAWEED_SPORE);
        fillRect(w, 8, 26, 56, 51, water);
        run(w, 1500);
        const g = w.grid;
        // The strands stand on the sea floor, not on top of the heap.
        let rooted = 0;
        for (let x = 24; x <= 40; x++) if (g.type[idx(g, x, 51)] === SEAWEED) rooted++;
        expect(rooted, MATERIALS[water].name).toBeGreaterThan(2);
      }
    },
    SLOW,
  );

  it('grow mushrooms when a heap of them is buried deep in mud, and nothing else', () => {
    const w = world(64, 6);
    fillRect(w, 8, 52, 56, 60, MUD);
    fillRect(w, 30, 48, 34, 51, GRASS_SEED);
    fillRect(w, 8, 40, 56, 51, MUD);
    run(w, 1500);
    expect(count(w.grid, MUSHROOM_CAP)).toBeGreaterThan(5);
    expect(count(w.grid, GRASS)).toBe(0);
  });
});

/** Dirt with wet mud a few cells under its surface. */
function dampDirt(w: World): void {
  fillRect(w, 8, 50, 56, 60, MUD);
  fillRect(w, 8, 48, 56, 49, DIRT);
}

function sea(w: World): void {
  fillRect(w, 8, 52, 56, 60, SAND);
  fillRect(w, 8, 36, 56, 51, SALT_WATER);
}
