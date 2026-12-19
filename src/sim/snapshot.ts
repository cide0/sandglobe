import { placeCell } from './brush';
import { clearGrid, type Grid } from './grid';
import { EMPTY, MATERIAL_COUNT } from './materials';
import type { Rng } from '../util/rng';

/** Snapshot format version (the first byte). */
const FORMAT = 1;

/**
 * Packs what is in the ball into bytes: the material of every live cell, in index
 * order, as runs (material byte, run length as a varint). Settled globes are long
 * runs, so this is small, and it compresses well. Shades, velocities and timers are
 * not kept: a loaded globe is at rest and its grains get fresh shades.
 * Layout: format byte, grid size (2 bytes, little-endian), then the runs.
 */
export function encodeGlobe(g: Grid): Uint8Array {
  const { type, mask, size } = g;
  const out: number[] = [FORMAT, size & 0xff, size >> 8];
  let run = 0;
  let cur = -1;
  for (let i = 0; i < type.length; i++) {
    if (mask[i] === 0) continue;
    const t = type[i];
    if (t === cur) {
      run++;
      continue;
    }
    if (run > 0) pushRun(out, cur, run);
    cur = t;
    run = 1;
  }
  if (run > 0) pushRun(out, cur, run);
  return Uint8Array.from(out);
}

function pushRun(out: number[], material: number, run: number): void {
  out.push(material);
  let n = run;
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n);
}

/**
 * Fills the ball from a snapshot made by encodeGlobe. Unknown materials (from a newer
 * version) load as empty. Returns false, leaving the ball empty, if the snapshot is
 * damaged or for another grid size.
 */
export function decodeGlobe(g: Grid, bytes: Uint8Array, rng: Rng): boolean {
  clearGrid(g);
  if (bytes.length < 3 || bytes[0] !== FORMAT || (bytes[1] | (bytes[2] << 8)) !== g.size) {
    return false;
  }
  const { type, mask } = g;
  let i = 0;
  let p = 3;
  while (p < bytes.length) {
    const t = bytes[p++];
    let run = 0;
    let shift = 0;
    let b: number;
    do {
      if (p >= bytes.length) return fail(g);
      b = bytes[p++];
      run += (b & 0x7f) * 2 ** shift;
      shift += 7;
    } while (b & 0x80);
    const m = t < MATERIAL_COUNT && t > 1 ? t : EMPTY;
    for (let k = 0; k < run; k++) {
      while (i < type.length && mask[i] === 0) i++;
      if (i >= type.length) return fail(g);
      if (m !== EMPTY) placeCell(g, i, m, rng.next());
      i++;
    }
  }
  return true;
}

function fail(g: Grid): boolean {
  clearGrid(g);
  return false;
}
