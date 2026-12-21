import {
  ADULT,
  AQUATIC,
  bodyH,
  bodyW,
  CAT,
  EGG,
  FISH,
  FISH_COLOURS,
  FISH_FORMS,
  FISH_VARIANTS,
  fishColour,
  fishForm,
  SHEETS,
  UNICORN,
} from '../creatures/species';
import {
  MAX_CREATURES,
  S_ACT,
  S_CLIMB,
  S_DIZZY,
  S_DYING,
  S_FLEE,
  S_FLY,
  S_HELD,
  S_SLEEP,
  S_SWIM,
  S_TUMBLE,
  S_WALK,
} from '../creatures/store';
import {
  CRACK_TICKS,
  DYING_TICKS,
  FLASH_TICKS,
  HATCH_TICKS,
  TOPPLE_TICKS,
} from '../creatures/update';
import type { Grid } from '../sim/grid';
import { packHex } from './color';

/*
 * The animals' sprites: one sheet per species in public/sprites/ (made by
 * scripts/make-sprites.mjs), cut into frames and drawn straight into the
 * renderer's pixel buffer, over the contents and under the glass rim, so they are
 * art pixels like everything else.
 */

/**
 * In a sheet a frame is ART_H art pixels high and the sheet's width / 5 wide: 8 for
 * most animals, 12 for the wiener dog, unicorn and cat (the effects sheet's are 8).
 * In the atlas each frame sits in the middle of a FRAME × FRAME cell, so every sprite
 * turns about the same centre; a sheet has up to FRAMES of them (5 across, 3 down).
 */
const ART_H = 8;
const FRAME = 12;
const FRAMES = 15;
const AREA = FRAME * FRAME;
/** The cell row of a frame's bottom row (the feet). */
const ART_BOTTOM = (FRAME + ART_H) / 2 - 1;
/** Size of the canvas an egg swatch is drawn on. */
const EGG_SIZE = 8;

/** Frames in a species sheet: the adult's row, the baby's (BABY_ROW on), the egg's. */
const IDLE = 0;
const WALK = 1;
const ACT = 3;
const SLEEP = 4;
const BABY_ROW = 5;
const EGG_WHOLE = 10;
const EGG_CRACKED = 11;
/** The cat's two crouches before a pounce (adult, kitten) fill the egg row's spare frames. */
const CAT_CROUCH = 12;
/** Frames in the effects sheet (sheet 0). */
const GHOST = 0;
const ZZZ = 1;
/** The wing's frames, raised (3), level (4) and lowered (5), in the order of a beat. */
const WING_BEAT = Uint8Array.from([3, 4, 5, 4]);
/**
 * Sleep: three small z's rise from its head one after another, each swaying side to
 * side as it goes, so together they make a wave. Each takes Z_PERIOD ticks to rise
 * Z_RISE rows; the last Z_FADE ticks it fades out.
 */
const Z_PERIOD = 120;
const Z_RISE = 15;
const Z_FADE = 24;
/** Each wing position shows this many ticks; the wings flicker for their last second. */
const FLAP_TICKS = 4;
const WING_FLICKER = 60;

const WHITE = packHex('#ffffff');
const STAR = packHex('#f8d84a');
const SPARKLE = packHex('#f4fbff');
const ACORN = packHex('#8a5a2a');
/** A unicorn's sparkles. */
const RAINBOW = Uint32Array.from(
  ['#f58ac4', '#fff4a0', '#6ad0f0', '#a878e8', '#ffffff'].map(packHex),
);

/**
 * Fish palettes (fins, body, stripes and spots), by colour (species.ts fishColour).
 * The first is the plain fish's own colours, which the fish sheets are drawn in;
 * every other palette repaints those three.
 */
const FISH_PALETTES = [
  ['#3a80c4', '#8ac8ec', '#e8f0f8'], // blue
  ['#c8501a', '#f89a3a', '#ffe0a0'], // goldfish
  ['#b8401a', '#f8821e', '#ffffff'], // clownfish
  ['#c89a10', '#f8e048', '#fffbd8'], // lemon
  ['#5a2e98', '#a878e8', '#f8d84a'], // royal purple
  ['#2e7a3e', '#78cc6a', '#e4f49a'], // green
  ['#1e3c9a', '#48b8f0', '#ff4a4a'], // neon
  ['#b0305a', '#f48aa8', '#ffe0ea'], // pink
  ['#4a5868', '#c0c8d2', '#2e3846'], // silver
].map((p) => p.map((c) => packHex(c)));
/** The atlas sheet of fish variant v is FISH_SHEET + v, after the species sheets. */
const FISH_SHEET = SHEETS.length;

/** Every frame of every sheet, as packed colours (alpha 0 is see-through). */
export interface SpriteAtlas {
  readonly pixels: Uint32Array;
}

