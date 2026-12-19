/**
 * Gravity and momentum. "Down" is a vector that tilts and shakes with the ball:
 * cells accelerate along the continuous vector (gx, gy), while the grid rules
 * (fall, slide, spread) use it snapped to one of the 8 neighbour directions.
 */

/** Strength of gravity when the ball is still, in cells per tick². */
export const GRAVITY = 0.15;
/** Fastest a cell travels, in cells per tick. Every cell on the way is checked, so nothing tunnels. */
export const MAX_SPEED = 16;
/** Chance per tick that a heavier cell sinks one step through a lighter fluid below it. */
export const SINK_CHANCE = 0.5;
/** Below this effective gravity the contents float: only velocity moves them. */
export const WEIGHTLESS = 0.02;
/** A shake push weaker than this is ignored, so contents settle once the ball is still. */
export const MIN_PUSH = 0.02;
/** Most a strong effective gravity multiplies how far liquids spread in a tick. */
export const MAX_SPREAD = 4;
/**
 * Resting powder grips what it lies on: a shake push along the surface moves it only
 * once it beats this share of the grain's weight (sand's angle of repose is about
 * 31°, tan 31° ≈ 0.6). A gentle shake leaves a sand bed lying still while water sloshes.
 */
export const POWDER_GRIP = 0.6;
/**
 * Resting liquid hangs together the same way, more weakly than powder grips but
 * enough that a sideways push below this share of its weight does not throw drops
 * off the surface: the pool tilts towards effective gravity and runs up the glass
 * as one body, a wave. Only a harder jerk splashes.
 */
export const LIQUID_HOLD = 1.5;

/** Share of the normal speed kept when a cell bounces off the glass (0 = dead stop). */
export const WALL_BOUNCE = 0.15;
/** Share of the normal speed kept when a cell hits other material. */
export const CELL_BOUNCE = 0.1;
/** Share of the sideways speed kept per contact, by family: sand grips, water slides. */
export const POWDER_SLIDE = 0.85;
export const LIQUID_SLIDE = 0.96;
/** Random sideways kick on impact, as a share of the impact speed, so landings splash. */
export const SCATTER = 0.15;
/** Water hangs together: drops landing scatter far less than grains bounce. */
export const LIQUID_SCATTER = 0.04;
/** Speed kept by a flying cell that plunges into a lighter fluid. */
export const FLUID_DRAG = 0.5;

/**
 * The 8 neighbour directions in ring order: each one's neighbours in the ring are
 * the two "diagonally down" directions, and the ones two steps away are "sideways".
 * 0 is straight down (+y), 2 left, 4 up, 6 right.
 */
export const DIR_X = Int8Array.from([0, -1, -1, -1, 0, 1, 1, 1]);
export const DIR_Y = Int8Array.from([1, 1, 0, -1, -1, -1, 0, 1]);

const SECTOR = Math.PI / 4;
/** Closer than this share of a sector to a direction, gravity counts as exactly along it. */
const ON_AXIS = 0.01;

/** One of the 8 directions as "down" for the grid rules, with its neighbours, as index offsets. */
export interface Down {
  /** Ring index (0–7, see DIR_X), or -1 when weightless (all offsets 0). */
  dir: number;
  down: number;
  /** The two diagonals either side of down. */
  diagA: number;
  diagB: number;
  /** The two sideways directions, perpendicular to down. */
  sideA: number;
  sideB: number;
}

/**
 * The forces for the current tick, set before step() and read by every behaviour.
 * Gravity (tilted) speeds up cells that are free to fall; the shake push is the
 * opposite of the ball's acceleration and acts on every movable cell, resting or not,
 * so a jerk sets a whole pile moving. Effective gravity is their sum.
 */
export interface Gravity {
  /** Gravity, in cells per tick². */
  gx: number;
  gy: number;
  /** Shake push, in cells per tick² (0 when the ball is still). */
  px: number;
  py: number;
  /**
   * The push a resting powder cell feels: the push along its surface less its grip
   * (POWDER_GRIP × its weight), or the whole push once it is lifted off its feet.
   * 0 while the grip holds.
   */
  rpx: number;
  rpy: number;
  /** The same for a resting liquid cell, held by LIQUID_HOLD instead. */
  lpx: number;
  lpy: number;
  /**
   * This tick's rounding offsets in [0, 1), shared by every cell: a flying cell moves
   * floor(v + dither) cells, so its average speed is right, and cells moving together
   * move the same distance and stay together.
   */
  ditherX: number;
  ditherY: number;
  /**
   * How much farther liquids spread this tick: their effective gravity (with the
   * held push) over normal gravity, 1 to MAX_SPREAD.
   */
  spread: number;
  /**
   * The grid rules only know 8 directions, so effective gravity between two of them
   * is shared out: each cell, each tick, takes `near` (the nearest direction) or, with
   * chance `farChance` (0 to 0.5), `far` (the next nearest). On average every cell
   * then feels gravity's true angle, so a turned globe's water lies level on screen
   * instead of along the nearest 45°. Straight down, farChance is 0. These are for
   * liquids, from gravity plus their held push (lpx, lpy).
   */
  near: Down;
  far: Down;
  farChance: number;
  /** The same for powders, from gravity plus their gripped push (rpx, rpy). */
  powderNear: Down;
  powderFar: Down;
  powderFarChance: number;
  /** The nearest direction (ring index), or -1 when weightless: sets the scan order. */
  dir: number;
}

