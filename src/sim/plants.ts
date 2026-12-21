import { placeCell } from './brush';
import { reportCreated, type SimEvents } from './events';
import {
  emptyCell,
  FLAG_BURNING,
  FLAG_GROWN_EVEN,
  FLAG_GROWN_ODD,
  swapCells,
  type Grid,
} from './grid';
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
 * and then makes fruit, nectar or seeds. Loose seeds never stand in a plant's way: it
 * pushes them aside or, with no room beside them, grows over them. A loose seed that has
 * not sprouted 20 seconds after it was poured or dropped vanishes (see SEED_AGES).
 *
 * Plants need water: their roots drink from wet soil nearby into the plant's store,
 * and growing and living use it up. Grass, flowers, berry bushes and oaks get by on
 * plain dirt (see DIRT_CAP). In a long drought leaves wilt and fall as dry leaves; with water
 * again, a tree or bush grows them back. Frost kills every plant but pines
 * and seaweed; acid destroys them like any other material (reactions.ts), and once lit
 * they burn down whole, roots and all (plantFire.ts).
 * Aether makes a plant grow and fruit at once.
 *
 * aux bits of a plant cell: 0–7 plant id, 8–11 role, 12–14 direction (motion.ts DIR_X),
 * 15–19 count (steps left), 20–23 extra (per role), 24 GROWN_MARK, 25 LEFTOVER. Hanging
 * fruit is a powder cell with role R_FRUIT; the step loop leaves any powder with aux set
 * where it is.
 */

// ---- aux layout ----

export const ID_MASK = 0xff;
const ROLE_SHIFT = 8;
const DIR_SHIFT = 12;
const COUNT_SHIFT = 15;
const EXTRA_SHIFT = 20;
/**
 * Marks wood, leaves or needles as part of a tree that has no plant record (its id is 0):
 * a preset scene's tree (scenes/build.ts), or what is left of a plant whose record is gone
 * (with LEFTOVER). It counts as grown (isGrown) but does not live:
 * no growing, drinking, fruit or frost. Any change of material clears it, as it does all
 * of aux. Only for cells that never move (a powder with aux set would hang in the air).
 */
export const GROWN_MARK = 1 << 24;
/** With GROWN_MARK: the dead remains of a plant, which do not keep a new tree away. */
export const LEFTOVER = 1 << 25;

/** A plain grown cell. */
export const R_NONE = 0;
/**
 * Tips (R_STEM to R_ARM). The main stem or trunk: grows along its direction for count
 * steps (an oak's trunk is taller than count can say: `extra` holds the higher bits).
 */
export const R_STEM = 1;
/**
 * A branch: grows along its direction (bending up, or drooping for pines) for count
 * steps, the first `extra` of them two thick (oaks).
 */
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
/**
 * A loose seed that has not sprouted vanishes when it has aged this many times. It ages once
 * every SEED_AGE_PASSES plant passes (1 s), wherever it is and whatever happens to it, each
 * seed in its own pass (picked by its shade): so it lasts 20 to 21 s, and a heap goes grain
 * by grain. Its cell's life holds both counts: its age times SPROUT_CHECKS, plus
 * the checks it has rested on good soil. That fills the 8 bits (21 * 12 = 252), and moves with
 * the cell; a new cell starts at 0, a loaded globe's seeds too.
 */
const SEED_AGES = 21;
const SEED_AGE_PASSES = 30;
/** Chance that a grass seed sprouting in mud blooms into a flower instead (how flower seeds are found). */
const MUD_BLOOM = 0.25;
/** Water a new plant starts with (the seed's store): enough to grow a flower or a bush. */
const START_WATER = 0.5;
/** Water one root sample of wet soil gives. */
const DRINK = 0.002;
/** Water one root sample of plain dirt gives, up to the species' DIRT_CAP. */
const DIRT_DRINK = 0.001;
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
/**
 * A big oak's trunk is this many cells tall, up to OAK_EXTRA more, with a crown over it;
 * where there is less room it takes OAK_ROOM of that.
 */
const OAK_HEIGHT = 64;
const OAK_EXTRA = 15;
const OAK_ROOM = 0.8;
/** The part of an oak's trunk that has branches: this much of its height from the top. */
const OAK_BRANCHED = 0.55;
/**
 * An oak needs this many cells of ground free of other tree trunks on every side to
 * sprout: a tap with a middling brush full of acorns grows one tree.
 */
const OAK_SPACING = 13;
/**
 * With this many oaks in the ball, another sprouts only in the open, not under a tree's
 * crown: so the acorns shaken down from a few oaks do not fill the whole ball with trees.
 */
const OAK_WOOD = 6;
/** An acorn lying on plants up to this many cells tall takes root under them. */
const UNDERGROWTH = 10;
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

/**
 * Is cell i part of a grown plant (or fruit still hanging on one)? The one place that
 * decides it: such a cell burns as a plant does (plantFire.ts), and is scenery to the
 * animals, which walk past in front of it (creatures/update.ts).
 * Wood, leaves and fruit can also be poured or fallen: they count only while they
 * belong to a plant, or with GROWN_MARK. Every other plant part is only ever grown.
 */
