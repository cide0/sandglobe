import { placeCell } from './brush';
import { reportCreated, type SimEvents } from './events';
import { FLAG_GROWN_EVEN, FLAG_GROWN_ODD, type Grid } from './grid';
import {
  ACORN,
  AETHER,
  CHICKEN_EGG,
  FISH_ROE,
  FROG_SPAWN,
  SQUIRREL_EGG,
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
  FAMILY,
  FAMILY_GAS,
  FIRE,
  FLOWER,
  FLOWER_SEED,
  FLUID,
  GRASS,
  GRASS_SEED,
  GRAVEL,
  ICE,
  LEAVES,
  MATERIAL_COUNT,
  MUD,
  MUSHROOM,
  MUSHROOM_CAP,
  MUSHROOM_SPORE,
  NECTAR,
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
  WATER,
  WOOD,
} from './materials';
import { DIR_X, DIR_Y, type Gravity } from './motion';
import {
  allocPlant,
  MAX_PLANTS,
  PLANT_DEAD,
  PLANT_FREE,
  PLANT_GROWING,
  PLANT_MATURE,
  SP_BUSH,
  SP_CACTUS,
  SP_FLOWER,
  SP_GRASS,
  SP_MUSHROOM,
  SP_OAK,
  SP_PINE,
  SP_SEAWEED,
  type Plants,
} from './plantTable';
import type { Rng } from '../util/rng';

/*
 * Plants. A seed is a powder; resting on the right soil for a moment, it sprouts.
 * What it grows into depends on the seed and the soil (some grass seeds in mud bloom
 * into flowers, any seed deep in mud becomes mushrooms, and so on: see sproutSpecies).
 *
 * A sprouted plant grows from growth tips: cells that, every so often, add a stem,
 * branch, leaf or root cell next to themselves and move into it, or fill a crown with
 * leaves. Each species is a small rule set for its tips. Every grown cell is anchored
 * (static): shaking never breaks a plant, but it does shake its fruit loose. Only
 * tips grow; a finished plant just counts its cells, drinks through its roots and now
 * and then makes fruit, nectar or seeds.
 *
 * Plants need water: their roots drink from wet soil nearby into the plant's store,
 * and growing and living use it up. Flowers and grass get by on plain dirt. In a long drought leaves wilt and fall as dry
 * leaves; with water again, a tree grows them back. Frost kills every plant but pines
 * and seaweed; fire, acid and lava destroy them like any other material (reactions.ts).
 * Aether makes a plant grow and fruit at once.
 *
 * aux bits of a plant cell: 0–7 plant id, 8–11 role, 12–14 direction (motion.ts DIR_X),
 * 15–19 count (steps left), 20–23 extra (per role). Hanging fruit is a powder cell
 * with role R_FRUIT; the step loop leaves any powder with aux set where it is.
 */

// ---- aux layout ----

export const ID_MASK = 0xff;
const ROLE_SHIFT = 8;
const DIR_SHIFT = 12;
const COUNT_SHIFT = 15;
const EXTRA_SHIFT = 20;

/** A plain grown cell. */
export const R_NONE = 0;
/** Tips (R_STEM to R_ARM). The main stem or trunk: grows along its direction for count steps. */
export const R_STEM = 1;
/** A branch: grows along its direction (bending up, or drooping for pines) for count steps. */
export const R_BRANCH = 2;
/** A crown: fills leaves within `extra` cells, count more times. */
export const R_CROWN = 3;
/** A root: grows down into soil for count steps. */
export const R_ROOT = 4;
/** A cactus arm: out sideways for count steps, then up for `extra`. */
export const R_ARM = 5;
/** Branch wood: leaves grow back next to it after a drought. */
export const R_LIMB = 6;
/** A flower's or mushroom's centre: drips nectar and drops seeds. */
export const R_BLOOM = 7;
/** Fruit hanging on the plant (a powder cell). */
export const R_FRUIT = 8;

export function packAux(id: number, role: number, dir = 0, count = 0, extra = 0): number {
  count = count < 0 ? 0 : count > 31 ? 31 : count;
  return (
    (id |
      (role << ROLE_SHIFT) |
      (dir << DIR_SHIFT) |
      (count << COUNT_SHIFT) |
      (extra << EXTRA_SHIFT)) >>>
    0
  );
}

export function auxRole(a: number): number {
  return (a >>> ROLE_SHIFT) & 15;
}

/** The extra field: a flower cell keeps its colour here, so a loaded globe keeps it. */
export function auxExtra(a: number): number {
  return (a >>> EXTRA_SHIFT) & 15;
}

// ---- tuning ----

/** The plant pass runs every PLANT_EVERY ticks (plants are slow; it halves the cost). */
export const PLANT_EVERY = 2;
/** A seed sprouts after resting on good soil for this many checks (every 4 passes: about 1.6 s, time to bury it). */
const SPROUT_CHECKS = 12;
/** Chance that a grass seed sprouting in mud blooms into a flower instead (how flower seeds are found). */
const MUD_BLOOM = 0.25;
/** Water a new plant starts with (the seed's store): enough to grow a flower or a bush. */
const START_WATER = 0.5;
/** Water one root sample of wet soil gives. */
const DRINK = 0.002;
/** Water one root sample of plain dirt gives a flower, up to DIRT_CAP: enough to live on, not to drip nectar (NECTAR_WATER). */
const DIRT_DRINK = 0.001;
const DIRT_CAP = 0.2;
/** Below this temperature (°C) frost kills plants that are not hardy. */
export const FROST = -3;
/** Sand this warm counts as hot (cactus). */
const HOT_SAND = 45;
/** Dirt or mud this cold counts as cold (pine cones). */
const COLD_DIRT = 5;
/** Plant passes without water before leaves wilt (about 20 s). */
export const DROUGHT = 600;
/** This many flowers in bloom at once invite a chicken (the chicken egg recipe). */
const MEADOW = 10;
/** How close mud and water must be to a new flower for frogs (cells). */
const POND_REACH = 6;
/** Plant passes Aether's boost lasts (about 10 s). */
const BOOST = 300;
/** A shake push (cells per tick²) past this starts knocking fruit loose. */
export const FRUIT_SHAKE = 0.4;
/** Chance per check that a grass blade grows a cell, and that a grown blade plants a new one nearby. */
const GRASS_GROW = 0.1;
const GRASS_SPREAD = 0.1;
/** Ground this warm dries grass out. */
const GRASS_SCORCH = 45;
/** Flowers fling their seeds up to this many cells to the side. */
const SCATTER = 6;
/** Seaweed's spores drift further through the water. */
const SPORE_SCATTER = 14;
/**
 * Seaweed strands grow up through the sea until they are this many cells under its
 * surface (or under whatever floats on it): the first strand of a clump stops 1 to
 * SEAWEED_GAP cells short, the ones beside it a few cells lower.
 */
const SEAWEED_GAP = 4;

