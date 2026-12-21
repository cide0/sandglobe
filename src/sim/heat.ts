import { placeCell } from './brush';
import { burnSurface, lightSurface, touchesFlame } from './burning';
import { blast, burnFuse, stickCentre } from './dynamite';
import { reportCreated, type SimEvents } from './events';
import { FLAG_ANCHORED, FLAG_BURNING, type Grid } from './grid';
import {
  airBeside,
  besidePlantFire,
  burnPlant,
  burnsInPlace,
  lightPlant,
  tooWet,
} from './plantFire';
import {
  BURIED_TO,
  BRICK,
  BURN_LIFE,
  CLAY,
  COLD_AT,
  COLD_TO,
  CONDUCT,
  DYNAMITE,
  EMPTY,
  EXPLOSIVE,
  FAMILY,
  FAMILY_LIQUID,
  FAMILY_POWDER,
  FAMILY_STATIC,
  FIRE,
  GUNPOWDER,
  HOT_ALT,
  HOT_ALT_CHANCE,
  HOT_AT,
  HOT_TO,
  IGNITE_AT,
  INV_CAPACITY,
  POOL_FIRE,
  SEAWEED_SPORE,
  SOURCE,
  SOURCE_COLD,
  SOURCE_HOT,
  SOURCE_WARM,
  SPARK,
  START_TEMP,
  WALL,
} from './materials';
import type { Rng } from '../util/rng';

/** Share of a pair's temperature difference (times their conductivity) that flows per tick. */
const EXCHANGE = 0.25;
/** Share of the difference from room temperature lost to the glass per tick, by solids and liquids. */
const AMBIENT = 0.0015;
/** The same for air, which mixes and cools much faster. */
const AIR_AMBIENT = 0.03;
/** Share of the way back to its own heat a 'warm' source (lava) goes each tick. */
const WARM_PULL = 0.02;
/** Explosion radius in cells, and the outward kick given to loose material at its centre (cells per tick). */
export const BLAST_RADIUS = 6;
const BLAST_PUSH = 7;
/** Gunpowder this close to a blast goes off at once; farther out it is heated to go off next tick. */
const BLAST_CHAIN = 2.5;
const BLAST_HEAT = 900;
/** Chance an empty cell in a blast fills with a spark. */
const BLAST_SPARKS = 0.3;
/**
 * Gunpowder that goes off with at least this share of its blast packed with clay
 * (or brick) discovers dynamite: clay tames the powder, as Nobel's earth did.
 */
export const CLAY_PACKED = 0.4;

/**
 * One heat pass at sim tick `tick`. In a single scan, each cell trades heat with its
 * right and lower neighbours (so by the time a cell is reached, all four of its
 * exchanges have happened), drifts towards the ball's temperature (the glass cools
 * the ball, or a cold scene chills it), and then changes with its temperature: melting, boiling, freezing, catching
 * fire, baking when buried, or exploding. A burning pool's surface and burning plants burn here too (burning.ts, plantFire.ts). Fire and sparks stay at their own heat;
 * snow pulls itself back to its own cold unless warmed right past melting; lava
 * drifts back to its own heat, so only something cold enough makes it set.
 * Rounding is dithered by a hash of the cell and the tick, so small flows still move.
 */