export function isGrown(g: Grid, i: number): boolean {
  const t = g.type[i];
  return ALWAYS_GROWN[t] === 1 || (OWNABLE[t] === 1 && (g.aux[i] & (ID_MASK | GROWN_MARK)) !== 0);
}
const ALWAYS_GROWN = new Uint8Array(N);
for (let m = 0; m < N; m++)
  if ((KIND[m] === K_PART && m !== WOOD && m !== LEAVES) || KIND[m] === K_GRASS)
    ALWAYS_GROWN[m] = 1;
const OWNABLE = new Uint8Array(N);
for (const m of [WOOD, LEAVES, BERRIES, ACORN, PINE_CONE]) OWNABLE[m] = 1;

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

/** Soft parts of other plants, which a growing oak's wood takes the place of (see yields). */
const SOFT = new Uint8Array(N);
for (const m of [LEAVES, NEEDLES, FLOWER, STEM, GRASS, DRY_GRASS]) SOFT[m] = 1;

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
const COST = Float32Array.from([0, 0.004, 0.003, 0.001, 0.0015, 0.0005, 0, 0.001, 0]);
const UPKEEP = Float32Array.from([0, 0.0002, 0.0002, 0.0003, 0.0002, 0.00002, 0, 0.0001, 0]);
const MIN_WATER = Float32Array.from([0, 0.1, 0.1, 0.1, 0.1, 0.01, 0, 0.05, 0]);
/** Survives frost. */
const HARDY = Uint8Array.from([0, 0, 0, 0, 1, 0, 1, 0, 0]);
/** Wilts in a drought. */
const WILTS = Uint8Array.from([0, 1, 1, 1, 0, 0, 0, 0, 0]);
/**
 * How full plain dirt keeps a plant's store (0: it draws nothing from dirt, and needs
 * wet soil). A flower gets enough to live on, not to drip nectar (NECTAR_WATER); a bush
 * or an oak enough to bear fruit (FRUIT_WATER) and to grow lost leaves back (REGROW_WATER).
 */
const DIRT_CAP = Float32Array.from([0, 0.2, 0.4, 0.4, 0, 0, 0, 0, 0]);
/** Grows roots. */
const ROOTED = Uint8Array.from([0, 1, 1, 1, 1, 1, 0, 0, 0]);
/** Hanging fruit: what, at most how many, chance per pass a new one is due, chance per pass one falls by itself. */
const FRUIT_MAT = Uint8Array.from([0, 0, BERRIES, ACORN, PINE_CONE, 0, 0, 0, 0]);
const FRUIT_CAP = Uint8Array.from([0, 0, 8, 8, 5, 0, 0, 0, 0]);
const FRUIT_RATE = Float32Array.from([0, 0, 0.02, 0.01, 0.01, 0, 0, 0, 0]);
/** A plant's store must be over this for a new fruit, and over REGROW_WATER to grow leaves back after a drought. */
const FRUIT_WATER = 0.2;
const REGROW_WATER = 0.3;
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
/** It has lost leaves to a drought and has water again: its branches grow them back. */
const DUE_LEAVES = 8;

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
/** Living oaks, counted at the start of the pass. */
let oaks = 0;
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
  oaks = 0;
  for (let id = 1; id < MAX_PLANTS; id++) {
    const st = p.state[id];
    if (st === PLANT_FREE) continue;
    // (Last pass's counts; a globe just loaded has none yet.)
    const bare = p.cells[id] > 0 && p.leaves[id] * 8 < p.peak[id] * 7;
    p.cells[id] = 0;
    p.tips[id] = 0;
    p.leaves[id] = 0;
    p.fruitPrev[id] = p.fruit[id];
    p.fruit[id] = 0;
    if (p.age[id] < 65535) p.age[id]++;
    const sp = p.species[id];
    if (sp === SP_OAK && st !== PLANT_DEAD) oaks++;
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
        p.water[id] > FRUIT_WATER &&
        RNG.chance(FRUIT_RATE[sp] * mult)
      )
        due |= DUE_FRUIT;
      if (SEED_RATE[sp] > 0 && p.made[id] < SEED_CAP[sp] && RNG.chance(SEED_RATE[sp] * mult))
        due |= DUE_SEED;
      if (NECTAR_RATE[sp] > 0 && p.water[id] > NECTAR_WATER && RNG.chance(NECTAR_RATE[sp] * mult))
        due |= DUE_NECTAR;
      if (bare && p.dry[id] === 0 && p.water[id] > REGROW_WATER) due |= DUE_LEAVES;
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

/** True if material t is free room: water for seaweed, air (but no flames) for the rest. */
function isRoom(t: number, sea: boolean): boolean {
  if (sea) return SEA[t] === 1;
  if (t === EMPTY) return true;
  return FAMILY[t] === FAMILY_GAS && t !== FIRE && t !== SPARK;
}

/** True if cell j holds a loose seed (not fruit hanging on its plant). */
function looseSeed(j: number): boolean {
  return KIND[G.type[j]] === K_SEED && G.aux[j] === 0;
}

/** True if a plant of species sp can grow into cell j: free room, or a loose seed (see place). */
function canGrow(j: number, sp: number): boolean {
  return isRoom(G.type[j], sp === SP_SEAWEED) || looseSeed(j);
}