const N = MATERIAL_COUNT;

/** What the plant pass does with each material. */
const K_SEED = 1;
const K_PART = 2;
const K_FRUIT = 3;
const K_GRASS = 4;
const KIND = new Uint8Array(N);
for (const m of [GRASS_SEED, FLOWER_SEED, BERRY_SEED, ACORN, PINE_CONE, CACTUS_SEED])
  KIND[m] = K_SEED;
for (const m of [SEAWEED_SPORE, MUSHROOM_SPORE]) KIND[m] = K_SEED;
for (const m of [
  WOOD,
  LEAVES,
  STEM,
  FLOWER,
  ROOT,
  NEEDLES,
  CACTUS,
  SEAWEED,
  MUSHROOM,
  MUSHROOM_CAP,
])
  KIND[m] = K_PART;
KIND[BERRIES] = K_FRUIT;
KIND[GRASS] = K_GRASS;
KIND[DRY_GRASS] = K_GRASS;

/** Soft ground roots grow into (and mushrooms push up through). */
const SOIL = new Uint8Array(N);
for (const m of [DIRT, MUD, CLAY, SAND, SNOW, GRAVEL, ASH]) SOIL[m] = 1;
/** Wet things a root drinks from. */
const MOIST = new Uint8Array(N);
for (const m of [WATER, MUD, CLAY, SNOW, SALT_WATER, ICE]) MOIST[m] = 1;
/** Water seaweed grows in: the sea, or fresh water. */
const SEA = new Uint8Array(N);
SEA[SALT_WATER] = 1;
SEA[WATER] = 1;
/** Soft parts that wilt in a drought or a frost and fall as dry leaves. */
const LEAFY = new Uint8Array(N);
for (const m of [LEAVES, NEEDLES, FLOWER, STEM]) LEAFY[m] = 1;

const SEED_SPECIES = new Uint8Array(N);
SEED_SPECIES[GRASS_SEED] = SP_GRASS;
SEED_SPECIES[FLOWER_SEED] = SP_FLOWER;
SEED_SPECIES[BERRY_SEED] = SP_BUSH;
SEED_SPECIES[ACORN] = SP_OAK;
SEED_SPECIES[PINE_CONE] = SP_PINE;
SEED_SPECIES[CACTUS_SEED] = SP_CACTUS;
SEED_SPECIES[SEAWEED_SPORE] = SP_SEAWEED;
SEED_SPECIES[MUSHROOM_SPORE] = SP_MUSHROOM;

/** Per species (index = SP_*). */
const SEED_OF = Uint8Array.from([
  0,
  FLOWER_SEED,
  BERRY_SEED,
  ACORN,
  PINE_CONE,
  CACTUS_SEED,
  SEAWEED_SPORE,
  MUSHROOM_SPORE,
  GRASS_SEED,
]);
const STEM_MAT = Uint8Array.from([0, STEM, WOOD, WOOD, WOOD, CACTUS, SEAWEED, MUSHROOM, GRASS]);
/** Chance per pass that a tip grows. */
const GROW = Float32Array.from([0, 0.2, 0.16, 0.16, 0.16, 0.08, 0.14, 0.16, 0]);
/** Water each grown cell costs, water used per pass, and the least it grows with. */
const COST = Float32Array.from([0, 0.004, 0.003, 0.0015, 0.0015, 0.0005, 0, 0.001, 0]);
const UPKEEP = Float32Array.from([0, 0.0002, 0.0002, 0.0003, 0.0002, 0.00002, 0, 0.0001, 0]);
const MIN_WATER = Float32Array.from([0, 0.1, 0.1, 0.1, 0.1, 0.01, 0, 0.05, 0]);
/** Survives frost. */
const HARDY = Uint8Array.from([0, 0, 0, 0, 1, 0, 1, 0, 0]);
/** Wilts in a drought. */
const WILTS = Uint8Array.from([0, 1, 1, 1, 0, 0, 0, 0, 0]);
/** Lives on plain dirt: its roots draw a little water from it. */
const DIRT_FED = Uint8Array.from([0, 1, 0, 0, 0, 0, 0, 0, 0]);
/** Grows roots. */
const ROOTED = Uint8Array.from([0, 1, 1, 1, 1, 1, 0, 0, 0]);
/** Hanging fruit: what, at most how many, chance per pass a new one is due, chance per pass one falls by itself. */
const FRUIT_MAT = Uint8Array.from([0, 0, BERRIES, ACORN, PINE_CONE, 0, 0, 0, 0]);
const FRUIT_CAP = Uint8Array.from([0, 0, 8, 6, 5, 0, 0, 0, 0]);
const FRUIT_RATE = Float32Array.from([0, 0, 0.02, 0.01, 0.01, 0, 0, 0, 0]);
const FRUIT_FALL = new Float32Array(N);
FRUIT_FALL[BERRIES] = 0.0006;
FRUIT_FALL[ACORN] = 0.00001;
FRUIT_FALL[PINE_CONE] = 0.00003;
/** Seeds dropped by a grown flower, cactus, seaweed or mushroom: chance per pass, and how many in its life. */
const SEED_RATE = Float32Array.from([0, 0.005, 0, 0, 0, 0.001, 0.012, 0.001, 0]);
const SEED_CAP = Uint8Array.from([0, 4, 0, 0, 0, 2, 12, 2, 0]);
/** Nectar: chance per pass a well-watered flower (store over NECTAR_WATER) drips a drop: about one every 40 s. */
const NECTAR_RATE = Float32Array.from([0, 0.0008, 0, 0, 0, 0, 0, 0, 0]);
const NECTAR_WATER = 0.5;

const DUE_FRUIT = 1;
const DUE_SEED = 2;
const DUE_NECTAR = 4;

/**
 * Flower forms (P.colour bits 4–6; the petal colour is bits 0–2, one of the flower
 * palette's 8): a daisy (petals up and to the sides round a centre), a tulip (a cup),
 * a big round bloom, a spike of florets down the top of the stem, and a hanging bell.
 */
const F_DAISY = 0;
const F_TULIP = 1;
const F_BIG = 2;
const F_SPIKE = 3;
const F_BELL = 4;
const FLOWER_FORMS = 5;
/** Least stem height of each form, and how much taller it may be. */
const FORM_HEIGHT = Uint8Array.from([3, 3, 4, 5, 3]);
const FORM_EXTRA = Uint8Array.from([4, 3, 3, 4, 3]);
/** The centre's colour for each petal colour (yellow, or orange in a yellow or white flower). */
const CENTRE = Uint8Array.from([1, 5, 1, 1, 1, 1, 1, 1]);

// ---- pass state (set at the start of each pass; the pass never allocates) ----

