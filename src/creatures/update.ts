import { placeCell } from '../sim/brush';
import { reportCreated, type SimEvents } from '../sim/events';
import { emptyCell, swapCells, type Grid } from '../sim/grid';
import {
  ACID,
  ACORN,
  AETHER,
  ASH,
  BERRIES,
  BERRY_SEED,
  CACTUS,
  CAT_EGG,
  CHICKEN_EGG,
  CLAY,
  DIRT,
  DRY_GRASS,
  DUCK_EGG,
  EMPTY,
  FAMILY,
  FAMILY_LIQUID,
  FAMILY_POWDER,
  FAMILY_SOLID,
  FAMILY_STATIC,
  FIRE,
  FLOWER,
  FLOWER_SEED,
  GRASS,
  GRAVEL,
  GRASS_SEED,
  HONEY,
  ICE,
  LAVA,
  LEAVES,
  MATERIAL_COUNT,
  MOLTEN_GLASS,
  MUD,
  MUSHROOM,
  MUSHROOM_CAP,
  NEEDLES,
  PENGUIN_EGG,
  PINE_CONE,
  ROOT,
  SALT_WATER,
  SAND,
  SEAWEED,
  SEAWEED_SPORE,
  SLIME,
  SNOW,
  SPARK,
  STEM,
  TURTLE_EGG,
  WALL,
  WATER,
  DOG_EGG,
  WOOD,
} from '../sim/materials';
import type { Gravity } from '../sim/motion';
import { isGrown } from '../sim/plants';
import type { Rng } from '../util/rng';
import {
  ADULT,
  AQUATIC,
  BABY,
  bodyH,
  bodyW,
  CAT,
  CHICK,
  COLD_PROOF,
  DOG,
  DUCK,
  EGG,
  FISH,
  FISH_COLOURS,
  FISH_VARIANTS,
  fishColour,
  fishForm,
  FLOAT_DEPTH,
  FROG,
  PENGUIN,
  HOP,
  PERCHES,
  SPEED,
  SQUIRREL,
  SWIMS,
  TURTLE,
  UNICORN,
  WINGED,
} from './species';
import {
  creatureCount,
  MAX_ANIMALS,
  MAX_CREATURES,
  removeCreature,
  S_ACT,
  S_CLIMB,
  S_DIZZY,
  S_DYING,
  S_FLEE,
  S_FLY,
  S_HELD,
  S_IDLE,
  S_SLEEP,
  S_SWIM,
  S_TUMBLE,
  S_WALK,
  spawnCreature,
  type Creatures,
} from './store';

/*
 * The animals' tick (after the plants). Each animal is a small state machine: idle,
 * walk, its own move, sleep, swim, flee, tumble, dizzy, dying. It reads the grid to
 * move: it stands on anything solid, steps up ledges of 1 or 2 cells, falls when
 * there is nothing under it, floats or swims in liquids, and climbs out of sand
 * poured over it. A shake knocks it off its feet: it tumbles with the same push as
 * the grains, spinning in quarter turns and bouncing off the glass, lands, is dizzy
 * for 2 seconds and carries on. Shaking never hurts it; lava, fire, acid, molten
 * glass, sparks, great heat and (for all but penguins and fish) a long deep cold do.
 *
 * Walking, it steps up 1 or 2 cells, hops over walls up to its hop height, and only
 * tips off slopes steeper than a sand pile.
 *
 * Touching Aether, an animal grows angel wings and flies about every which way for
 * WING_TICKS; a wiener dog turns into a unicorn instead.
 *
 * A cat pounces, naps a lot, and turns back at the water's edge. A squirrel reaching a
 * trunk climbs it or walks on past, as it likes, and lets go again whenever it likes.
 *
 * An animal the player drags (hold.ts) hangs in the air and goes after the pointer a
 * cell at a time, as far as it fits. What would kill it still does.
 *
 * Eggs tumble like loose things, never break, and hatch HATCH_TICKS after they are
 * laid, whatever they lie in. Babies grow up after GROW_TICKS. Hens lay now and
 * then; two adults of any other kind that spend time together sometimes have a baby.
 *
 * Everything here uses its own random generator (world.creatureRng), so a ball with
 * no animals plays out exactly as it did before animals existed.
 */

/** An egg hatches this long after it is laid (5 s). */
export const HATCH_TICKS = 300;
/** It shows cracks and wobbles for its last second. */
export const CRACK_TICKS = 60;
/** A baby grows up after this long (30 s). */
export const GROW_TICKS = 1800;
/** Dying: it flashes, then lies toppled, then its ghost floats up and fades. */
export const FLASH_TICKS = 30;
export const TOPPLE_TICKS = 60;
export const DYING_TICKS = 150;
/** Dizzy stars after a tumble (2 s). */
export const DIZZY_TICKS = 120;

/** A shake push stronger than this (cells per tick²) knocks animals off their feet. */
const TUMBLE_PUSH = 0.12;
/** Farthest a held animal moves in a tick (cells): the ball's width in a few ticks. */
const HOLD_STEPS = 64;
/** How fast a held animal's speed (what it keeps when let go) takes up how it is dragged. */
const HOLD_EASE = 0.4;
/** Share of speed kept bouncing off something while tumbling. */
const BOUNCE = 0.35;
/** Speed kept per tick sliding along the ground while tumbling, and in a liquid. */
const GROUND_FRICTION = 0.85;
const LIQUID_DRAG = 0.85;
/** Fastest an animal or egg moves, in cells per tick (it is moved a cell at a time). */
const MAX_V = 6;
/** A buried animal or egg digs up a row this often (ticks). */
const DIG_TICKS = 3;
/** Ticks lying still before a tumble ends. */
const SETTLE_TICKS = 20;
/**
 * Hotter than this (°C) where its body is, it dies; at COLD or colder it slowly
 * freezes. A cold scene's -5 °C air is safe; buried in snow (-10 °C) is not.
 */
const HOT = 90;
const COLD = -6;
const CHILL_TICKS = 900;
/** How far (cells) it sees danger coming, and how long it runs from it. */
const FLEE_RANGE = 6;
const FLEE_TICKS = 60;
/** Angel wings last this long after touching Aether (6 s). */
export const WING_TICKS = 360;
/** For its last second on wings it glides down (cells per tick), so it lands. */
const GLIDE_TICKS = 60;
const GLIDE_SINK = 0.25;
/** Flying: top speed (cells per tick), how fast it turns to a new heading, and how long it keeps one. */
const FLY_SPEED = 0.5;
const FLY_STEER = 0.08;
const HEADING_MIN = 30;
const HEADING_SPREAD = 70;
/** A wiener dog turned unicorn sparkles this long. */
export const MAGIC_TICKS = 90;
/** Hens lay every 45 to 90 seconds. */
const LAY_MIN = 2700;
const LAY_SPREAD = 2700;
/** Two adults within BREED_RANGE cells have a baby about once in 2 minutes together. */
const BREED_RANGE = 16;
const BREED_EVERY = 30;
const BREED_CHANCE = BREED_EVERY / 7200;
const BREED_COOLDOWN = 7200;
/** A fish fry is a random kind, not a mix of its parents, this often. */
const FISH_MUTATE = 0.2;
/** An egg lying still this long counts as resting (for the turtle and penguin egg recipes). */
const REST_TICKS = 30;
/** Warm sand, for turtle eggs (°C). */
const WARM_SAND = 30;
/** A duck's dive for seaweed (ticks), and when in it it turns back up. */
const DIVE_TICKS = 100;
const DIVE_UP = 50;
/** A wiener dog digs for this long (ticks), throwing a grain back every DIG_EVERY ticks. */
const DIG_ACT = 72;
const DIG_EVERY = 6;
/** A cat's pounce (ticks): it crouches until POUNCE_LEAP are left, then leaps, and is done when it lands. */
const POUNCE_TICKS = 120;
const POUNCE_LEAP = 90;
/** Its speed across (cells per tick) in a leap, and a kitten's. */
const LEAP_SPEED = 0.9;
const KITTEN_LEAP_SPEED = 0.6;
/**
 * A cat leaping onto a ledge clears it by this much (cells), so its long body gets
 * right over; out of the water, by a cell more per row it is under (the water holds it back).
 */
