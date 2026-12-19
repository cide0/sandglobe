import { swapCells, type Grid } from '../grid';
import { DRIFT, EMPTY, FRICTION } from '../materials';
import type { Down, Gravity } from '../motion';
import type { Rng } from '../../util/rng';
import { canEnter, move, FALL_BLOCKED } from './fall';

/**
 * Powders (sand, ...): fall or fly, sink through lighter fluids, and otherwise slide
 * to one of the two diagonals either side of "down" in random order, which builds
 * piles. Friction is the chance a slide is refused this tick. Drift is the chance a
 * falling grain hangs in the air for a tick, so light ones float down.
 */
export function updatePowder(g: Grid, rng: Rng, m: Gravity, d: Down, i: number, t: number): void {
  // Light grains (snow, ash, glitter) hang in the air now and then as they fall.
  const drift = DRIFT[t];
  if (drift > 0 && g.type[i + d.down] === EMPTY && rng.chance(drift)) {
    g.vy[i] *= 0.5;
    g.vx[i] *= 0.5;
    return;
  }
  if (move(g, rng, m, d, i, t) !== FALL_BLOCKED) return;

  // Most powder is resting in a pile: check that first, before spending random numbers.
  const type = g.type;
  const a = i + d.diagA;
  const b = i + d.diagB;
  const okA = canEnter(type, t, a);
  const okB = canEnter(type, t, b);
  if (!okA && !okB) return;

  const friction = FRICTION[t];
  if (friction > 0 && rng.chance(friction)) return;

  let dest = okA ? a : b;
  if (okA && okB && (rng.next() & 1) === 0) dest = b;
  swapCells(g, i, dest);
}
