import { EMPTY, SAND, WATER } from '../sim/materials';

/** Brush radii in cells (1 is a single cell). */
export const BRUSH_SIZES = [1, 3, 6, 10] as const;

/** Materials in the palette, in order. M4 replaces this with the discovered set. */
export const PALETTE: readonly number[] = [SAND, WATER];

/** What the pointer does: which material it pours, or whether it erases, and how wide. */
export interface ToolState {
  material: number;
  erasing: boolean;
  brushIndex: number;
}

export function createToolState(): ToolState {
  return { material: PALETTE[0], erasing: false, brushIndex: 2 };
}

export function brushRadius(s: ToolState): number {
  return BRUSH_SIZES[s.brushIndex];
}

/** The material the brush writes: EMPTY when erasing. */
export function brushMaterial(s: ToolState): number {
  return s.erasing ? EMPTY : s.material;
}

/**
 * Chance per tick that each empty cell under the brush fills. A thin spray reads as
 * pouring and lets it fall in a stream; the 1-cell brush always places its pixel.
 */
export function brushSpray(s: ToolState): number {
  if (s.erasing || brushRadius(s) <= 1) return 1;
  return 0.18;
}