const LEAP_CLEAR = 1.75;
/** It keeps this far from water (cells): walking, and when it picks a spot to pounce. */
const CAT_SHY = 2;
const CAT_SHY_POUNCE = 20;
/** How far down (rows) it looks for water ahead of it. */
const CAT_LOOK_DOWN = 24;
/** A fish out of the water this long (3 s) draws a cat (the cat egg recipe). */
const STRANDED_TICKS = 180;
/** A squirrel's chance to climb a trunk it gets to (else it walks on past)... */
const CLIMB_CHANCE = 0.5;
/** ...and, having walked on, to change its mind and climb after all, per tick it is still at it. */
const CLIMB_WHIM = 1 / 160;
/** It makes up its mind anew only once it has been away from any trunk for this many ticks. */
const TRUNK_PASS = 40;
/** Its climbing speed (cells per tick), and how long until it lets go: anywhere up the trunk, or over the top. */
const CLIMB_SPEED = 0.3;
const CLIMB_MIN = 30;
const CLIMB_SPREAD = 370;
/** How far to the side (cells) it reaches for a trunk that leans or gets thinner. */
const CLIMB_REACH = 3;
/** A slope steeper than this (cells down per cell across) tips an animal off. */
const TIP_SLOPE = 1.5;
/** How far either side a swimming duck spots seaweed below it (cells). */
const SEAWEED_SIGHT = 6;
/** How far an egg looks for the sea (turtle) or ice (penguin). */
const NEAR = 6;

// ---- what cells mean to an animal ----

/**
 * Can't be walked through: the glass and anything solid (1). Plants are scenery the
 * animals pass in front of (they are drawn over it), so a plant growing round one never
 * traps it: parts that are only ever grown never block (0), and wood, leaves and fruit
 * only when they are not part of a plant (2: blocks unless isGrown says so, for a plant
 * that grew or came with a scene; wood and leaves the player poured, and fruit that has
 * fallen, are solid). Roots and the foot of a trunk do carry an animal where they lie in
 * the ground (IN_GROUND, see inGround), but not where they are laid bare.
 */
const BLOCKS = new Uint8Array(MATERIAL_COUNT);
const BLOCK_SOLID = 1;
const BLOCK_UNLESS_GROWN = 2;
/** Parts of land plants, and what hangs on them: scenery, unless solid() says otherwise. */
const SCENERY = new Uint8Array(MATERIAL_COUNT);
/** Plant parts that are as good as the ground they stand or lie in. */
const IN_GROUND = new Uint8Array(MATERIAL_COUNT);
IN_GROUND[WOOD] = 1;
IN_GROUND[ROOT] = 1;
/** The widest a tree's trunk gets, foot and all (cells). */
const TRUNK_MAX = 12;
/** Seaweed and its spores: in the water they count as that water (see waterAt). */
const SEA_PLANT = new Uint8Array(MATERIAL_COUNT);
SEA_PLANT[SEAWEED] = 1;
SEA_PLANT[SEAWEED_SPORE] = 1;
/** Leaves and needles: something perching animals stand on, also in a tree. */
const PERCH = new Uint8Array(MATERIAL_COUNT);
const LIQUID = new Uint8Array(MATERIAL_COUNT);
/** Kills on touch, and is run from. */
const DEADLY = new Uint8Array(MATERIAL_COUNT);
/** Walking speed on (or wading in) it. */
const SLOW = new Float32Array(MATERIAL_COUNT).fill(1);
/** Little things a chick pecks up. */
const PECKS = new Uint8Array(MATERIAL_COUNT);
/** Soft ground a wiener dog digs in. */
const DIGGABLE = new Uint8Array(MATERIAL_COUNT);
for (let t = 0; t < MATERIAL_COUNT; t++) {
  const f = FAMILY[t];
  if (f === FAMILY_POWDER || f === FAMILY_SOLID || f === FAMILY_STATIC) BLOCKS[t] = 1;
  if (f === FAMILY_LIQUID) LIQUID[t] = 1;
}
BLOCKS[WALL] = BLOCK_SOLID;
for (const t of [
  GRASS,
  DRY_GRASS,
  FLOWER,
  STEM,
  NEEDLES,
  SEAWEED,
  SEAWEED_SPORE,
  CACTUS,
  MUSHROOM,
  MUSHROOM_CAP,
  ROOT,
])
  BLOCKS[t] = 0;
for (const t of [WOOD, LEAVES, BERRIES, ACORN, PINE_CONE]) BLOCKS[t] = BLOCK_UNLESS_GROWN;
for (const t of [GRASS, DRY_GRASS, FLOWER, STEM, NEEDLES, CACTUS, MUSHROOM, MUSHROOM_CAP, ROOT])
  SCENERY[t] = 1;
for (const t of [WOOD, LEAVES, BERRIES, ACORN, PINE_CONE]) SCENERY[t] = 1;
PERCH[LEAVES] = 1;
PERCH[NEEDLES] = 1;
for (const t of [LAVA, FIRE, ACID, MOLTEN_GLASS, SPARK]) DEADLY[t] = 1;
SLOW[MUD] = 0.5;
SLOW[SLIME] = 0.5;
SLOW[HONEY] = 0.3;
for (const t of [GRASS_SEED, FLOWER_SEED, BERRY_SEED, GRASS, DRY_GRASS]) PECKS[t] = 1;
for (const t of [SAND, DIRT, MUD, SNOW, ASH, GRAVEL, CLAY]) DIGGABLE[t] = 1;

// ---- pass state (set at the start of each pass; the pass never allocates) ----

let G: Grid;
let C: Creatures;
let RNG: Rng;
let EV: SimEvents;
let TICK = 0;
let size = 0;
let GX = 0;
let GY = 0;
let PX = 0;
let PY = 0;
let PUSH = 0;
/** Slots in use, kept up to date as eggs and babies appear. */
let count = 0;
/** The body of the creature being updated (cells), and whether it perches. */
let BW = 0;
let BH = 0;
let perch = false;
/** Set by wetRows: the liquid at its feet. */
let wetType = 0;
/** Set by integrate: it ran into something sideways, or above it. */
let hitSide = false;
let hitTop = false;

/** Moves the eggs and animals one tick. */
export function stepCreatures(
  g: Grid,
  rng: Rng,
  events: SimEvents,
  m: Gravity,
  tick: number,
): void {
  const c = g.creatures;
  G = g;
  C = c;
  RNG = rng;
  EV = events;
  TICK = tick;
  size = g.size;
  GX = m.gx;
  GY = m.gy;
  PX = m.px;
  PY = m.py;
  PUSH = Math.sqrt(PX * PX + PY * PY);
  count = creatureCount(c);
  if (count === 0) return;
  for (let k = 0; k < MAX_CREATURES; k++) {
    const sp = c.species[k];
    if (sp === 0) continue;
    setBody(k);
    if (c.stage[k] === EGG) egg(k);
    else if (c.state[k] === S_DYING) dying(k);
    else animal(k, sp);
  }
}

// ---- eggs ----

function egg(k: number): void {
  const c = C;
  c.age[k]++;
  if (!fits(c.x[k], c.y[k])) unstick(k);
  const sub = wetRows(c.x[k], c.y[k]);
  c.wet[k] = sub;
  tumble(k, sub, true);
  const ground = c.ground[k] === 1;
  const sp = c.species[k];

  if (ground && Math.abs(c.vx[k]) < 0.05 && Math.abs(c.vy[k]) < 0.2) {
    if (c.still[k] < 65535) c.still[k]++;
  } else c.still[k] = 0;
  // Resting in warm sand by the sea, or in snow by ice, it is found to be a new kind of egg.
  if (c.still[k] >= REST_TICKS && ((TICK + k) & 7) === 0) {
    const below = cellBelow(k);
    if (below >= 0) {
      const t = G.type[below];
      if (t === SAND && G.temp[below] >= WARM_SAND && near(k, SALT_WATER))
        reportCreated(EV, TURTLE_EGG, centreCell(k));
      if (t === SNOW && near(k, ICE)) reportCreated(EV, PENGUIN_EGG, centreCell(k));
    }
  }

  if (c.age[k] >= HATCH_TICKS) {
    c.stage[k] = BABY;
    c.state[k] = S_IDLE;
    c.timer[k] = 60;
    c.age[k] = 0;
    c.spin[k] = 0;
    c.roll[k] = 0;
    c.facing[k] = RNG.chance(0.5) ? 1 : -1;
    c.cooldown[k] = sp === CHICK ? LAY_MIN : BREED_COOLDOWN;
    // Roe hatches into any kind of fish: a random form and colour.
    if (sp === FISH) c.variant[k] = RNG.int(FISH_VARIANTS);
  }
}

// ---- animals ----

