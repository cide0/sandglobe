import { placeCell } from './brush';
import { flame } from './burning';
import { reportCreated, type SimEvents } from './events';
import { FLAG_BURNING, type Grid } from './grid';
import {
  ASH,
  BURN_LIFE,
  EMPTY,
  FAMILY,
  FAMILY_GAS,
  FAMILY_STATIC,
  FIRE,
  ROOT,
  SALT_WATER,
  SEAWEED,
  SEAWEED_SPORE,
  STEAM,
  WATER,
} from './materials';
import { ID_MASK, isGrown } from './plants';
import type { Rng } from '../util/rng';

/*
 * Plant fires. A cell of a grown plant that catches fire does not turn to flame at once:
 * it stays where it is and carries FLAG_BURNING, glowing, sending flames into the air
 * beside it and lighting the grown cells round it, until its burn time (the material's
 * burnLife) is spent. So the fire runs along the whole plant by itself: before a cell is
 * gone it has lit every neighbour, and so on down into the roots, which smoulder in the
 * soil without air and leave ash. Nothing else is lit but by the flames, so the fire never
 * goes through bare soil, and wood a player poured still burns slowly (reactions.ts).
 *
 * A cell with water beside it does not catch, and goes out if it burns. Seaweed is safe
 * anywhere in the water, also in the middle of a thick bed (tooWet).
 */

/** How hot a burning plant cell is kept (°C): it glows. */
const PLANT_FIRE_TEMP = 450;
/** What a cell put out by water cools to: too cool to catch again by itself. */
const DOUSED_TEMP = 60;
/** Chance per tick a burning cell lights the neighbour it checks (one of eight). */
const SPREAD_CHANCE = 0.8;
/** Chance per tick a burning cell sends a flame into the side it checks (one of four), if that is empty. */
const FLAME_CHANCE = 0.3;

/** True if cell i is a grown plant's own part, which burns in place (not fruit hanging on it). */
export function burnsInPlace(g: Grid, i: number): boolean {
  return FAMILY[g.type[i]] === FAMILY_STATIC && isGrown(g, i);
}

/** The cell with water in it beside cell i, or -1. */
function waterBeside(type: Uint8Array, i: number, size: number): number {
  for (let k = 0; k < 4; k++) {
    const j = k === 0 ? i - size : k === 1 ? i - 1 : k === 2 ? i + 1 : i + size;
    if (type[j] === WATER || type[j] === SALT_WATER) return j;
  }
  return -1;
}

/**
 * True if cell i is too wet to catch: water on one of its sides. Seaweed and its spores
 * are also safe in the middle of a bed: anywhere under water, or level with water that
 * only seaweed, bubbles or burnt gaps keep from it (it would flow in if it could).
 */
export function tooWet(g: Grid, i: number): boolean {
  const { type, size } = g;
  if (waterBeside(type, i, size) >= 0) return true;
  const t = type[i];
  if (t !== SEAWEED && t !== SEAWEED_SPORE) return false;
  return waterPast(type, i, -size) || waterPast(type, i, -1) || waterPast(type, i, 1);
}

/** True if water lies past the seaweed and air next to cell i, going by `step` (the glass ends it at the latest). */
function waterPast(type: Uint8Array, i: number, step: number): boolean {
  for (let j = i + step; ; j += step) {
    const t = type[j];
    if (t === WATER || t === SALT_WATER) return true;
    if (t !== SEAWEED && t !== SEAWEED_SPORE && t !== EMPTY && FAMILY[t] !== FAMILY_GAS)
      return false;
  }
}

/** Sets grown cell i alight, unless it is too wet. */
export function lightPlant(g: Grid, i: number): void {
  if ((g.flags[i] & FLAG_BURNING) !== 0 || tooWet(g, i)) return;
  g.flags[i] |= FLAG_BURNING; // its burn time is drawn on its first burning tick (life 0)
}

