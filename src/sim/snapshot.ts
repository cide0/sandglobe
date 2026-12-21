import { placeCell } from './brush';
import { clearGrid, FLAG_ANCHORED, ROOM_TEMP, SCENE_PARAMS, type Grid } from './grid';
import { EMPTY, FLOWER, LEAVES, MATERIAL_COUNT, NEEDLES, START_TEMP, WOOD } from './materials';
import { GROWN_MARK, ID_MASK } from './plants';
import { MAX_PLANTS, PLANT_FREE } from './plantTable';
import type { Rng } from '../util/rng';
import { ADULT, FISH, FISH_VARIANTS, SPECIES_COUNT } from '../creatures/species';
import { MAX_CREATURES, S_DYING, spawnCreature } from '../creatures/store';
import { SCENE_BEACH, SCENE_FOREST, SCENE_VOLCANO, SCENE_WINTER } from '../scenes/ids';

/**
 * Snapshot format version (the first byte). 1: materials only; 2: plants too; 3: and
 * animals; 4: and the scene (its id, temperature, script state and anchored cells); 5: the
 * same, but the cells of trees without a plant record carry GROWN_MARK in their aux.
 */
const FORMAT = 5;

/** A loaded hen waits this long (30 s) before laying, and a loaded pair before a baby. */
const LOADED_COOLDOWN = 1800;

/** Fields saved per plant, after its id. */
const PLANT_BYTES = 9;

/**
 * Packs what is in the ball into bytes: the material of every live cell, in index
 * order, as runs (material byte, run length as a varint); then each live cell's aux
 * (which plant a grown cell belongs to, its growth tip or hanging fruit, or the mark of
 * a tree without a plant record) as runs of
 * (varint value, varint length), nearly all one long run of 0; then the plants
 * themselves. Settled globes are long runs, so this is small, and it compresses
 * well. Shades, velocities, temperatures and timers are not kept: a loaded globe is
 * at rest and its grains get fresh shades (flowers keep their colour, from aux).
 * Layout: format byte, grid size (2 bytes, little-endian), the material runs, the
 * aux runs, a plant count byte, then per plant its id and PLANT_BYTES fields, then
 * a count byte of eggs and animals and per one: species, stage, x and y in eighths
 * of a cell (2 bytes each), a bits byte (1 facing right, 2 holding an acorn, bits
 * 2–7 its variant: a fish's form and colour; older globes have 0 there) and its
 * age in ticks (varint). They load standing still, at whatever they were doing.
 * Then the scene: its id, its temperature (a signed byte), its script's timer (a
 * zigzag varint), its SCENE_PARAMS points (2 bytes each, signed little-endian), and
 * which live cells are anchored, as alternating run lengths (varints) starting
 * with a run of loose cells.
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

  const c = g.creatures;
  const slots: number[] = [];
  for (let k = 0; k < MAX_CREATURES; k++) {
    if (c.species[k] !== 0 && c.state[k] !== S_DYING) slots.push(k);
  }
  out.push(slots.length);
  for (const k of slots) {
    const x = Math.max(0, Math.min(0xffff, Math.round(c.x[k] * 8)));
    const y = Math.max(0, Math.min(0xffff, Math.round(c.y[k] * 8)));
    out.push(c.species[k], c.stage[k], x & 0xff, x >> 8, y & 0xff, y >> 8);
    out.push((c.facing[k] > 0 ? 1 : 0) | (c.carry[k] ? 2 : 0) | ((c.variant[k] & 63) << 2));
    pushVarint(out, c.age[k]);
  }

  const sc = g.scene;
  out.push(sc.id, sc.ambient & 0xff);
  pushVarint(out, sc.timer >= 0 ? sc.timer * 2 : -sc.timer * 2 - 1);
  for (let k = 0; k < SCENE_PARAMS; k++) out.push(sc.params[k] & 0xff, (sc.params[k] >> 8) & 0xff);
  const flags = g.flags;
  let anchored = false;
  run = 0;
  for (let i = 0; i < flags.length; i++) {
    if (mask[i] === 0) continue;
    if (((flags[i] & FLAG_ANCHORED) !== 0) === anchored) {
      run++;
      continue;
    }
    pushVarint(out, run);
    anchored = !anchored;
    run = 1;
  }
  pushVarint(out, run);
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
 * Fills the ball from a snapshot made by encodeGlobe (or an older one: format 1
 * has no plants, format 2 no animals, format 3 no scene; before 5, trees are marked as
 * grown here). Unknown materials (from a newer version) load as empty.
 * Returns false, leaving the ball empty, if the snapshot is damaged or for another
 * grid size.
 */
export function decodeGlobe(g: Grid, bytes: Uint8Array, rng: Rng): boolean {
  if (!readGlobe(g, bytes, rng)) return false;
  if (bytes[0] < 5) markTrees(g);
  return true;
}