/**
 * True if an oak's wood takes the place of what is in cell j: grass, flowers, leaves and
 * hanging fruit of any plant, so neighbours never stunt it. The trunk also goes through
 * branches (its own or another tree's), but never through a trunk.
 */
function yields(j: number, trunk: boolean): boolean {
  const t = G.type[j];
  const a = G.aux[j];
  if (KIND[t] === K_GRASS) return true;
  if ((a & ID_MASK) === 0) return false; // poured leaves and the like stay
  const role = auxRole(a);
  return SOFT[t] === 1 || role === R_FRUIT || (trunk && t === WOOD && role === R_LIMB);
}

function isAir(t: number): boolean {
  return t === EMPTY || FAMILY[t] === FAMILY_GAS;
}

/** The first cell from c on, going up, that is not a loose seed: c itself, or what lies on a heap. */
function pastSeeds(c: number): number {
  const step = OFF[upDir];
  while (looseSeed(c)) c += step; // ends at the glass at the latest
  return c;
}

/** Turns from up, in the order a seed is pushed: to the sides first, straight up or down last. */
const PUSH_TURNS = Int8Array.from([2, 6, 1, 7, 3, 5, 0, 4]);

/**
 * Pushes the seed at j into free room next to it, if there is any (else it stays, to be
 * grown over). The pass may come by the seed again where it lands, or miss it: at worst
 * it counts one check of its rest, or one second of its age, twice or not at all.
 */
function pushSeed(j: number, sea: boolean): void {
  const flip = RNG.next() & 1;
  for (let k = 0; k < 8; k++) {
    const n = j + OFF[(upDir + PUSH_TURNS[k ^ flip]) & 7];
    if (isRoom(G.type[n], sea)) {
      swapCells(G, j, n);
      return;
    }
  }
}

/** Grows a cell of material m with aux a at j, pushing a loose seed there aside. */
function place(j: number, m: number, a: number): void {
  if (looseSeed(j)) pushSeed(j, m === SEAWEED);
  turnInto(j, m, a);
}

/** Makes cell j a grown cell of material m with aux a, done for this pass. */
function turnInto(j: number, m: number, a: number): void {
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
  if (!canGrow(j, sp)) return false;
  place(j, m, a);
  pay(j, id, sp);
  return true;
}

/** Plant id has grown cell j: takes the water it cost. */
function pay(j: number, id: number, sp: number): void {
  if (P.boost[id] === 0) {
    const w = P.water[id] - COST[sp];
    P.water[id] = w > 0 ? w : 0;
  }
  P.lastCell[id] = j;
}

