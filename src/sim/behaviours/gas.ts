import { placeCell } from '../brush';
import { POOL_SMOKE } from '../burning';
import { reportCreated, type SimEvents } from '../events';
import { emptyCell, FLAG_BURNING, FLAG_UPDATED, swapCells, type Grid } from '../grid';
import {
  DECAY_A,
  DECAY_A_CHANCE,
  DECAY_B,
  DECAY_B_CHANCE,
  EMPTY,
  FAMILY,
  FAMILY_LIQUID,
  GAS_LIFE,
  GAS_LIFE_SPREAD,
  RISE,
} from '../materials';
import type { Down } from '../motion';
import type { Rng } from '../../util/rng';

/**
 * Gases (steam, smoke, fire, sparks): rise against gravity, bubbling up through
 * liquids, drifting from side to side as they go. Each cell counts its life down
 * (life 0 means "not started", as for a freshly painted or loaded cell, which then
 * gets the material's own life and waits a tick), then leaves what it decays into: steam
 * condenses back into water drops, fire leaves smoke and ash.
 */
export function updateGas(
  g: Grid,
  rng: Rng,
  events: SimEvents,
  d: Down,
  i: number,
  t: number,
): void {
  const life = g.life;
  if (life[i] === 0) {
    // Freshly made: it stays put this tick, so a flame brushed onto oil touches it
    // when reactions run, instead of floating off first.
    life[i] = GAS_LIFE[t] + rng.int(GAS_LIFE_SPREAD[t] + 1) + 1;
    return;
  }
  if (--life[i] === 0) {
    const r = rng.float();
    const pa = DECAY_A_CHANCE[t];
    // A flame off a burning pool or plant (burning.ts) leaves a little smoke, never ash.
    const to =
      (g.flags[i] & FLAG_BURNING) !== 0
        ? r < pa * POOL_SMOKE
          ? DECAY_A[t]
          : EMPTY
        : r < pa
          ? DECAY_A[t]
          : r < pa + DECAY_B_CHANCE[t]
            ? DECAY_B[t]
            : EMPTY;
    if (to === EMPTY) {
      emptyCell(g, i);
    } else {
      placeCell(g, i, to, rng.next());
      reportCreated(events, to, i);
    }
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
  if ((r >>> 8) / 16777216 < RISE[t] && rise(g, i, i + up)) return;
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