/**
 * A globe from before GROWN_MARK does not say which leaves are a scene's tree and which the
 * player poured. Animals passed through all of them then, so all leaves and needles that
 * belong to no plant are marked as grown (else a crown would shut animals in), and in a
 * scene that has trees so is the wood that hangs together with them: the trunks. Wood
 * without leaves (a door, a roof, a snowman's arms) stays solid.
 */
function markTrees(g: Grid): void {
  const { type, aux, size } = g;
  const sc = g.scene.id;
  const trunks =
    sc === SCENE_FOREST || sc === SCENE_BEACH || sc === SCENE_VOLCANO || sc === SCENE_WINTER;
  const marked: number[] = [];
  for (let i = 0; i < type.length; i++) {
    if ((type[i] !== LEAVES && type[i] !== NEEDLES) || (aux[i] & ID_MASK) !== 0) continue;
    aux[i] = GROWN_MARK;
    if (trunks) marked.push(i);
  }
  for (let i = marked.pop(); i !== undefined; i = marked.pop()) {
    for (let dy = -size; dy <= size; dy += size) {
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy + dx;
        if (type[j] !== WOOD || (aux[j] & (ID_MASK | GROWN_MARK)) !== 0) continue;
        aux[j] = GROWN_MARK;
        marked.push(j);
      }
    }
  }
}

function readGlobe(g: Grid, bytes: Uint8Array, rng: Rng): boolean {
  clearGrid(g);
  const format = bytes[0];
  if (
    bytes.length < 3 ||
    format < 1 ||
    format > FORMAT ||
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
    p.colour[id] = bytes[r.p++] & 0x7f; // colour (low 3 bits) and form (bits 4–6), or an oak's height
    p.water[id] = bytes[r.p++] / 255;
    p.made[id] = bytes[r.p++];
    p.peak[id] = bytes[r.p] | (bytes[r.p + 1] << 8);
    r.p += 2;
    p.dry[id] = bytes[r.p++] << 4;
    p.age[id] = 1000; // long past sprouting
  }
  if (format === 2) return true;

  if (r.p >= bytes.length) return fail(g);
  const n = bytes[r.p++];
  const c = g.creatures;
  for (let k = 0; k < n; k++) {
    if (r.p + 7 > bytes.length) return fail(g);
    const species = bytes[r.p];
    const stage = bytes[r.p + 1];
    const x = (bytes[r.p + 2] | (bytes[r.p + 3] << 8)) / 8;
    const y = (bytes[r.p + 4] | (bytes[r.p + 5] << 8)) / 8;
    const bits = bytes[r.p + 6];
    r.p += 7;
    const age = readVarint(bytes, r);
    if (age < 0) return fail(g);
    // Unknown species (from a newer version) are left out.
    if (species === 0 || species >= SPECIES_COUNT || stage > ADULT) continue;
    const s = spawnCreature(c, species, stage, x, y, (bits & 1) !== 0);
    if (s < 0) continue;
    c.age[s] = age;
    c.carry[s] = (bits & 2) !== 0 ? 1 : 0;
    c.variant[s] = species === FISH && bits >> 2 < FISH_VARIANTS ? bits >> 2 : 0;
    c.cooldown[s] = LOADED_COOLDOWN;
  }
  if (format === 3) return true;

  if (r.p + 2 > bytes.length) return fail(g);
  const sc = g.scene;
  sc.id = bytes[r.p++];
  sc.ambient = (bytes[r.p++] << 24) >> 24;
  const timer = readVarint(bytes, r);
  if (timer < 0 || r.p + SCENE_PARAMS * 2 > bytes.length) return fail(g);
  sc.timer = timer % 2 === 0 ? timer / 2 : -(timer + 1) / 2;
  for (let k = 0; k < SCENE_PARAMS; k++) {
    sc.params[k] = bytes[r.p] | (bytes[r.p + 1] << 8);
    r.p += 2;
  }
  const flags = g.flags;
  let anchored = false;
  i = 0;
  live = 0;
  while (live < g.liveCount) {
    const run = readVarint(bytes, r);
    if (run < 0) return fail(g);
    for (let k = 0; k < run; k++) {
      while (i < flags.length && mask[i] === 0) i++;
      if (i >= flags.length) return fail(g);
      if (anchored && type[i] !== EMPTY) flags[i] |= FLAG_ANCHORED;
      i++;
      live++;
    }
    anchored = !anchored;
  }
  // A cold ball's cells load at its temperature (lava and snow keep their own).
  if (sc.ambient !== ROOM_TEMP) {
    const temp = g.temp;
    for (let j = 0; j < type.length; j++) {
      if (mask[j] === 1 && START_TEMP[type[j]] === ROOM_TEMP) temp[j] = sc.ambient;
    }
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