const images = new Map<string, Promise<HTMLImageElement>>();

/** A sheet from public/sprites/, loaded once and shared (the globe and the egg swatches). */
function sheetImage(name: string): Promise<HTMLImageElement> {
  let p = images.get(name);
  if (!p) {
    const img = new Image();
    img.src = `${import.meta.env.BASE_URL}sprites/${name}.png`;
    p = img.decode().then(() => img);
    images.set(name, p);
  }
  return p;
}

const eggs = new Map<number, Promise<HTMLCanvasElement>>();

/**
 * A species' egg as drawn in the globe: its egg frame from the sheet (frame
 * EGG_WHOLE), centred on an 8 × 8 transparent canvas. Made once per species.
 */
export function eggFrame(species: number): Promise<HTMLCanvasElement> {
  let p = eggs.get(species);
  if (!p) {
    p = sheetImage(SHEETS[species]).then((img) => {
      const fw = img.width / 5;
      const fx = (EGG_WHOLE % 5) * fw;
      const fy = ((EGG_WHOLE / 5) | 0) * ART_H;
      const raw = document.createElement('canvas');
      raw.width = fw;
      raw.height = ART_H;
      const rctx = raw.getContext('2d')!;
      rctx.drawImage(img, fx, fy, fw, ART_H, 0, 0, fw, ART_H);
      // Centre what is drawn (frog spawn and roe sit at the bottom of their frame).
      const data = rctx.getImageData(0, 0, fw, ART_H).data;
      let x0 = fw;
      let x1 = -1;
      let y0 = ART_H;
      let y1 = -1;
      for (let y = 0; y < ART_H; y++) {
        for (let x = 0; x < fw; x++) {
          if (data[(y * fw + x) * 4 + 3] === 0) continue;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      const out = document.createElement('canvas');
      out.width = EGG_SIZE;
      out.height = EGG_SIZE;
      if (x1 >= 0) {
        const dx = Math.floor((EGG_SIZE - (x1 - x0 + 1)) / 2) - x0;
        const dy = Math.floor((EGG_SIZE - (y1 - y0 + 1)) / 2) - y0;
        out.getContext('2d')!.drawImage(raw, dx, dy);
      }
      return out;
    });
    eggs.set(species, p);
  }
  return p;
}

/** A sheet's pixels, packed. */
async function sheetPixels(name: string): Promise<{ data: Uint32Array; w: number; h: number }> {
  const img = await sheetImage(name);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  return { data: new Uint32Array(data.buffer), w: img.width, h: img.height };
}

/** Loads every sheet, and makes a sheet for each kind of fish. */
export async function loadSprites(): Promise<SpriteAtlas> {
  const pixels = new Uint32Array((SHEETS.length + FISH_VARIANTS) * FRAMES * AREA);
  const forms = new Uint32Array(FISH_FORMS * 5 * AREA);
  await Promise.all([
    ...SHEETS.map(async (name, sheet) => {
      const { data, w, h } = await sheetPixels(name);
      // Species sheets are 5 frames across; the effects sheet's frames are 8 wide.
      const fw = sheet === 0 ? 8 : w / 5;
      cutSheet(pixels, sheet, data, w, h, fw);
    }),
    sheetPixels('fish-forms').then(({ data, w, h }) => cutSheet(forms, 0, data, w, h, w / 5)),
  ]);
  for (let v = 0; v < FISH_VARIANTS; v++) makeFishSheet(pixels, forms, v);
  return { pixels };
}

/**
 * Fills fish variant v's sheet: the plain fish's sheet (fry and roe) with the
 * adult row swapped for its form, repainted in its palette.
 */
export function makeFishSheet(pixels: Uint32Array, forms: Uint32Array, v: number): void {
  const sheet = (FISH_SHEET + v) * FRAMES * AREA;
  pixels.copyWithin(sheet, FISH * FRAMES * AREA, (FISH + 1) * FRAMES * AREA);
  const form = fishForm(v) * 5 * AREA;
  pixels.set(forms.subarray(form, form + 5 * AREA), sheet);
  const from = FISH_PALETTES[0];
  const to = FISH_PALETTES[fishColour(v) % FISH_COLOURS];
  for (let i = sheet; i < sheet + FRAMES * AREA; i++) {
    const p = pixels[i];
    if (p === from[0]) pixels[i] = to[0];
    else if (p === from[1]) pixels[i] = to[1];
    else if (p === from[2]) pixels[i] = to[2];
  }
}

/**
 * Copies a sheet's frames (row after row, 5 to a row, each `fw` wide and ART_H high)
 * into the atlas, each in the middle of its cell.
 */
export function cutSheet(
  dest: Uint32Array,
  sheet: number,
  src: Uint32Array,
  width: number,
  height: number,
  fw: number,
): void {
  const cols = (width / fw) | 0;
  const rows = (height / ART_H) | 0;
  const ox = (FRAME - fw) >> 1;
  const oy = (FRAME - ART_H) >> 1;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols && col < 5; col++) {
      const base = (sheet * FRAMES + row * 5 + col) * AREA;
      for (let y = 0; y < ART_H; y++) {
        for (let x = 0; x < fw; x++) {
          dest[base + (y + oy) * FRAME + x + ox] = src[(row * ART_H + y) * width + col * fw + x];
        }
      }
    }
  }
}

