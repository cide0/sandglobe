import { swapCells, type Grid } from '../grid';
import { FRICTION } from '../materials';
import type { Rng } from '../../util/rng';
import { canEnter, fall, FALL_BLOCKED } from './fall';

/**
 * Powders (sand, ...): fall, sink through lighter fluids, and otherwise slide
 * diagonally down-left or down-right in random order, which builds piles.
 * Friction is the chance a slide is refused this tick.
 */
export function updatePowder(g: Grid, rng: Rng, i: number, t: number): void {
  if (fall(g, rng, i, t) !== FALL_BLOCKED) return;

  // Most powder is resting in a pile: check that first, before spending random numbers.
  const type = g.type;
  const below = i + g.size;
  const left = canEnter(type, t, below - 1);
  const right = canEnter(type, t, below + 1);
  if (!left && !right) return;

  const friction = FRICTION[t];
  if (friction > 0 && rng.chance(friction)) return;

  let dir = right ? 1 : -1;
  if (left && right && (rng.next() & 1) === 0) dir = -1;
  swapCells(g, i, below + dir);
}
