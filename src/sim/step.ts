import { createGrid, FLAG_ANCHORED, FLAG_UPDATED, type Grid } from './grid';
import { createEvents, type SimEvents } from './events';
import { FAMILY, FAMILY_GAS, FAMILY_LIQUID, FAMILY_POWDER, WALL } from './materials';
import { ANCHOR_EVERY, loosenAnchors } from './anchor';
import { createGravity, DIR_X, DIR_Y, setGravity, type Gravity } from './motion';
import { updateGas } from './behaviours/gas';
import { updateLiquid } from './behaviours/liquid';
import { updatePowder } from './behaviours/powder';
import { stepHeat } from './heat';
import { PLANT_EVERY, stepPlants } from './plants';
import { react } from './reactions';
import { createRings, type Rings } from './turn';
import { createWaves, stepWaves, type Waves } from './waves';
import { stepCreatures } from '../creatures/update';
import { stepScene } from '../scenes/scripts';
import { Rng } from '../util/rng';

/** Everything the simulation needs between ticks. Pure data; no DOM. */
export interface World {
  readonly grid: Grid;
  readonly rng: Rng;
  /** The plants' own random numbers, so plants never change how the rest plays out. */
  readonly plantRng: Rng;
  /** The animals' own random numbers, likewise. */
  readonly creatureRng: Rng;
  /** Gravity and the shake push. Change them with setWorldGravity. */
  readonly gravity: Gravity;
  /** The ball's cells as rings, for turning the contents with the glass. */
  readonly rings: Rings;
  /** The flow of each liquid body between neighbouring columns (see waves.ts). */
  readonly waves: Waves;
  /** What the sim made this tick, for discoveries (read and cleared by the app). */
  readonly events: SimEvents;
  tick: number;
  /** Horizontal scan direction, alternated every tick when gravity has no sideways part. */
  scanLeftToRight: boolean;
}

export function createWorld(size: number, seed: number): World {
  const grid = createGrid(size);
  return {
    grid,
    rng: new Rng(seed),
    plantRng: new Rng(seed ^ 0x5eed1e55),
    creatureRng: new Rng(seed ^ 0x0c4ea7e5),
    gravity: createGravity(size),
    rings: createRings(grid),
    waves: createWaves(size),
    events: createEvents(),
    tick: 0,
    scanLeftToRight: true,
  };
}

/** Sets gravity and the shake push for the next ticks, in cells per tick². */
export function setWorldGravity(w: World, gx: number, gy: number, px = 0, py = 0): void {
  setGravity(w.gravity, w.grid.size, gx, gy, px, py);
}

/**
 * One simulation tick. Order: apply motion, move cells, let liquid bodies flow
 * (waves), run reactions, diffuse heat, loosen cut-off structure (every
 * ANCHOR_EVERY ticks), grow plants (every PLANT_EVERY ticks), move the eggs and
 * animals, and run the scene's script (the volcano, the chimney).
 *
 * Cells are scanned starting from the side gravity points to (bottom-up for normal
 * gravity, left first when it points left), so a falling column moves as one; along
 * an axis gravity does not touch, the direction alternates every tick to avoid a bias.
 * Every cell is updated at most once per tick (FLAG_UPDATED travels with it);
 * anchored cells (scene structure) are not moved at all.
 */
export function step(w: World): void {
  w.tick++;
  w.scanLeftToRight = !w.scanLeftToRight;

  const g = w.grid;
  const rng = w.rng;
  const m = w.gravity;
  const { type, flags, aux, rowMin, rowMax, size } = g;
  const ev = w.events;
  const notUpdated = ~FLAG_UPDATED & 0xff;
  for (let i = 0; i < flags.length; i++) flags[i] &= notUpdated;
  m.ditherX = rng.float();
  m.ditherY = rng.float();

  const gx = m.dir < 0 ? 0 : DIR_X[m.dir];
  const gy = m.dir < 0 ? 0 : DIR_Y[m.dir];
  const { near, far, farChance, powderNear, powderFar, powderFarChance } = m;
  const ltr = gx < 0 || (gx === 0 && w.scanLeftToRight);
  const bottomUp = gy > 0 || (gy === 0 && (w.tick & 2) === 0);
  const yFirst = bottomUp ? size - 1 : 0;
  const yStep = bottomUp ? -1 : 1;

  for (let n = 0, y = yFirst; n < size; n++, y += yStep) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    if (x0 > x1) continue;
    const rowStart = y * size;
    const first = ltr ? x0 : x1;
    const dx = ltr ? 1 : -1;
    const count = x1 - x0 + 1;
    for (let k = 0, x = first; k < count; k++, x += dx) {
      const i = rowStart + x;
      const t = type[i];
      if (t <= WALL || (flags[i] & FLAG_UPDATED) !== 0) continue; // empty, wall or already moved
      flags[i] |= FLAG_UPDATED;
      if ((flags[i] & FLAG_ANCHORED) !== 0) continue; // scene structure stays put
      const family = FAMILY[t];
      if (family === FAMILY_POWDER) {
        if (aux[i] !== 0) continue; // fruit hanging on its plant (plants.ts shakes it loose)
        const d = powderFarChance > 0 && rng.float() < powderFarChance ? powderFar : powderNear;
        updatePowder(g, rng, m, d, i, t);
      } else if (family === FAMILY_LIQUID) {
        const d = farChance > 0 && rng.float() < farChance ? far : near;
        updateLiquid(g, rng, m, d, i, t);
      } else if (family === FAMILY_GAS) {
        updateGas(g, rng, ev, near, i, t);
      }
    }
  }
  stepWaves(g, w.waves, m, w.scanLeftToRight);
  react(g, rng, ev, w.tick);
  stepHeat(g, rng, ev, w.tick);
  if (g.scene.id !== 0 && w.tick % ANCHOR_EVERY === 0) loosenAnchors(g);
  if (w.tick % PLANT_EVERY === 0) stepPlants(g, w.plantRng, ev, m, w.tick);
  stepCreatures(g, w.creatureRng, ev, m, w.tick);
  if (g.scene.id !== 0) stepScene(w);
}
