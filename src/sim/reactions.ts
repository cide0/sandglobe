import { placeCell } from './brush';
import { lightSurface } from './burning';
import { emptyCell, FLAG_CRACK, type Grid } from './grid';
import { reportCreated, type SimEvents } from './events';
import { burnsInPlace, lightPlant, tooWet } from './plantFire';
import {
  ACID,
  AETHER,
  ASH,
  BERRIES,
  BERRY_JUICE,
  BRICK,
  BURN_LIFE,
  CLAY,
  COAL,
  DIRT,
  DYNAMITE,
  EMPTY,
  EXPLOSIVE,
  POOL_FIRE,
  FIRE,
  GLASS,
  GLITTER,
  GOLD_DUST,
  GRASS_SEED,
  GRAVEL,
  GUNPOWDER,
  HONEY,
  ICE,
  LAVA,
  LEAVES,
  MATERIAL_COUNT,
  MUD,
  NECTAR,
  OBSIDIAN,
  OIL,
  SALT,
  SALT_WATER,
  SAND,
  SHATTER,
  SLIME,
  SMOKE,
  SNOW,
  SPARK,
  STEAM,
  STONE,
  START_TEMP,
  SUGAR,
  SULFUR,
  WATER,
  WOOD,
  CRYSTAL,
  FLOWER_SEED,
  BERRY_SEED,
  ACORN,
  PINE_CONE,
  CACTUS_SEED,
  MUSHROOM_SPORE,
  GRASS,
  DRY_GRASS,
  STEM,
  FLOWER,
  ROOT,
  NEEDLES,
  CACTUS,
  SEAWEED,
  SEAWEED_SPORE,
  MUSHROOM,
  MUSHROOM_CAP,
  DRY_LEAVES,
} from './materials';
import type { Rng } from '../util/rng';

/** What a lit explosive is heated to, so the heat pass sets it off. */
const DETONATE = 1000;

/**
 * Contact reactions: when a cell of material `a` touches one of `b`, with `chance` per
 * check, a becomes `toA` and b becomes `toB` (EMPTY removes it). Each tick every
 * reactive cell checks one neighbour of its four, so reactions spread through a mass
 * over a few ticks instead of all at once. Gradual changes (melting, boiling,
 * catching fire from heat) are in heat.ts. Every material a reaction makes is
 * reported in events.ts, which is how discoveries unlock.
 */
export interface Reaction {
  readonly a: number;
  readonly b: number;
  readonly chance: number;
  readonly toA: number;
  readonly toB: number;
  /** Sometimes a turns into altA instead (share of the times it reacts). */
  readonly altA?: number;
  readonly altAChance?: number;
  readonly altB?: number;
  readonly altBChance?: number;
  /** A third material that must touch a or b (coal, sulfur and salt make gunpowder). */
  readonly needs?: number;
  /** The warmer of the two must be at least this hot (°C). */
  readonly minTemp?: number;
  /** Only when b lies right on top of a (mud pressed under sand). */
  readonly bAbove?: boolean;
}

/** One row per flammable: `by` sets it alight at `chance`. */
function ignites(by: number, fuels: number[], chance: number): Reaction[] {
  return fuels.map((b) => ({ a: by, b, chance, toA: by, toB: FIRE }));
}

