import { placeCell } from './brush';
import { emptyCell, FLAG_ANCHORED, type Grid } from './grid';
import type { SimEvents } from './events';
import {
  DYNAMITE,
  EMPTY,
  EXPLOSIVE,
  FAMILY,
  FAMILY_LIQUID,
  FAMILY_POWDER,
  SMOKE,
  SPARK,
  WALL,
} from './materials';
import type { World } from './step';
import type { Rng } from '../util/rng';

/*
 * Dynamite: the player drops one stick per tap. Its fuse burns for FUSE_TICKS
 * (counted in each cell's life by the heat pass), then the stick blows a crater:
 * everything near it is gone, glass wall excepted, and the rim is thrown outward.
 * Fire, lava or another blast sets it off at once.
 */

/** How long the fuse burns, in ticks (3 s). */
export const FUSE_TICKS = 180;
/** In the fuse's last ticks the stick flashes (the renderer reads this). */
export const FLASH_TICKS = 60;
/** Chance per tick that the lit fuse puffs a wisp of smoke. */
const FUSE_SMOKE = 0.08;

/** A fuse that runs out with fewer than this many dynamite cells around it only pops. */
export const STICK_MIN = 12;
/** How far round a spent fuse the rest of its stick is looked for (cells). */
const STICK_SEARCH = 12;

/** Blast reach in cells. Inside CRATER (plus up to RAGGED) everything is destroyed. */
export const BLAST_REACH = 54;
export const CRATER = 32;
const RAGGED = 8;
/** Outward kick at the crater's edge, in cells per tick. */
const RIM_PUSH = 14;
/** What a destroyed cell may leave behind: a puff of smoke, or a spark. */
const CRATER_SMOKE = 0.18;
const CRATER_SPARKS = 0.03;
/** The rim is heated this hot (dry plants catch fire); liquids are left as they are. */
const RIM_HEAT = 300;
/** Other explosives in the rim are heated past lighting, so they go off next. */
const CHAIN_HEAT = 900;

/*
 * The stick, top row first. Each letter is a cell's shade, an index into the
 * material's palette: r red, d shadow, h highlight, b paper band, f fuse cord,
 * s the burning tip of the fuse (drawn as a flickering spark).
 */
const SHADE_OF: Record<string, number> = { r: 0, h: 2, d: 3, b: 4, f: 5, s: 6 };
export const SPARK_SHADE = 6;
export const STICK = [
  '..s.',
  '..f.',
  '..f.',
  'hrrd',
  'hrrd',
  'bbbb',
  'hrrd',
  'hrrd',
  'hrrd',
  'bbbb',
  'hrrd',
  'hrrd',
] as const;
/** A shorter stick for the palette swatch (8 × 8). */
export const STICK_ICON = ['..s.', '..f.', 'hrrd', 'bbbb', 'hrrd', 'hrrd', 'bbbb', 'hrrd'] as const;

/** The palette shade for a letter of STICK, or -1 for none. */
export function stickShade(ch: string): number {
  return SHADE_OF[ch] ?? -1;
}

/**
 * Drops one stick of dynamite with its middle at (x, y) in cells, its fuse lit.
 * Pressed into sand, dirt or rock, it takes the place of what was there (that is
 * how you plant a charge); only the glass and a scene's fixed structure keep their
 * cells. Returns the number of cells placed.
 */
export function placeStick(w: World, x: number, y: number): number {
  const g = w.grid;
  const { type, mask, shade, life, size } = g;
  const h = STICK.length;
  const wd = STICK[0].length;
  const x0 = Math.floor(x) - (wd >> 1);
  const y0 = Math.floor(y) - (h >> 1);
  let n = 0;
  for (let r = 0; r < h; r++) {
    const py = y0 + r;
    if (py < 0 || py >= size) continue;
    for (let c = 0; c < wd; c++) {
      const s = stickShade(STICK[r][c]);
      const px = x0 + c;
      if (s < 0 || px < 0 || px >= size) continue;
      const i = py * size + px;
      if (mask[i] === 0 || type[i] === WALL || (g.flags[i] & FLAG_ANCHORED) !== 0) continue;
      placeCell(g, i, DYNAMITE, w.rng.next());
      shade[i] = s;
      life[i] = FUSE_TICKS;
      n++;
    }
  }
  return n;
}