function animal(k: number, sp: number): void {
  const c = C;
  if (c.age[k] < 0xffffffff) c.age[k]++;
  growUp(k, sp);
  if (!fits(c.x[k], c.y[k])) unstick(k);
  else if ((TICK + k) % DIG_TICKS === 0 && shutIn(k)) digUp(k);

  const sub = wetRows(c.x[k], c.y[k]);
  c.wet[k] = sub;
  c.ground[k] = standing(c.x[k], c.y[k]) ? 1 : 0;

  if (dies(k, sp)) {
    startDying(k);
    return;
  }
  if (c.magic[k] > 0) c.magic[k]--;
  if (touching(k, AETHER, 1) >= 0) {
    if (sp === DOG) {
      becomeUnicorn(k);
      return;
    }
    if (WINGED[sp]) {
      if (c.wings[k] === 0) takeWing(k);
      c.wings[k] = WING_TICKS;
    }
  }
  if (k === c.hold.slot) {
    held(k);
    return;
  }
  if (c.wings[k] > 0) {
    fly(k, sub);
    return;
  }
  // A chick that wades into water is the first sign of ducks.
  if (sp === CHICK && sub > 0 && (wetType === WATER || wetType === SALT_WATER))
    reportCreated(EV, DUCK_EGG, centreCell(k));

  if (PUSH > TUMBLE_PUSH && c.state[k] !== S_TUMBLE) {
    c.state[k] = S_TUMBLE;
    c.still[k] = 0;
  }

  const state = c.state[k];
  if (state === S_TUMBLE) {
    tumble(k, sub, false);
    const settled =
      (c.ground[k] === 1 || sub > 0) &&
      Math.abs(c.vx[k]) < 0.08 &&
      Math.abs(c.vy[k]) < 0.25 &&
      PUSH < TUMBLE_PUSH;
    c.still[k] = settled ? c.still[k] + 1 : 0;
    if (c.still[k] >= SETTLE_TICKS) {
      c.state[k] = S_DIZZY;
      c.timer[k] = DIZZY_TICKS;
      c.spin[k] = 0;
      c.roll[k] = 0;
      c.vx[k] = 0;
    }
    return;
  }

  breed(k, sp);
  if (AQUATIC[sp]) {
    fish(k, sub);
    return;
  }

  // Danger nearby: run the other way (and wake up).
  if (((TICK + k) & 7) === 0 && state !== S_FLEE && state !== S_DIZZY) {
    const side = dangerSide(k);
    if (side !== 0) {
      c.facing[k] = side > 0 ? -1 : 1;
      c.state[k] = S_FLEE;
      c.timer[k] = FLEE_TICKS;
    }
  }

  if (c.timer[k] > 0) c.timer[k]--;
  const swimming = sub > 0 && c.ground[k] === 0;
  if (swimming && c.state[k] !== S_FLEE && c.state[k] !== S_ACT && c.state[k] !== S_DIZZY) {
    if (c.state[k] !== S_SWIM) {
      c.state[k] = S_SWIM;
      c.timer[k] = 60 + RNG.int(120);
    }
  } else if (!swimming && c.state[k] === S_SWIM) {
    c.state[k] = S_IDLE;
    c.timer[k] = 20;
  }

  const speed = SPEED[sp] * (c.stage[k] === BABY ? 0.75 : 1) * slowness(k, sub);
  let walking = true;
  switch (c.state[k]) {
    case S_IDLE:
      c.vx[k] = 0;
      if (c.timer[k] === 0) next(k, sp, swimming);
      break;
    case S_WALK:
    case S_FLEE: {
      if (sp === CAT && sub === 0 && c.state[k] === S_WALK && liquidAhead(k, CAT_SHY)) {
        // Water: it turns back, or stays put with water both ways.
        c.facing[k] = -c.facing[k] as -1 | 1;
        if (liquidAhead(k, CAT_SHY)) {
          c.vx[k] = 0;
          rest(k);
          break;
        }
      }
      const flee = c.state[k] === S_FLEE;
      c.vx[k] = c.facing[k] * speed * (flee ? 1.8 : 1);
      if (sp === SQUIRREL) forage(k);
      if (c.timer[k] === 0) rest(k);
      break;
    }
    case S_SWIM:
      c.vx[k] = c.facing[k] * speed * (SWIMS[sp] ? 0.8 : 0.5);
      if (c.timer[k] === 0) {
        const weed = sp === DUCK ? seaweedBelow(k) : -1;
        if (weed >= 0) {
          c.aim[k] = weed;
          startAct(k, DIVE_TICKS);
        } else {
          if (RNG.chance(0.3)) c.facing[k] = -c.facing[k] as -1 | 1;
          c.timer[k] = 60 + RNG.int(120);
        }
      }
      break;
    case S_SLEEP:
    case S_DIZZY:
      c.vx[k] = 0;
      if (c.timer[k] === 0) rest(k);
      break;
    case S_CLIMB:
      walking = false;
      climb(k);
      break;
    case S_ACT:
      walking = act(k, sp, sub);
      break;
  }
  if (c.state[k] === S_DYING) return;

  // Steady on its feet: gravity only (a shake strong enough to matter tumbles it).
  let ay = GY;
  if (c.state[k] === S_CLIMB) ay = 0;
  if (sub > 0 && !(sp === DUCK && c.state[k] === S_ACT)) {
    ay = sub > FLOAT_DEPTH[sp] ? -GY * 1.2 : GY * 0.5;
    c.vy[k] *= LIQUID_DRAG;
  }
  c.vy[k] += ay;
  if (c.ground[k] === 0 && c.state[k] !== S_CLIMB) c.vx[k] += GX;
  integrate(k, walking, false);
  // (A cat in mid-leap is not tipped off the ledge it is leaping onto.)
  const leaping = sp === CAT && c.state[k] === S_ACT && c.timer[k] <= POUNCE_LEAP;
  if (c.state[k] !== S_CLIMB && !leaping) tipOff(k);
  c.ground[k] = standing(c.x[k], c.y[k]) ? 1 : 0;
  // Climbing into a branch overhead: it gives up and lets go.
  if (c.state[k] === S_CLIMB && hitTop) c.timer[k] = 1;

  if (sp === SQUIRREL && startsClimb(k)) {
    c.state[k] = S_CLIMB;
    c.timer[k] = CLIMB_MIN + RNG.int(CLIMB_SPREAD);
    return;
  }
  if (hitSide && walking) {
    // A wall too high to step up: hop over it if it can (out of a pit, or out of
    // the water onto a high bank), else turn round.
    const h = c.ground[k] === 1 || sub > 0 ? hopHeight(k, sp, sub) : 0;
    if (h > 0) {
      c.vy[k] = -Math.sqrt(2 * GY * (h + (sp === CAT ? LEAP_CLEAR + sub : 0.75)));
      c.ground[k] = 0;
      if (sp === CAT) startAct(k, POUNCE_LEAP);
    } else c.facing[k] = -c.facing[k] as -1 | 1;
  }
}

/** Idle: decides what to do next. */
function next(k: number, sp: number, swimming: boolean): void {
  const c = C;
  const r = RNG.float();
  if (r < 0.15) c.facing[k] = -c.facing[k] as -1 | 1;
  if (sp === CAT) {
    nextCat(k, r);
    return;
  }
  if (sp === FROG && !swimming && c.ground[k] === 1) {
    if (r < 0.65) {
      // Hop in an arc.
      c.vy[k] = c.stage[k] === BABY ? -1.1 : -1.5;
      c.vx[k] = c.facing[k] * (c.stage[k] === BABY ? 0.5 : 0.8);
      startAct(k, 90);
      c.ground[k] = 0;
      return;
    }
  } else if (r < 0.55) {
    c.state[k] = S_WALK;
    c.timer[k] = 60 + RNG.int(180);
    return;
  }
  if (r < 0.8) {
    if (sp === PENGUIN && c.ground[k] === 1) {
      const below = cellBelow(k);
      const t = below >= 0 ? G.type[below] : 0;
      if (t === ICE || t === SNOW) {
        // Belly slide.
        c.vx[k] = c.facing[k] * 1.1;
        startAct(k, 240);
        return;
      }
    }
    if (sp === DOG) {
      if (c.ground[k] === 1 && !swimming && digSpot(k) >= 0) startAct(k, DIG_ACT);
      else {
        // Nothing soft to dig here: it trots off to look elsewhere.
        c.state[k] = S_WALK;
        c.timer[k] = 60 + RNG.int(120);
      }
      return;
    } else if (sp !== FROG) {
      startAct(k, sp === CHICK ? 24 : 40);
      return;
    }
  }
  if (r < 0.86 && c.ground[k] === 1 && !swimming) {
    c.state[k] = S_SLEEP;
    c.timer[k] = 300 + RNG.int(300);
    return;
  }
  c.state[k] = S_IDLE;
  c.timer[k] = 30 + RNG.int(90);
}

