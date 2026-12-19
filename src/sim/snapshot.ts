import { placeCell } from './brush';
import { clearGrid, type Grid } from './grid';
import { EMPTY, FLOWER, MATERIAL_COUNT } from './materials';
import { MAX_PLANTS, PLANT_FREE } from './plantTable';
import type { Rng } from '../util/rng';

/** Snapshot format version (the first byte). 1: materials only; 2: plants too. */
const FORMAT = 2;

/** Fields saved per plant, after its id. */
const PLANT_BYTES = 9;

/**
 * Packs what is in the ball into bytes: the material of every live cell, in index
 * order, as runs (material byte, run length as a varint); then each live cell's aux
 * (which plant a grown cell belongs to, its growth tip or hanging fruit) as runs of
 * (varint value, varint length), nearly all one long run of 0; then the plants
 * themselves. Settled globes are long runs, so this is small, and it compresses
 * well. Shades, velocities, temperatures and timers are not kept: a loaded globe is
 * at rest and its grains get fresh shades (flowers keep their colour, from aux).
 * Layout: format byte, grid size (2 bytes, little-endian), the material runs, the
 * aux runs, a plant count byte, then per plant its id and PLANT_BYTES fields.
 */
export function encodeGlobe(g: Grid): Uint8Array {
  const { type, aux, mask, size } = g;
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

  run = 0;
  cur = -1;
  for (let i = 0; i < aux.length; i++) {
    if (mask[i] === 0) continue;
    const a = aux[i];
    if (a === cur) {
      run++;
      continue;
    }
    if (run > 0) {
      pushVarint(out, cur);
      pushVarint(out, run);
    }
    cur = a;
    run = 1;
  }
  if (run > 0) {
    pushVarint(out, cur);
    pushVarint(out, run);
  }

  const p = g.plants;
  const ids: number[] = [];
  for (let id = 1; id < MAX_PLANTS; id++) if (p.state[id] !== PLANT_FREE) ids.push(id);
  out.push(ids.length);
  for (const id of ids) {
    out.push(
      id,
      p.species[id],
      p.state[id],
      p.up[id],
      p.colour[id],
      Math.round(p.water[id] * 255),
      p.made[id],
      p.peak[id] & 0xff,
      p.peak[id] >> 8,
      Math.min(255, p.dry[id] >> 4),
    );
  }
  return Uint8Array.from(out);
}

function pushRun(out: number[], material: number, run: number): void {
  out.push(material);
  pushVarint(out, run);
}

function pushVarint(out: number[], value: number): void {
  let n = value;
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

/**
 * Fills the ball from a snapshot made by encodeGlobe (or an older format-1 one,
 * which has no plants). Unknown materials (from a newer version) load as empty.
 * Returns false, leaving the ball empty, if the snapshot is damaged or for another
 * grid size.
 */
export function decodeGlobe(g: Grid, bytes: Uint8Array, rng: Rng): boolean {
  clearGrid(g);
  const format = bytes[0];
  if (
    bytes.length < 3 ||
    (format !== 1 && format !== 2) ||
    (bytes[1] | (bytes[2] << 8)) !== g.size
  ) {
    return false;
  }
  const { type, aux, mask } = g;
  const r = { p: 3 };
  let i = 0;
  let live = 0;
  while (format === 1 ? r.p < bytes.length : live < g.liveCount) {
    const t = bytes[r.p++];
    const run = readVarint(bytes, r);
    if (run < 0) return fail(g);
    const m = t < MATERIAL_COUNT && t > 1 ? t : EMPTY;
    for (let k = 0; k < run; k++) {
      while (i < type.length && mask[i] === 0) i++;
      if (i >= type.length) return fail(g);
      if (m !== EMPTY) placeCell(g, i, m, rng.next());
      i++;
      live++;
    }
  }
  if (format === 1) return true;

  i = 0;
  live = 0;
  while (live < g.liveCount) {
    const a = readVarint(bytes, r);
    const run = readVarint(bytes, r);
    if (a < 0 || run < 0 || a > 0xffffffff) return fail(g);
    for (let k = 0; k < run; k++) {
      while (i < aux.length && mask[i] === 0) i++;
      if (i >= aux.length) return fail(g);
      if (type[i] !== EMPTY) {
        aux[i] = a;
        if (type[i] === FLOWER) g.shade[i] = (a >>> 20) & 15; // the flower's colour
      }
      i++;
      live++;
    }
  }

  const p = g.plants;
  if (r.p >= bytes.length) return fail(g);
  const count = bytes[r.p++];
  if (r.p + count * (PLANT_BYTES + 1) > bytes.length) return fail(g);
  for (let k = 0; k < count; k++) {
    const id = bytes[r.p++];
    if (id === 0) return fail(g);
    p.species[id] = bytes[r.p++];
    p.state[id] = bytes[r.p++];
    p.up[id] = bytes[r.p++] & 7;
    p.colour[id] = bytes[r.p++] & 3;
    p.water[id] = bytes[r.p++] / 255;
    p.made[id] = bytes[r.p++];
    p.peak[id] = bytes[r.p] | (bytes[r.p + 1] << 8);
    r.p += 2;
    p.dry[id] = bytes[r.p++] << 4;
    p.age[id] = 1000; // long past sprouting
  }
  return true;
}

/** Reads a varint at r.p, moving r.p on; -1 if the bytes run out. */
function readVarint(bytes: Uint8Array, r: { p: number }): number {
  let value = 0;
  let scale = 1;
  let b: number;
  do {
    if (r.p >= bytes.length) return -1;
    b = bytes[r.p++];
    value += (b & 0x7f) * scale;
    scale *= 128;
  } while (b & 0x80);
  return value;
}

function fail(g: Grid): boolean {
  clearGrid(g);
  return false;
}
