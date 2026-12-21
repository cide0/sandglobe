import { bodyH, EGG } from './species';

/*
 * The animals and eggs in a ball: a fixed list of slots, struct of typed arrays,
 * so updating and drawing them never allocates. They are not grid cells: they read
 * the grid to stand, swim and fall, and the grid never sees them (sand pours through
 * a chick, and the chick climbs back out on top).
 *
 * Position: x is the middle of the body (in cells, as a float) and y the row its
 * feet are in, so the body is the box round(x) - (w >> 1) ... + w - 1 across and
 * round(y) - h + 1 ... round(y) down (see species.ts for w and h).
 */

/** Slots: eggs and animals together. */
export const MAX_CREATURES = 32;
/** Hens stop laying and pairs stop having babies once the ball holds this many. */
export const MAX_ANIMALS = 24;

/** What an animal is doing (eggs only use S_IDLE and S_TUMBLE). */
export const S_IDLE = 0;
export const S_WALK = 1;
/** Its own move: peck, dive, hop, eat, belly slide, flop, dig, rear up, pounce. */
export const S_ACT = 2;
export const S_SLEEP = 3;
export const S_SWIM = 4;
export const S_TUMBLE = 5;
export const S_DIZZY = 6;
export const S_DYING = 7;
export const S_FLEE = 8;
export const S_CLIMB = 9;
/** On angel wings (after touching Aether): flies about in every direction. */
export const S_FLY = 10;
/** In the player's hand, being dragged about (see hold.ts). */
export const S_HELD = 11;

export interface Creatures {
  /** Species (species.ts), or 0 for a free slot. */
  readonly species: Uint8Array;
  readonly stage: Uint8Array;
  readonly state: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  /** 1 facing right, -1 facing left. */
  readonly facing: Int8Array;
  /** Ticks left in the current state (or, dying, ticks since it began). */
  readonly timer: Uint16Array;
  /** Ticks since it was laid, hatched or grew up. */
  readonly age: Uint32Array;
  /** Quarter turns while tumbling (0–3), and the turn built up towards the next. */
  readonly spin: Uint8Array;
  readonly roll: Float32Array;
  /**
   * Ticks it has lain still (tumbling eggs and animals settle after a while); for a
   * fish that is not tumbling, ticks since it was last in the water.
   */
  readonly still: Uint16Array;
  /** Ticks until a hen lays or a pair may have another baby. */
  readonly cooldown: Uint16Array;
  /** A squirrel holding an acorn. */
  readonly carry: Uint8Array;
  /** Ticks left on angel wings, after touching Aether. */
  readonly wings: Uint16Array;
  /** Flying: the speed (cells per tick, across and down) it is steering towards. */
  readonly flyX: Float32Array;
  readonly flyY: Float32Array;
  /** Ticks left sparkling (a wiener dog just turned into a unicorn). */
  readonly magic: Uint16Array;
  /** Ticks spent in deep cold. */
  readonly chill: Uint16Array;
  /** Standing on something this tick. */
  readonly ground: Uint8Array;
  /** Rows of its body under a liquid's surface this tick (0 on land). */
  readonly wet: Uint8Array;
  /**
   * Fish: the up or down speed it is steering towards. A diving duck: the column it is
   * making for. A squirrel: ticks until it may make up its mind about a trunk again.
   */
  readonly aim: Float32Array;
  /** Which kind of its species it is (fish: form and colour, see species.ts); 0 is the plain one. */
  readonly variant: Uint8Array;
  /**
   * The animal the player is dragging (-1: none), where its feet should be to stay
   * under the pointer, and how far that is from the pointer (cells). Never saved.
   */
  readonly hold: { slot: number; x: number; y: number; dx: number; dy: number };
}

export function createCreatures(): Creatures {
  const n = MAX_CREATURES;
  return {
    species: new Uint8Array(n),
    stage: new Uint8Array(n),
    state: new Uint8Array(n),
    x: new Float32Array(n),
    y: new Float32Array(n),
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    facing: new Int8Array(n),
    timer: new Uint16Array(n),
    age: new Uint32Array(n),
    spin: new Uint8Array(n),
    roll: new Float32Array(n),
    still: new Uint16Array(n),
    cooldown: new Uint16Array(n),
    carry: new Uint8Array(n),
    wings: new Uint16Array(n),
    flyX: new Float32Array(n),
    flyY: new Float32Array(n),
    magic: new Uint16Array(n),
    chill: new Uint16Array(n),
    ground: new Uint8Array(n),
    wet: new Uint8Array(n),
    aim: new Float32Array(n),
    variant: new Uint8Array(n),
    hold: { slot: -1, x: 0, y: 0, dx: 0, dy: 0 },
  };
}