const SEEDS = [GRASS_SEED, FLOWER_SEED, BERRY_SEED, ACORN, PINE_CONE, CACTUS_SEED, MUSHROOM_SPORE];
const SOFT_PLANTS = [LEAVES, GRASS, DRY_GRASS, STEM, FLOWER, NEEDLES, MUSHROOM, MUSHROOM_CAP];
/** Burn like soft plants, but only out of the water (plantFire.ts). */
const SEA_PLANTS = [SEAWEED, SEAWEED_SPORE];
/** Tough parts: they take a little longer to catch. */
const TOUGH_PLANTS = [CACTUS, ROOT];
/** Chance a flame lights a tough part, or the wood of a grown plant (poured wood: SLOW_FUELS). */
const TOUGH_CATCH = 0.2;
/** Pools that burn on their surface (burning.ts); flames and sparks light them in heat.ts. */
const POOL_FUELS = [OIL];
const QUICK_FUELS = [
  HONEY,
  BERRIES,
  SUGAR,
  SULFUR,
  DRY_LEAVES,
  ...SEEDS,
  ...SOFT_PLANTS,
  ...SEA_PLANTS,
];
const SLOW_FUELS = [WOOD, COAL];
const ACID_EATS = [
  DIRT,
  STONE,
  MUD,
  CLAY,
  GRAVEL,
  WOOD,
  BERRIES,
  SUGAR,
  ROOT,
  CACTUS,
  SEAWEED,
  SEAWEED_SPORE,
  DRY_LEAVES,
  ...SEEDS,
  ...SOFT_PLANTS,
];

export const REACTIONS: readonly Reaction[] = [
  // Lava meets water: the lava sets to stone (now and then leaving sulfur), the water flashes to steam.
  { a: LAVA, b: WATER, chance: 0.35, toA: STONE, toB: STEAM, altA: SULFUR, altAChance: 0.06 },
  { a: LAVA, b: SALT_WATER, chance: 0.35, toA: STONE, toB: STEAM, altB: SALT, altBChance: 0.5 },
  // Lava meets ice: cooled at once into obsidian.
  { a: LAVA, b: ICE, chance: 0.4, toA: OBSIDIAN, toB: WATER },
  // Lava melts snow into water, often straight to steam.
  { a: LAVA, b: SNOW, chance: 0.25, toA: LAVA, toB: WATER, altB: STEAM, altBChance: 0.5 },
  ...ignites(LAVA, [...QUICK_FUELS, ...TOUGH_PLANTS, ...SLOW_FUELS], 0.3),
  // Fire spreads: fast through seeds and leaves, slowly into poured wood and coal. (A
  // grown plant, once lit, burns down by itself: see transmute and plantFire.ts.)
  ...ignites(FIRE, QUICK_FUELS, 0.4),
  // Lava lights oil; only its open surface burns (transmute, burning.ts). A flame or a
  // spark touching oil lights it at once (heat.ts).
  ...ignites(LAVA, POOL_FUELS, 0.6),
  ...ignites(FIRE, SLOW_FUELS, 0.03),
  ...ignites(FIRE, TOUGH_PLANTS, TOUGH_CATCH),
  ...ignites(SPARK, [...QUICK_FUELS, ...TOUGH_PLANTS, ...SLOW_FUELS], 0.5),
  // Anything burning sets gunpowder off (transmute turns "catches fire" into a blast).
  ...ignites(FIRE, [GUNPOWDER, DYNAMITE], 0.9),
  ...ignites(SPARK, [GUNPOWDER, DYNAMITE], 0.9),
  ...ignites(LAVA, [GUNPOWDER, DYNAMITE], 0.9),
  // Water puts fire out.
  { a: FIRE, b: WATER, chance: 0.5, toA: SMOKE, toB: STEAM },
  { a: FIRE, b: SALT_WATER, chance: 0.5, toA: SMOKE, toB: STEAM },
  { a: FIRE, b: SNOW, chance: 0.5, toA: SMOKE, toB: WATER },
  // Soil and water.
  { a: DIRT, b: WATER, chance: 0.02, toA: MUD, toB: EMPTY },
  { a: MUD, b: SAND, chance: 0.0015, toA: CLAY, toB: SAND, bAbove: true },
  // Minerals dissolve.
  { a: WATER, b: STONE, chance: 0.0002, toA: SALT_WATER, toB: STONE },
  { a: SALT, b: WATER, chance: 0.05, toA: EMPTY, toB: SALT_WATER },
  { a: SULFUR, b: WATER, chance: 0.08, toA: EMPTY, toB: ACID },
  // Acid eats things and is used up; ash neutralises it.
  ...ACID_EATS.map((b) => ({
    a: ACID,
    b,
    chance: 0.08,
    toA: ACID,
    toB: EMPTY,
    altA: EMPTY,
    altAChance: 0.5,
  })),
  { a: ACID, b: BRICK, chance: 0.01, toA: ACID, toB: EMPTY, altA: EMPTY, altAChance: 0.5 },
  { a: ACID, b: GOLD_DUST, chance: 0.02, toA: ACID, toB: EMPTY, altA: EMPTY, altAChance: 0.5 },
  { a: ACID, b: ASH, chance: 0.5, toA: WATER, toB: EMPTY },
  // Mixing.
  { a: MUD, b: NECTAR, chance: 0.1, toA: SLIME, toB: SLIME },
  { a: GRAVEL, b: BERRIES, chance: 0.3, toA: GRAVEL, toB: BERRY_JUICE },
  { a: STONE, b: BERRIES, chance: 0.3, toA: STONE, toB: BERRY_JUICE },
  { a: COAL, b: SULFUR, chance: 0.1, toA: GUNPOWDER, toB: GUNPOWDER, needs: SALT },
  // Magic.
  { a: GLITTER, b: NECTAR, chance: 0.1, toA: AETHER, toB: AETHER, minTemp: 40 },
  { a: AETHER, b: ASH, chance: 0.3, toA: AETHER, toB: GRASS_SEED },
  { a: AETHER, b: STONE, chance: 0.005, toA: AETHER, toB: GOLD_DUST },
  { a: AETHER, b: GLASS, chance: 0.005, toA: AETHER, toB: CRYSTAL },
  { a: AETHER, b: FIRE, chance: 0.6, toA: AETHER, toB: SPARK },
];

