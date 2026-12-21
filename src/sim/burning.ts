import { placeCell } from './brush';
import { reportCreated, type SimEvents } from './events';
import { FLAG_BURNING, type Grid } from './grid';
import { BURN_LIFE, EMPTY, FIRE, POOL_FIRE, SMOKE, SPARK } from './materials';
import type { Rng } from '../util/rng';

/*
 * Pool fires. A burning liquid (oil) does not all turn to fire at once: only the cells
 * open to the air above it burn. A burning cell stays liquid (it still flows and floats)
 * and carries FLAG_BURNING; it is kept hot, sends flames up into the air over it, lights
 * the open cells beside it, and after a few seconds is burnt away, which bares the cell
 * under it to the air and the flames. So a lit pool burns across its surface quickly and
 * down through its depth slowly, layer by layer. A burning cell that something covers
 * goes out: if it was oil flowing over it, the fire moves up onto that.
 *
 * On a fire cell FLAG_BURNING marks a flame from a pool fire (or off a burning plant,
 * plantFire.ts, whose ash comes from the plant itself): it leaves less smoke than
 * fire does, and never ash (light ash would float on the oil and smother it). See gas.ts.
 */

/** How hot a burning surface cell is kept (°C): it glows and warms what is near. */
export const POOL_FIRE_TEMP = 450;
/** Extra burn time, up to this many ticks, on top of the material's burnLife. */
const BURN_SPREAD = 80;
/** Chance per tick a burning cell sends a flame into the air right above it. */
export const FLAME_CHANCE = 0.3;
/** Share of the times a fire leaves smoke that a pool flame does: a pool fire is not to fill the ball. */
export const POOL_SMOKE = 0.12;
/** A pool flame's life in ticks: this plus up to FLAME_SPREAD more. */
const FLAME_LIFE = 6;
const FLAME_SPREAD = 10;
/** Chance per tick a burning cell lights the neighbour it checks (if that one can burn). */
const SPREAD_CHANCE = 0.6;

/**
 * True if cell i of a pool lies open to the air: an empty cell or a flame beside it.
 * Stricter than any gas, so a bubble of steam rising through a hot pool lights nothing.
 */
export function openToAir(type: Uint8Array, i: number, size: number): boolean {
  const u = type[i - size];
  const d = type[i + size];
  const l = type[i - 1];
  const r = type[i + 1];
  return (
    u === EMPTY ||
    l === EMPTY ||
    r === EMPTY ||
    d === EMPTY ||
    u === FIRE ||
    l === FIRE ||
    r === FIRE ||
    d === FIRE ||
    u === SMOKE ||
    u === SPARK
  );
}

/** True if a flame or a spark touches cell i: a pool open to it catches at once. */
export function touchesFlame(type: Uint8Array, i: number, size: number): boolean {
  const u = type[i - size];
  const d = type[i + size];
  const l = type[i - 1];
  const r = type[i + 1];
  return (
    u === FIRE ||
    l === FIRE ||
    r === FIRE ||
    d === FIRE ||
    u === SPARK ||
    l === SPARK ||
    r === SPARK ||
    d === SPARK
  );
}

/** Sets pool cell i alight if it lies open to the air; returns whether it burns. */
export function lightSurface(g: Grid, i: number): boolean {
  if ((g.flags[i] & FLAG_BURNING) !== 0) return true;
  if (!openToAir(g.type, i, g.size)) return false;
  g.flags[i] |= FLAG_BURNING; // its burn time is drawn on its first burning tick (life 0)
  if (g.temp[i] < POOL_FIRE_TEMP) g.temp[i] = POOL_FIRE_TEMP;
  return true;
}

/**
 * One tick of a burning pool cell i (run by the heat pass after the cell's heat
 * exchange): goes out if covered (handing its fire up to the pool over it); otherwise stays hot, sends up a flame, lights one
 * neighbour, and once its burn time is spent turns into a flame itself.
 */
export function burnSurface(g: Grid, rng: Rng, events: SimEvents, i: number): void {
  const { type, flags, life, temp, size } = g;
  const t = type[i];
  if (!openToAir(type, i, size)) {
    // Covered: the fire stays on the surface, on whatever pool flowed over it (the top
    // row of a pool keeps shuffling), and this cell goes out. Its burn time so far stays
    // in life, for when it is bared again.
    flags[i] &= ~FLAG_BURNING;
    const up = i - size;
    if (POOL_FIRE[type[up]] === 1 && lightSurface(g, up)) return;
    if (POOL_FIRE[type[up - 1]] === 1 && lightSurface(g, up - 1)) return;
    if (POOL_FIRE[type[up + 1]] === 1) lightSurface(g, up + 1);
    return;
  }
  if (temp[i] < POOL_FIRE_TEMP) temp[i] = POOL_FIRE_TEMP;
  if (life[i] === 0) life[i] = BURN_LIFE[t] + rng.int(BURN_SPREAD + 1);
  if (--life[i] === 0) {
    // Burnt away: what is left of it goes up as a flame.
    flame(g, rng, events, i);
    return;
  }

  const r = rng.next();
  const up = i - size;
  if (type[up] === EMPTY && (r & 0xffff) < FLAME_CHANCE * 0x10000) flame(g, rng, events, up);

  // Light one of the eight neighbours: along the surface, and down a sloping edge.
  const k = (r >>> 16) & 7;
  const j =
    k === 0
      ? i - 1
      : k === 1
        ? i + 1
        : k === 2
          ? i - size - 1
          : k === 3
            ? i - size + 1
            : k === 4
              ? i + size - 1
              : k === 5
                ? i + size + 1
                : k === 6
                  ? i - size
                  : i + size;
  if (POOL_FIRE[type[j]] === 1 && (flags[j] & FLAG_BURNING) === 0 && rng.chance(SPREAD_CHANCE)) {
    lightSurface(g, j);
  }
}

/** Puts a short flame that leaves no ash into cell i (off a pool, or a plant: plantFire.ts). */
export function flame(g: Grid, rng: Rng, events: SimEvents, i: number): void {
  placeCell(g, i, FIRE, rng.next());
  g.flags[i] |= FLAG_BURNING;
  g.life[i] = FLAME_LIFE + rng.int(FLAME_SPREAD + 1);
  reportCreated(events, FIRE, i);
}