/** Idle, for a cat: a walk, a pounce, or (more often than any other animal) a nap. */
function nextCat(k: number, r: number): void {
  const c = C;
  if (c.ground[k] === 1 && r < 0.9) {
    if (r >= 0.65) {
      c.state[k] = S_SLEEP;
      c.timer[k] = 400 + RNG.int(500);
    } else if (r >= 0.4 && !liquidAhead(k, CAT_SHY_POUNCE)) {
      startAct(k, POUNCE_TICKS);
    } else {
      c.state[k] = S_WALK;
      c.timer[k] = 60 + RNG.int(180);
    }
    return;
  }
  c.timer[k] = 30 + RNG.int(90);
}

function rest(k: number): void {
  C.state[k] = S_IDLE;
  C.timer[k] = 30 + RNG.int(90);
}

function startAct(k: number, ticks: number): void {
  C.state[k] = S_ACT;
  C.timer[k] = ticks;
}

/** The species' own move, one tick of it. Returns whether it walks (steps up ledges) meanwhile. */
function act(k: number, sp: number, sub: number): boolean {
  const c = C;
  const t = c.timer[k];
  switch (sp) {
    case CHICK:
      c.vx[k] = 0;
      if (t === 12) peck(k);
      break;
    case DUCK:
      if (sub > 0 || c.vy[k] > 0) {
        // Diving for seaweed: down towards it, a bite, then back up (it floats).
        const down = t > DIVE_UP;
        if (down) {
          const steer = (c.aim[k] - c.x[k]) * 0.1;
          c.vx[k] = steer > 0.3 ? 0.3 : steer < -0.3 ? -0.3 : steer;
          c.vy[k] = 0.3;
        } else {
          c.vx[k] *= 0.9;
          c.vy[k] = sub > FLOAT_DEPTH[DUCK] ? -0.35 : 0;
        }
        const j = touching(k, SEAWEED, 1);
        if (j >= 0) {
          placeCell(G, j, SALT_WATER, RNG.next());
          if (down) c.timer[k] = DIVE_UP;
        }
      } else c.vx[k] = 0;
      break;
    case FROG:
      // In the air until it lands.
      if (c.ground[k] === 1 && t < 85) {
        c.vx[k] = 0;
        rest(k);
      }
      return false;
    case TURTLE: {
      c.vx[k] = 0;
      if (t === 20) {
        const j = touching(k, BERRIES, 2);
        if (j >= 0 && G.aux[j] === 0) emptyCell(G, j);
      }
      break;
    }
    case PENGUIN: {
      if (c.vx[k] === 0) break; // preening
      const below = cellBelow(k);
      c.vx[k] *= below >= 0 && G.type[below] === ICE ? 0.993 : 0.97;
      if (Math.abs(c.vx[k]) < 0.12 || hitSide) {
        c.vx[k] = 0;
        rest(k);
      }
      return true;
    }
    case SQUIRREL:
      c.vx[k] = 0;
      if (t === 20) forage(k);
      break;
    case DOG:
      c.vx[k] = 0;
      if (t % DIG_EVERY === 0 && !dig(k)) c.timer[k] = 0; // nothing soft left: stop
      break;
    case CAT:
      if (t >= POUNCE_LEAP) {
        c.vx[k] = 0;
        if (t > POUNCE_LEAP) return false; // crouching
        c.vy[k] = c.stage[k] === BABY ? -1.1 : -1.3;
        c.ground[k] = 0;
      }
      if (t === 0 || (c.vy[k] >= 0 && (sub > 0 || landed(k)))) {
        c.vx[k] = 0;
        rest(k);
      } else c.vx[k] = c.facing[k] * (c.stage[k] === BABY ? KITTEN_LEAP_SPEED : LEAP_SPEED);
      return false;
    case UNICORN:
      // Rearing up on its hind legs, in a shower of sparkles (see sprites.ts).
      c.vx[k] = 0;
      break;
  }
  if (t === 0) rest(k);
  return true;
}

/**
 * A leaping cat is down again: standing, with the ground under its middle. Holding on
 * by its front paws only, it scrambles on forwards until it is, or something stops it.
 */
function landed(k: number): boolean {
  if (C.ground[k] === 0) return false;
  const below = cellBelow(k);
  return below < 0 || holds(below) || C.vx[k] === 0;
}

/** A chick pecks up a seed or a blade of grass at its feet. */
function peck(k: number): void {
  const c = C;
  const x0 = Math.round(c.x[k]) - (BW >> 1) - 1;
  const yb = Math.round(c.y[k]);
  const type = G.type;
  for (let y = yb; y <= yb + 1; y++) {
    if (y < 0 || y >= size) continue;
    for (let x = x0; x <= x0 + BW + 1; x++) {
      if (x < 0 || x >= size) continue;
      const i = y * size + x;
      if (PECKS[type[i]] === 1 && (type[i] === GRASS || G.aux[i] === 0)) {
        emptyCell(G, i);
        return;
      }
    }
  }
}

/** A squirrel picks up an acorn, or buries the one it holds in soft ground. */
function forage(k: number): void {
  const c = C;
  if (c.carry[k] === 0) {
    const j = touching(k, ACORN, 2);
    if (j >= 0) {
      emptyCell(G, j);
      c.carry[k] = 1;
    }
    return;
  }
  if (c.ground[k] === 0 || !RNG.chance(1 / 120)) return;
  const below = cellBelow(k);
  if (below < 0) return;
  const t = G.type[below];
  if (t === DIRT || t === MUD) {
    placeCell(G, below, ACORN, RNG.next());
    c.carry[k] = 0;
  }
}

/**
 * The soft cell a wiener dog would dig next: the top of the ground under its front
 * paws (the front half of its body), at most 2 rows below its feet; or -1.
 */
function digSpot(k: number): number {
  const c = C;
  const x = Math.round(c.x[k]);
  const yb = Math.round(c.y[k]);
  const f = c.facing[k];
  const type = G.type;
  for (let d = 1; d <= BW >> 1; d++) {
    const xx = x + f * d;
    if (xx < 0 || xx >= size) continue;
    for (let y = yb + 1; y <= yb + 2 && y < size; y++) {
      const i = y * size + xx;
      const t = type[i];
      if (t === EMPTY) continue;
      if (DIGGABLE[t] === 1 && G.aux[i] === 0) return i;
      break;
    }
  }
  return -1;
}

/**
 * A wiener dog digs: one grain from under its front paws is flung back over its
 * tail (it keeps its material, heat and colour). Returns false if there was nothing
 * to dig or nowhere to throw it.
 */
function dig(k: number): boolean {
  const from = digSpot(k);
  if (from < 0) return false;
  const c = C;
  const f = c.facing[k];
  const tx = Math.round(c.x[k]) - f * ((BW >> 1) + 1);
  const yb = Math.round(c.y[k]);
  for (let y = yb - 1; y >= yb - BH; y--) {
    if (tx < 0 || tx >= size || y < 0) return false;
    const to = y * size + tx;
    if (G.mask[to] === 0) return false;
    if (G.type[to] !== EMPTY) continue;
    swapCells(G, from, to);
    G.vx[to] = -f * (0.8 + RNG.float() * 0.8);
    G.vy[to] = -(1 + RNG.float() * 0.6);
    return true;
  }
  return false;
}

/**
 * Does a squirrel on its feet start to climb now? On reaching a trunk it makes up its mind
 * once: up, or on past it. Its `aim` then keeps it from asking itself again at every step
 * (it runs out TRUNK_PASS ticks after it has left the trunk), but while it is still in
 * front of the trunk, walking or sitting, it may take it into its head to climb after all.
 */
function startsClimb(k: number): boolean {
  const c = C;
  if (!woodAhead(k) && !woodInside(k)) {
    if (c.aim[k] > 0) c.aim[k]--;
    return false;
  }
  const s = c.state[k];
  if (c.ground[k] === 0 || (s !== S_WALK && s !== S_FLEE && s !== S_IDLE)) return false;
  const decided = c.aim[k] > 0;
  c.aim[k] = TRUNK_PASS;
  return RNG.chance(decided ? CLIMB_WHIM : CLIMB_CHANCE);
}

/**
 * A squirrel climbing a trunk, beside it or in front of it: up while there is wood to hold
 * on to, then over the top; or, when it has had enough, it lets go and drops.
 */