export function resetCreatures(c: Creatures): void {
  c.species.fill(0);
  c.hold.slot = -1;
}

/** Frees slot k (and ends the player's hold on it). */
export function removeCreature(c: Creatures, k: number): void {
  c.species[k] = 0;
  if (c.hold.slot === k) c.hold.slot = -1;
}

/** How many slots are in use (eggs and animals). */
export function creatureCount(c: Creatures): number {
  let n = 0;
  for (let k = 0; k < MAX_CREATURES; k++) if (c.species[k] !== 0) n++;
  return n;
}

/**
 * Puts a new egg or animal at (x, y) (feet row y), facing right if `right`.
 * Returns its slot, or -1 if the ball is full.
 */
export function spawnCreature(
  c: Creatures,
  species: number,
  stage: number,
  x: number,
  y: number,
  right: boolean,
): number {
  for (let k = 0; k < MAX_CREATURES; k++) {
    if (c.species[k] !== 0) continue;
    c.species[k] = species;
    c.stage[k] = stage;
    c.state[k] = stage === EGG ? S_TUMBLE : S_IDLE;
    c.x[k] = x;
    c.y[k] = y;
    c.vx[k] = 0;
    c.vy[k] = 0;
    c.facing[k] = right ? 1 : -1;
    c.timer[k] = 30;
    c.age[k] = 0;
    c.spin[k] = 0;
    c.roll[k] = 0;
    c.still[k] = 0;
    c.cooldown[k] = 0;
    c.carry[k] = 0;
    c.wings[k] = 0;
    c.flyX[k] = 0;
    c.flyY[k] = 0;
    c.magic[k] = 0;
    c.chill[k] = 0;
    c.ground[k] = 0;
    c.wet[k] = 0;
    c.aim[k] = 0;
    c.variant[k] = 0;
    return k;
  }
  return -1;
}

/**
 * The player drops an egg of a species with its middle at (x, y) in cells. Returns
 * its slot, or -1 if the ball is full.
 */
export function layEgg(c: Creatures, species: number, x: number, y: number): number {
  const lift = (bodyH(species, EGG) - 1) / 2;
  return spawnCreature(c, species, EGG, Math.floor(x), Math.floor(y + lift), true);
}

/** The middle of slot k's body, in cells. */
export function bodyCentreY(c: Creatures, k: number): number {
  return c.y[k] - (bodyH(c.species[k], c.stage[k]) - 1) / 2;
}

/** Removes every egg and animal whose body centre is within r cells of (x, y) (the eraser). */
export function eraseCreatures(c: Creatures, x: number, y: number, r: number): number {
  let n = 0;
  for (let k = 0; k < MAX_CREATURES; k++) {
    if (c.species[k] === 0) continue;
    const dx = c.x[k] - x;
    const dy = bodyCentreY(c, k) - y;
    if (dx * dx + dy * dy <= (r + 2) * (r + 2)) {
      removeCreature(c, k);
      n++;
    }
  }
  return n;
}

/**
 * Carries the eggs and animals round with a turning globe: each body's centre turns
 * by `angle` radians (clockwise on screen) about the ball's centre (cx, cy). Any
 * real turn knocks the animals off their feet (one the player holds goes back to the
 * pointer on its next tick).
 */
export function turnCreatures(c: Creatures, cx: number, cy: number, angle: number): void {
  if (angle === 0) return;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let k = 0; k < MAX_CREATURES; k++) {
    if (c.species[k] === 0) continue;
    // The body's centre as a point (cell x covers x to x + 1).
    const lift = (bodyH(c.species[k], c.stage[k]) - 1) / 2;
    const dx = c.x[k] + 0.5 - cx;
    const dy = c.y[k] - lift + 0.5 - cy;
    c.x[k] = cx + dx * cos - dy * sin - 0.5;
    c.y[k] = cy + dx * sin + dy * cos + lift - 0.5;
    if (Math.abs(angle) > 0.002 && c.state[k] !== S_DYING && c.state[k] !== S_HELD) {
      c.state[k] = S_TUMBLE;
      c.still[k] = 0;
    }
  }
}
