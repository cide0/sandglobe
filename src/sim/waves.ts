import { swapCells, type Grid } from './grid';
import { EMPTY, FAMILY, FAMILY_LIQUID } from './materials';
import { WEIGHTLESS, type Gravity } from './motion';

/*
 * Waves. The cell rules only move water at its surface, a cell at a time, so on
 * their own a pool cannot flow to one side as a body: a shake throws a few drops
 * and the rest sits still. This adds the body's flow, as a row of columns joined by
 * pipes (the "virtual pipes" shallow-water model): the flow between two neighbouring
 * columns speeds up with the difference in their surface heights and with the
 * sideways part of effective gravity, keeps its momentum, and fades slowly. Water
 * moves along it by single surface cells hopping to the top of the next column, so
 * a pool tilts, runs up the glass, sloshes back and settles, and no cell ever jumps
 * further than one column over and MAX_STEP rows up or down.
 */

/**
 * Deepest water counted as a pipe's cross-section: deeper is no faster. Waves run
 * at about √(gravity × depth) columns per tick, so this sets their top speed
 * (√(0.15 × 32) ≈ 2.2), and SUBSTEPS keeps each substep under one column.
 */
export const WAVE_DEPTH = 32;
export const SUBSTEPS = 4;
/** Share of a pipe's flow kept each tick: the waves die away in a few swings. */
export const WAVE_DAMPING = 0.97;
/** Most cells a pipe moves in one tick. */
export const MAX_FLOW = 32;
/** Highest step (in cells) up or down that water hops to the next column. */
export const MAX_STEP = 8;
/**
 * Each substep a flow moves this share of the way towards the mean of its two
 * neighbours' flows (viscosity): long waves keep going, but neighbouring columns
 * never trade water back and forth, which would grow the surface into spikes.
 */
export const WAVE_VISCOSITY = 0.25;
/** The slope one stray surface cell makes over four columns: less than this is noise. */
const NOISE = 0.3;
/** A flow weaker than this, in cells per tick, stops: a still pool lies still. */
const MIN_FLOW = 0.04;

export interface Waves {
  /** Flow from column x to column x + 1, in cells per tick. */
  readonly flow: Float32Array;
  /** The part of a cell each pipe has still to move. */
  readonly owed: Float32Array;
  /** Per column: its top liquid surface row (-1 if none), the depth and material there. */
  readonly top: Int16Array;
  readonly depth: Int16Array;
  readonly material: Uint8Array;
}

export function createWaves(size: number): Waves {
  return {
    flow: new Float32Array(size),
    owed: new Float32Array(size),
    top: new Int16Array(size),
    depth: new Int16Array(size),
    material: new Uint8Array(size),
  };
}

/**
 * One tick of the waves: finds each column's resting liquid surface, updates the
 * flows from the effective gravity (gravity plus the shake push) and moves the
 * whole cells they add up to. `leftFirst` alternates the order, so neither way is
 * favoured.
 */