let G: Grid;
let P: Plants;
let RNG: Rng;
let EV: SimEvents;
let size = 0;
let downDir = -1;
let upDir = 4;
let push = 0;
let pass = 0;
/** This pass's grown mark, and the other one (last pass's, to clear). */
let grownMark = FLAG_GROWN_EVEN;
let oldMark = FLAG_GROWN_ODD;
/** Index offset of each of the 8 directions for the current grid size. */
const OFF = new Int32Array(8);

/**
 * One plant pass (every PLANT_EVERY ticks): seeds sprout, tips grow, roots drink,
 * grown plants make fruit, nectar and seeds, hanging fruit is shaken loose, and
 * plants wilt, freeze or recover. Uses its own random generator, so a globe without
 * plants plays out exactly as it would without this pass.
 */
export function stepPlants(g: Grid, rng: Rng, events: SimEvents, m: Gravity, tick: number): void {
  G = g;
  P = g.plants;
  RNG = rng;
  EV = events;
  if (size !== g.size) {
    size = g.size;
    for (let d = 0; d < 8; d++) OFF[d] = DIR_Y[d] * size + DIR_X[d];
  }
  downDir = m.dir;
  upDir = downDir < 0 ? 4 : (downDir + 4) & 7;
  push = Math.sqrt(m.px * m.px + m.py * m.py);
  pass = (tick / PLANT_EVERY) | 0;
  grownMark = (pass & 1) === 0 ? FLAG_GROWN_EVEN : FLAG_GROWN_ODD;
  oldMark = grownMark ^ (FLAG_GROWN_EVEN | FLAG_GROWN_ODD);

  beginPass();
  const { type, aux, rowMin, rowMax } = g;
  for (let y = 0; y < size; y++) {
    const x1 = rowMax[y];
    for (let i = y * size + rowMin[y], end = y * size + x1; i <= end; i++) {
      const t = type[i];
      const k = KIND[t];
      if (k === 0) continue;
      const a = aux[i];
      if (k === K_GRASS) grass(i, t, a);
      else if (k === K_PART) {
        if (a !== 0) part(i, t, a);
      } else if (a !== 0) fruit(i, t, a);
      else if (k === K_SEED) seed(i, t);
    }
  }
  endPass();
}

function beginPass(): void {
  const p = P;
  for (let id = 1; id < MAX_PLANTS; id++) {
    const st = p.state[id];
    if (st === PLANT_FREE) continue;
    p.cells[id] = 0;
    p.tips[id] = 0;
    p.leaves[id] = 0;
    p.fruitPrev[id] = p.fruit[id];
    p.fruit[id] = 0;
    if (p.age[id] < 65535) p.age[id]++;
    const sp = p.species[id];
    let mult = 1;
    if (p.boost[id] > 0) {
      p.boost[id]--;
      p.water[id] = 1;
      mult = 10;
    }
    const w = p.water[id] - UPKEEP[sp];
    p.water[id] = w > 0 ? w : 0;
    let due = 0;
    if (st === PLANT_MATURE) {
      if (
        FRUIT_RATE[sp] > 0 &&
        p.fruitPrev[id] < FRUIT_CAP[sp] &&
        p.water[id] > 0.2 &&
        RNG.chance(FRUIT_RATE[sp] * mult)
      )
        due |= DUE_FRUIT;
      if (SEED_RATE[sp] > 0 && p.made[id] < SEED_CAP[sp] && RNG.chance(SEED_RATE[sp] * mult))
        due |= DUE_SEED;
      if (NECTAR_RATE[sp] > 0 && p.water[id] > NECTAR_WATER && RNG.chance(NECTAR_RATE[sp] * mult))
        due |= DUE_NECTAR;
    }
    p.due[id] = due;
  }
}

function endPass(): void {
  const p = P;
  let blooming = 0;
  for (let id = 1; id < MAX_PLANTS; id++) {
    const st = p.state[id];
    if (st === PLANT_FREE) continue;
    if (p.cells[id] === 0 && p.age[id] > 2) {
      p.state[id] = PLANT_FREE;
      continue;
    }
    if (p.leaves[id] > p.peak[id]) p.peak[id] = p.leaves[id];
    if (p.water[id] < 0.03) {
      if (p.dry[id] < 65535) p.dry[id]++;
    } else if (p.water[id] > 0.25) p.dry[id] = 0;
    const sp = p.species[id];
    if (st === PLANT_GROWING && p.tips[id] === 0 && p.age[id] > 3) {
      p.state[id] = PLANT_MATURE;
      // The first tree to finish growing discovers wood and leaves.
      if (sp === SP_OAK || sp === SP_PINE) {
        reportCreated(EV, WOOD, p.lastCell[id]);
        reportCreated(EV, LEAVES, p.lastCell[id]);
      }
      // A full-grown oak is a home for squirrels; grown seaweed draws fish.
      if (sp === SP_OAK) reportCreated(EV, SQUIRREL_EGG, p.lastCell[id]);
      if (sp === SP_SEAWEED) reportCreated(EV, FISH_ROE, p.lastCell[id]);
      // Flowers on the edge of a mud pond: frogs.
      if (sp === SP_FLOWER && nearBoth(p.lastCell[id], MUD, WATER, POND_REACH))
        reportCreated(EV, FROG_SPAWN, p.lastCell[id]);
    }
    if (sp === SP_FLOWER && p.state[id] === PLANT_MATURE && ++blooming === MEADOW)
      reportCreated(EV, CHICKEN_EGG, p.lastCell[id]);
    // Flowers do not come back from a drought: they wither and their seeds carry on.
    if (sp === SP_FLOWER && p.dry[id] > DROUGHT) p.state[id] = PLANT_DEAD;
  }
}

// ---- small helpers ----

/** True if both materials are within `reach` cells (a square) of cell i. */
function nearBoth(i: number, a: number, b: number, reach: number): boolean {
  const type = G.type;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  let hasA = false;
  let hasB = false;
  for (let y = Math.max(0, y0 - reach); y <= Math.min(size - 1, y0 + reach); y++) {
    for (let x = Math.max(0, x0 - reach); x <= Math.min(size - 1, x0 + reach); x++) {
      const t = type[y * size + x];
      if (t === a) hasA = true;
      else if (t === b) hasB = true;
      if (hasA && hasB) return true;
    }
  }
  return false;
}

function canGrow(t: number, sp: number): boolean {
  if (sp === SP_SEAWEED) return SEA[t] === 1;
  if (t === EMPTY) return true;
  return FAMILY[t] === FAMILY_GAS && t !== FIRE && t !== SPARK;
}

function isAir(t: number): boolean {
  return t === EMPTY || FAMILY[t] === FAMILY_GAS;
}

/** Makes cell j a grown cell of material m with aux a, done for this pass. */
function place(j: number, m: number, a: number): void {
  placeCell(G, j, m, RNG.next());
  G.aux[j] = a;
  G.flags[j] = (G.flags[j] & ~oldMark) | grownMark;
}

