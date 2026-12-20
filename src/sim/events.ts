import { MATERIAL_COUNT } from './materials';

/**
 * How the sim reports what happened, without calling UI or audio code: it only writes
 * here, and the app reads and clears it between ticks.
 */
export interface SimEvents {
  /**
   * Per material id: 1 + the cell where it was first made by the sim (a reaction,
   * later growth or hatching) since the last drain, or 0 if it was not made.
   * Painting a material never counts.
   */
  readonly created: Int32Array;
  /** True if any entry of `created` is set. */
  any: boolean;
  /** Dynamite blasts since the app last read it (it jolts the globe, then sets it to 0). */
  blasts: number;
}

export function createEvents(): SimEvents {
  return { created: new Int32Array(MATERIAL_COUNT), any: false, blasts: 0 };
}

/** Records that material was made at cell i (only the first cell since the last drain is kept). */
export function reportCreated(e: SimEvents, material: number, i: number): void {
  if (e.created[material] !== 0) return;
  e.created[material] = i + 1;
  e.any = true;
}

/** Calls `on` for every material made since the last drain, with the cell it first appeared in, then clears. */
export function drainCreated(e: SimEvents, on: (material: number, cell: number) => void): void {
  if (!e.any) return;
  const created = e.created;
  for (let m = 0; m < created.length; m++) {
    const c = created[m];
    if (c === 0) continue;
    created[m] = 0;
    on(m, c - 1);
  }
  e.any = false;
}
