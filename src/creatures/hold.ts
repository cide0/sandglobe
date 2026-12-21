import { bodyH, bodyW, EGG } from './species';
import { MAX_CREATURES, S_DYING, S_HELD, S_IDLE, S_TUMBLE, type Creatures } from './store';

/*
 * The player's hand: picking up an animal, dragging it about and letting it go. One
 * animal at a time (Creatures.hold). The pointer only says where it is, in cells;
 * the animals' tick moves the held one after it (held() in update.ts), so it never
 * goes through anything. Whatever frees its slot or kills it ends the hold, so a
 * hold never passes to a newcomer in the same slot.
 */

/** Share of the drag's speed an animal keeps when let go, and the most it keeps (cells per tick). */
const THROW_SHARE = 0.5;
const THROW_MAX = 1.5;
/** Let go faster than this (cells per tick), it tumbles; slower, it just drops. */
const THROW_TUMBLE = 0.4;

/**
 * The animal a press at (x, y) (in cells) picks up, or -1: one whose body is within
 * `margin` cells of it, or whose middle is within `reach`. The nearest body wins, and
 * of two under the pointer the one with the nearer middle. Never an egg or a dying one.
 */
export function pickCreature(
  c: Creatures,
  x: number,
  y: number,
  margin: number,
  reach: number,
): number {
  let best = -1;
  let bestGap = 0;
  let bestMid = 0;
  for (let k = 0; k < MAX_CREATURES; k++) {
    const sp = c.species[k];
    if (sp === 0 || c.stage[k] === EGG || c.state[k] === S_DYING) continue;
    const w = bodyW(sp, c.stage[k]);
    const h = bodyH(sp, c.stage[k]);
    // The body's edges as points (cell x covers x to x + 1).
    const left = Math.round(c.x[k]) - (w >> 1);
    const bottom = Math.round(c.y[k]) + 1;
    const mid = Math.hypot(x - (left + w / 2), y - (bottom - h / 2));
    const gap = Math.hypot(
      Math.max(left - x, 0, x - (left + w)),
      Math.max(bottom - h - y, 0, y - bottom),
    );
    if (gap > margin && mid > reach) continue;
    if (best < 0 || gap < bestGap || (gap === bestGap && mid < bestMid)) {
      best = k;
      bestGap = gap;
      bestMid = mid;
    }
  }
  return best;
}

/** Picks up animal k with the pointer at (x, y); it keeps its place under the pointer. */
export function grab(c: Creatures, k: number, x: number, y: number): void {
  letGo(c);
  const h = c.hold;
  h.slot = k;
  h.x = c.x[k];
  h.y = c.y[k];
  h.dx = h.x - x;
  h.dy = h.y - y;
  c.state[k] = S_HELD;
  c.vx[k] = 0;
  c.vy[k] = 0;
  c.spin[k] = 0;
  c.roll[k] = 0;
}

/** The pointer is at (x, y) now: the held animal, if there still is one, goes after it. */
export function moveHold(c: Creatures, x: number, y: number): void {
  const h = c.hold;
  h.x = x + h.dx;
  h.y = y + h.dy;
}

/** Lets go of the held animal, if any: it falls, or flies a little way if it was flung. */
export function letGo(c: Creatures): void {
  const k = c.hold.slot;
  if (k < 0) return;
  c.hold.slot = -1;
  const speed = Math.hypot(c.vx[k], c.vy[k]) * THROW_SHARE;
  const keep = speed > THROW_MAX ? (THROW_SHARE * THROW_MAX) / speed : THROW_SHARE;
  c.vx[k] *= keep;
  c.vy[k] *= keep;
  c.state[k] = speed > THROW_TUMBLE ? S_TUMBLE : S_IDLE;
  c.timer[k] = 30;
  c.still[k] = 0;
}