function createDown(): Down {
  return { dir: -1, down: 0, diagA: 0, diagB: 0, sideA: 0, sideB: 0 };
}

function setDown(d: Down, dir: number, size: number): void {
  d.dir = dir;
  if (dir < 0) {
    d.down = d.diagA = d.diagB = d.sideA = d.sideB = 0;
    return;
  }
  d.down = offset(dir, size);
  d.diagA = offset((dir + 7) % 8, size);
  d.diagB = offset((dir + 1) % 8, size);
  d.sideA = offset((dir + 6) % 8, size);
  d.sideB = offset((dir + 2) % 8, size);
}

export function createGravity(size: number): Gravity {
  const m: Gravity = {
    gx: 0,
    gy: 0,
    px: 0,
    py: 0,
    rpx: 0,
    rpy: 0,
    lpx: 0,
    lpy: 0,
    ditherX: 0.5,
    ditherY: 0.5,
    spread: 1,
    near: createDown(),
    far: createDown(),
    farChance: 0,
    powderNear: createDown(),
    powderFar: createDown(),
    powderFarChance: 0,
    dir: 0,
  };
  setGravity(m, size, 0, GRAVITY);
  return m;
}

/** Ring index of the direction nearest to the vector (gx, gy). */
export function nearestDirection(gx: number, gy: number): number {
  return (Math.round(Math.atan2(-gx, gy) / SECTOR) + 8) % 8;
}

/**
 * Sets gravity and the shake push, and shares their sum out between the two
 * nearest of the 8 directions (see Gravity.near), once for liquids and once for
 * powders, whose push is first reduced by their grip.
 */
export function setGravity(m: Gravity, size: number, gx: number, gy: number, px = 0, py = 0): void {
  if (px * px + py * py < MIN_PUSH * MIN_PUSH) px = py = 0;
  m.gx = gx;
  m.gy = gy;
  m.px = px;
  m.py = py;

  // Grip and hold: split the push into its part along gravity (pressing the cell
  // into what holds it up, or lifting it off) and its part along the surface, which
  // only counts past the grip or hold (a share of the cell's weight).
  let rpx = px;
  let rpy = py;
  let lpx = px;
  let lpy = py;
  const g = Math.hypot(gx, gy);
  if (g > 0) {
    const ux = gx / g;
    const uy = gy / g;
    const along = px * ux + py * uy;
    const weight = g + along;
    if (weight > 0) {
      const tx = px - along * ux;
      const ty = py - along * uy;
      const t = Math.hypot(tx, ty);
      const kr = t > 0 ? Math.max(0, t - POWDER_GRIP * weight) / t : 0;
      const kl = t > 0 ? Math.max(0, t - LIQUID_HOLD * weight) / t : 0;
      rpx = tx * kr;
      rpy = ty * kr;
      lpx = tx * kl;
      lpy = ty * kl;
    }
  }
  if (rpx * rpx + rpy * rpy < MIN_PUSH * MIN_PUSH) rpx = rpy = 0;
  if (lpx * lpx + lpy * lpy < MIN_PUSH * MIN_PUSH) lpx = lpy = 0;
  m.rpx = rpx;
  m.rpy = rpy;
  m.lpx = lpx;
  m.lpy = lpy;

  m.spread = Math.max(1, Math.min(MAX_SPREAD, Math.hypot(gx + lpx, gy + lpy) / GRAVITY));
  // Liquids' own cell rules feel only the push past their hold, like powder: the
  // body's flow under the whole push is the waves' work (waves.ts).
  m.farChance = share(m.near, m.far, size, gx + lpx, gy + lpy);
  m.dir = m.near.dir;
  m.powderFarChance = share(m.powderNear, m.powderFar, size, gx + rpx, gy + rpy);
}

/** Points near and far at the two directions nearest (ex, ey); returns the chance of far. */
function share(near: Down, far: Down, size: number, ex: number, ey: number): number {
  if (ex * ex + ey * ey < WEIGHTLESS * WEIGHTLESS) {
    setDown(near, -1, size);
    setDown(far, -1, size);
    return 0;
  }
  const sector = Math.atan2(-ex, ey) / SECTOR;
  const nearest = Math.round(sector);
  const off = sector - nearest; // -0.5 to 0.5
  const dir = (nearest + 8) % 8;
  setDown(near, dir, size);
  setDown(far, (dir + (off < 0 ? 7 : 1)) % 8, size);
  return Math.abs(off) < ON_AXIS ? 0 : Math.abs(off);
}

function offset(dir: number, size: number): number {
  return DIR_Y[dir] * size + DIR_X[dir];
}
