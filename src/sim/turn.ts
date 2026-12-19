import { turnCreatures } from '../creatures/store';
import type { Grid } from './grid';
import { EMPTY, FAMILY, FAMILY_LIQUID } from './materials';

/*
 * Turning the contents with the glass. The sim stays upright on screen (gravity is
 * always straight down, so water always lies level), and when the globe is turned
 * its contents are carried round with it: the ball's cells are grouped into rings
 * one cell wide, each in order round the centre, and a ring turned by an angle is
 * shifted along by that share of its length. A shift only reorders a ring's cells,
 * so nothing is lost or copied, and each ring keeps the fraction of a cell it has
 * not moved yet, so the rings stay in step however slowly the globe turns.
 *
 * Everything is carried by CARRY of the turn, all together, so nothing passes
 * through anything else. Then water (any liquid) slips back on the smooth glass, down
 * to LIQUID_CARRY, but only into empty space right next to it, one cell at a time:
 * water lying against the air runs back sooner than sand, and water held by sand
 * stays where it is. No cell ever jumps over another.
 */

/** Share of the glass's turn the contents follow; the rest slips on the smooth glass. */
export const CARRY = 0.85;
/** Share of the glass's turn free water follows: it slips more than sand. */
export const LIQUID_CARRY = 0.5;

export interface Rings {
  /** Live cell indices, ring after ring outwards, each ring clockwise on screen. */
  readonly order: Int32Array;
  /** Ring k is order[start[k]] up to, not including, order[start[k + 1]]. */
  readonly start: Int32Array;
  /** Cells each ring has still to move, and its free water to slip back (under one cell either way). */
  readonly owed: Float64Array;
  readonly owedSlip: Float64Array;
  /** Scratch copies of one ring, for every per-cell array of the grid. */
  readonly scratch: {
    type: Uint8Array;
    shade: Uint8Array;
    temp: Int16Array;
    life: Uint8Array;
    vx: Float32Array;
    vy: Float32Array;
    flags: Uint8Array;
    aux: Uint32Array;
  };
}

export function createRings(g: Grid): Rings {
  const { size, mask, cx, cy } = g;
  const cells: { i: number; ring: number; angle: number }[] = [];
  let rings = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!mask[i]) continue;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const ring = Math.floor(Math.hypot(dx, dy));
      // Screen y points down, so a growing atan2 runs clockwise.
      cells.push({ i, ring, angle: Math.atan2(dy, dx) });
      rings = Math.max(rings, ring + 1);
    }
  }
  cells.sort((a, b) => a.ring - b.ring || a.angle - b.angle);
  const order = new Int32Array(cells.length);
  const start = new Int32Array(rings + 1);
  let longest = 0;
  for (let k = 0, ring = 0; k < cells.length; k++) {
    while (ring <= cells[k].ring) start[ring++] = k;
    order[k] = cells[k].i;
  }
  start[rings] = cells.length;
  for (let r = 0; r < rings; r++) longest = Math.max(longest, start[r + 1] - start[r]);
  return {
    order,
    start,
    owed: new Float64Array(rings),
    owedSlip: new Float64Array(rings),
    scratch: {
      type: new Uint8Array(longest),
      shade: new Uint8Array(longest),
      temp: new Int16Array(longest),
      life: new Uint8Array(longest),
      vx: new Float32Array(longest),
      vy: new Float32Array(longest),
      flags: new Uint8Array(longest),
      aux: new Uint32Array(longest),
    },
  };
}

/**
 * The globe just turned by `angle` radians (clockwise on screen positive): carries
 * the contents round by CARRY of it, velocities turned along with them, then lets
 * free water slip back to LIQUID_CARRY (see the note at the top).
 */
