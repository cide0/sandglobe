import { FLAG_FLOW_LEFT, swapCells, type Grid } from '../grid';
import { DISPERSION, VISCOSITY } from '../materials';
import type { Down, Gravity } from '../motion';
import type { Rng } from '../../util/rng';
import { canEnter, move, FALL_BLOCKED } from './fall';

/** Chance that a liquid cell re-rolls its shade when it moves, so flowing water shimmers. */
const SHIMMER_CHANCE = 0.04;

/**
 * Liquids (water, ...): fall or fly like a powder, then slide diagonally, then spread
 * sideways (perpendicular to "down") up to `dispersion` cells. A lighter fluid counts
 * as room to flow into, just like air: slime that has sunk under water spreads out
 * along the bottom as it would in air, and oil spreads over water. Each cell keeps flowing
 * the same way until it is blocked (FLAG_FLOW_LEFT means towards sideB, which is left
 * when gravity points down), which levels a pool out quickly.
 * Viscosity is the chance a resting cell skips its slide or spread this tick: a thick
 * liquid still falls freely, but oozes once it lands.
 */
export function updateLiquid(g: Grid, rng: Rng, m: Gravity, d: Down, i: number, t: number): void {
  const moved = move(g, rng, m, d, i, t);
  if (moved >= 0) {
    shimmer(g, rng, moved);
    return;
  }
  if (moved !== FALL_BLOCKED) return;
  const viscosity = VISCOSITY[t];
  if (viscosity > 0 && rng.chance(viscosity)) return;

  const type = g.type;
  const flags = g.flags;
  let towardsB = (flags[i] & FLAG_FLOW_LEFT) !== 0;

  // Diagonally down, the flow direction first.
  const first = i + (towardsB ? d.diagB : d.diagA);
  if (canEnter(type, t, first)) {
    step(g, rng, i, first, towardsB);
    return;
  }
  const second = i + (towardsB ? d.diagA : d.diagB);
  if (canEnter(type, t, second)) {
    step(g, rng, i, second, !towardsB);
    return;
  }

  // Sideways: the flow direction, then the other way.
  const reach = (DISPERSION[t] * m.spread) | 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const dest = spread(type, t, i, towardsB ? d.sideB : d.sideA, d.down, reach);
    if (dest !== i) {
      step(g, rng, i, dest, towardsB);
      return;
    }
    towardsB = !towardsB;
  }
  // Boxed in on both sides: remember to try the other way first next time.
  flags[i] ^= FLAG_FLOW_LEFT;
}

/**
 * The farthest cell liquid t can flow into (empty, or a lighter fluid) up to `reach`
 * steps from i along `side`, stopping early above a drop (along `down`) so the
 * liquid pours over ledges. Returns i if blocked.
 */
function spread(
  type: Uint8Array,
  t: number,
  i: number,
  side: number,
  down: number,
  reach: number,
): number {
  let dest = i;
  for (let k = 1; k <= reach; k++) {
    const next = i + side * k;
    if (!canEnter(type, t, next)) break;
    dest = next;
    if (canEnter(type, t, next + down)) break;
  }
  return dest;
}

function step(g: Grid, rng: Rng, from: number, to: number, towardsB: boolean): void {
  swapCells(g, from, to);
  if (towardsB) g.flags[to] |= FLAG_FLOW_LEFT;
  else g.flags[to] &= ~FLAG_FLOW_LEFT;
  shimmer(g, rng, to);
}

function shimmer(g: Grid, rng: Rng, i: number): void {
  if (rng.chance(SHIMMER_CHANCE)) g.shade[i] = rng.next() & 0xff;
}