/**
 * Draws every egg and animal into `out` (the renderer's canvas, `side` pixels square,
 * the grid's corner at (left, left)), skipping pixels outside the ball and pixels the
 * glass rim (`front`) covers.
 */
export function drawCreatures(
  out: Uint32Array,
  side: number,
  left: number,
  grid: Grid,
  front: Uint32Array,
  atlas: SpriteAtlas,
  tick: number,
): void {
  const c = grid.creatures;
  for (let k = 0; k < MAX_CREATURES; k++) {
    const sp = c.species[k];
    if (sp === 0) continue;
    const stage = c.stage[k];
    const state = c.state[k];
    const h = bodyH(sp, stage);
    let x = Math.round(c.x[k]);
    let y = Math.round(c.y[k]);
    let sheet = sp === FISH ? FISH_SHEET + c.variant[k] : sp;
    let frame: number;
    let rot = 0;
    let flip = c.facing[k] < 0;
    let white = false;
    let fade = false;

    if (stage === EGG) {
      const cracked = c.age[k] >= HATCH_TICKS - CRACK_TICKS;
      frame = cracked ? EGG_CRACKED : EGG_WHOLE;
      rot = c.spin[k];
      flip = false;
      // About to hatch: it wobbles.
      if (cracked && ((tick >> 2) & 1) === 1) x += (tick >> 3) & 1 ? 1 : -1;
    } else {
      const row = stage === ADULT ? 0 : BABY_ROW;
      frame = row + IDLE;
      if (state === S_WALK || state === S_FLEE)
        frame = row + WALK + (((tick >> (state === S_FLEE ? 2 : 3)) + k) & 1);
      else if (state === S_SWIM) frame = row + WALK + (((tick >> 4) + k) & 1);
      else if (sp === CAT && state === S_ACT && c.ground[k] === 1)
        frame = CAT_CROUCH + (stage === ADULT ? 0 : 1);
      else if (state === S_ACT || state === S_CLIMB || (state === S_HELD && AQUATIC[sp]))
        frame = row + ACT; // (a fish flops in the player's hand; the others just hang)
      else if (state === S_SLEEP) frame = row + SLEEP;
      else if (state === S_FLY && AQUATIC[sp]) frame = row + WALK + (((tick >> 3) + k) & 1);
      else if (state === S_TUMBLE) rot = c.spin[k];
      else if (state === S_DYING) {
        const t = c.timer[k];
        if (t < FLASH_TICKS) white = ((t >> 2) & 1) === 1;
        else if (t < TOPPLE_TICKS) rot = flip ? 1 : 3;
        else {
          // Its ghost floats up and fades.
          sheet = 0;
          frame = GHOST;
          flip = false;
          y -= ((t - TOPPLE_TICKS) / 4) | 0;
          fade = t > DYING_TICKS - 30;
        }
      }
    }
    blit(
      out,
      side,
      left,
      grid,
      front,
      atlas.pixels,
      sheet,
      frame,
      x,
      y,
      h,
      rot,
      flip,
      white,
      fade,
      tick,
    );

    if (stage === EGG || state === S_DYING) continue;
    const top = y - h;
    const right = c.facing[k] > 0;
    if (state === S_FLY && (c.wings[k] > WING_FLICKER || ((tick >> 2) & 1) === 0)) {
      // An angel wing out of its back (the art faces right; its root lands on the body's top row).
      const beat = WING_BEAT[(((tick / FLAP_TICKS) | 0) + k) & 3];
      blit(
        out,
        side,
        left,
        grid,
        front,
        atlas.pixels,
        0,
        beat,
        right ? x - 1 : x + 1,
        top + 4,
        8,
        0,
        !right,
        false,
        false,
        tick,
      );
    }
    if (state === S_DIZZY) {
      // Two stars circling over its head.
      const a = tick * 0.15 + k;
      const sx = Math.round(Math.cos(a) * 3);
      const sy = Math.round(Math.sin(a));
      dot(out, side, left, grid, front, x + sx, top - 1 + sy, STAR);
      dot(out, side, left, grid, front, x - sx, top - 1 - sy, STAR);
    } else if (state === S_SLEEP) {
      for (let j = 0; j < 3; j++) {
        const p = (tick + k * 37 + j * (Z_PERIOD / 3)) % Z_PERIOD;
        const rise = ((p * Z_RISE) / Z_PERIOD) | 0;
        const drift = (rise >> 2) + Math.round(Math.sin(p * 0.1) * 1.5);
        // The z sits in its frame's bottom left corner, 3 x 4.
        const zx = right ? x + 1 + drift : x - 3 - drift;
        blit(
          out,
          side,
          left,
          grid,
          front,
          atlas.pixels,
          0,
          ZZZ,
          zx + 4,
          top - rise,
          8,
          0,
          false,
          false,
          p > Z_PERIOD - Z_FADE,
          tick,
        );
      }
    }
    if (c.wings[k] > 0 && ((tick + k * 7) & 3) === 0) {
      const w = bodyW(sp, stage);
      const h2 = Math.imul(tick + k, 0x9e3779b1) >>> 0;
      dot(
        out,
        side,
        left,
        grid,
        front,
        x - (w >> 1) + (h2 % (w + 2)) - 1,
        y - ((h2 >>> 8) % (h + 1)),
        SPARKLE,
      );
    }
    if (sp === UNICORN && (c.magic[k] > 0 || state === S_ACT || ((tick + k * 11) & 31) === 0)) {
      // Rainbow sparkles: a burst as it changes, a shower as it rears, a twinkle now and then.
      const w = bodyW(sp, stage);
      const n = c.magic[k] > 0 ? 3 : 1;
      for (let j = 0; j < n; j++) {
        const h2 = Math.imul(tick * 3 + j + k * 101, 0x9e3779b1) >>> 0;
        const spread = c.magic[k] > 0 ? 4 : 1;
        dot(
          out,
          side,
          left,
          grid,
          front,
          x - (w >> 1) - spread + (h2 % (w + 2 * spread)),
          y + 1 - ((h2 >>> 8) % (h + 2 * spread)),
          RAINBOW[(h2 >>> 20) % RAINBOW.length],
        );
      }
    }
    if (c.carry[k] !== 0) {
      dot(
        out,
        side,
        left,
        grid,
        front,
        x + c.facing[k] * ((bodyW(sp, stage) >> 1) + 1),
        top + 3,
        ACORN,
      );
    }
  }
}

