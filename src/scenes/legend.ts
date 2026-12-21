import LEGEND_JSON from './legend.json';
import { EMPTY, MATERIALS } from '../sim/materials';
import { SHEETS } from '../creatures/species';

/** A marked point or area a scene's script uses. */
export type Mark = 'vent' | 'chamber' | 'chimney';

/** What one colour in a layout image stands for. */
export interface LegendEntry {
  readonly key: string;
  /** 0xRRGGBB. */
  readonly rgb: number;
  readonly material: number;
  readonly anchored: boolean;
  /** Part of a tree: animals walk past it, and it burns as a grown plant does (GROWN_MARK in sim/plants.ts). */
  readonly grown: boolean;
  /** An adult animal of this species stands here (0 for none). */
  readonly species: number;
  readonly mark: Mark | null;
}

interface RawEntry {
  key: string;
  color: string;
  material: string;
  anchored?: boolean;
  grown?: boolean;
  animal?: string;
  mark?: string;
}

const BY_NAME = new Map(MATERIALS.map((m) => [m.name, m.id]));

/**
 * The layout colours (src/scenes/legend.json, shared with scripts/make-scenes.mjs):
 * each is a material, maybe anchored or part of a tree, or an animal, or a point a script
 * needs. Wood is "trunk" in a tree and "wood" in anything built (doors, roofs), which
 * stays solid to animals.
 */
export const LEGEND: readonly LegendEntry[] = (LEGEND_JSON as RawEntry[]).map((e) => {
  const material = BY_NAME.get(e.material);
  if (material === undefined) throw new Error(`Scene legend: unknown material "${e.material}"`);
  const species = e.animal ? SHEETS.indexOf(e.animal) : 0;
  if (species < 0) throw new Error(`Scene legend: unknown animal "${e.animal}"`);
  return {
    key: e.key,
    rgb: parseInt(e.color.slice(1), 16),
    material,
    anchored: e.anchored === true,
    grown: e.grown === true,
    species,
    mark: (e.mark as Mark | undefined) ?? null,
  };
});

const EXACT = new Map(LEGEND.map((e) => [e.rgb, e]));
const EMPTY_ENTRY = LEGEND.find((e) => e.material === EMPTY && !e.mark && !e.species)!;

/**
 * The legend entry for a pixel colour: its exact match, or else the nearest colour
 * (an image editor or the browser may nudge colours slightly). Transparent pixels are empty.
 */
export function legendEntry(r: number, g: number, b: number, a = 255): LegendEntry {
  if (a < 128) return EMPTY_ENTRY;
  const exact = EXACT.get((r << 16) | (g << 8) | b);
  if (exact) return exact;
  let best = EMPTY_ENTRY;
  let bestD = Infinity;
  for (const e of LEGEND) {
    const dr = ((e.rgb >> 16) & 255) - r;
    const dg = ((e.rgb >> 8) & 255) - g;
    const db = (e.rgb & 255) - b;
    const d = dr * dr + dg * dg + db * db;
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}
