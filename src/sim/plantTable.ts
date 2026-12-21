/**
 * The plants growing in a ball: one record per plant, indexed by the plant id stored
 * in its cells' aux (1 to MAX_PLANTS - 1; 0 means "no plant"). Struct of typed arrays,
 * so the plant pass reads it without allocating. What a plant is made of lives in the
 * grid; this only holds what belongs to the plant as a whole (species, which way is
 * up, how much water it has) and the counts the plant pass takes each time it runs.
 */

/** Plant ids fit in aux's low byte. */
export const MAX_PLANTS = 256;

/** Plant states. */
export const PLANT_FREE = 0;
export const PLANT_GROWING = 1;
export const PLANT_MATURE = 2;
export const PLANT_DEAD = 3;

/** Species (grass has no record: its cells look after themselves). */
export const SP_FLOWER = 1;
export const SP_BUSH = 2;
export const SP_OAK = 3;
export const SP_PINE = 4;
export const SP_CACTUS = 5;
export const SP_SEAWEED = 6;
export const SP_MUSHROOM = 7;
/** Not a record species: a seed that sprouts as grass. */
export const SP_GRASS = 8;

export interface Plants {
  readonly species: Uint8Array;
  readonly state: Uint8Array;
  /** Direction (0–7, see motion.ts DIR_X) the plant grows towards: away from gravity when it sprouted. */
  readonly up: Uint8Array;
  /** Flowers: the petal colour (a shade of the flower palette, low 3 bits) and the bloom's form (bits 4–6). Oaks: how tall the trunk grows. */
  readonly colour: Uint8Array;
  /** Water store, 0 to 1: its roots fill it, growing and living use it. */
  readonly water: Float32Array;
  /** Plant passes since it ran dry (0 while it has water). */
  readonly dry: Uint16Array;
  /** Plant passes left of Aether's boost. */
  readonly boost: Uint16Array;
  /** Plant passes since it sprouted (stops counting at 65535). */
  readonly age: Uint16Array;
  /** Most leaves it has had, so it knows how many to grow back after a drought. */
  readonly peak: Uint16Array;
  /** Seeds it has dropped, so it does not flood the ball. */
  readonly made: Uint8Array;
  /** Where it last grew, for the discovery sparkle when it finishes. */
  readonly lastCell: Int32Array;

  // Counted afresh by every plant pass (not saved).
  readonly cells: Uint16Array;
  readonly tips: Uint16Array;
  readonly leaves: Uint16Array;
  readonly fruit: Uint8Array;
  /** Last pass's fruit count (this pass's is still being counted). */
  readonly fruitPrev: Uint8Array;
  /** What the plant may make this pass (DUE_* bits), drawn at the start of the pass. */
  readonly due: Uint8Array;
}

export function createPlants(): Plants {
  const n = MAX_PLANTS;
  return {
    species: new Uint8Array(n),
    state: new Uint8Array(n),
    up: new Uint8Array(n),
    colour: new Uint8Array(n),
    water: new Float32Array(n),
    dry: new Uint16Array(n),
    boost: new Uint16Array(n),
    age: new Uint16Array(n),
    peak: new Uint16Array(n),
    made: new Uint8Array(n),
    lastCell: new Int32Array(n),
    cells: new Uint16Array(n),
    tips: new Uint16Array(n),
    leaves: new Uint16Array(n),
    fruit: new Uint8Array(n),
    fruitPrev: new Uint8Array(n),
    due: new Uint8Array(n),
  };
}

export function resetPlants(p: Plants): void {
  for (const a of Object.values(p)) (a as Uint8Array).fill(0);
}

/** A free plant id, or 0 if the ball already holds MAX_PLANTS - 1 plants. */
export function allocPlant(p: Plants): number {
  for (let id = 1; id < MAX_PLANTS; id++) {
    if (p.state[id] !== PLANT_FREE) continue;
    p.species[id] = 0;
    p.up[id] = 4;
    p.colour[id] = 0;
    p.water[id] = 0;
    p.dry[id] = 0;
    p.boost[id] = 0;
    p.age[id] = 0;
    p.peak[id] = 0;
    p.made[id] = 0;
    p.lastCell[id] = 0;
    p.cells[id] = 0;
    p.tips[id] = 0;
    p.leaves[id] = 0;
    p.fruit[id] = 0;
    p.fruitPrev[id] = 0;
    p.due[id] = 0;
    p.state[id] = PLANT_GROWING;
    return id;
  }
  return 0;
}
