import { MATERIALS } from '../sim/materials';
import { DISCOVERIES, isMakeable, isPlayable } from './recipes';
import type { Mode } from './save';

/** One slot of the palette: a material to pour, or a locked "?" with a hint. */
export type Slot =
  | { kind: 'material'; key: string; material: number; fresh: boolean }
  | { kind: 'locked'; key: string };

/** What progress the palette needs to know. */
export interface PaletteProgress {
  has(key: string): boolean;
  isFresh(key: string): boolean;
}

/**
 * The palette for a mode, its materials in alphabetical order by name.
 * Discovery: every discovered item that can be poured, then a locked slot for each
 * item within reach (all its ingredients found) that can be made by playing (see
 * isMakeable), so the "?" slots are always the next things to try. The Discovery
 * book lists the rest. Sandbox: everything that can be poured, nothing locked.
 */
export function paletteSlots(p: PaletteProgress, mode: Mode): Slot[] {
  const slots: Slot[] = [];
  for (const d of DISCOVERIES) {
    if (!isPlayable(d)) continue;
    if (mode === 'sandbox' || p.has(d.key)) {
      slots.push({
        kind: 'material',
        key: d.key,
        material: d.material!,
        fresh: mode === 'discovery' && p.isFresh(d.key),
      });
    }
  }
  slots.sort((a, b) =>
    a.kind === 'material' && b.kind === 'material'
      ? MATERIALS[a.material].name.localeCompare(MATERIALS[b.material].name, 'en')
      : 0,
  );
  if (mode === 'discovery') {
    for (const d of DISCOVERIES) {
      if (!isMakeable(d) || p.has(d.key) || !d.from.every((k) => p.has(k))) continue;
      slots.push({ kind: 'locked', key: d.key });
    }
  }
  return slots;
}
