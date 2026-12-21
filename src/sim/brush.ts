import { emptyCell, FLAG_FLOW_LEFT, resetScene, type Grid } from './grid';
import { EMPTY, START_TEMP, WALL } from './materials';
import type { World } from './step';
import { letGo } from '../creatures/hold';
import { eraseCreatures, MAX_CREATURES, removeCreature } from '../creatures/store';

/**
 * Paints a soft round brush of the given radius centred on (x, y), in cells.
 * Pouring (material > 0) fills each empty cell under the brush with chance `spray`
 * and never overwrites anything; erasing (material = EMPTY) empties every cell under it
 * and takes away any egg or animal there.
 * A radius of 1 is a single cell. Returns the number of cells changed.
 */
export function paintDisc(
  w: World,
  x: number,
  y: number,
  radius: number,
  material: number,
  spray: number,
): number {
  const g = w.grid;
  const rng = w.rng;
  const { type, mask, size } = g;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const r = Math.max(1, radius);
  const r2 = r * r;
  const reach = Math.ceil(r) - 1;
  let changed = 0;
  if (material === EMPTY) changed += eraseCreatures(g.creatures, x, y, r);
  for (let py = cy - reach; py <= cy + reach; py++) {
    if (py < 0 || py >= size) continue;
    const dy = py - cy;
    for (let px = cx - reach; px <= cx + reach; px++) {
      if (px < 0 || px >= size) continue;
      const dx = px - cx;
      if (dx * dx + dy * dy >= r2) continue;
      const i = py * size + px;
      if (mask[i] === 0) continue;
      const t = type[i];
      if (material === EMPTY) {
        if (t !== EMPTY && t !== WALL) {
          emptyCell(g, i);
          changed++;
        }
      } else if (t === EMPTY && (spray >= 1 || rng.chance(spray))) {
        placeCell(g, i, material, rng.next());
        changed++;
      }
    }
  }
  return changed;
}

/**
 * Paints along the line from (x0, y0) to (x1, y1), so a fast drag leaves no gaps.
 * The start point is skipped (it was painted last time); if the pointer has not
 * moved, the brush paints in place, so holding still keeps pouring.
 */
export function paintStroke(
  w: World,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  material: number,
  spray: number,
): number {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 0.5) return paintDisc(w, x1, y1, radius, material, spray);
  const spacing = Math.max(1, radius * 0.5);
  const steps = Math.ceil(dist / spacing);
  let changed = 0;
  for (let s = 1; s <= steps; s++) {
    const f = s / steps;
    changed += paintDisc(w, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, radius, material, spray);
  }
  return changed;
}

/**
 * Turns cell i into a fresh cell of the given material, at the material's own
 * starting temperature (lava hot, snow cold); `random` picks its shade and flow.
 */
export function placeCell(g: Grid, i: number, material: number, random: number): void {
  g.type[i] = material;
  g.shade[i] = random & 0xff;
  g.temp[i] = START_TEMP[material];
  g.life[i] = 0;
  g.vx[i] = 0;
  g.vy[i] = 0;
  g.flags[i] = random & 0x100 ? FLAG_FLOW_LEFT : 0;
  g.aux[i] = 0;
}

/**
 * One step of the Clear animation: empties each filled cell with chance p, so the
 * contents dissolve in sparkles. Called with p = 1 on the last step, it empties the ball
 * and forgets its scene (a cleared volcano stops erupting, a cleared winter warms up).
 * An animal the player is dragging is let go at once.
 * Returns the number of filled cells left.
 */
export function dissolveStep(w: World, p: number): number {
  const g = w.grid;
  const rng = w.rng;
  const type = g.type;
  let left = 0;
  for (let i = 0; i < type.length; i++) {
    const t = type[i];
    if (t === EMPTY || t === WALL) continue;
    if (p >= 1 || rng.chance(p)) emptyCell(g, i);
    else left++;
  }
  const c = g.creatures;
  letGo(c);
  for (let k = 0; k < MAX_CREATURES; k++) {
    if (c.species[k] === 0) continue;
    if (p >= 1 || rng.chance(p)) removeCreature(c, k);
    else left++;
  }
  if (p >= 1) resetScene(g);
  return left;
}
