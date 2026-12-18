import { FLAG_FLOW_LEFT, swapCells, type Grid } from '../grid';
import { DISPERSION, EMPTY, VISCOSITY } from '../materials';
import type { Rng } from '../../util/rng';
import { canEnter, fall, FALL_BLOCKED } from './fall';

/** Chance that a liquid cell re-rolls its shade when it moves, so flowing water shimmers. */
const SHIMMER_CHANCE = 0.04;

/**
 * Liquids (water, ...): fall like a powder, then slide diagonally, then spread
 * sideways up to `dispersion` cells. Each cell keeps flowing the same way until
 * it is blocked (FLAG_FLOW_LEFT), which levels a pool out quickly.
 * Viscosity is the chance the cell skips its move this tick.
 */
export function updateLiquid(g: Grid, rng: Rng, i: number, t: number): void {
  const viscosity = VISCOSITY[t];
  if (viscosity > 0 && rng.chance(viscosity)) return;

  const moved = fall(g, rng, i, t);
  if (moved >= 0) {
    shimmer(g, rng, moved);
    return;
  }
  if (moved !== FALL_BLOCKED) return;

  const type = g.type;
  const flags = g.flags;
  const size = g.size;
  let dir = (flags[i] & FLAG_FLOW_LEFT) !== 0 ? -1 : 1;

  // Diagonally down, the flow direction first.
  const below = i + size;
  if (canEnter(type, t, below + dir)) {
    move(g, rng, i, below + dir, dir);
    return;
  }
  if (canEnter(type, t, below - dir)) {
    move(g, rng, i, below - dir, -dir);
    return;
  }

  // Sideways: the flow direction, then the other way.
  const reach = DISPERSION[t];
  for (let attempt = 0; attempt < 2; attempt++) {
    const dest = spread(type, size, i, dir, reach);
    if (dest !== i) {
      move(g, rng, i, dest, dir);
      return;
    }
    dir = -dir;
  }
  // Boxed in on both sides: remember to try the other way first next time.
  flags[i] ^= FLAG_FLOW_LEFT;
}

/**
 * The farthest empty cell up to `reach` steps sideways from i in direction dir,
 * stopping early above a drop so the liquid pours over ledges. Returns i if blocked.
 */
function spread(type: Uint8Array, size: number, i: number, dir: number, reach: number): number {
  let dest = i;
  for (let k = 1; k <= reach; k++) {
    const next = i + dir * k;
    if (type[next] !== EMPTY) break;
    dest = next;
    if (type[next + size] === EMPTY) break;
  }
  return dest;
}

function move(g: Grid, rng: Rng, from: number, to: number, dir: number): void {
  swapCells(g, from, to);
  if (dir < 0) g.flags[to] |= FLAG_FLOW_LEFT;
  else g.flags[to] &= ~FLAG_FLOW_LEFT;
  shimmer(g, rng, to);
}

function shimmer(g: Grid, rng: Rng, i: number): void {
  if (rng.chance(SHIMMER_CHANCE)) g.shade[i] = rng.next() & 0xff;
}