/** Grows wood of oak id at j, also in place of what yields to it, unless it cannot. */
function growWood(j: number, a: number, id: number, trunk: boolean): boolean {
  if (!canGrow(j, SP_OAK)) {
    if (!yields(j, trunk)) return false;
    if (KIND[G.type[j]] === K_SEED) loosen(j); // an acorn hanging there: pushed aside, not lost
  }
  place(j, WOOD, a);
  pay(j, id, SP_OAK);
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

/**
 * True if cell a's aux says it is part of a preset scene's tree, which counts as living
 * (the remains of a dead plant do not).
 */
function sceneTree(a: number): boolean {
  return (a & (GROWN_MARK | LEFTOVER)) === GROWN_MARK;
}

/**
 * True if there is no room for another oak at i: the trunk of a living tree (or a scene's)
 * stands within OAK_SPACING cells, or there is a wood already (OAK_WOOD) and a tree's crown over i.
 */
function crowded(i: number): boolean {
  const { type, aux } = G;
  if (oaks >= OAK_WOOD && shaded(i)) return true;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  const yEnd = Math.min(size - 1, y0 + OAK_SPACING);
  const xEnd = Math.min(size - 1, x0 + OAK_SPACING);
  for (let y = Math.max(0, y0 - OAK_SPACING); y <= yEnd; y++) {
    for (let x = Math.max(0, x0 - OAK_SPACING); x <= xEnd; x++) {
      const j = y * size + x;
      if (type[j] !== WOOD) continue;
      if (sceneTree(aux[j])) return true;
      const role = auxRole(aux[j]);
      if (role !== R_NONE && role !== R_STEM) continue; // only a branch
      const id = aux[j] & ID_MASK;
      const sp = P.species[id];
      if (id !== 0 && P.state[id] !== PLANT_DEAD && (sp === SP_OAK || sp === SP_PINE)) return true;
    }
  }
  return false;
}

/** True if a tree's branches or leaves are straight above i. */
function shaded(i: number): boolean {
  const { type, aux, mask } = G;
  const step = OFF[upDir];
  for (let c = i + step; mask[c] === 1; c += step) {
    const t = type[c];
    if (t !== LEAVES && t !== NEEDLES && t !== WOOD) continue;
    if (sceneTree(aux[c])) return true;
    const sp = P.species[aux[c] & ID_MASK]; // (poured leaves and wood have no id)
    if (sp === SP_OAK || sp === SP_PINE) return true;
  }
  return false;
}

/** How many cells an oak's trunk can grow up from i before something stops it. */
function headroom(i: number): number {
  const step = OFF[upDir];
  let n = 0;
  for (let c = i + step; canGrow(c, SP_OAK) || yields(c, true); c += step) n++; // ends at the glass
  return n;
}

/**
 * Where an acorn at i takes root: i itself, or, if it lies on grass, a flower or a bush,
 * the lowest cell above the ground they stand on. (Not under a tree: its crown is too high.)
 */
function rootSpot(i: number): number {
  const { type, aux } = G;
  const step = OFF[downDir];
  if (SOFT[type[i + step]] === 0) return i;
  let c = i;
  for (let n = 0; n < UNDERGROWTH; n++) {
    const t = type[c + step];
    if (t !== EMPTY) {
      if (SOFT[t] === 0) return c;
      const sp = P.species[aux[c + step] & ID_MASK]; // (0 for grass and poured leaves)
      if (sp === SP_OAK || sp === SP_PINE || (KIND[t] !== K_GRASS && sp === 0)) return i;
    }
    c += step;
  }
  return i;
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

/**
 * How many solid cells (ground, or roots in it; not liquid or air) lie straight above i,
 * up to 5. Other loose seeds do not count, and under a trunk or leaves is not buried.
 */
function buriedDepth(i: number): number {
  const type = G.type;
  const mask = G.mask;
  const step = OFF[upDir];
  let n = 0;
  for (let c = i + step; n < 5; c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) break;
    if (looseSeed(c)) continue;
    const t = type[c];
    if (t === EMPTY || FLUID[t] === 1 || KIND[t] === K_SEED) break;
    if (KIND[t] === K_PART && t !== ROOT && G.aux[c] !== 0) break;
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
  const g = G;
  const life = g.life;
  let last = false;
  if ((pass + g.shade[i]) % SEED_AGE_PASSES === 0) {
    // One second older. At the end of its time it sprouts now, if it can, or never.
    if (life[i] >= (SEED_AGES - 1) * SPROUT_CHECKS) last = true;
    else life[i] += SPROUT_CHECKS;
  }
  if (!last && ((i * 7 + pass) & 3) !== 0) return;
  const rested = life[i] % SPROUT_CHECKS;
  const sp = restingSpecies(i, t);
  if (sp === 0) {
    if (last) vanish(i, t);
    else life[i] -= rested;
    return;
  }
  // Aether makes a seed sprout at once.
  if (!last && rested < SPROUT_CHECKS - 1 && !touches4(i, AETHER)) {
    life[i]++;
    return;
  }
  const mud = g.type[i + OFF[downDir]] === MUD;
  if (sprout(i, t, sp === SP_GRASS && mud && RNG.chance(MUD_BLOOM) ? SP_FLOWER : sp)) return;
  // No room for it.
  if (last) vanish(i, t);
  else life[i] -= rested;
}

/**
 * Takes away the seed t at i. Water closes over the gap by itself, but not in a bed of
 * seaweed: there the gap is filled with the water round it, as it is where a duck eats
 * seaweed, and so is a spore's, which took the place of water when its seaweed cast it.
 */
function vanish(i: number, t: number): void {
  let water = EMPTY;
  if (t === SEAWEED_SPORE || touches4(i, SEAWEED)) {
    water = waterPast(i, OFF[upDir]);
    if (water === EMPTY) water = waterPast(i, OFF[(upDir + 2) & 7]);
    if (water === EMPTY) water = waterPast(i, OFF[(upDir + 6) & 7]);
  }
  if (water === EMPTY) emptyCell(G, i);
  else placeCell(G, i, water, RNG.next());
}

/** The water past the seaweed and loose seeds next to i, going by `step`; or EMPTY if something else is there. */
function waterPast(i: number, step: number): number {
  const type = G.type;
  let c = i + step;
  while (type[c] === SEAWEED || looseSeed(c)) c += step; // ends at the glass at the latest
  return SEA[type[c]] === 1 ? type[c] : EMPTY;
}

/** What the seed t at i sprouts into where it lies, or 0 if it is moving or lies on nothing good. */
function restingSpecies(i: number, t: number): number {
  if (downDir < 0 || Math.abs(G.vx[i]) + Math.abs(G.vy[i]) > 0.3) return 0;
  const below = i + OFF[downDir];
  return G.type[below] === EMPTY ? 0 : sproutSpecies(i, t, below, i + OFF[upDir]);
}

/**
 * What seed s, resting at i on `below` with `above` over it, sprouts into (a species),
 * or 0 if it does not sprout there. Any seed buried deep in mud becomes mushrooms,
 * any seed under salt water seaweed (seaweed spores under fresh water too), any seed in hot, dry sand a cactus; otherwise
 * each seed has its own soils, and some grow into something new in another soil
 * (flower seeds in ashy dirt grow into berry bushes), which is how new seeds are
 * discovered. Grass, flower and berry seeds and acorns need no water: dirt or mud will
 * do. An acorn may lie on small plants growing there too, but needs room between trunks.
 *
 * In a heap, the seeds on the ground sprout: the ones on top of them do not count as cover.
 * Grass is too short to grow through a heap, so the grass seeds left on it grow into it.
 */
function sproutSpecies(i: number, s: number, below: number, above: number): number {
  const type = G.type;
  let soil = type[below];
  // A seed on another seed waits its turn. (A seaweed spore on some other seed does
  // not: under fresh water, that seed would never sprout.)
  if (looseSeed(below) && (s !== SEAWEED_SPORE || soil === SEAWEED_SPORE)) return 0;
  const over = type[pastSeeds(above)];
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
      // On grass it joins the blade under it (see sprout), so a whole heap grows in.
      return soil === DIRT || soil === MUD || soil === GRASS ? SP_GRASS : 0;
    case FLOWER_SEED:
      if ((soil === DIRT || soil === MUD || soil === ASH) && ashyDirt(i)) return SP_BUSH;
      return soil === DIRT || soil === MUD ? SP_FLOWER : 0;
    case BERRY_SEED:
      if (soil === CLAY) return crowded(i) ? 0 : SP_OAK;
      if (soil === ASH) return ashyDirt(i) || moistNear(i) ? SP_BUSH : 0;
      return soil === DIRT || soil === MUD ? SP_BUSH : 0;
    case ACORN:
      if (soil === SNOW) return SP_PINE;
      i = rootSpot(i);
      soil = type[i + OFF[downDir]];
      return (soil === DIRT || soil === MUD || soil === CLAY) && !crowded(i) ? SP_OAK : 0;
    case PINE_CONE:
      return soil === SNOW || ((soil === DIRT || soil === MUD) && G.temp[below] <= COLD_DIRT)
        ? SP_PINE
        : 0;
    default:
      return 0;
  }
}

/**
 * Seed s at i sprouts as species sp: a plant record, its first stem tip and its roots.
 * Returns false, leaving the seed as it is, if there is no room for the plant.
 */
function sprout(i: number, s: number, sp: number): boolean {
  const g = G;
  const type = g.type;
  const up = upDir;
  const down = downDir;
  if (sp === SP_GRASS) {
    const d = OFF[down];
    if (type[i + d] === GRASS) {
      // On a blade: one more cell of it, or nothing if it is 3 tall already.
      if (type[i + 2 * d] === GRASS && type[i + 3 * d] === GRASS) emptyCell(g, i);
      else turnInto(i, GRASS, 0);
      return true;
    }
    turnInto(i, GRASS, packAux(0, R_STEM, up, RNG.int(3)));
    return true;
  }
  // A buried spore puts its mushroom up where the ground above it meets the air;
  // the threads between stay hidden in the mud.
  let at = i;
  if (sp === SP_MUSHROOM) {
    at = surfaceAbove(i);
    if (at < 0) return false;
  } else if (sp === SP_OAK) at = rootSpot(i);
  const id = allocPlant(P);
  if (id === 0) return false;
  // A seed that grows into something new discovers that thing's seed.
  if (SEED_OF[sp] !== s) reportCreated(EV, SEED_OF[sp], i);
  P.species[id] = sp;
  P.up[id] = up;
  P.water[id] = START_WATER;
  const form = RNG.int(FLOWER_FORMS);
  if (sp === SP_OAK) oaks++;
  P.colour[id] = RNG.int(8) | (form << 4);
  P.lastCell[id] = at;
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
      height = Math.min(OAK_HEIGHT + RNG.int(OAK_EXTRA), (headroom(at) * OAK_ROOM) | 0);
      P.colour[id] = height;
      extra = height >> 5;
      height &= 31;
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
  if (sp === SP_MUSHROOM && at !== i) placeCell(g, i, MUD, RNG.next());
  else if (at !== i) emptyCell(g, i);
  const tip = packAux(id, R_STEM, up, height, extra);
  if (at === i) turnInto(i, STEM_MAT[sp], tip);
  else place(at, STEM_MAT[sp], tip);
  if (ROOTED[sp] === 1) {
    const j = at + OFF[down];
    // A big oak's roots reach deeper than a bush's, and it has two more of them.
    const deep = sp === SP_OAK ? P.colour[id] >> 3 : 0;
    if (SOIL[type[j]] === 1) {
      place(j, ROOT, packAux(id, R_ROOT, down, sp === SP_FLOWER ? 2 : 3 + deep + RNG.int(3)));
      if (sp === SP_OAK || sp === SP_PINE || sp === SP_BUSH) {
        for (let side = 1; side <= 7; side += 6) {
          const dd = (down + side) & 7;
          const k = j + OFF[dd];
          if (rootable(k)) place(k, ROOT, packAux(id, R_ROOT, dd, 2 + deep + RNG.int(3)));
          const l = j + 2 * OFF[(down + 2 * side) & 7];
          if (deep > 3 && rootable(l))
            place(l, ROOT, packAux(id, R_ROOT, (down + 2 * side) & 7, deep - 1 + RNG.int(3)));
        }
      }
    }
  }
  if (sp === SP_SEAWEED) {
    // A clump: a strand or two more beside the first.
    for (let side = 2; side <= 6; side += 4) {
      const k = i + OFF[(up + side) & 7];
      const under = type[k + OFF[down]];
      if (canGrow(k, sp) && under !== EMPTY && FLUID[under] === 0 && RNG.chance(0.7)) {
        const gap = extra + 2 + RNG.int(6);
        place(k, SEAWEED, packAux(id, R_STEM, up, RNG.int(32), gap < 15 ? gap : 15));
      }
    }
  }
  return true;
}

// ---- grass (no plant record: each blade looks after itself) ----

function grass(i: number, t: number, a: number): void {
  if (downDir < 0 || (G.flags[i] & FLAG_BURNING) !== 0) return;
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
    if (count > 0 && (type[j] === EMPTY || looseSeed(j)))
      place(j, GRASS, packAux(0, R_STEM, upDir, count - 1));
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
    // (A seed buried in the ground is no spot for a blade: only one with air above it.)
    const free = type[k] === EMPTY || (looseSeed(k) && isAir(type[pastSeeds(k)]));
    if (free && (under === DIRT || under === MUD) && G.mask[k] === 1) {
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
    // Its plant is gone: the remains just stand there, still as grown as they were. A
    // scene's tree stays as it is.
    G.aux[i] = id !== 0 ? GROWN_MARK | LEFTOVER : a & (GROWN_MARK | LEFTOVER);
    return;
  }
  p.cells[id]++;
  const sp = p.species[id];
  if (t === LEAVES || t === NEEDLES) p.leaves[id]++;
  const g = G;
  if ((g.flags[i] & FLAG_BURNING) !== 0) return; // on fire: it neither grows nor drinks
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
  // After a drought, branches grow their leaves back (an oak's a small new crown each).
  if (role === R_LIMB && (due & DUE_LEAVES) !== 0 && RNG.chance(0.01)) {
    if (sp === SP_OAK) {
      g.aux[i] = packAux(id, R_CROWN, 0, 4, 4);
      return;
    }
    const k = i + OFF[RNG.int(4) * 2];
    if (g.type[k] === EMPTY || looseSeed(k)) place(k, LEAVES, id);
  }
}

/** A root (or a mushroom's stalk) drinks from the soil within 3 cells (plain dirt feeds only some species): two samples a pass. */
function drink(i: number, id: number, sp: number): void {
  const { type, aux } = G;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  let w = P.water[id];
  for (let k = 0; k < 2; k++) {
    const r = RNG.next();
    const x = x0 + (r & 7) - 3;
    const y = y0 + ((r >>> 3) & 7) - 3;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const j = y * size + x;
    const t = type[j];
    if (MOIST[t] === 1) w += DRINK;
    // Other plants' roots lie in the soil too, so in a crowded meadow they count as dirt.
    else if ((t === DIRT || (t === ROOT && (aux[j] & ID_MASK) !== id)) && w < DIRT_CAP[sp])
      w += DIRT_DRINK;
  }
  P.water[id] = w < 1 ? w : 1;
}

/** A leaf of a grown tree or bush hangs a fruit below itself. */
function hangFruit(i: number, id: number, sp: number): void {
  const j = i + OFF[downDir < 0 ? 0 : downDir];
  const inWay = looseSeed(j);
  if ((G.type[j] !== EMPTY && !inWay) || !RNG.chance(0.08)) return;
  if (sp === SP_OAK && !clearFall(j)) return;
  const m = FRUIT_MAT[sp];
  if (inWay) pushSeed(j, false);
  placeCell(G, j, m, RNG.next());
  G.aux[j] = packAux(id, R_FRUIT);
  P.fruit[id]++;
  P.due[id] &= ~DUE_FRUIT;
  reportCreated(EV, m, j);
}

/** True if fruit falling from j reaches the ground: no branches or leaves of a tree in its way. */
function clearFall(j: number): boolean {
  const type = G.type;
  const step = OFF[downDir < 0 ? 0 : downDir];
  let c = j;
  while (type[c] === EMPTY || KIND[type[c]] === K_SEED) c += step; // ends at the glass at the latest
  const t = type[c];
  return t !== LEAVES && t !== NEEDLES && t !== WOOD;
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

/**
 * True if the next n cells from i along dir are all water seaweed grows in (or seaweed).
 * Loose seeds among them count as water, if there is water beyond them too.
 */
function seaAbove(i: number, dir: number, n: number): boolean {
  const type = G.type;
  const mask = G.mask;
  const step = OFF[dir];
  for (let k = 0, c = i + step; k < n || looseSeed(c - step); k++, c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) return false;
    if (looseSeed(c)) continue;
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
      return branch(i, id, sp, dir, count, extra);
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
  if (sp === SP_OAK) return trunk(i, id, dir, count + (extra << 5));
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
  if (sp === SP_SEAWEED) {
    // Strands zigzag as they rise.
    const phase = count & 3;
    if (phase === 1) d = (dir + 1) & 7;
    else if (phase === 3) d = (dir + 7) & 7;
  }
  let j = i + OFF[d];
  if (!canGrow(j, sp)) {
    j = i + OFF[dir];
    if (!canGrow(j, sp)) {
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
    if (canGrow(at, sp))
      place(at, CACTUS, packAux(id, R_ARM, side, 1 + RNG.int(2), 2 + RNG.int(3)));
    ne--;
  }
  grow(j, STEM_MAT[sp], packAux(id, R_STEM, dir, nc, ne), id, sp);
  G.aux[i] = id;

  switch (sp) {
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
        if (canGrow(k, sp)) placeFlower(k, id, R_NONE, P.colour[id] & 7);
      } else if ((nc === 2 || (nc === 4 && form !== F_SPIKE)) && RNG.chance(0.6))
        grow(j + OFF[(dir + (RNG.chance(0.5) ? 2 : 6)) & 7], STEM, id, id, sp); // a leaf
      break;
    }
  }
  return j;
}

/** How wide an oak's trunk is with `left` steps to go: thinner towards the top. */
function trunkWidth(left: number): number {
  return left < 6 ? 1 : left < 14 ? 2 : 3 + (((left - 14) / 20) | 0);
}

/**
 * An oak's trunk grows a step, `left` steps from its top: a row of wood as wide as
 * the tree is tall, and in the upper part branches to both sides, the lower ones longest.
 * The plant's colour field holds the trunk's whole height.
 */
function trunk(i: number, id: number, dir: number, left: number): number {
  if (left === 0) {
    finishStem(i, id, SP_OAK, dir);
    return -1;
  }
  const height = P.colour[id];
  if (left === height) trunkFoot(i, id, dir, trunkWidth(left) + 1);
  left--;
  const a = packAux(id, R_STEM, dir, left & 31, left >> 5);
  // Up, now and then a step aside; round something in its way if it can.
  const lean = (RNG.next() & 1) === 1 ? 1 : 7;
  let j = i + OFF[RNG.chance(0.08) ? (dir + lean) & 7 : dir];
  if (!growWood(j, a, id, true)) {
    j = i + OFF[dir];
    if (!growWood(j, a, id, true)) {
      j = i + OFF[(dir + lean) & 7];
      if (!growWood(j, a, id, true)) {
        // Blocked: wait a little, then finish where it is.
        if (RNG.chance(0.1)) finishStem(i, id, SP_OAK, dir);
        return -1;
      }
    }
  }
  G.aux[i] = id;

  const w = trunkWidth(left);
  const l = trunkSide(j, id, dir, 2, w >> 1);
  const r = trunkSide(j, id, dir, 6, (w - 1) >> 1);
  const zone = Math.max(10, height * OAK_BRANCHED);
  // A branch every third step or so, left and right in turn.
  if (left >= 3 && left <= zone && left % 3 === 0 && RNG.chance(0.85)) {
    const onLeft = left % 2 === 1;
    const turn = RNG.chance(0.6) ? 2 : 1;
    const bd = (dir + (onLeft ? turn : 8 - turn)) & 7;
    const from = j + (onLeft ? OFF[(dir + 2) & 7] * l : OFF[(dir + 6) & 7] * r);
    const reach = Math.max(3, height * 0.27) * (0.55 + 0.45 * Math.min(1, (left / zone) * 1.6));
    const len = (reach | 0) + RNG.int(3);
    growWood(from + OFF[bd], packAux(id, R_BRANCH, bd, len, len > 9 ? len >> 1 : 0), id, false);
  }
  return j;
}

/** Widens the trunk at j by up to n cells to one side (turn from up: 2 or 6). Returns how many it grew. */
function trunkSide(j: number, id: number, dir: number, turn: number, n: number): number {
  const step = OFF[(dir + turn) & 7];
  // Growing at a slant, rows of cells leave gaps between them: filled from below.
  const gap = (dir & 1) === 1 ? OFF[(dir + 3) & 7] : 0;
  if (gap !== 0) growWood(j + gap, id, id, true);
  for (let k = 1; k <= n; k++) {
    if (!growWood(j + step * k, id, id, true)) return k - 1;
    if (gap !== 0) growWood(j + step * k + gap, id, id, true);
  }
  return n;
}

/** The foot of the trunk: a row of wood round the seed, wider by a cell a side, down to the ground where that falls away. */
function trunkFoot(i: number, id: number, dir: number, w: number): void {
  const down = OFF[(dir + 4) & 7];
  for (let turn = 2; turn <= 6; turn += 4) {
    const n = trunkSide(i, id, dir, turn, turn === 2 ? (w + 1) >> 1 : w >> 1);
    const step = OFF[(dir + turn) & 7];
    for (let k = 1; k <= n; k++)
      for (let d = 1; d <= 4 && growWood(i + step * k + down * d, id, id, true); d++);
  }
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
        if (canGrow(k, sp)) placeFlower(k, id, R_NONE, col);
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
      g.aux[i] = packAux(id, R_CROWN, dir, 31, 4 + (P.colour[id] >> 4));
      break;
    case SP_PINE: {
      const k = i + OFF[dir];
      if (grow(k, NEEDLES, id, id, sp)) grow(k + OFF[dir], NEEDLES, id, id, sp);
      break;
    }
    case SP_CACTUS: {
      const k = i + OFF[dir];
      if (canGrow(k, sp)) placeFlower(k, id, R_BLOOM, 0);
      break;
    }
    case SP_MUSHROOM:
      mushroomCap(i, id, dir);
      break;
  }
}