function climb(k: number): void {
  const c = C;
  if (c.carry[k] === 0) forage(k);
  const side = woodAhead(k) || woodInside(k) ? 0 : woodNear(k);
  if (c.timer[k] === 0 || side === NO_WOOD) {
    if (c.timer[k] === 0) {
      // Lets go, to go on to either side.
      if (RNG.chance(0.5)) c.facing[k] = -c.facing[k] as -1 | 1;
      c.vy[k] = 0;
    } else {
      // Over the top.
      c.vx[k] = c.facing[k] * 0.5;
      c.vy[k] = -0.6;
    }
    c.state[k] = S_WALK;
    c.timer[k] = 60;
    c.aim[k] = TRUNK_PASS;
    return;
  }
  c.vx[k] = side * CLIMB_SPEED;
  c.vy[k] = -CLIMB_SPEED;
}

/** A fish: swims about inside liquid, in loose schools, and flops back towards it on land. */
function fish(k: number, sub: number): void {
  const c = C;
  if (c.timer[k] > 0) c.timer[k]--;
  const speed = SPEED[c.species[k]] * (c.stage[k] === BABY ? 0.75 : 1);
  if (sub > 0) {
    c.still[k] = 0;
    c.state[k] = S_SWIM;
    if (c.timer[k] === 0) {
      c.timer[k] = 40 + RNG.int(120);
      if (RNG.chance(0.3)) c.facing[k] = -c.facing[k] as -1 | 1;
      c.aim[k] = (RNG.float() - 0.5) * speed;
    }
    // Swim with the others nearby.
    let sum = 0;
    let n = 0;
    for (let o = 0; o < MAX_CREATURES; o++) {
      if (o === k || c.species[o] !== c.species[k] || c.stage[o] === EGG) continue;
      const dx = c.x[o] - c.x[k];
      const dy = c.y[o] - c.y[k];
      if (dx * dx + dy * dy < 144) {
        sum += c.facing[o];
        n++;
      }
    }
    if (n > 0 && RNG.chance(0.02)) c.facing[k] = sum >= 0 ? 1 : -1;
    // Stay in the water: turn back before leaving it.
    const cy = Math.round(c.y[k] - (BH - 1) / 2);
    const ahead = Math.round(c.x[k]) + c.facing[k] * ((BW >> 1) + 2);
    if (!liquidAt(ahead, cy)) c.facing[k] = -c.facing[k] as -1 | 1;
    if (c.aim[k] < 0 && !liquidAt(Math.round(c.x[k]), Math.round(c.y[k]) - BH - 1)) c.aim[k] = 0.05;
    if (c.aim[k] > 0 && !liquidAt(Math.round(c.x[k]), Math.round(c.y[k]) + 2)) c.aim[k] = -0.05;
    c.vx[k] += (c.facing[k] * speed - c.vx[k]) * 0.1;
    c.vy[k] += (c.aim[k] - c.vy[k]) * 0.1;
    integrate(k, false, false);
    if (hitSide) c.facing[k] = -c.facing[k] as -1 | 1;
    return;
  }
  // On land: flop towards water. Out of it for a few seconds, it draws a cat.
  c.state[k] = S_ACT;
  if (c.still[k] < STRANDED_TICKS) c.still[k]++;
  else reportCreated(EV, CAT_EGG, centreCell(k));
  if (c.ground[k] === 1) {
    c.vx[k] = 0;
    if (c.timer[k] === 0) {
      const side = waterSide(k);
      c.facing[k] = side !== 0 ? (side as -1 | 1) : RNG.chance(0.5) ? 1 : -1;
      c.vy[k] = -1.0;
      c.vx[k] = c.facing[k] * 0.6;
      c.timer[k] = 30 + RNG.int(30);
    }
  }
  c.vy[k] += GY;
  c.vx[k] += c.ground[k] === 0 ? GX : 0;
  integrate(k, false, false);
}

// ---- Aether ----

/** Sprouts angel wings and takes off. */
function takeWing(k: number): void {
  const c = C;
  c.state[k] = S_FLY;
  c.spin[k] = 0;
  c.roll[k] = 0;
  c.still[k] = 0;
  newHeading(k);
  // Off the ground at once.
  if (c.flyY[k] > -0.2) c.flyY[k] = -0.3;
}

/** Picks a new direction to fly in, any way at all, and how long to keep it. */
function newHeading(k: number): void {
  const c = C;
  const a = RNG.float() * Math.PI * 2;
  const v = FLY_SPEED * (0.5 + RNG.float() * 0.5);
  c.flyX[k] = Math.cos(a) * v;
  c.flyY[k] = Math.sin(a) * v;
  c.timer[k] = HEADING_MIN + RNG.int(HEADING_SPREAD);
}

/**
 * One tick on angel wings: no gravity, it steers towards its heading, picks a new
 * one every second or so, and turns away from whatever it flies into. A shake
 * still pushes it about. When the wings are gone it lands and carries on.
 */
function fly(k: number, sub: number): void {
  const c = C;
  c.state[k] = S_FLY;
  c.wings[k]--;
  const left = c.wings[k];
  if (left === 0) {
    rest(k);
    return;
  }
  if (c.timer[k] > 0) c.timer[k]--;
  if (c.timer[k] === 0) newHeading(k);
  if (c.ground[k] === 1 && c.flyY[k] > 0 && left > GLIDE_TICKS) c.flyY[k] = -c.flyY[k];
  if (sub > 0 && c.flyY[k] > -0.2) c.flyY[k] = -0.3; // up out of the liquid
  const ty = left < GLIDE_TICKS ? GLIDE_SINK : c.flyY[k];
  const vx0 = c.vx[k] + (c.flyX[k] - c.vx[k]) * FLY_STEER + PX;
  const vy0 = c.vy[k] + (ty - c.vy[k]) * FLY_STEER + PY;
  c.vx[k] = vx0;
  c.vy[k] = vy0;
  integrate(k, false, false);
  // Turn away from what it ran into.
  if (hitSide) c.flyX[k] = vx0 > 0 ? -Math.abs(c.flyX[k]) : Math.abs(c.flyX[k]);
  if (vy0 !== 0 && c.vy[k] === 0) c.flyY[k] = vy0 > 0 ? -Math.abs(c.flyY[k]) : Math.abs(c.flyY[k]);
  if (c.vx[k] > 0.03) c.facing[k] = 1;
  else if (c.vx[k] < -0.03) c.facing[k] = -1;
  c.ground[k] = standing(c.x[k], c.y[k]) ? 1 : 0;
}

/** A wiener dog touching Aether turns into a unicorn (a puppy into a foal), for good. */
function becomeUnicorn(k: number): void {
  const c = C;
  c.species[k] = UNICORN;
  setBody(k);
  // It is taller than the dog: lifted clear if there is room (else it climbs out next tick).
  for (let up = 0; up <= 3; up++) {
    if (fits(c.x[k], c.y[k] - up)) {
      c.y[k] -= up;
      break;
    }
  }
  c.magic[k] = MAGIC_TICKS;
  c.wings[k] = 0;
  c.carry[k] = 0;
  c.vx[k] = 0;
  c.spin[k] = 0;
  c.roll[k] = 0;
  startAct(k, 60);
}

/**
 * In the player's hand: no weight and no will of its own. It goes after the pointer a
 * cell at a time, each step to the free place next to it that is nearest the pointer,
 * so it slides along the glass and slopes, stops at walls, and never passes through
 * anything (nor, on a fast drag, over something deadly unharmed).
 */
function held(k: number): void {
  const c = C;
  const fromX = Math.round(c.x[k]);
  const fromY = Math.round(c.y[k]);
  const tx = Math.round(c.hold.x);
  const ty = Math.round(c.hold.y);
  let x = fromX;
  let y = fromY;
  for (let s = 0; s < HOLD_STEPS && (x !== tx || y !== ty); s++) {
    let best = (tx - x) * (tx - x) + (ty - y) * (ty - y);
    let bx = x;
    let by = y;
    for (let ny = y - 1; ny <= y + 1; ny++) {
      for (let nx = x - 1; nx <= x + 1; nx++) {
        const d = (tx - nx) * (tx - nx) + (ty - ny) * (ty - ny);
        if (d < best && fits(nx, ny)) {
          best = d;
          bx = nx;
          by = ny;
        }
      }
    }
    if (bx === x && by === y) break; // as near as it gets
    x = bx;
    y = by;
    c.x[k] = x;
    c.y[k] = y;
    if (touchingAny(k, DEADLY, 1) >= 0) {
      startDying(k);
      return;
    }
  }
  c.state[k] = S_HELD;
  c.ground[k] = 0;
  c.vx[k] += (x - fromX - c.vx[k]) * HOLD_EASE;
  c.vy[k] += (y - fromY - c.vy[k]) * HOLD_EASE;
}

