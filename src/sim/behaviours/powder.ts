import { swapCells, type Grid } from '../grid';
import { FRICTION } from '../materials';
import type { Down, Gravity } from '../motion';
import type { Rng } from '../../util/rng';
import { canEnter, move, FALL_BLOCKED } from './fall';

/**
 * Powders (sand, ...): fall or fly, sink through lighter fluids, and otherwise slide
 * to one of the two diagonals either side of "down" in random order, which builds
 * piles. Friction is the chance a slide is refused this tick.
 */
export function updatePowder(g: Grid, rng: Rng, m: Gravity, d: Down, i: number, t: number): void {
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