/**
 * Draws one frame with its bottom row on row y and its middle on column x (turned,
 * it is centred on the body instead), mirrored if `flip`, turned `rot` quarter turns
 * clockwise, all white if `white`, every other pixel if `fade`.
 */
function blit(
  out: Uint32Array,
  side: number,
  left: number,
  grid: Grid,
  front: Uint32Array,
  pixels: Uint32Array,
  sheet: number,
  frame: number,
  x: number,
  y: number,
  h: number,
  rot: number,
  flip: boolean,
  white: boolean,
  fade: boolean,
  tick: number,
): void {
  const { size, mask } = grid;
  const base = (sheet * FRAMES + frame) * AREA;
  const top = rot === 0 ? y - ART_BOTTOM : Math.round(y - (h - 1) / 2 - (FRAME - 1) / 2);
  for (let fy = 0; fy < FRAME; fy++) {
    const gy = top + fy;
    if (gy < 0 || gy >= size) continue;
    for (let fx = 0; fx < FRAME; fx++) {
      const gx = x - FRAME / 2 + fx;
      if (gx < 0 || gx >= size) continue;
      let sx = fx;
      let sy = fy;
      if (rot === 1) {
        sx = fy;
        sy = FRAME - 1 - fx;
      } else if (rot === 2) {
        sx = FRAME - 1 - fx;
        sy = FRAME - 1 - fy;
      } else if (rot === 3) {
        sx = FRAME - 1 - fy;
        sy = fx;
      }
      if (flip) sx = FRAME - 1 - sx;
      const p = pixels[base + sy * FRAME + sx];
      if (p >>> 24 === 0) continue;
      if (fade && ((gx + gy + tick) & 1) === 1) continue;
      const i = gy * size + gx;
      if (mask[i] === 0) continue;
      const o = (gy + left) * side + gx + left;
      if (front[o] !== 0) continue;
      out[o] = white ? WHITE : p;
    }
  }
}

function dot(
  out: Uint32Array,
  side: number,
  left: number,
  grid: Grid,
  front: Uint32Array,
  x: number,
  y: number,
  color: number,
): void {
  const { size, mask } = grid;
  if (x < 0 || y < 0 || x >= size || y >= size || mask[y * size + x] === 0) return;
  const o = (y + left) * side + x + left;
  if (front[o] === 0) out[o] = color;
}