/** Knocked about by a shake (and how eggs always move): pushed, bounced, spun. */
function tumble(k: number, sub: number, isEgg: boolean): void {
  const c = C;
  const ax = GX + PX;
  let ay = GY + PY;
  if (sub > 0) {
    if (isEgg) ay = GY * 0.3 + PY;
    else if (AQUATIC[c.species[k]]) ay = PY;
    else ay = (sub > FLOAT_DEPTH[c.species[k]] ? -GY * 1.2 : GY * 0.5) + PY;
    c.vx[k] *= LIQUID_DRAG;
    c.vy[k] *= LIQUID_DRAG;
  }
  c.vx[k] += ax;
  c.vy[k] += ay;
  integrate(k, false, true);
  tipOff(k);
  const ground = standing(c.x[k], c.y[k]);
  c.ground[k] = ground ? 1 : 0;
  if (ground) c.vx[k] *= GROUND_FRICTION;
  // Turn in quarter turns as it rolls and flies.
  const spinning = Math.abs(c.vx[k]) + (ground ? 0 : Math.abs(c.vy[k]) * 0.5);
  c.roll[k] += spinning * (isEgg ? 0.5 : 0.3);
  if (c.roll[k] >= 1) {
    c.roll[k] -= 1;
    c.spin[k] = (c.spin[k] + (c.vx[k] >= 0 ? 1 : 3)) & 3;
  }
  if (isEgg && ground && spinning < 0.05 && c.spin[k] !== 0 && (TICK & 7) === 0) {
    // An egg settles on its side or end, upright.
    c.spin[k] = (c.spin[k] + 1) & 3;
  }
}

function dying(k: number): void {
  const c = C;
  c.timer[k]++;
  if (c.timer[k] >= DYING_TICKS) {
    removeCreature(c, k);
    count--;
    return;
  }
  if (c.timer[k] < TOPPLE_TICKS) {
    c.vx[k] = 0;
    c.vy[k] += GY;
    if (c.wet[k] > 0) c.vy[k] *= LIQUID_DRAG;
    integrate(k, false, false);
  }
}

function startDying(k: number): void {
  const c = C;
  if (c.hold.slot === k) c.hold.slot = -1; // it slips out of the player's hand
  c.state[k] = S_DYING;
  c.timer[k] = 0;
  c.vx[k] = 0;
  c.spin[k] = 0;
  c.carry[k] = 0;
}

/** True if what it touches (or great heat, or a long deep cold) kills it. */
function dies(k: number, sp: number): boolean {
  const c = C;
  if (touchingAny(k, DEADLY, 1) >= 0) return true;
  const i = centreCell(k);
  const temp = G.temp[i];
  if (temp >= HOT) return true;
  if (COLD_PROOF[sp]) return false;
  if (temp <= COLD) {
    c.chill[k]++;
    return c.chill[k] >= CHILL_TICKS;
  }
  c.chill[k] = c.chill[k] > 2 ? c.chill[k] - 2 : 0;
  return false;
}

/** Babies grow up, if there is room for the grown body. */
function growUp(k: number, sp: number): void {
  const c = C;
  if (c.stage[k] !== BABY || c.age[k] < GROW_TICKS) return;
  c.stage[k] = ADULT;
  setBody(k);
  if (fits(c.x[k], c.y[k]) || fits(c.x[k], c.y[k] - 1)) {
    if (!fits(c.x[k], c.y[k])) c.y[k] -= 1;
    c.age[k] = 0;
    c.cooldown[k] = sp === CHICK ? LAY_MIN + RNG.int(LAY_SPREAD) : BREED_COOLDOWN;
    return;
  }
  c.stage[k] = BABY;
  setBody(k);
}

/** Hens lay eggs; pairs of other adults now and then have a baby. */
function breed(k: number, sp: number): void {
  const c = C;
  if (c.stage[k] !== ADULT) return;
  if (c.cooldown[k] > 0) {
    c.cooldown[k]--;
    return;
  }
  if (count >= MAX_ANIMALS || (c.ground[k] === 0 && c.wet[k] === 0) || c.state[k] === S_DIZZY)
    return;
  if (sp === CHICK) {
    if (c.wet[k] > 0) return;
    const e = spawnCreature(c, CHICK, EGG, c.x[k] - c.facing[k] * 2, c.y[k], c.facing[k] > 0);
    c.cooldown[k] = LAY_MIN + RNG.int(LAY_SPREAD);
    if (e >= 0) {
      count++;
      reportCreated(EV, CHICKEN_EGG, centreCell(k));
    }
    return;
  }
  if ((TICK + k) % BREED_EVERY !== 0) return;
  for (let o = 0; o < MAX_CREATURES; o++) {
    if (o === k || c.species[o] !== sp || c.stage[o] !== ADULT || c.state[o] === S_DYING) continue;
    const dx = c.x[o] - c.x[k];
    const dy = c.y[o] - c.y[k];
    if (dx * dx + dy * dy > BREED_RANGE * BREED_RANGE) continue;
    if (!RNG.chance(BREED_CHANCE)) return;
    const b = spawnCreature(c, sp, BABY, c.x[k], c.y[k], RNG.chance(0.5));
    if (b >= 0) {
      count++;
      c.timer[b] = 60;
      if (sp === FISH) c.variant[b] = fryVariant(c.variant[k], c.variant[o]);
    }
    c.cooldown[k] = BREED_COOLDOWN;
    c.cooldown[o] = BREED_COOLDOWN;
    return;
  }
}

/**
 * A fry born to a pair of fish: the form of one parent and the colours of the
 * other, or now and then (FISH_MUTATE) a kind of its own.
 */
function fryVariant(a: number, b: number): number {
  if (RNG.chance(FISH_MUTATE)) return RNG.int(FISH_VARIANTS);
  const swap = RNG.chance(0.5);
  return fishForm(swap ? b : a) * FISH_COLOURS + fishColour(swap ? a : b);
}

// ---- moving through the grid ----

function setBody(k: number): void {
  const sp = C.species[k];
  const st = C.stage[k];
  BW = bodyW(sp, st);
  BH = bodyH(sp, st);
  perch = st !== EGG && PERCHES[sp] === 1;
}

/** True if the current body fits with its feet at (x, y): nothing it can't pass through. */
function fits(x: number, y: number): boolean {
  const x0 = Math.round(x) - (BW >> 1);
  const yb = Math.round(y);
  const y0 = yb - BH + 1;
  if (x0 < 0 || y0 < 0 || x0 + BW > size || yb >= size) return false;
  for (let yy = y0; yy <= yb; yy++) {
    for (let i = yy * size + x0, end = i + BW; i < end; i++) if (blocks(i)) return false;
  }
  return true;
}

/** True if cell i can't be walked through (see BLOCKS). */
function blocks(i: number): boolean {
  return solid(i) || (IN_GROUND[G.type[i]] === 1 && inGround(i));
}

/** True if what is in cell i is solid to an animal by itself. */
function solid(i: number): boolean {
  const b = BLOCKS[G.type[i]];
  return b === BLOCK_SOLID || (b === BLOCK_UNLESS_GROWN && !isGrown(G, i));
}

/** True if cell i is part of a land plant the animals pass in front of. */
function scenery(i: number): boolean {
  return SCENERY[G.type[i]] === 1 && !solid(i);
}

/**
 * True if trunk or root cell i is in the ground: solid ground on both sides of the trunk
 * (or the roots), level with it, or on one side with the other sloping down no steeper than
 * a cell per cell. It carries an animal as that ground does, so that a trunk going down into
 * soil (or with sand or snow heaped up round it) is no pit to fall into.
 */
function inGround(i: number): boolean {
  return groundBeside(i, -1) + groundBeside(i, 1) > 2;
}

/** The ground beside the trunk or roots that cell i is in, going by `step`: 2 level with it, 1 down a slope, 0 none. */
function groundBeside(i: number, step: number): number {
  let j = i + step;
  let d = 1;
  while (IN_GROUND[G.type[j]] === 1 && !solid(j)) {
    if (d === TRUNK_MAX) return G.type[j] === ROOT ? 2 : 0; // (so many roots are ground)
    j += step;
    d++;
  }
  if (solid(j)) return 2;
  j += d * size;
  return solid(j) || G.type[j] === ROOT ? 1 : 0;
}