/** True if cell i grew this pass (so it waits for the next); clears last pass's mark. */
function grewNow(i: number): boolean {
  const f = G.flags[i];
  if ((f & grownMark) !== 0) return true;
  if ((f & oldMark) !== 0) G.flags[i] = f & ~oldMark;
  return false;
}

/** Grows cell j for plant id (paying its water), unless it cannot. */
function grow(j: number, m: number, a: number, id: number, sp: number): boolean {
  if (!canGrow(G.type[j], sp)) return false;
  place(j, m, a);
  if (P.boost[id] === 0) {
    const w = P.water[id] - COST[sp];
    P.water[id] = w > 0 ? w : 0;
  }
  P.lastCell[id] = j;
  return true;
}

/** A flower cell in colour `col` (kept in aux too, so a saved globe keeps its colours). */
function placeFlower(j: number, id: number, role: number, col: number): void {
  place(j, FLOWER, packAux(id, role, 0, 0, col));
  G.shade[j] = col;
}

function touches4(i: number, m: number): boolean {
  const type = G.type;
  return type[i - size] === m || type[i + size] === m || type[i - 1] === m || type[i + 1] === m;
}

/** True if any cell within 3 of i is wet (water, mud, clay, snow...). */
function moistNear(i: number): boolean {
  const type = G.type;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  for (let y = y0 - 3; y <= y0 + 3; y++) {
    if (y < 0 || y >= size) continue;
    for (let x = x0 - 3; x <= x0 + 3; x++) {
      if (x < 0 || x >= size) continue;
      if (MOIST[type[y * size + x]] === 1) return true;
    }
  }
  return false;
}

/** True if dirt (or mud) and ash both lie within 2 of i: soil mixed with ash. */
function ashyDirt(i: number): boolean {
  const type = G.type;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  let ash = false;
  let dirt = false;
  for (let y = y0 - 2; y <= y0 + 2; y++) {
    if (y < 0 || y >= size) continue;
    for (let x = x0 - 2; x <= x0 + 2; x++) {
      if (x < 0 || x >= size) continue;
      const t = type[y * size + x];
      if (t === ASH) ash = true;
      else if (t === DIRT || t === MUD) dirt = true;
    }
  }
  return ash && dirt;
}

/** How many solid cells (powder or grown, not liquid, air or other seeds) lie straight above i, up to 5. */
function buriedDepth(i: number): number {
  const type = G.type;
  const mask = G.mask;
  const step = OFF[upDir];
  let n = 0;
  for (let c = i + step; n < 5; c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) break;
    const t = type[c];
    if (t === EMPTY || FLUID[t] === 1 || KIND[t] === K_SEED) break;
    n++;
  }
  return n;
}

/** Turns from down to look for room beside a cell: the two diagonals below, then the two sides. */
const BESIDE = Int8Array.from([1, 7, 2, 6]);

/**
 * A random empty cell diagonally below or beside i (by gravity), or one a cell further
 * out the same way (past a wide bloom's petals); or -1.
 */
function dripSpot(i: number): number {
  const type = G.type;
  const d = downDir < 0 ? 0 : downDir;
  const flip = RNG.next() & 1;
  for (let k = 0; k < 4; k++) {
    const o = OFF[(d + BESIDE[k ^ flip]) & 7];
    if (type[i + o] === EMPTY) return i + o;
    if (type[i + 2 * o] === EMPTY && G.mask[i + 2 * o] === 1) return i + 2 * o;
  }
  return -1;
}

/** scatterSpot's material for "salt or fresh water" (where a seaweed spore drifts). */
const SEA_SPOT = -1;

/** True if one of i's 4 neighbours is water seaweed grows in. */
function touchesSea(i: number): boolean {
  const type = G.type;
  return (
    SEA[type[i - size]] === 1 ||
    SEA[type[i + size]] === 1 ||
    SEA[type[i - 1]] === 1 ||
    SEA[type[i + 1]] === 1
  );
}

/**
 * A random cell of material m (or, for SEA_SPOT, any water seaweed grows in) 2 to `reach` cells to one side of i (and up to a row
 * above or below), where a seed or spore lands; or -1 after a few misses.
 */
function scatterSpot(i: number, m: number, reach: number): number {
  const type = G.type;
  const mask = G.mask;
  const n = type.length;
  const x0 = i % size;
  for (let tries = 0; tries < 4; tries++) {
    const side = (upDir + ((RNG.next() & 1) === 1 ? 2 : 6)) & 7;
    const dist = 2 + RNG.int(reach - 1);
    const k = i + OFF[side] * dist + OFF[upDir] * (RNG.int(3) - 1);
    if (k < 0 || k >= n || mask[k] === 0) continue;
    if (m === SEA_SPOT ? SEA[type[k]] === 0 : type[k] !== m) continue;
    // Never across the grid's edge (a step left from x = 0 lands on the row above).
    const dx = (k % size) - x0;
    if (dx > reach + 1 || dx < -reach - 1) continue;
    return k;
  }
  return -1;
}

/** Turns a leafy cell into a loose dry leaf, which falls. */
function wither(i: number): void {
  placeCell(G, i, DRY_LEAVES, RNG.next());
}

// ---- seeds ----

function seed(i: number, t: number): void {
  if (((i * 7 + pass) & 3) !== 0 || downDir < 0) return;
  const g = G;
  const life = g.life;
  if (Math.abs(g.vx[i]) + Math.abs(g.vy[i]) > 0.3) {
    life[i] = 0;
    return;
  }
  const below = i + OFF[downDir];
  if (g.type[below] === EMPTY) {
    life[i] = 0;
    return;
  }
  const sp = sproutSpecies(i, t, below, i + OFF[upDir]);
  if (sp === 0) {
    life[i] = 0;
    return;
  }
  // Aether makes a seed sprout at once.
  if (!touches4(i, AETHER) && ++life[i] < SPROUT_CHECKS) return;
  sprout(i, t, sp === SP_GRASS && g.type[below] === MUD && RNG.chance(MUD_BLOOM) ? SP_FLOWER : sp);
}

/**
 * What seed s, resting at i on `below` with `above` over it, sprouts into (a species),
 * or 0 if it does not sprout there. Any seed buried deep in mud becomes mushrooms,
 * any seed under salt water seaweed (seaweed spores under fresh water too), any seed in hot, dry sand a cactus; otherwise
 * each seed has its own soils, and some grow into something new in another soil
 * (flower seeds in ashy dirt grow into berry bushes), which is how new seeds are
 * discovered. Grass and flower seeds need no water: dirt or mud will do.
 */