export function turnContents(g: Grid, rings: Rings, angle: number): void {
  if (angle === 0) return;
  const { start, owed, owedSlip } = rings;
  const carried = angle * CARRY;
  turnCreatures(g.creatures, g.cx, g.cy, carried);
  const c = Math.cos(carried);
  const s = Math.sin(carried);
  const slip = angle * (LIQUID_CARRY - CARRY);
  const count = owed.length;
  for (let r = 0; r < count; r++) {
    const first = start[r];
    const n = start[r + 1] - first;
    if (n === 0) continue;
    const turn = n / (2 * Math.PI);
    const due = owed[r] + carried * turn;
    const shift = Math.round(due);
    owed[r] = due - shift;
    const dueSlip = owedSlip[r] + slip * turn;
    const slipBy = Math.round(dueSlip);
    owedSlip[r] = dueSlip - slipBy;
    if (shift % n !== 0) shiftRing(g, rings, first, n, shift, c, s);
    const dir = slipBy > 0 ? 1 : -1;
    for (let k = slipBy * dir; k > 0; k--) slipRing(g, rings, first, n, dir);
  }
}

/** Copies ring cells order[first .. first + n) into the scratch arrays; returns how many are liquid. */
function copyRing(g: Grid, rings: Rings, first: number, n: number): number {
  const { order, scratch } = rings;
  const { type, shade, temp, life, vx, vy, flags, aux } = g;
  let liquids = 0;
  for (let k = 0; k < n; k++) {
    const i = order[first + k];
    const t = type[i];
    scratch.type[k] = t;
    scratch.shade[k] = shade[i];
    scratch.temp[k] = temp[i];
    scratch.life[k] = life[i];
    scratch.vx[k] = vx[i];
    scratch.vy[k] = vy[i];
    scratch.flags[k] = flags[i];
    scratch.aux[k] = aux[i];
    if (FAMILY[t] === FAMILY_LIQUID) liquids++;
  }
  return liquids;
}

/** Writes scratch place k into ring place `to`, its velocity turned by (c, s). */
function put(
  g: Grid,
  rings: Rings,
  first: number,
  k: number,
  to: number,
  c: number,
  s: number,
): void {
  const sc = rings.scratch;
  const j = rings.order[first + to];
  g.type[j] = sc.type[k];
  g.shade[j] = sc.shade[k];
  g.temp[j] = sc.temp[k];
  g.life[j] = sc.life[k];
  g.vx[j] = sc.vx[k] * c - sc.vy[k] * s;
  g.vy[j] = sc.vx[k] * s + sc.vy[k] * c;
  g.flags[j] = sc.flags[k];
  g.aux[j] = sc.aux[k];
}

/** Shifts a whole ring along by `shift` places, velocities turned by (c, s). */
function shiftRing(
  g: Grid,
  rings: Rings,
  first: number,
  n: number,
  shift: number,
  c: number,
  s: number,
): void {
  const by = ((shift % n) + n) % n;
  copyRing(g, rings, first, n);
  for (let k = 0, to = by; k < n; k++, to = to + 1 === n ? 0 : to + 1)
    put(g, rings, first, k, to, c, s);
}

/**
 * Moves every run of liquid in a ring that has an empty place just ahead of it (along
 * `dir`, ±1) on by one place; the empty place goes round to the run's tail. Runs are
 * separated by other cells, so each moves on its own.
 */
function slipRing(g: Grid, rings: Rings, first: number, n: number, dir: number): void {
  if (copyRing(g, rings, first, n) === 0) return;
  const sType = rings.scratch.type;
  for (let head = 0; head < n; head++) {
    if (FAMILY[sType[head]] !== FAMILY_LIQUID) continue;
    const ahead = (head + dir + n) % n;
    if (sType[ahead] !== EMPTY) continue;
    // The run's tail: back from the head while it is liquid (never all the way round:
    // `ahead` is empty).
    let tail = head;
    for (;;) {
      const prev = (tail - dir + n) % n;
      if (FAMILY[sType[prev]] !== FAMILY_LIQUID) break;
      tail = prev;
    }
    for (let k = tail; ; k = (k + dir + n) % n) {
      put(g, rings, first, k, (k + dir + n) % n, 1, 0);
      if (k === head) break;
    }
    put(g, rings, first, ahead, tail, 1, 0);
  }
}