/** True if there is something to stand on right under the feet. */
function standing(x: number, y: number): boolean {
  const x0 = Math.round(x) - (BW >> 1);
  const yy = Math.round(y) + 1;
  if (yy >= size) return true;
  for (let xx = x0; xx < x0 + BW; xx++) {
    if (xx < 0 || xx >= size) return true;
    if (holds(yy * size + xx)) return true;
  }
  return false;
}

/**
 * Held up only at one side, over a drop steeper than a sand pile: it tips off that
 * edge (half a cell a tick) and falls, so nothing rests on the steep curve of the
 * glass or teeters over a ledge. On a slope it can walk (the ground under its
 * middle no further down than TIP_SLOPE cells per cell from where it is held) it
 * stays put, and held at both sides it is bridging a gap.
 */
function tipOff(k: number): void {
  const c = C;
  const x = Math.round(c.x[k]);
  const yy = Math.round(c.y[k]) + 1;
  if (yy >= size || x < 0 || x >= size) return;
  if (holds(yy * size + x)) return;
  const x0 = x - (BW >> 1);
  // The held column nearest the middle, on each side.
  let left = 0;
  let right = 0;
  for (let xx = x0; xx < x0 + BW; xx++) {
    if (xx < 0 || xx >= size || xx === x || !holds(yy * size + xx)) continue;
    if (xx < x) left = x - xx;
    else if (right === 0) right = xx - x;
  }
  if ((left === 0) === (right === 0)) return; // held at both sides, or not at all
  const reach = Math.ceil((left || right) * TIP_SLOPE);
  for (let d = 1; d <= reach && yy + d < size; d++) {
    if (holds((yy + d) * size + x)) return; // a slope it can stand on
  }
  const nx = c.x[k] + (left > 0 ? 0.5 : -0.5);
  if (fits(nx, c.y[k])) c.x[k] = nx;
}

/** True if cell i holds up the current body (anything solid, and a tree's leaves for a percher). */
function holds(i: number): boolean {
  return blocks(i) || (perch && PERCH[G.type[i]] === 1);
}

/**
 * How high (cells) it must hop to get over what stopped it, 3 to its hop height (more
 * when it is swimming and its feet are under water), or 0 if it can't: too high,
 * no room overhead, or the glass (which it never climbs more than a cell at a time).
 */
function hopHeight(k: number, sp: number, sub: number): number {
  const c = C;
  const x = c.x[k];
  const y = c.y[k];
  const nx = x + c.facing[k];
  if (glassAt(nx, y)) return 0;
  const most = HOP[sp] + (sub > 0 ? sub : 0);
  for (let h = 1; h <= most; h++) {
    if (!fits(x, y - h)) return 0; // something overhead
    if (h >= 3 && fits(nx, y - h)) return h;
  }
  return 0;
}

/** A perching animal coming down onto leaves stops on them. */
function landsOnLeaves(x: number, yFrom: number, yTo: number): boolean {
  if (!perch || Math.round(yTo) <= Math.round(yFrom)) return false;
  const x0 = Math.round(x) - (BW >> 1);
  const yy = Math.round(yTo);
  if (yy >= size) return false;
  const type = G.type;
  for (let xx = Math.max(0, x0); xx < Math.min(size, x0 + BW); xx++) {
    if (PERCH[type[yy * size + xx]] === 1) return true;
  }
  return false;
}

/**
 * Moves k by its velocity, a cell at a time so it never passes through anything.
 * Walking, it steps up ledges of 1 or 2 cells. Bouncy (eggs, tumbling animals), it
 * bounces off what it hits; otherwise it stops. Sets hitSide.
 */
function integrate(k: number, walking: boolean, bouncy: boolean): void {
  const c = C;
  let vx = c.vx[k];
  let vy = c.vy[k];
  if (vx > MAX_V) vx = MAX_V;
  else if (vx < -MAX_V) vx = -MAX_V;
  if (vy > MAX_V) vy = MAX_V;
  else if (vy < -MAX_V) vy = -MAX_V;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy))));
  let sx = vx / steps;
  let sy = vy / steps;
  let x = c.x[k];
  let y = c.y[k];
  let hitX = false;
  let hitY = false;
  for (let s = 0; s < steps; s++) {
    if (sx !== 0) {
      const nx = x + sx;
      if (Math.round(nx) === Math.round(x) || fits(nx, y)) x = nx;
      else if (walking && fits(nx, y - 1)) {
        x = nx;
        y -= 1;
      } else if (walking && !glassAt(nx, y) && fits(nx, y - 2)) {
        // A ledge of material, not the curve of the glass (it walks up that a cell at a time).
        x = nx;
        y -= 2;
      } else {
        hitX = true;
        sx = 0;
      }
    }
    if (sy !== 0) {
      const ny = y + sy;
      if (Math.round(ny) === Math.round(y)) y = ny;
      else if (fits(x, ny) && !landsOnLeaves(x, y, ny)) y = ny;
      else {
        hitY = true;
        // (Rounding must not let a percher sink into the leaves it sits on, row by row.)
        if (perch && sy > 0) y = Math.round(y);
        sy = 0;
      }
    }
  }
  c.x[k] = x;
  c.y[k] = y;
  hitSide = hitX;
  hitTop = hitY && vy < 0;
  if (hitX) vx = bouncy ? -vx * BOUNCE : 0;
  if (hitY) vy = bouncy && Math.abs(vy) > 0.6 ? -vy * BOUNCE : 0;
  c.vx[k] = vx;
  c.vy[k] = vy;
}

/** Buried (sand, wood or leaves poured over it): climbs out upwards, or sideways. */
function unstick(k: number): void {
  const c = C;
  const x = c.x[k];
  const y = c.y[k];
  if (fits(x, y - 1)) c.y[k] = y - 1;
  else if (fits(x - 1, y)) c.x[k] = x - 1;
  else if (fits(x + 1, y)) c.x[k] = x + 1;
  else if (fits(x, y - 2)) c.y[k] = y - 2;
  else {
    // Deep under: it digs its way out, a row every DIG_TICKS.
    if ((TICK + k) % DIG_TICKS !== 0) return;
    const way = wayOut(x, y);
    if (way < 0) digUp(k);
    else if (way > 0) c.y[k] = y + 1;
    else {
      // Filled right up to the glass above it, and down to it below: over to the nearest
      // place where it is not, by way of the middle of the ball where the glass is close.
      const side = sideOut(x, y);
      if (side === 0) digUp(k);
      else if (!glassAt(x + side, y) || Math.abs(y - G.cy) < 1) c.x[k] = x + side;
      else c.y[k] = y + (y < G.cy ? 1 : -1);
    }
  }
  c.vy[k] = 0;
}

/**
 * True if it is in a plant that lies buried itself (sand poured over a bush): from the
 * middle of its body there is only plant, then solid stuff, upwards and to both sides. It
 * fits in there, but would never get out by walking.
 */
function shutIn(k: number): boolean {
  const i = centreCell(k);
  if (!scenery(i)) return false;
  const up = pastPlant(i, -size);
  return solid(up) && G.type[up] !== WALL && solid(pastPlant(i, -1)) && solid(pastPlant(i, 1));
}

/** The first cell from i on, going by `step`, that is no land plant (the glass at the latest). */
function pastPlant(i: number, step: number): number {
  let j = i + step;
  while (scenery(j)) j += step;
  return j;
}

/** Moves a row up, through whatever is there but the glass. */
function digUp(k: number): void {
  const c = C;
  const top = Math.round(c.y[k]) - BH;
  const x = Math.round(c.x[k]);
  if (top < 0 || G.mask[top * size + x] === 0) return;
  c.y[k] -= 1;
  // An animal tunnelling up through dirt is the first sign of wiener dogs.
  if (c.stage[k] !== EGG && G.type[top * size + x] === DIRT)
    reportCreated(EV, DOG_EGG, centreCell(k));
  c.vy[k] = 0;
}

/** Which way (-1 up, else 1 down) there is room for the body straight above or below (x, y), or 0. */
function wayOut(x: number, y: number): number {
  const xx = Math.round(x);
  const yy = Math.round(y);
  if (xx < 0 || xx >= size) return 0;
  for (let to = yy - 1; to >= BH && G.mask[(to - BH + 1) * size + xx] === 1; to--)
    if (fits(x, to)) return -1;
  for (let to = yy + 1; to < size && G.mask[to * size + xx] === 1; to++) if (fits(x, to)) return 1;
  return 0;
}