function sproutSpecies(i: number, s: number, below: number, above: number): number {
  const type = G.type;
  const soil = type[below];
  const over = type[above];
  if (
    (soil === MUD || (s === MUSHROOM_SPORE && soil === DIRT && moistNear(i))) &&
    buriedDepth(i) >= 5
  )
    return SP_MUSHROOM;
  // Any seed under salt water turns into seaweed (how its spores are found); the
  // spores themselves grow in fresh water too.
  if ((over === SALT_WATER || (s === SEAWEED_SPORE && SEA[over] === 1)) && FLUID[soil] === 0)
    return SP_SEAWEED;
  if (s === SEAWEED_SPORE || s === MUSHROOM_SPORE || !isAir(over)) return 0;
  if (soil === SAND) {
    const hot = G.temp[i] >= HOT_SAND || G.temp[below] >= HOT_SAND;
    return (s === CACTUS_SEED || hot) && !moistNear(i) ? SP_CACTUS : 0;
  }
  switch (s) {
    case GRASS_SEED:
      return soil === DIRT || soil === MUD ? SP_GRASS : 0;
    case FLOWER_SEED:
      if ((soil === DIRT || soil === MUD || soil === ASH) && ashyDirt(i)) return SP_BUSH;
      return soil === DIRT || soil === MUD ? SP_FLOWER : 0;
    case BERRY_SEED:
      if (soil === CLAY) return SP_OAK;
      return (soil === DIRT || soil === MUD || soil === ASH) && (ashyDirt(i) || moistNear(i))
        ? SP_BUSH
        : 0;
    case ACORN:
      if (soil === SNOW) return SP_PINE;
      return soil === CLAY || soil === MUD || (soil === DIRT && moistNear(i)) ? SP_OAK : 0;
    case PINE_CONE:
      return soil === SNOW || ((soil === DIRT || soil === MUD) && G.temp[below] <= COLD_DIRT)
        ? SP_PINE
        : 0;
    default:
      return 0;
  }
}

/** Seed s at i sprouts as species sp: a plant record, its first stem tip and its roots. */
function sprout(i: number, s: number, sp: number): void {
  const g = G;
  const type = g.type;
  const up = upDir;
  const down = downDir;
  if (sp === SP_GRASS) {
    place(i, GRASS, packAux(0, R_STEM, up, RNG.int(3)));
    return;
  }
  // A buried spore puts its mushroom up where the ground above it meets the air;
  // the threads between stay hidden in the mud.
  let at = i;
  if (sp === SP_MUSHROOM) {
    at = surfaceAbove(i);
    if (at < 0) {
      g.life[i] = 0;
      return;
    }
  }
  const id = allocPlant(P);
  if (id === 0) {
    g.life[i] = 0;
    return;
  }
  // A seed that grows into something new discovers that thing's seed.
  if (SEED_OF[sp] !== s) reportCreated(EV, SEED_OF[sp], i);
  P.species[id] = sp;
  P.up[id] = up;
  P.water[id] = START_WATER;
  const form = RNG.int(FLOWER_FORMS);
  P.colour[id] = RNG.int(8) | (form << 4);
  P.lastCell[id] = i;
  P.cells[id] = 1;
  let height = 0;
  let extra = 0;
  switch (sp) {
    case SP_FLOWER:
      height = FORM_HEIGHT[form] + RNG.int(FORM_EXTRA[form]);
      break;
    case SP_BUSH:
      height = 2 + RNG.int(2);
      break;
    case SP_OAK:
      height = 25 + RNG.int(6);
      break;
    case SP_PINE:
      height = 24 + RNG.int(7);
      extra = 3; // bare trunk at the bottom
      break;
    case SP_CACTUS:
      height = 10 + RNG.int(6);
      extra = 1 + RNG.int(2); // arms
      break;
    case SP_SEAWEED:
      // It grows until it nears the surface (see stem); count only sets the zigzag.
      height = RNG.int(32);
      extra = 1 + RNG.int(SEAWEED_GAP);
      break;
    case SP_MUSHROOM:
      height = 1 + RNG.int(3);
      break;
  }
  if (at !== i) placeCell(g, i, MUD, RNG.next());
  place(at, STEM_MAT[sp], packAux(id, R_STEM, up, height, extra));
  if (ROOTED[sp] === 1) {
    const j = i + OFF[down];
    if (SOIL[type[j]] === 1) {
      place(j, ROOT, packAux(id, R_ROOT, down, sp === SP_FLOWER ? 2 : 3 + RNG.int(3)));
      if (sp === SP_OAK || sp === SP_PINE || sp === SP_BUSH) {
        for (let side = 1; side <= 7; side += 6) {
          const dd = (down + side) & 7;
          const k = j + OFF[dd];
          if (SOIL[type[k]] === 1) place(k, ROOT, packAux(id, R_ROOT, dd, 2 + RNG.int(3)));
        }
      }
    }
  }
  if (sp === SP_SEAWEED) {
    // A clump: a strand or two more beside the first.
    for (let side = 2; side <= 6; side += 4) {
      const k = i + OFF[(up + side) & 7];
      const under = type[k + OFF[down]];
      if (SEA[type[k]] === 1 && under !== EMPTY && FLUID[under] === 0 && RNG.chance(0.7)) {
        const gap = extra + 2 + RNG.int(6);
        place(k, SEAWEED, packAux(id, R_STEM, up, RNG.int(32), gap < 15 ? gap : 15));
      }
    }
  }
}

// ---- grass (no plant record: each blade looks after itself) ----

function grass(i: number, t: number, a: number): void {
  if (downDir < 0) return;
  const g = G;
  const type = g.type;
  if (t === GRASS && g.temp[i] <= FROST) {
    type[i] = DRY_GRASS;
    return;
  }
  if (t === GRASS && auxRole(a) === R_STEM) {
    // A growing blade: up to 3 cells tall.
    if (grewNow(i) || !RNG.chance(GRASS_GROW)) return;
    const count = (a >>> COUNT_SHIFT) & 31;
    const j = i + OFF[upDir];
    if (count > 0 && type[j] === EMPTY) place(j, GRASS, packAux(0, R_STEM, upDir, count - 1));
    g.aux[i] = 0;
    return;
  }
  if (((i * 3 + pass) & 15) !== 0) return;
  const below = type[i + OFF[downDir]];
  if (below === DIRT || below === MUD) {
    // Grass lives on any dirt or mud; only scorching ground dries it (and frost, above).
    const scorched = g.temp[i + OFF[downDir]] >= GRASS_SCORCH;
    if (t === GRASS) {
      if (scorched) {
        if (RNG.chance(0.03)) type[i] = DRY_GRASS;
      } else if (RNG.chance(GRASS_SPREAD)) spreadGrass(i);
    } else if (!scorched && g.temp[i] > FROST && RNG.chance(0.2)) type[i] = GRASS;
  } else if ((below === GRASS || below === DRY_GRASS) && below !== t) {
    // A blade's upper cells follow its base, green or dry.
    type[i] = below;
  }
}