export function stepWaves(g: Grid, wv: Waves, m: Gravity, leftFirst: boolean): void {
  const { type, size } = g;
  const { flow, owed, top, depth, material } = wv;

  // Each column's top resting body of liquid: its first liquid run from the top
  // with air above it and something under it (not a drop still falling).
  for (let x = 0; x < size; x++) {
    top[x] = -1;
    for (let y = 1; y < size - 1; y++) {
      const t = type[y * size + x];
      if (FAMILY[t] !== FAMILY_LIQUID) continue;
      let end = y;
      while (end + 1 < size && type[(end + 1) * size + x] === t) end++;
      if (type[(y - 1) * size + x] === EMPTY && type[(end + 1) * size + x] !== EMPTY) {
        top[x] = y;
        depth[x] = end - y + 1;
        material[x] = t;
        break;
      }
      y = end;
    }
  }

  const ex = m.gx + m.px;
  const ey = m.gy + m.py;
  const upright = ey > WEIGHTLESS;
  // The slope (in rows per column) at which the surface lies level for gravity
  // alone, and the push towards x + 1 that the shake adds on top.
  let levelSlope = m.gy > WEIGHTLESS ? -m.gx / m.gy : 0;
  if (levelSlope > MAX_STEP) levelSlope = MAX_STEP;
  else if (levelSlope < -MAX_STEP) levelSlope = -MAX_STEP;
  const shake = ey * levelSlope + ex;
  const damping = Math.pow(WAVE_DAMPING, 1 / SUBSTEPS);
  for (let sub = 0; sub < SUBSTEPS; sub++) {
    // Flows. Water's height is -top, so a column higher than its right-hand
    // neighbour pushes right, and so does gravity's sideways part ex.
    let before = 0; // the previous pipe's flow before this substep changed it
    for (let x = 0; x < size - 1; x++) {
      const a = top[x];
      const b = top[x + 1];
      const own = flow[x];
      if (!upright || a < 0 || b < 0 || material[x] !== material[x + 1]) {
        flow[x] = 0;
        owed[x] = 0;
        before = 0;
        continue;
      }
      const d0 = depth[x];
      const d1 = depth[x + 1];
      let section = d0 < d1 ? d0 : d1;
      if (section > WAVE_DEPTH) section = WAVE_DEPTH;
      // The slope, over four columns where it can be (two either side of the
      // pipe), so the cell rules' one-cell surface noise averages out.
      let slope = b - a;
      let dead = 1;
      if (x > 0 && x + 2 < size) {
        const a0 = top[x - 1];
        const b1 = top[x + 2];
        if (
          a0 >= 0 &&
          b1 >= 0 &&
          material[x - 1] === material[x] &&
          material[x + 2] === material[x]
        ) {
          slope = (b + b1 - a - a0) / 4;
          dead = NOISE;
        }
      }
      // How far the surface is from level, less what one stray cell makes (so a
      // pool at rest lies still), plus the shake's push.
      let off = slope - levelSlope;
      off = off > dead ? off - dead : off < -dead ? off + dead : 0;
      if (off > MAX_STEP) off = MAX_STEP;
      else if (off < -MAX_STEP) off = -MAX_STEP;
      const push = ey * off + shake;
      const next = x + 1 < size - 1 ? flow[x + 1] : 0;
      let f = own + WAVE_VISCOSITY * ((before + next) / 2 - own);
      f = f * damping + (section * push) / SUBSTEPS;
      if (f > MAX_FLOW) f = MAX_FLOW;
      else if (f < -MAX_FLOW) f = -MAX_FLOW;
      if (f < MIN_FLOW && f > -MIN_FLOW) f = 0;
      flow[x] = f;
      before = own;
    }

    // Move the whole cells: each one the donor's top cell, onto the receiver's top.
    for (let k = 0; k < size - 1; k++) {
      const x = leftFirst ? k : size - 2 - k;
      const f = flow[x];
      if (f === 0) continue;
      let due = owed[x] + f / SUBSTEPS;
      const n = due > 0 ? Math.floor(due) : Math.ceil(due);
      due -= n;
      const from = n > 0 ? x : x + 1;
      const to = n > 0 ? x + 1 : x;
      let left = n > 0 ? n : -n;
      let blocked = false;
      while (left > 0) {
        if (depth[from] <= 1 || top[to] <= 0) {
          blocked = true;
          break;
        }
        const dest = (top[to] - 1) * size + to;
        const td = type[dest];
        if (td !== EMPTY) {
          // The glass or a grain stops the flow; a drop landing there only delays it.
          if (FAMILY[td] !== FAMILY_LIQUID) blocked = true;
          else due = 0;
          break;
        }
        // A step steeper than MAX_STEP either way waits: over a ledge the cell rules
        // pour the water down, so no cell ever hops further than that.
        const rise = top[from] - (top[to] - 1);
        if (rise > MAX_STEP || rise < -MAX_STEP) {
          due = 0;
          break;
        }
        swapCells(g, top[from] * size + from, dest);
        g.vx[dest] = 0;
        g.vy[dest] = 0;
        top[from]++;
        depth[from]--;
        top[to]--;
        depth[to]++;
        left--;
      }
      if (blocked) {
        // Nothing to give or nowhere to go: the flow stops here, and the wave reflects.
        flow[x] = 0;
        due = 0;
      }
      owed[x] = due;
    }
  }
}
