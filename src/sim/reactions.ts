import { placeCell } from './brush';
import { emptyCell, type Grid } from './grid';
import { reportCreated, type SimEvents } from './events';
import { DIRT, EMPTY, LAVA, MATERIAL_COUNT, MUD, SNOW, STEAM, STONE, WATER } from './materials';
import type { Rng } from '../util/rng';

/**
 * Contact reactions: when a cell of material `a` touches one of `b`, with `chance` per
 * check, a becomes `toA` and b becomes `toB` (EMPTY removes it). Each tick every
 * reactive cell checks one random neighbour of its four, so reactions spread through
 * a mass over a few ticks instead of all at once. Every material a reaction makes is
 * reported in events.ts, which is how discoveries unlock.
 *
 * M4 has only the first few rows; M5 adds the full table and the temperature field.
 */
export interface Reaction {
  readonly a: number;
  readonly b: number;
  readonly chance: number;
  readonly toA: number;
  readonly toB: number;
}

export const REACTIONS: readonly Reaction[] = [
  // Lava meets water: the lava sets to stone, the water flashes to steam.
  { a: LAVA, b: WATER, chance: 0.35, toA: STONE, toB: STEAM },
  // Lava melts snow into water (which then cools the lava, above).
  { a: LAVA, b: SNOW, chance: 0.25, toA: LAVA, toB: WATER },
  // Dirt soaks up water and turns to mud.
  { a: DIRT, b: WATER, chance: 0.02, toA: MUD, toB: EMPTY },
];

/*
 * Lookup tables for the hot loop. PAIR[t * N + u] is 1 + (the reaction's row × 2),
 * plus 1 more if t is the row's b, or 0 when t and u do not react.
 */
const N = MATERIAL_COUNT;
const PAIR = new Uint16Array(N * N);
/** 1 if the material takes part in any reaction. */
const REACTIVE = new Uint8Array(N);
const CHANCE = new Float32Array(REACTIONS.length);
const TO_A = new Uint8Array(REACTIONS.length);
const TO_B = new Uint8Array(REACTIONS.length);
REACTIONS.forEach((r, k) => {
  PAIR[r.a * N + r.b] = 1 + k * 2;
  PAIR[r.b * N + r.a] = 2 + k * 2;
  REACTIVE[r.a] = 1;
  REACTIVE[r.b] = 1;
  CHANCE[k] = r.chance;
  TO_A[k] = r.toA;
  TO_B[k] = r.toB;
});

/**
 * One reaction pass over the ball at sim tick `tick`. The neighbour each cell checks
 * comes from a hash of the cell and the tick, so the random generator is only used
 * when two cells can react: a globe with nothing reactive in contact plays out exactly
 * as it would without this pass.
 */
export function react(g: Grid, rng: Rng, events: SimEvents, tick: number): void {
  const { type, rowMin, rowMax, size } = g;
  const salt = Math.imul(tick, 0x632be5ab);
  for (let y = 0; y < size; y++) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    for (let i = y * size + x0, end = y * size + x1; i <= end; i++) {
      const t = type[i];
      if (REACTIVE[t] === 0) continue;
      const dir = Math.imul(i ^ salt, 0x9e3779b1) >>> 30;
      const j = dir === 0 ? i - size : dir === 1 ? i + 1 : dir === 2 ? i + size : i - 1;
      const p = PAIR[t * N + type[j]];
      if (p === 0) continue;
      const k = (p - 1) >> 1;
      if (rng.float() >= CHANCE[k]) continue;
      // Order the pair as the row has it: a first.
      const a = (p & 1) === 1 ? i : j;
      const b = a === i ? j : i;
      transmute(g, rng, events, a, TO_A[k]);
      transmute(g, rng, events, b, TO_B[k]);
    }
  }
}

/** Turns cell i into material m (or empties it), reporting m if the cell was something else. */
function transmute(g: Grid, rng: Rng, events: SimEvents, i: number, m: number): void {
  if (g.type[i] === m) return;
  if (m === EMPTY) {
    emptyCell(g, i);
    return;
  }
  placeCell(g, i, m, rng.next());
  reportCreated(events, m, i);
}