/** A grass base at i plants a new blade on dirt or mud a few cells away. */
function spreadGrass(i: number): void {
  const type = G.type;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  const dx = (1 + RNG.int(3)) * ((RNG.next() & 1) === 1 ? 1 : -1);
  const x = x0 + dx;
  if (x < 1 || x >= size - 1) return;
  const up = OFF[upDir];
  for (let dy = -2; dy <= 2; dy++) {
    const y = y0 + dy;
    if (y < 1 || y >= size - 1) continue;
    const k = y * size + x;
    const under = type[k - up];
    if (type[k] === EMPTY && (under === DIRT || under === MUD) && G.mask[k] === 1) {
      place(k, GRASS, packAux(0, R_STEM, upDir, RNG.int(3)));
      return;
    }
  }
}

// ---- grown cells ----

function part(i: number, t: number, a: number): void {
  const id = a & ID_MASK;
  const p = P;
  const st = p.state[id];
  if (st === PLANT_FREE || id === 0) {
    G.aux[i] = 0; // its plant is gone (or the cell was never one's): just material now
    return;
  }
  p.cells[id]++;
  const sp = p.species[id];
  if (t === LEAVES || t === NEEDLES) p.leaves[id]++;
  const g = G;
  if (g.temp[i] <= FROST && HARDY[sp] === 0) {
    p.state[id] = PLANT_DEAD;
    if (LEAFY[t] === 1) {
      wither(i);
      return;
    }
  }
  if (((i + pass) & 3) === 0 && touches4(i, AETHER)) {
    p.boost[id] = BOOST;
    p.water[id] = 1;
    if (st === PLANT_DEAD) p.state[id] = PLANT_GROWING;
  }
  if (t === ROOT || t === MUSHROOM) drink(i, id, sp);
  else if (t === SEAWEED && touchesSea(i)) {
    const w = p.water[id] + 0.01;
    p.water[id] = w < 1 ? w : 1;
  }
  if (
    LEAFY[t] === 1 &&
    WILTS[sp] === 1 &&
    (st === PLANT_DEAD || p.dry[id] > DROUGHT) &&
    RNG.chance(0.01)
  ) {
    wither(i);
    return;
  }

  const role = auxRole(a);
  if (role >= R_STEM && role <= R_ARM) {
    p.tips[id]++;
    if (grewNow(i) || st === PLANT_DEAD) return;
    const boosted = p.boost[id] > 0;
    if (!boosted && (p.water[id] < MIN_WATER[sp] || !RNG.chance(GROW[sp]))) return;
    let c = i;
    for (let r = boosted ? 3 : 1; r > 0 && c >= 0; r--) c = actTip(c, id, sp);
    return;
  }

  if (st !== PLANT_MATURE) return;
  const due = p.due[id];
  if (due !== 0) {
    if ((due & DUE_FRUIT) !== 0 && (t === LEAVES || t === NEEDLES)) hangFruit(i, id, sp);
    if (role === R_BLOOM) {
      if ((due & DUE_NECTAR) !== 0) {
        const k = dripSpot(i);
        if (k >= 0) {
          placeCell(g, k, NECTAR, RNG.next());
          reportCreated(EV, NECTAR, k);
          p.water[id] = p.water[id] > 0.06 ? p.water[id] - 0.06 : 0;
          p.due[id] &= ~DUE_NECTAR;
        }
      }
      if ((due & DUE_SEED) !== 0) {
        let k = scatterSpot(i, EMPTY, SCATTER);
        if (k < 0) k = dripSpot(i);
        if (k >= 0) {
          placeCell(g, k, SEED_OF[sp], RNG.next());
          reportCreated(EV, SEED_OF[sp], k);
          p.made[id]++;
          p.due[id] &= ~DUE_SEED;
        }
      }
    } else if (t === SEAWEED && (due & DUE_SEED) !== 0) {
      // A spore drifts off through the water a few cells away, to start a new clump.
      const k = scatterSpot(i, SEA_SPOT, SPORE_SCATTER);
      if (k >= 0) {
        placeCell(g, k, SEAWEED_SPORE, RNG.next());
        reportCreated(EV, SEAWEED_SPORE, k);
        p.made[id]++;
        p.due[id] &= ~DUE_SEED;
      }
    }
  }
  // After a drought, branches grow their leaves back.
  if (
    role === R_LIMB &&
    p.dry[id] === 0 &&
    p.water[id] > 0.3 &&
    p.leaves[id] * 8 < p.peak[id] * 7 &&
    RNG.chance(0.01)
  ) {
    const k = i + OFF[RNG.int(4) * 2];
    if (g.type[k] === EMPTY) place(k, LEAVES, id);
  }
}

/** A root (or a mushroom's stalk) drinks from wet soil within 3 cells: two samples a pass. */
function drink(i: number, id: number, sp: number): void {
  const type = G.type;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  let w = P.water[id];
  for (let k = 0; k < 2; k++) {
    const r = RNG.next();
    const x = x0 + (r & 7) - 3;
    const y = y0 + ((r >>> 3) & 7) - 3;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const t = type[y * size + x];
    if (MOIST[t] === 1) w += DRINK;
    // Roots lie in the soil too, so in a crowded meadow they count as dirt.
    else if ((t === DIRT || t === ROOT) && DIRT_FED[sp] === 1 && w < DIRT_CAP) w += DIRT_DRINK;
  }
  P.water[id] = w < 1 ? w : 1;
}

/** A leaf of a grown tree or bush hangs a fruit below itself. */
function hangFruit(i: number, id: number, sp: number): void {
  const j = i + OFF[downDir < 0 ? 0 : downDir];
  if (G.type[j] !== EMPTY || !RNG.chance(0.08)) return;
  const m = FRUIT_MAT[sp];
  placeCell(G, j, m, RNG.next());
  G.aux[j] = packAux(id, R_FRUIT);
  P.fruit[id]++;
  P.due[id] &= ~DUE_FRUIT;
  reportCreated(EV, m, j);
}

/** Hanging fruit: a shake knocks it loose, and so does losing its branch; ripe berries drop by themselves. */
function fruit(i: number, t: number, a: number): void {
  const g = G;
  const id = a & ID_MASK;
  if (P.state[id] === PLANT_FREE) {
    loosen(i);
    return;
  }
  P.fruit[id]++;
  if (push > FRUIT_SHAKE && RNG.chance(0.15 + (push - FRUIT_SHAKE))) {
    loosen(i);
    return;
  }
  if (((i + pass) & 7) === 0 && !hangsOn(i)) {
    loosen(i);
    return;
  }
  if (RNG.chance(FRUIT_FALL[t])) {
    // Now and then a fallen berry is a seed, so a bush spreads.
    if (t === BERRIES && RNG.chance(0.25)) placeCell(g, i, BERRY_SEED, RNG.next());
    loosen(i);
  }
}

function loosen(i: number): void {
  G.aux[i] = 0;
  G.vx[i] = 0;
  G.vy[i] = 0;
}