/** True if one of the eight cells round i is a grown cell on fire. */
export function besidePlantFire(g: Grid, i: number): boolean {
  const { type, flags } = g;
  for (let k = 0; k < 8; k++) {
    const j = i + around(k, g.size);
    if ((flags[j] & FLAG_BURNING) !== 0 && FAMILY[type[j]] === FAMILY_STATIC) return true;
  }
  return false;
}

/**
 * One tick of a burning plant cell i (run by the heat pass after the cell's heat
 * exchange): goes out if there is water beside it, boiling some of it off; otherwise
 * sends out flames and lights its neighbours, and once its burn time is spent turns
 * into a last flame, or, for a root shut in the soil, into ash.
 */
export function burnPlant(g: Grid, rng: Rng, events: SimEvents, i: number): void {
  const { type, flags, life, temp, size } = g;
  const water = waterBeside(type, i, size);
  if (water >= 0) {
    flags[i] &= ~FLAG_BURNING;
    temp[i] = DOUSED_TEMP;
    placeCell(g, water, STEAM, rng.next());
    reportCreated(events, STEAM, water);
    return;
  }
  if (temp[i] < PLANT_FIRE_TEMP) temp[i] = PLANT_FIRE_TEMP;
  const t = type[i];
  if (life[i] === 0) life[i] = BURN_LIFE[t] + rng.int((BURN_LIFE[t] >> 1) + 1) + 1;
  if (--life[i] === 0) {
    for (let k = 0; k < 8; k++) spread(g, rng, events, i, i + around(k, size));
    const m = t === ROOT && !airBeside(type, i, size) ? ASH : FIRE;
    placeCell(g, i, m, rng.next());
    reportCreated(events, m, i);
    return;
  }
  const r = rng.next();
  if ((r & 0xff) < SPREAD_CHANCE * 0x100)
    spread(g, rng, events, i, i + around((r >>> 8) & 7, size));
  if (((r >>> 11) & 0xff) < FLAME_CHANCE * 0x100) {
    const side = i + around((r >>> 19) & 3, size);
    if (type[side] === EMPTY) flame(g, rng, events, side);
  }
}

/**
 * The fire at i lights cell j if that is part of a grown plant. Down in the soil it keeps
 * to its own plant: where the roots of two plants touch, it does not cross over.
 */
function spread(g: Grid, rng: Rng, events: SimEvents, i: number, j: number): void {
  if (!isGrown(g, j)) return;
  const { type, aux } = g;
  if (type[i] === ROOT && type[j] === ROOT && ((aux[i] ^ aux[j]) & ID_MASK) !== 0) return;
  if (FAMILY[type[j]] === FAMILY_STATIC) {
    lightPlant(g, j);
    return;
  }
  // Fruit hanging on the plant: it goes up in flame.
  const burn = BURN_LIFE[type[j]];
  placeCell(g, j, FIRE, rng.next());
  g.life[j] = burn;
  reportCreated(events, FIRE, j);
}

/** Index offset of the k-th of the eight cells round one: 0 to 3 are its sides. */
function around(k: number, size: number): number {
  switch (k) {
    case 0:
      return -size;
    case 1:
      return -1;
    case 2:
      return 1;
    case 3:
      return size;
    case 4:
      return -size - 1;
    case 5:
      return -size + 1;
    case 6:
      return size - 1;
    default:
      return size + 1;
  }
}

/** True if a side of cell i is open to air (empty or gas, flames included). */
export function airBeside(type: Uint8Array, i: number, size: number): boolean {
  const u = type[i - size];
  const d = type[i + size];
  const l = type[i - 1];
  const r = type[i + 1];
  return (
    u === EMPTY ||
    d === EMPTY ||
    l === EMPTY ||
    r === EMPTY ||
    FAMILY[u] === FAMILY_GAS ||
    FAMILY[d] === FAMILY_GAS ||
    FAMILY[l] === FAMILY_GAS ||
    FAMILY[r] === FAMILY_GAS
  );
}