export function stepHeat(g: Grid, rng: Rng, events: SimEvents, tick: number): void {
  const { type, temp, flags, mask, rowMin, rowMax, size } = g;
  const ambient = g.scene.ambient;
  const salt = Math.imul(tick, 0x2c1b3c6d);
  for (let y = 0; y < size; y++) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    for (let x = x0; x <= x1; x++) {
      const i = y * size + x;
      const a = type[i];
      let ti = temp[i];
      const dither = (Math.imul(i ^ salt, 0x9e3779b1) >>> 8) / 16777216;

      // Trade heat with the right and lower neighbours.
      if (x < x1) {
        const j = i + 1;
        const tj = temp[j];
        if (tj !== ti) {
          const b = type[j];
          const ca = CONDUCT[a];
          const cb = CONDUCT[b];
          const flow = (ti - tj) * (ca < cb ? ca : cb) * EXCHANGE;
          ti -= Math.floor(flow * INV_CAPACITY[a] + dither);
          temp[j] = tj + Math.floor(flow * INV_CAPACITY[b] + dither);
        }
      }
      const j = i + size;
      if (mask[j] === 1) {
        const tj = temp[j];
        if (tj !== ti) {
          const b = type[j];
          const ca = CONDUCT[a];
          const cb = CONDUCT[b];
          const flow = (ti - tj) * (ca < cb ? ca : cb) * EXCHANGE;
          ti -= Math.floor(flow * INV_CAPACITY[a] + dither);
          temp[j] = tj + Math.floor(flow * INV_CAPACITY[b] + dither);
        }
      }

      // The glass pulls everything back towards the ball's temperature.
      if (ti !== ambient) {
        const k = a === EMPTY ? AIR_AMBIENT : AMBIENT * INV_CAPACITY[a];
        ti += Math.floor((ambient - ti) * k + dither);
      }

      const source = SOURCE[a];
      if (source === SOURCE_HOT) {
        ti = START_TEMP[a];
      } else if (source === SOURCE_COLD && ti < HOT_AT[a]) {
        ti = START_TEMP[a];
      } else if (source === SOURCE_WARM) {
        ti += Math.floor((START_TEMP[a] - ti) * WARM_PULL + dither);
      }
      temp[i] = ti;
      if (a <= WALL) continue;
      if (a === DYNAMITE && burnFuse(g, rng, i)) {
        setOff(g, rng, events, x, y);
        continue;
      }
      if (POOL_FIRE[a] === 1) {
        // A pool (oil) burns on its open surface, and a flame touching it lights it.
        if ((flags[i] & FLAG_BURNING) !== 0) {
          burnSurface(g, rng, events, i);
          continue;
        }
        if (touchesFlame(type, i, size) && lightSurface(g, i)) continue;
      } else if ((flags[i] & FLAG_BURNING) !== 0 && FAMILY[a] === FAMILY_STATIC) {
        burnPlant(g, rng, events, i);
        continue;
      }

      // Changes of state.
      if (ti >= HOT_AT[a]) {
        const to = HOT_ALT_CHANCE[a] > 0 && rng.chance(HOT_ALT_CHANCE[a]) ? HOT_ALT[a] : HOT_TO[a];
        change(g, rng, events, i, to, ti);
      } else if (ti <= COLD_AT[a]) {
        change(g, rng, events, i, COLD_TO[a], ti);
      } else if (ti >= IGNITE_AT[a]) {
        if (a === DYNAMITE) {
          setOff(g, rng, events, x, y);
        } else if (EXPLOSIVE[a] === 1) {
          explode(g, rng, events, x, y);
        } else if (POOL_FIRE[a] === 1) {
          lightSurface(g, i); // only its open surface burns (burning.ts)
        } else if (
          burnsInPlace(g, i) &&
          (BURIED_TO[a] === 0 || airBeside(type, i, size) || besidePlantFire(g, i))
        ) {
          // A grown plant, down to its roots (plantFire.ts). Only wood and leaves baked
          // without air, away from a plant on fire, turn to coal and oil (below).
          lightPlant(g, i);
        } else if (a === SEAWEED_SPORE && tooWet(g, i)) {
          continue;
        } else if (airBeside(type, i, size)) {
          change(g, rng, events, i, FIRE, ti);
          g.life[i] = BURN_LIFE[a];
        } else if (BURIED_TO[a] !== 0) {
          change(g, rng, events, i, BURIED_TO[a], ti);
        }
      }
    }
  }
}

/** Dynamite at (x, y) goes off: the whole stick blasts from its middle; a lone bit only pops. */
function setOff(g: Grid, rng: Rng, events: SimEvents, x: number, y: number): void {
  const c = stickCentre(g, x, y);
  if (c < 0) explode(g, rng, events, x, y);
  else blast(g, rng, events, c % g.size, (c / g.size) | 0);
}

/** Turns cell i into material m at temperature ti (fire keeps its own heat), reporting it. */
function change(g: Grid, rng: Rng, events: SimEvents, i: number, m: number, ti: number): void {
  if (m === EMPTY) return;
  placeCell(g, i, m, rng.next());
  if (SOURCE[m] !== SOURCE_HOT) g.temp[i] = ti;
  reportCreated(events, m, i);
}

/**
 * A gunpowder blast at (cx, cy): sparks fill the air round it, nearby gunpowder goes
 * off with it and the rest is heated so the blast runs on through a pile, and loose
 * material is kicked outward (the glass contains it). Anchored structures stay.
 * Dynamite in reach is heated to go off with its own, bigger blast. A blast packed
 * in clay reports dynamite made (its discovery).
 */
export function explode(g: Grid, rng: Rng, events: SimEvents, cx: number, cy: number): void {
  const { type, temp, mask, vx, vy, flags, size } = g;
  const r = BLAST_RADIUS;
  const powder = type[cy * size + cx] === GUNPOWDER;
  let inside = 0;
  let clay = 0;
  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= size) continue;
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= size) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r) continue;
      const j = y * size + x;
      if (mask[j] === 0) continue;
      const t = type[j];
      inside++;
      if (t === CLAY || t === BRICK) clay++;
      const dist = Math.sqrt(d2);
      if (EXPLOSIVE[t] === 1) {
        if (dist <= BLAST_CHAIN && t !== DYNAMITE) placeCell(g, j, SPARK, rng.next());
        else if (temp[j] < BLAST_HEAT) temp[j] = BLAST_HEAT;
      } else if (t === EMPTY) {
        if (rng.chance(BLAST_SPARKS)) placeCell(g, j, SPARK, rng.next());
      } else {
        const f = FAMILY[t];
        if (
          (f === FAMILY_POWDER || f === FAMILY_LIQUID) &&
          dist > 0 &&
          (flags[j] & FLAG_ANCHORED) === 0
        ) {
          const kick = (BLAST_PUSH * (1 - dist / (r + 1))) / dist;
          vx[j] += dx * kick;
          vy[j] += dy * kick;
        }
        if (temp[j] < 300) temp[j] = 300;
      }
    }
  }
  const c = cy * size + cx;
  if (type[c] !== SPARK) placeCell(g, c, SPARK, rng.next());
  reportCreated(events, SPARK, c);
  if (powder && clay >= inside * CLAY_PACKED) reportCreated(events, DYNAMITE, c);
}