/** True if the next n cells from i along dir are all water seaweed grows in (or seaweed). */
function seaAbove(i: number, dir: number, n: number): boolean {
  const type = G.type;
  const mask = G.mask;
  const step = OFF[dir];
  for (let k = 0, c = i + step; k < n; k++, c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) return false;
    const t = type[c];
    if (SEA[t] === 0 && t !== SEAWEED) return false;
  }
  return true;
}

/** True if a grown plant cell touches i (any of its 8 neighbours). */
function hangsOn(i: number): boolean {
  const type = G.type;
  for (let d = 0; d < 8; d++) if (KIND[type[i + OFF[d]]] === K_PART) return true;
  return false;
}

// ---- growth tips ----

/** Tip at i grows one step. Returns where the tip is now, or -1 if it is done or stuck. */
function actTip(i: number, id: number, sp: number): number {
  const a = G.aux[i];
  const dir = (a >>> DIR_SHIFT) & 7;
  const count = (a >>> COUNT_SHIFT) & 31;
  const extra = (a >>> EXTRA_SHIFT) & 15;
  switch (auxRole(a)) {
    case R_STEM:
      return stem(i, id, sp, dir, count, extra);
    case R_BRANCH:
      return branch(i, id, sp, dir, count);
    case R_CROWN:
      return crown(i, id, sp, dir, count, extra);
    case R_ROOT:
      return root(i, id, dir, count);
    case R_ARM:
      return arm(i, id, dir, count, extra);
    default:
      return -1;
  }
}

function stem(
  i: number,
  id: number,
  sp: number,
  dir: number,
  count: number,
  extra: number,
): number {
  const type = G.type;
  if (sp === SP_SEAWEED) {
    // Up through the sea until it is `extra` cells under the surface.
    if (!seaAbove(i, dir, extra + 1)) {
      finishStem(i, id, sp, dir);
      return -1;
    }
  } else if (count === 0) {
    finishStem(i, id, sp, dir);
    return -1;
  }
  let d = dir;
  if (sp === SP_OAK && RNG.chance(0.06)) d = (dir + ((RNG.next() & 1) === 1 ? 1 : 7)) & 7;
  else if (sp === SP_SEAWEED) {
    // Strands zigzag as they rise.
    const phase = count & 3;
    if (phase === 1) d = (dir + 1) & 7;
    else if (phase === 3) d = (dir + 7) & 7;
  }
  let j = i + OFF[d];
  let into = type[j];
  if (!canGrow(into, sp)) {
    j = i + OFF[dir];
    into = type[j];
    if (!canGrow(into, sp)) {
      // Blocked: wait a little, then finish where it is.
      if (RNG.chance(0.1)) finishStem(i, id, sp, dir);
      return -1;
    }
  }
  // Seaweed's count never runs out (it wraps round): it only sets the zigzag.
  const nc = sp === SP_SEAWEED ? (count + 31) & 31 : count - 1;
  let ne = extra;
  if (sp === SP_PINE && ne > 0) ne--;
  if (sp === SP_CACTUS && ne > 0 && nc >= 3 && nc <= 9 && RNG.chance(0.3)) {
    // An arm: out to one side, then up. The body is two wide (the tip and its right).
    const left = (ne & 1) === 1;
    const side = left ? (dir + 2) & 7 : (dir + 6) & 7;
    const at = j + OFF[side] * (left ? 1 : 2);
    if (canGrow(type[at], sp))
      place(at, CACTUS, packAux(id, R_ARM, side, 1 + RNG.int(2), 2 + RNG.int(3)));
    ne--;
  }
  grow(j, STEM_MAT[sp], packAux(id, R_STEM, dir, nc, ne), id, sp);
  G.aux[i] = id;

  switch (sp) {
    case SP_OAK: {
      // A trunk two wide at the bottom, branching in its upper half, the lower
      // branches longest: a wide crown.
      if (nc > 16) grow(j + OFF[(dir + 2) & 7], WOOD, id, id, sp);
      if (nc >= 2 && nc <= 16 && RNG.chance(0.35)) {
        const turn = RNG.chance(0.7) ? 1 : 2;
        const bd = (dir + ((nc & 1) === 1 ? turn : 8 - turn)) & 7;
        const len = Math.min(9, 3 + (nc >> 1)) + RNG.int(2);
        grow(j + OFF[bd], WOOD, packAux(id, R_BRANCH, bd, len), id, sp);
      }
      break;
    }
    case SP_PINE: {
      // Needle branches on both sides, longer lower down: a cone.
      if (ne === 0 && nc >= 1) {
        // Every other step a step shorter, so the tiers show.
        const len = Math.min(10, 1 + (nc * 2) / 5) - (nc & 1);
        if (len >= 1)
          for (let side = 2; side <= 6; side += 4) {
            const bd = (dir + side) & 7;
            grow(j + OFF[bd], NEEDLES, packAux(id, R_BRANCH, bd, (len | 0) - 1), id, sp);
          }
      }
      break;
    }
    case SP_CACTUS:
      grow(j + OFF[(dir + 6) & 7], CACTUS, id, id, sp);
      break;
    case SP_FLOWER: {
      const form = P.colour[id] >> 4;
      if (form === F_SPIKE && nc >= 1 && nc <= 3) {
        // Florets down the top of the stem, on alternate sides.
        const k = j + OFF[(dir + ((nc & 1) === 1 ? 2 : 6)) & 7];
        if (canGrow(G.type[k], sp)) placeFlower(k, id, R_NONE, P.colour[id] & 7);
      } else if ((nc === 2 || (nc === 4 && form !== F_SPIKE)) && RNG.chance(0.6))
        grow(j + OFF[(dir + (RNG.chance(0.5) ? 2 : 6)) & 7], STEM, id, id, sp); // a leaf
      break;
    }
  }
  return j;
}

/** Turns from up: each flower form's petals round its centre, and a bush's branches in the order they are tried. */
const PETALS_DAISY = Int8Array.from([0, 2, 6]);
const PETALS_TULIP = Int8Array.from([1, 7, 2, 6]);
const PETALS_BIG = Int8Array.from([0, 1, 7, 2, 6, 3, 5]);
const PETALS_SPIKE = Int8Array.from([0]);
const PETALS_BELL = Int8Array.from([2, 6, 3, 5]);
const BUSH_BRANCHES = Int8Array.from([0, 1, 7, 2, 6]);

