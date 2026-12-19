import { placeCell } from '../brush';
import { emptyCell, FLAG_UPDATED, swapCells, type Grid } from '../grid';
import { EMPTY, FAMILY, FAMILY_LIQUID, WATER } from '../materials';
import type { Down } from '../motion';
import type { Rng } from '../../util/rng';

/** How long a gas cell lives, in ticks: GAS_LIFE plus up to GAS_LIFE_SPREAD more. */
export const GAS_LIFE = 90;
export const GAS_LIFE_SPREAD = 120;
/** Chance that steam at the end of its life condenses into a water drop (else it is gone). */
export const CONDENSE = 0.5;
/** Chance per tick that a gas cell rises straight up rather than drifting to one side. */
const RISE = 0.6;

/**
 * Gases (steam): rise against gravity, bubbling up through liquids, drifting from side
 * to side as they go. Each cell counts its life down (life 0 means "not started",
 * as for a freshly painted or loaded cell), then steam condenses back into water.
 */
export function updateGas(g: Grid, rng: Rng, d: Down, i: number): void {
  const life = g.life;
  if (life[i] === 0) {
    life[i] = GAS_LIFE + rng.int(GAS_LIFE_SPREAD);
  } else if (--life[i] === 0) {
    if (rng.chance(CONDENSE)) placeCell(g, i, WATER, rng.next());
    else emptyCell(g, i);
    return;
  }

  const type = g.type;
  const r = rng.next();
  if (d.dir < 0) {
    // Weightless: wander.
    const side = r & 1 ? 1 : -1;
    if (type[i + side] === EMPTY) shift(g, i, i + side);
    return;
  }
  const up = -d.down;
  const leftFirst = (r & 2) === 0;
  if ((r >>> 8) / 16777216 < RISE && rise(g, i, i + up)) return;
  const diagA = -d.diagB; // up and to sideA
  const diagB = -d.diagA;
  if (rise(g, i, i + (leftFirst ? diagA : diagB))) return;
  if (rise(g, i, i + (leftFirst ? diagB : diagA))) return;
  const side = leftFirst ? d.sideA : d.sideB;
  if (type[i + side] === EMPTY) shift(g, i, i + side);
}

/** Moves the gas at i into j if j is empty or a liquid (a bubble rising through it). */
function rise(g: Grid, i: number, j: number): boolean {
  const tj = g.type[j];
  if (tj !== EMPTY && FAMILY[tj] !== FAMILY_LIQUID) return false;
  shift(g, i, j);
  return true;
}

/**
 * Swaps i and j and marks the gas, now at j, as updated: rising moves it into rows the
 * scan has not reached yet, where it would otherwise move again this tick.
 */
function shift(g: Grid, i: number, j: number): void {
  swapCells(g, i, j);
  g.flags[j] |= FLAG_UPDATED;
}