/**
 * Counts a dynamite cell's fuse down by one tick (called by the heat pass).
 * Returns true when it runs out: the caller sets off the blast there.
 * A cell with life 0 has not been lit yet (a loaded globe, a test): it lights now.
 */
export function burnFuse(g: Grid, rng: Rng, i: number): boolean {
  const life = g.life;
  if (life[i] === 0) {
    life[i] = FUSE_TICKS;
    return false;
  }
  if (--life[i] === 0) return true;
  // The burning tip puffs smoke into the air above it.
  if (g.shade[i] === SPARK_SHADE && g.type[i - g.size] === EMPTY && rng.chance(FUSE_SMOKE)) {
    placeCell(g, i - g.size, SMOKE, rng.next());
  }
  return false;
}

/**
 * The middle of the dynamite round (x, y), as a cell index, so a stick blows from
 * its middle rather than from the tip of its fuse; or -1 if there are fewer than
 * STICK_MIN cells of it (a stick shaken to bits pops in small bangs instead).
 */
export function stickCentre(g: Grid, x: number, y: number): number {
  const { type, size } = g;
  let n = 0;
  let sx = 0;
  let sy = 0;
  const y0 = y - STICK_SEARCH < 0 ? 0 : y - STICK_SEARCH;
  const y1 = y + STICK_SEARCH >= size ? size - 1 : y + STICK_SEARCH;
  const x0 = x - STICK_SEARCH < 0 ? 0 : x - STICK_SEARCH;
  const x1 = x + STICK_SEARCH >= size ? size - 1 : x + STICK_SEARCH;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      if (type[py * size + px] !== DYNAMITE) continue;
      n++;
      sx += px;
      sy += py;
    }
  }
  if (n < STICK_MIN) return -1;
  return Math.round(sy / n) * size + Math.round(sx / n);
}

/**
 * Dynamite goes off at (cx, cy): everything within the crater (a ragged circle) is
 * destroyed, the glass wall excepted, scene structure and plants included, leaving
 * smoke and a few sparks. Around it, the rim is shaken loose, thrown outward and
 * scorched, and other explosives there are set off.
 */
export function blast(g: Grid, rng: Rng, events: SimEvents, cx: number, cy: number): void {
  const { type, temp, mask, vx, vy, flags, size } = g;
  const r = BLAST_REACH;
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
      if (t === WALL) continue;
      const dist = Math.sqrt(d2);
      const edge = CRATER + RAGGED * rng.float();
      if (dist <= edge) {
        // The crater.
        if (t !== EMPTY) emptyCell(g, j);
        const k = rng.float();
        if (k < CRATER_SPARKS) placeCell(g, j, SPARK, rng.next());
        else if (k < CRATER_SPARKS + CRATER_SMOKE) placeCell(g, j, SMOKE, rng.next());
        continue;
      }
      if (t === EMPTY) continue;
      // The rim.
      flags[j] &= ~FLAG_ANCHORED;
      if (EXPLOSIVE[t] === 1) {
        if (temp[j] < CHAIN_HEAT) temp[j] = CHAIN_HEAT;
        continue;
      }
      const f = FAMILY[t];
      if (f === FAMILY_POWDER || f === FAMILY_LIQUID) {
        const kick = (RIM_PUSH * (1 - (dist - edge) / (r - edge + 1))) / dist;
        vx[j] += dx * kick;
        vy[j] += dy * kick;
      }
      if (f !== FAMILY_LIQUID && temp[j] < RIM_HEAT) temp[j] = RIM_HEAT;
    }
  }
  events.blasts++;
}