/*
 * Lookup tables for the hot loop. PAIR[t * N + u] is 1 + (the reaction's row × 2),
 * plus 1 more if t is the row's b, or 0 when t and u do not react.
 */
const N = MATERIAL_COUNT;
const R = REACTIONS.length;
export const PAIR = new Uint16Array(N * N);
/** 1 if the material takes part in any reaction. */
const REACTIVE = new Uint8Array(N);
const CHANCE = new Float32Array(R);
const TO_A = new Uint8Array(R);
const TO_B = new Uint8Array(R);
const ALT_A = new Uint8Array(R);
const ALT_A_CHANCE = new Float32Array(R);
const ALT_B = new Uint8Array(R);
const ALT_B_CHANCE = new Float32Array(R);
const NEEDS = new Uint8Array(R);
const MIN_TEMP = new Int16Array(R).fill(-32000);
const B_ABOVE = new Uint8Array(R);
REACTIONS.forEach((r, k) => {
  if (PAIR[r.a * N + r.b] !== 0) throw new Error(`Two reactions for the same pair (row ${k})`);
  PAIR[r.a * N + r.b] = 1 + k * 2;
  PAIR[r.b * N + r.a] = 2 + k * 2;
  REACTIVE[r.a] = 1;
  REACTIVE[r.b] = 1;
  CHANCE[k] = r.chance;
  TO_A[k] = r.toA;
  TO_B[k] = r.toB;
  ALT_A[k] = r.altA ?? 0;
  ALT_A_CHANCE[k] = r.altAChance ?? 0;
  ALT_B[k] = r.altB ?? 0;
  ALT_B_CHANCE[k] = r.altBChance ?? 0;
  NEEDS[k] = r.needs ?? 0;
  if (r.minTemp !== undefined) MIN_TEMP[k] = r.minTemp;
  B_ABOVE[k] = r.bAbove ? 1 : 0;
});

/**
 * One reaction pass over the ball at sim tick `tick`. The neighbour each cell checks
 * comes from a hash of the cell and the tick, so the random generator is only used
 * when two cells can react: a globe with nothing reactive in contact plays out exactly
 * as it would without this pass. Cells cracked by a hard knock (FLAG_CRACK, set in
 * fly.ts) break here too.
 */