/**
 * The first open cell straight above i (along up) within 31 cells, under nothing but
 * solid ground; or -1. Loose seeds lying on the ground there count as open.
 */
function surfaceAbove(i: number): number {
  const { type, mask } = G;
  const step = OFF[upDir];
  let seeds = -1; // the lowest of the loose seeds just passed
  for (let k = 0, c = i + step; k < 31; k++, c += step) {
    if (c < 0 || c >= type.length || mask[c] === 0) return -1;
    if (looseSeed(c)) {
      if (seeds < 0) seeds = c;
      continue;
    }
    const t = type[c];
    if (isAir(t)) return t === FIRE || t === SPARK ? -1 : seeds < 0 ? c : seeds;
    if (FLUID[t] === 1) return -1;
    seeds = -1;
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
  if (isAir(G.type[c]) || looseSeed(c)) place(c, MUSHROOM_CAP, packAux(id, R_BLOOM));
  else G.aux[i] = packAux(id, R_BLOOM);
}

function capCell(j: number, id: number): void {
  if (isAir(G.type[j]) || looseSeed(j)) place(j, MUSHROOM_CAP, id);
}

/** One step from direction d towards direction target (unchanged if it is there or opposite). */
function towards(d: number, target: number): number {
  const diff = (target - d) & 7;
  if (diff === 0 || diff === 4) return d;
  return diff < 4 ? (d + 1) & 7 : (d + 7) & 7;
}

function branch(
  i: number,
  id: number,
  sp: number,
  dir: number,
  count: number,
  thick: number,
): number {
  const up = P.up[id];
  if (count === 0) {
    endBranch(i, id, sp, dir);
    return -1;
  }
  let d = dir;
  if ((sp === SP_OAK || sp === SP_BUSH) && RNG.chance(0.3)) d = towards(dir, up);
  else if (sp === SP_PINE && RNG.chance(0.12)) d = towards(dir, (up + 4) & 7);
  const m = sp === SP_PINE ? NEEDLES : WOOD;
  const a = packAux(id, R_BRANCH, dir, count - 1, thick > 0 ? thick - 1 : 0);
  const oak = sp === SP_OAK;
  let j = i + OFF[d];
  if (!(oak ? growWood(j, a, id, false) : grow(j, m, a, id, sp))) {
    j = i + OFF[dir];
    if (!(oak ? growWood(j, a, id, false) : grow(j, m, a, id, sp))) {
      endBranch(i, id, sp, dir);
      return -1;
    }
  }
  if (oak) {
    if (thick > 0) growWood(j + OFF[(up + 4) & 7], packAux(id, R_LIMB), id, false);
    // Long branches fork, up or out but never down.
    if (count > 4 && RNG.chance(0.2)) {
      const fd = RNG.chance(0.6) ? towards(dir, up) : (dir + ((RNG.next() & 1) === 1 ? 1 : 7)) & 7;
      const off = (fd - up) & 7;
      if (fd !== dir && (off <= 2 || off >= 6))
        growWood(i + OFF[fd], packAux(id, R_BRANCH, fd, (count >> 1) + RNG.int(2)), id, false);
    }
  }
  G.aux[i] = sp === SP_PINE ? id : packAux(id, R_LIMB);
  return j;
}

function endBranch(i: number, id: number, sp: number, dir: number): void {
  if (sp === SP_OAK) G.aux[i] = packAux(id, R_CROWN, dir, 28, 4 + (P.colour[id] >> 5) + RNG.int(2));
  else if (sp === SP_BUSH) G.aux[i] = packAux(id, R_CROWN, dir, 6, 2);
  else G.aux[i] = id;
}

/** A crown fills leaves round itself, a few at a time, only next to its own plant (so leaves never float). */
function crown(
  i: number,
  id: number,
  sp: number,
  dir: number,
  count: number,
  full: number,
): number {
  let r = full;
  const g = G;
  const { type, aux, mask } = g;
  const up = P.up[id];
  const ux = DIR_X[up];
  const uy = DIR_Y[up];
  const inv = ux !== 0 && uy !== 0 ? Math.SQRT1_2 : 1;
  const x0 = i % size;
  const y0 = (i / size) | 0;
  // A big crown starts close round its branch, so that it comes out full.
  if (count > 22) r = 2;
  else if (count > 14 && r > 3) r = 3;
  const span = 2 * r + 1;
  // An oak's crowns are dense, so that they close into one.
  for (let k = sp === SP_OAK ? 24 : 8; k > 0; k--) {
    const dx = RNG.int(span) - r;
    const dy = RNG.int(span) - r;
    if (dx * dx + dy * dy > r * r + r) continue;
    // Crowns sit mostly above their branch.
    if ((dx * ux + dy * uy) * inv < -r * 0.5) continue;
    const x = x0 + dx;
    const y = y0 + dy;
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
    const j = y * size + x;
    if (mask[j] === 0 || !canGrow(j, sp)) continue;
    let next = false;
    for (let d = 0; d < 8 && !next; d += 2) {
      const n = j + OFF[d];
      next = KIND[type[n]] === K_PART && (aux[n] & ID_MASK) === id;
    }
    if (next) grow(j, LEAVES, id, id, sp);
  }
  aux[i] = count > 1 ? packAux(id, R_CROWN, dir, count - 1, full) : packAux(id, R_LIMB);
  return count > 1 ? i : -1;
}

/** True if a root can grow into cell j: soft ground, or a loose seed in it. */
function rootable(j: number): boolean {
  return SOIL[G.type[j]] === 1 || looseSeed(j);
}

function root(i: number, id: number, dir: number, count: number): number {
  G.aux[i] = id;
  if (count === 0) return -1;
  const d = RNG.chance(0.35) ? (dir + ((RNG.next() & 1) === 1 ? 1 : 7)) & 7 : dir;
  let j = i + OFF[d];
  if (!rootable(j)) {
    j = i + OFF[dir];
    if (!rootable(j)) return -1;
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