/** Which side (-1 left, 1 right) the nearest column with room for the body is on, or 0 if there is none. */
function sideOut(x: number, y: number): number {
  for (let d = 1; d < size; d++) {
    if (wayOut(x - d, y) !== 0) return -1;
    if (wayOut(x + d, y) !== 0) return 1;
  }
  return 0;
}

/** True if any of the glass is where the body would be with its feet at (x, y). */
function glassAt(x: number, y: number): boolean {
  const x0 = Math.round(x) - (BW >> 1);
  const yb = Math.round(y);
  for (let yy = yb - BH + 1; yy <= yb; yy++) {
    for (let xx = x0; xx < x0 + BW; xx++) {
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) return true;
      if (G.type[yy * size + xx] === WALL) return true;
    }
  }
  return false;
}

/** Rows of the body (counted from the feet up, in its middle column) under a liquid. */
function wetRows(x: number, y: number): number {
  const xx = Math.round(x);
  const yb = Math.round(y);
  wetType = 0;
  if (xx < 0 || xx >= size) return 0;
  let n = 0;
  for (let yy = yb; yy > yb - BH && yy >= 0; yy--) {
    const t = waterAt(yy * size + xx);
    if (t === 0) break;
    if (n === 0) wetType = t;
    n++;
  }
  return n;
}

/**
 * The liquid at cell i, or 0. Seaweed (or a spore) standing in the water counts as
 * that water (the liquid above its strand), so a fish in a seaweed bed knows it is
 * still swimming; a strand left high and dry is not water. A land plant with water beside
 * it at that height counts as that water too: animals swim past in front of a flooded tree.
 */
function waterAt(i: number): number {
  const type = G.type;
  let t = type[i];
  if (scenery(i)) {
    t = type[pastPlant(i, -1)];
    if (LIQUID[t] === 0) t = type[pastPlant(i, 1)];
  }
  while (SEA_PLANT[t] === 1 && i >= size) {
    i -= size;
    t = type[i];
  }
  return LIQUID[t] === 1 ? t : 0;
}

function liquidAt(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  return waterAt(y * size + x) !== 0;
}

/**
 * True if the ground within `reach` cells in front of the body is under a liquid: down
 * each column from a step above its feet, a liquid comes before anything solid.
 */
function liquidAhead(k: number, reach: number): boolean {
  const c = C;
  const f = c.facing[k];
  const x0 = Math.round(c.x[k]) - (BW >> 1);
  const front = f > 0 ? x0 + BW - 1 : x0;
  const top = Math.max(0, Math.round(c.y[k]) - 2);
  const bottom = Math.min(size - 1, top + CAT_LOOK_DOWN);
  for (let d = 1; d <= reach; d++) {
    const x = front + f * d;
    if (x < 0 || x >= size) return false;
    for (let y = top; y <= bottom; y++) {
      const i = y * size + x;
      if (waterAt(i) !== 0) return true;
      if (blocks(i)) break;
    }
  }
  return false;
}

/** Walking speed on what it stands on or wades in. */
function slowness(k: number, sub: number): number {
  if (sub > 0) return SLOW[wetType];
  const below = cellBelow(k);
  return below >= 0 ? SLOW[G.type[below]] : 1;
}

/** The cell under the middle of its feet, or -1 below the grid. */
function cellBelow(k: number): number {
  const x = Math.round(C.x[k]);
  const y = Math.round(C.y[k]) + 1;
  if (x < 0 || x >= size || y < 0 || y >= size) return -1;
  return y * size + x;
}

/** The cell in the middle of its body. */
export function centreCell(k: number): number {
  const c = C;
  let x = Math.round(c.x[k]);
  let y = Math.round(c.y[k] - (BH - 1) / 2);
  x = x < 0 ? 0 : x >= size ? size - 1 : x;
  y = y < 0 ? 0 : y >= size ? size - 1 : y;
  return y * size + x;
}

/** A cell of material m within pad cells of the body, or -1. */
function touching(k: number, m: number, pad: number): number {
  const c = C;
  const x0 = Math.round(c.x[k]) - (BW >> 1) - pad;
  const yb = Math.round(c.y[k]) + pad;
  const y0 = Math.round(c.y[k]) - BH + 1 - pad;
  const type = G.type;
  for (let y = y0 < 0 ? 0 : y0; y <= yb && y < size; y++) {
    for (let x = x0 < 0 ? 0 : x0; x < x0 + BW + 2 * pad && x < size; x++) {
      const i = y * size + x;
      if (type[i] === m) return i;
    }
  }
  return -1;
}

/** A cell of any material marked in `table` within pad cells of the body, or -1. */
function touchingAny(k: number, table: Uint8Array, pad: number): number {
  const c = C;
  const x0 = Math.round(c.x[k]) - (BW >> 1) - pad;
  const yb = Math.round(c.y[k]) + pad;
  const y0 = Math.round(c.y[k]) - BH + 1 - pad;
  const type = G.type;
  for (let y = y0 < 0 ? 0 : y0; y <= yb && y < size; y++) {
    for (let x = x0 < 0 ? 0 : x0; x < x0 + BW + 2 * pad && x < size; x++) {
      const i = y * size + x;
      if (table[type[i]] === 1) return i;
    }
  }
  return -1;
}

function near(k: number, m: number): boolean {
  return touching(k, m, NEAR) >= 0;
}

/** Which side (-1 left, 1 right) the nearest danger is on, or 0 if none is close. */
function dangerSide(k: number): number {
  const j = touchingAny(k, DEADLY, FLEE_RANGE);
  if (j < 0) return 0;
  return j % size < Math.round(C.x[k]) ? -1 : 1;
}

/** Which side has liquid closer along the ground (-1, 1), or 0 if none is in sight. */
function waterSide(k: number): number {
  const x = Math.round(C.x[k]);
  const yb = Math.round(C.y[k]);
  for (let d = 1; d < 48; d++) {
    for (let y = yb - 2; y <= yb + 6; y += 2) {
      if (liquidAt(x - d, y)) return -1;
      if (liquidAt(x + d, y)) return 1;
    }
  }
  return 0;
}

/** True if a trunk (wood) is right in front of the body. */
function woodAhead(k: number): boolean {
  const c = C;
  const x0 = Math.round(c.x[k]) - (BW >> 1);
  const x = c.facing[k] > 0 ? x0 + BW : x0 - 1;
  if (x < 0 || x >= size) return false;
  const yb = Math.round(c.y[k]);
  for (let y = yb - BH + 1; y <= yb; y++) {
    if (y >= 0 && y < size && G.type[y * size + x] === WOOD) return true;
  }
  return false;
}

/** True if any wood is inside the body (it is standing in front of a trunk). */
function woodInside(k: number): boolean {
  const x0 = Math.round(C.x[k]) - (BW >> 1);
  const yb = Math.round(C.y[k]);
  for (let y = yb - BH + 1; y <= yb; y++) {
    if (y < 0 || y >= size) continue;
    for (let x = x0; x < x0 + BW; x++) {
      if (x >= 0 && x < size && G.type[y * size + x] === WOOD) return true;
    }
  }
  return false;
}

/** woodNear's answer when there is none. */
const NO_WOOD = 2;

/** The side (-1 left, 1 right) with wood within CLIMB_REACH cells of the body, in front first; or NO_WOOD. */
function woodNear(k: number): number {
  const x0 = Math.round(C.x[k]) - (BW >> 1);
  const yb = Math.round(C.y[k]);
  const f = C.facing[k];
  for (let d = 1; d <= CLIMB_REACH; d++) {
    for (let s = f; ; s = -f) {
      const x = s > 0 ? x0 + BW - 1 + d : x0 - d;
      for (let y = yb - BH + 1; y <= yb; y++) {
        if (x >= 0 && x < size && y >= 0 && y < size && G.type[y * size + x] === WOOD) return s;
      }
      if (s !== f) break;
    }
  }
  return NO_WOOD;
}

/** The column of seaweed under a swimming duck (within a few cells either side), or -1. */
function seaweedBelow(k: number): number {
  const x0 = Math.round(C.x[k]);
  const yb = Math.round(C.y[k]);
  for (let x = x0 - SEAWEED_SIGHT; x <= x0 + SEAWEED_SIGHT; x++) {
    if (x < 0 || x >= size) continue;
    for (let y = yb + 1; y < yb + 24 && y < size; y++) {
      const t = G.type[y * size + x];
      if (t === SEAWEED) return x;
      if (LIQUID[t] === 0) break;
    }
  }
  return -1;
}