export function react(g: Grid, rng: Rng, events: SimEvents, tick: number): void {
  const { type, flags, temp, rowMin, rowMax, size } = g;
  const salt = Math.imul(tick, 0x632be5ab);
  for (let y = 0; y < size; y++) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    for (let i = y * size + x0, end = y * size + x1; i <= end; i++) {
      const t = type[i];
      if (SHATTER[t] !== 0 && (flags[i] & FLAG_CRACK) !== 0) {
        transmute(g, rng, events, i, SHATTER[t]);
        continue;
      }
      if (REACTIVE[t] === 0) continue;
      const dir = Math.imul(i ^ salt, 0x9e3779b1) >>> 30;
      const j = dir === 0 ? i - size : dir === 1 ? i + 1 : dir === 2 ? i + size : i - 1;
      const p = PAIR[t * N + type[j]];
      if (p === 0) continue;
      const k = (p - 1) >> 1;
      // Order the pair as the row has it: a first.
      const a = (p & 1) === 1 ? i : j;
      const b = a === i ? j : i;
      if (B_ABOVE[k] === 1 && b !== a - size) continue;
      if (MIN_TEMP[k] > -32000 && (temp[a] > temp[b] ? temp[a] : temp[b]) < MIN_TEMP[k]) continue;
      if (
        NEEDS[k] !== 0 &&
        !touches(type, a, size, NEEDS[k]) &&
        !touches(type, b, size, NEEDS[k])
      ) {
        continue;
      }
      let chance = CHANCE[k];
      if (t === WOOD || type[j] === WOOD) {
        // A flame lights a tree's own wood sooner than poured wood (b is what is lit).
        if (TO_B[k] === FIRE && chance < TOUGH_CATCH && burnsInPlace(g, b)) chance = TOUGH_CATCH;
      }
      if (rng.float() >= chance) continue;
      const toA = ALT_A_CHANCE[k] > 0 && rng.chance(ALT_A_CHANCE[k]) ? ALT_A[k] : TO_A[k];
      const toB = ALT_B_CHANCE[k] > 0 && rng.chance(ALT_B_CHANCE[k]) ? ALT_B[k] : TO_B[k];
      transmute(g, rng, events, a, toA);
      transmute(g, rng, events, b, toB);
    }
  }
}

function touches(type: Uint8Array, i: number, size: number, m: number): boolean {
  return type[i - size] === m || type[i + size] === m || type[i - 1] === m || type[i + 1] === m;
}

/**
 * Turns cell i into material m (or empties it), reporting m if the cell was something
 * else. The new cell is at least as hot as the old one was (stone from lava glows),
 * and a fire burns as long as what caught fire would. A pool (oil) set alight keeps
 * its material and burns on its surface instead (burning.ts), and a grown plant burns in
 * place (plantFire.ts); seaweed and its spores do not catch in the water.
 */
function transmute(g: Grid, rng: Rng, events: SimEvents, i: number, m: number): void {
  const old = g.type[i];
  if (old === m) return;
  if (m === FIRE && POOL_FIRE[old] === 1) {
    // A pool (oil) catches only where it lies open to the air, and burns there.
    lightSurface(g, i);
    return;
  }
  if (m === FIRE && burnsInPlace(g, i)) {
    lightPlant(g, i);
    return;
  }
  if (m === FIRE && old === SEAWEED_SPORE && tooWet(g, i)) return;
  if (m === FIRE && EXPLOSIVE[old] === 1) {
    // Heated past lighting, it explodes in this tick's heat pass.
    g.temp[i] = DETONATE;
    return;
  }
  if (m === EMPTY) {
    emptyCell(g, i);
    return;
  }
  const t = g.temp[i];
  placeCell(g, i, m, rng.next());
  if (t > START_TEMP[m] && m !== FIRE && m !== SPARK) g.temp[i] = t;
  if (m === FIRE) g.life[i] = BURN_LIFE[old];
  reportCreated(events, m, i);
}