/** The stem is as tall as it grows: a flower opens, a tree spreads its crown, and so on. */
function finishStem(i: number, id: number, sp: number, dir: number): void {
  const g = G;
  g.aux[i] = id;
  switch (sp) {
    case SP_FLOWER: {
      // Petals round a centre: daisies and big blooms have a centre of another colour.
      const col = P.colour[id] & 7;
      const form = P.colour[id] >> 4;
      const petals =
        form === F_TULIP
          ? PETALS_TULIP
          : form === F_BIG
            ? PETALS_BIG
            : form === F_SPIKE
              ? PETALS_SPIKE
              : form === F_BELL
                ? PETALS_BELL
                : PETALS_DAISY;
      placeFlower(i, id, R_BLOOM, form === F_DAISY || form === F_BIG ? CENTRE[col] : col);
      for (let s = 0; s < petals.length; s++) {
        const k = i + OFF[(dir + petals[s]) & 7];
        if (canGrow(g.type[k], sp)) placeFlower(k, id, R_NONE, col);
      }
      break;
    }
    case SP_BUSH: {
      g.aux[i] = packAux(id, R_CROWN, dir, 6, 2);
      const n = 3 + RNG.int(3);
      for (let b = 0, s = 0; s < 5 && b < n; s++) {
        const bd = (dir + BUSH_BRANCHES[s]) & 7;
        if (grow(i + OFF[bd], WOOD, packAux(id, R_BRANCH, bd, 1 + RNG.int(2)), id, sp)) b++;
      }
      break;
    }
    case SP_OAK:
      g.aux[i] = packAux(id, R_CROWN, dir, 31, 7);
      break;
    case SP_PINE: {
      const k = i + OFF[dir];
      if (grow(k, NEEDLES, id, id, sp)) grow(k + OFF[dir], NEEDLES, id, id, sp);
      break;
    }
    case SP_CACTUS: {
      const k = i + OFF[dir];
      if (canGrow(g.type[k], sp)) placeFlower(k, id, R_BLOOM, 0);
      break;
    }
    case SP_MUSHROOM:
      mushroomCap(i, id, dir);
      break;
  }
}

/** The first open cell straight above i (along up) within 31 cells, under nothing but solid ground; or -1. */
function surfaceAbove(i: number): number {
  const { type, mask } = G;
  const step = OFF[upDir];
  for (let k = 0, c = i + step; k < 31; k++, c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) return -1;
    const t = type[c];
    if (isAir(t)) return t === FIRE || t === SPARK ? -1 : c;
    if (FLUID[t] === 1) return -1;
  }
  return -1;
}

/** A cap 3 wide on top and 5 wide below, over the stalk's top at i. */
function mushroomCap(i: number, id: number, dir: number): void {
  const l = OFF[(dir + 2) & 7];
  const r = OFF[(dir + 6) & 7];
  const c = i + OFF[dir];
  place(i, MUSHROOM_CAP, id);
  capCell(i + l, id);
  capCell(i + r, id);
  capCell(i + 2 * l, id);
  capCell(i + 2 * r, id);
  capCell(c + l, id);
  capCell(c + r, id);
  if (isAir(G.type[c])) place(c, MUSHROOM_CAP, packAux(id, R_BLOOM));
  else G.aux[i] = packAux(id, R_BLOOM);
}

function capCell(j: number, id: number): void {
  if (isAir(G.type[j])) place(j, MUSHROOM_CAP, id);
}

/** One step from direction d towards direction target (unchanged if it is there or opposite). */
function towards(d: number, target: number): number {
  const diff = (target - d) & 7;
  if (diff === 0 || diff === 4) return d;
  return diff < 4 ? (d + 1) & 7 : (d + 7) & 7;
}

function branch(i: number, id: number, sp: number, dir: number, count: number): number {
  const up = P.up[id];
  if (count === 0) {
    endBranch(i, id, sp, dir);
    return -1;
  }
  let d = dir;
  if ((sp === SP_OAK || sp === SP_BUSH) && RNG.chance(0.3)) d = towards(dir, up);
  else if (sp === SP_PINE && RNG.chance(0.12)) d = towards(dir, (up + 4) & 7);
  const m = sp === SP_PINE ? NEEDLES : WOOD;
  const a = packAux(id, R_BRANCH, dir, count - 1);
  let j = i + OFF[d];
  if (!grow(j, m, a, id, sp)) {
    j = i + OFF[dir];
    if (!grow(j, m, a, id, sp)) {
      endBranch(i, id, sp, dir);
      return -1;
    }
  }
  G.aux[i] = sp === SP_PINE ? id : packAux(id, R_LIMB);
  return j;
}

function endBranch(i: number, id: number, sp: number, dir: number): void {
  if (sp === SP_OAK) G.aux[i] = packAux(id, R_CROWN, dir, 28, 4 + RNG.int(2));
  else if (sp === SP_BUSH) G.aux[i] = packAux(id, R_CROWN, dir, 6, 2);
  else G.aux[i] = id;
}

/** A crown fills leaves round itself, a few at a time, only next to its own plant (so leaves never float). */
function crown(i: number, id: number, sp: number, dir: number, count: number, r: number): number {
  const g = G;
  const { type, aux, mask } = g;
  const up = P.up[id];
  const ux = DIR_X[up];
  const uy = DIR_Y[up];
  const inv = ux !== 0 && uy !== 0 ? Math.SQRT1_2 : 1;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  const span = 2 * r + 1;
  for (let k = 0; k < 8; k++) {
    const dx = RNG.int(span) - r;
    const dy = RNG.int(span) - r;
    if (dx * dx + dy * dy > r * r + r) continue;
    // Crowns sit mostly above their branch.
    if ((dx * ux + dy * uy) * inv < -r * 0.5) continue;
    const x = x0 + dx;
    const y = y0 + dy;
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
    const j = y * size + x;
    if (mask[j] === 0 || !canGrow(type[j], sp)) continue;
    let next = false;
    for (let d = 0; d < 8 && !next; d += 2) {
      const n = j + OFF[d];
      next = KIND[type[n]] === K_PART && (aux[n] & ID_MASK) === id;
    }
    if (next) grow(j, LEAVES, id, id, sp);
  }
  aux[i] = count > 1 ? packAux(id, R_CROWN, dir, count - 1, r) : packAux(id, R_LIMB);
  return count > 1 ? i : -1;
}

function root(i: number, id: number, dir: number, count: number): number {
  const type = G.type;
  G.aux[i] = id;
  if (count === 0) return -1;
  const d = RNG.chance(0.35) ? (dir + ((RNG.next() & 1) === 1 ? 1 : 7)) & 7 : dir;
  let j = i + OFF[d];
  if (SOIL[type[j]] === 0) {
    j = i + OFF[dir];
    if (SOIL[type[j]] === 0) return -1;
  }
  place(j, ROOT, packAux(id, R_ROOT, dir, count - 1));
  return j;
}

/** A cactus arm: out along its direction, then it turns up for `extra` cells. */
function arm(i: number, id: number, dir: number, count: number, extra: number): number {
  const up = P.up[id];
  if (count === 0) {
    if (dir === up || extra === 0) {
      G.aux[i] = id;
      return -1;
    }
    G.aux[i] = packAux(id, R_ARM, up, extra, 0);
    return i;
  }
  const j = i + OFF[dir];
  if (!grow(j, CACTUS, packAux(id, R_ARM, dir, count - 1, extra), id, SP_CACTUS)) {
    G.aux[i] = id;
    return -1;
  }
  G.aux[i] = id;
  return j;
}
