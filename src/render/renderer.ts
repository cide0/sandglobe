import type { Grid } from '../sim/grid';
import {
  EFFECT,
  EFFECT_AETHER,
  EFFECT_FLICKER,
  EFFECT_FUSE,
  EFFECT_GLITTER,
  EFFECT_GLOW,
  EFFECT_PULSE,
  EFFECT_TWINKLE,
  EMPTY,
  FAMILY,
  FAMILY_GAS,
  FAMILY_LIQUID,
  MATERIALS,
  SPARK,
  WALL,
} from '../sim/materials';
import { FLASH_TICKS, SPARK_SHADE } from '../sim/dynamite';
import { aetherIndex, aetherTable } from './aether';
import { COLORS, packHex } from './color';
import { drawBack, drawFront, globeLayout, integerScale, type GlobeLayout } from './globe';
import { drawCreatures, type SpriteAtlas } from './sprites';

/** Colours per material in the lookup table (palettes of 4 repeat; flowers use 8). */
const SHADES = 8;
/** Liquid shades by depth (see Material.palette): the surface, just below, body, depths. */
const SURFACE = 0;
const BELOW = 1;
const BODY = 2;
const DEPTHS = 3;
/** Depth (cells) where a liquid starts to darken, and where it is fully dark. */
const DARK_FROM = 14;
const DARK_AT = 26;
/** Ripple sheen just under a liquid's surface: on rows down to this depth, every RIPPLE_GAP. */
const RIPPLE_DEPTH = 9;
const RIPPLE_GAP = 2;
/** The sheen is dashes RIPPLE_DASH long every RIPPLE_SPAN cells, drifting a cell every RIPPLE_TICKS. */
const RIPPLE_SPAN = 23;
const RIPPLE_DASH = 4;
const RIPPLE_TICKS = 6;
/** Hot things glow from this temperature, fully at GLOW_FULL (°C). */
const GLOW_FROM = 300;
const GLOW_FULL = 1100;
const GLOW_STEPS = 32;
/** Twinkle and glitter sparkle rates (out of 256 per cell per few ticks). */
const TWINKLE = 2;
const SPARKLE = 10;
/** Mushroom caps glow softly: a slow wave of light, at most PULSE_MAX of the way to warm white. */
const PULSE_TICKS = 3;
const PULSE_MAX = 0.4;
const PULSE_R = 255;
const PULSE_G = 236;
const PULSE_B = 190;
/** A dynamite stick about to blow flashes this colour, faster in the last FLASH_FAST ticks. */
const FLASH = packHex('#fff2e0');
const FLASH_FAST = 24;

/**
 * Draws the globe into a square canvas around the ball's centre, in art pixels: the
 * contents one pixel per cell, upright (the sim stays upright on screen whichever
 * way the globe is turned), between the base's shadow and the glass and wooden base.
 * Glass, base and shadow are turned by the globe's rotation with nearest-neighbour
 * sampling, so a turned globe is still made of whole, square art pixels. CSS scales
 * the canvas up by a whole number of device pixels per art pixel.
 *
 * The canvas is big enough for the base to swing all the way round; its size on
 * screen is chosen from the upright globe, so turning it never shrinks it. Pixels
 * the globe does not cover are transparent.
 */
export class Renderer {
  readonly layout: GlobeLayout;
  /** Side of the square output canvas, in art pixels (even, so the turn centre is a pixel corner). */
  readonly side: number;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly out: Uint32Array;
  /** Shadow under the base (0 elsewhere), and glass and base (0 where see-through), upright. */
  private readonly back: Uint32Array;
  private readonly front: Uint32Array;
  /** The same turned into the canvas, redrawn only when the rotation changes. */
  private readonly turnedBack: Uint32Array;
  private readonly turnedFront: Uint32Array;
  /** The rim upright in the canvas: fills any pixel the turned rim leaves open round the contents. */
  private readonly uprightFront: Uint32Array;
  private turnedAt = NaN;
  /** Where the grid's top-left corner sits in the canvas. */
  private readonly gridLeft: number;
  /** Empty-cell colour per cell (a dithered vignette towards the glass). */
  private readonly emptyColors: Uint32Array;
  /** Material colours, SHADES per material. */
  private readonly materialColors: Uint32Array;
  /** How deep in liquid each grid column is at the row being drawn (0 = its surface). */
  private readonly depth: Uint16Array;
  /** Glow colours (dull red to orange-yellow) and their strength, by heat step. */
  private readonly glowRgb: Uint8Array;
  private readonly glowMix: Float32Array;
  /** Aether's shimmer, round the colour wheel and back. */
  private readonly aether: Uint32Array;
  private readonly sparkle = packHex(COLORS.highlight);
  /** The animals' sprites, once loaded (until then animals are not drawn). */
  private sprites: SpriteAtlas | null = null;

  private scale = 1;
  private dpr = 1;
  /** The shake offset, in device pixels. */
  private offsetX = 0;
  private offsetY = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly grid: Grid,
  ) {
    const size = grid.size;
    const l = globeLayout(size);
    this.layout = l;
    const n = l.width * l.height;

    this.back = new Uint32Array(drawBack(l).data.buffer);
    const bg = packHex(COLORS.background);
    for (let i = 0; i < n; i++) if (this.back[i] === bg) this.back[i] = 0;
    this.front = new Uint32Array(drawFront(l).data.buffer);

    // The farthest drawn pixel from the turn centre sets the canvas size.
    let reach = l.radius + 4;
    for (let y = 0; y < l.height; y++) {
      for (let x = 0; x < l.width; x++) {
        const i = y * l.width + x;
        if (this.back[i] === 0 && this.front[i] === 0) continue;
        const dx = Math.max(Math.abs(x - l.cx), Math.abs(x + 1 - l.cx));
        const dy = Math.max(Math.abs(y - l.cy), Math.abs(y + 1 - l.cy));
        reach = Math.max(reach, Math.hypot(dx, dy));
      }
    }
    this.side = 2 * Math.ceil(reach + 1);

    canvas.width = this.side;
    canvas.height = this.side;
    this.ctx = canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(this.side, this.side);
    this.out = new Uint32Array(this.image.data.buffer);
    const area = this.side * this.side;
    this.turnedBack = new Uint32Array(area);
    this.turnedFront = new Uint32Array(area);
    this.uprightFront = new Uint32Array(area);
    this.turn(this.uprightFront, this.front, 0);
    // Only the rim: the base must not show through when the globe is turned.
    const rim = l.radius + 4;
    for (let y = 0, o = 0; y < this.side; y++) {
      for (let x = 0; x < this.side; x++, o++) {
        const dx = x + 0.5 - this.side / 2;
        const dy = y + 0.5 - this.side / 2;
        if (dx * dx + dy * dy >= rim * rim) this.uprightFront[o] = 0;
      }
    }
    this.gridLeft = this.side / 2 - l.cx;

    this.emptyColors = new Uint32Array(size * size);
    const center = packHex(COLORS.emptyCenter);
    const edge = packHex(COLORS.emptyEdge);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot(x + 0.5 - grid.cx, y + 0.5 - grid.cy) / grid.radius;
        const dither = d > 0.8 && d <= 0.9 && (x + y) % 2 === 0;
        this.emptyColors[y * size + x] = d > 0.9 || dither ? edge : center;
      }
    }

    this.depth = new Uint16Array(size);
    this.glowRgb = new Uint8Array(GLOW_STEPS * 3);
    this.glowMix = new Float32Array(GLOW_STEPS);
    for (let k = 0; k < GLOW_STEPS; k++) {
      const f = k / (GLOW_STEPS - 1);
      // Dull red, then orange, then yellow-white.
      this.glowRgb[k * 3] = 170 + 85 * f;
      this.glowRgb[k * 3 + 1] = 30 + 170 * f * f;
      this.glowRgb[k * 3 + 2] = 20 + 60 * f * f * f;
      this.glowMix[k] = 0.35 + 0.55 * f;
    }
    this.aether = aetherTable();
    this.materialColors = new Uint32Array(MATERIALS.length * SHADES);
    for (const m of MATERIALS) {
      for (let s = 0; s < SHADES; s++) {
        this.materialColors[m.id * SHADES + s] = packHex(m.palette[s % m.palette.length]);
      }
    }
  }

  /**
   * Draws the globe turned by `rotation` radians (clockwise on screen) at sim tick
   * `tick`. Grains show their own shade, so you see them tumble; a liquid is shaded
   * by how deep each cell lies under its surface, with a slow ripple sheen, so it
   * reads as one body whose surface moves rather than as loose pixels.
   */
  render(rotation: number, tick = 0): void {
    if (rotation !== this.turnedAt) {
      this.turn(this.turnedBack, this.back, rotation);
      this.turn(this.turnedFront, this.front, rotation);
      this.turnedAt = rotation;
    }
    const { type, shade, temp, life, size } = this.grid;
    const glowRgb = this.glowRgb;
    const glowMix = this.glowMix;
    const aether = this.aether;
    const sparkle = this.sparkle;
    const salt = Math.imul(tick >> 2, 0x2c1b3c6d);
    const flickerSalt = Math.imul(tick, 0x632be5ab);
    const pulse = tick >> 2;
    const cycle = tick >> 3;
    const out = this.out;
    const tb = this.turnedBack;
    const tf = this.turnedFront;
    const uf = this.uprightFront;
    const empty = this.emptyColors;
    const colors = this.materialColors;
    const side = this.side;
    const left = this.gridLeft;
    const depth = this.depth;
    const drift = ((tick / RIPPLE_TICKS) | 0) % RIPPLE_SPAN;

    for (let oy = 0, o = 0; oy < side; oy++) {
      const gy = oy - left;
      const inRows = gy >= 0 && gy < size;
      for (let ox = 0; ox < side; ox++, o++) {
        const gx = ox - left;
        const inGrid = inRows && gx >= 0 && gx < size;
        let t = EMPTY;
        let i = 0;
        let d = 0;
        if (inGrid) {
          i = gy * size + gx;
          t = type[i];
          // Depth under the surface: 0 under air, counting on down through the liquid.
          if (FAMILY[t] === FAMILY_LIQUID) {
            const above = gy > 0 ? type[i - size] : EMPTY;
            d = above === t ? depth[gx] + 1 : above === EMPTY ? 0 : BELOW;
            // Aether's colour bands follow its depth, so a one-cell air gap in a
            // sloshing column must not restart the count (or it shows as a streak).
            if (
              above === EMPTY &&
              EFFECT[t] === EFFECT_AETHER &&
              gy > 1 &&
              type[i - 2 * size] === t
            )
              d = depth[gx] + 1;
          } else if (t === EMPTY && gy > 0 && EFFECT[type[i - size]] === EFFECT_AETHER) {
            // Carry Aether's depth through the gap (see above).
            d = depth[gx] + 1;
          }
          depth[gx] = d;
        }
        const f = tf[o];
        if (f !== 0) {
          out[o] = f;
          continue;
        }
        if (inGrid) {
          if (t === EMPTY) {
            out[o] = empty[i];
            continue;
          }
          if (t === WALL) {
            const u = uf[o];
            out[o] = u !== 0 ? u : tb[o];
            continue;
          }
          const effect = EFFECT[t];
          const family = FAMILY[t];
          const h = Math.imul(i ^ salt, 0x9e3779b1) >>> 24;
          let c: number;
          if (family === FAMILY_LIQUID) {
            let s = BODY;
            if (d === 0) s = SURFACE;
            else if (d === 1) s = BELOW;
            else if (d <= RIPPLE_DEPTH) {
              // Dashes of sheen, each row drifting the other way to the one above.
              const along = (d & 2) === 0 ? gx + drift + d * 7 : gx - drift + d * 7 + RIPPLE_SPAN;
              if (d % RIPPLE_GAP === 0 && along % RIPPLE_SPAN < RIPPLE_DASH) s = BELOW;
            } else if (d >= DARK_AT || (d >= DARK_FROM && ((gx + gy) & 1) === 0)) s = DEPTHS;
            // Lava and molten glass: bright streaks that slide across the glow.
            if (effect === EFFECT_GLOW && s >= BODY && ((gx * 3 + gy * 5 + pulse) & 31) < 3)
              s = BELOW;
            if (effect === EFFECT_AETHER) {
              // Its own colours, carried by the cell (see aether.ts).
              c = h < SPARKLE ? sparkle : aether[aetherIndex(shade[i], d, tick)];
            } else c = colors[t * SHADES + s];
          } else if (effect === EFFECT_FLICKER) {
            c = colors[t * SHADES + ((Math.imul(i ^ flickerSalt, 0x9e3779b1) >>> 30) & 3)];
          } else if (effect === EFFECT_FUSE) {
            // Dynamite: the fuse's tip sputters like a spark; near the end the stick flashes.
            const s = shade[i] & (SHADES - 1);
            if (s === SPARK_SHADE) {
              c = colors[SPARK * SHADES + ((Math.imul(i ^ flickerSalt, 0x9e3779b1) >>> 30) & 3)];
            } else {
              c = colors[t * SHADES + s];
              const l = life[i];
              if (l !== 0 && l <= FLASH_TICKS && ((tick >> (l <= FLASH_FAST ? 1 : 3)) & 1) === 0)
                c = FLASH;
            }
          } else if (effect === EFFECT_GLITTER) {
            c = h < SPARKLE ? sparkle : colors[t * SHADES + ((shade[i] + cycle) & (SHADES - 1))];
          } else {
            c = colors[t * SHADES + (shade[i] & (SHADES - 1))];
            if (effect === EFFECT_TWINKLE && h < TWINKLE) c = sparkle;
            else if (effect === EFFECT_PULSE) {
              const wave = (gx * 2 + gy * 3 + ((tick / PULSE_TICKS) | 0)) & 63;
              const f = ((wave < 32 ? wave : 63 - wave) / 31) * PULSE_MAX;
              const r = (c & 0xff) + (PULSE_R - (c & 0xff)) * f;
              const g2 = ((c >> 8) & 0xff) + (PULSE_G - ((c >> 8) & 0xff)) * f;
              const b = ((c >> 16) & 0xff) + (PULSE_B - ((c >> 16) & 0xff)) * f;
              c = (0xff000000 | (b << 16) | (g2 << 8) | r) >>> 0;
            }
          }
          // Anything hot glows, dull red to orange (lava has its own colours).
          const heat = temp[i];
          if (heat > GLOW_FROM && effect !== EFFECT_GLOW && family !== FAMILY_GAS) {
            let k = (((heat - GLOW_FROM) * GLOW_STEPS) / (GLOW_FULL - GLOW_FROM)) | 0;
            if (k >= GLOW_STEPS) k = GLOW_STEPS - 1;
            const f = glowMix[k];
            const r = (c & 0xff) + (glowRgb[k * 3] - (c & 0xff)) * f;
            const g2 = ((c >> 8) & 0xff) + (glowRgb[k * 3 + 1] - ((c >> 8) & 0xff)) * f;
            const b = ((c >> 16) & 0xff) + (glowRgb[k * 3 + 2] - ((c >> 16) & 0xff)) * f;
            c = (0xff000000 | (b << 16) | (g2 << 8) | r) >>> 0;
          }
          out[o] = c;
          continue;
        }
        const u = uf[o];
        out[o] = u !== 0 ? u : tb[o];
      }
    }
    if (this.sprites) drawCreatures(out, side, left, this.grid, tf, this.sprites, tick);
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Starts drawing the eggs and animals with these sprites. */
  setSprites(atlas: SpriteAtlas): void {
    this.sprites = atlas;
  }

  /**
   * Turns an upright layer (layout.width × layout.height) by `rotation` about the
   * ball's centre into a canvas-sized layer: each canvas pixel takes the upright
   * pixel under its centre, turned back.
   */
  private turn(dest: Uint32Array, src: Uint32Array, rotation: number): void {
    const { width: w, height: h, cx, cy } = this.layout;
    const side = this.side;
    const half = side / 2;
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    let o = 0;
    for (let oy = 0; oy < side; oy++) {
      const dy = oy + 0.5 - half;
      const dx0 = 0.5 - half;
      let fx = cx + c * dx0 + s * dy;
      let fy = cy - s * dx0 + c * dy;
      for (let ox = 0; ox < side; ox++, o++) {
        dest[o] = fx >= 0 && fy >= 0 && fx < w && fy < h ? src[(fy | 0) * w + (fx | 0)] : 0;
        fx += c;
        fy -= s;
      }
    }
  }

  /**
   * Sizes and places the canvas: the largest whole number of device pixels per art
   * pixel at which the upright globe fits the stage, centred in it, with the canvas's
   * corner on a whole device pixel so art pixels stay perfectly square.
   */
  fit(stage: DOMRect, dpr: number): number {
    const { width, height, cx, cy } = this.layout;
    const scale = integerScale(width, height, stage.width, stage.height, dpr);
    this.scale = scale;
    this.dpr = dpr;
    const px = scale / dpr; // CSS pixels per art pixel
    const half = this.side / 2;
    const snap = (v: number): number => Math.round(v * dpr) / dpr;
    const left = snap(stage.left + (stage.width - width * px) / 2 + (cx - half) * px);
    const top = snap(stage.top + (stage.height - height * px) / 2 + (cy - half) * px);
    const style = this.canvas.style;
    style.width = `${this.side * px}px`;
    style.height = `${this.side * px}px`;
    style.left = `${left - stage.left}px`;
    style.top = `${top - stage.top}px`;
    this.applyOffset();
    return scale;
  }

  /**
   * Moves the drawn globe by an offset in art pixels (it follows a shake), snapped to
   * whole device pixels: art pixels stay square and sharp, and at 3 device pixels per
   * art pixel the glass glides in steps three times finer than the art.
   */
  setOffset(artX: number, artY: number): void {
    const x = Math.round(artX * this.scale);
    const y = Math.round(artY * this.scale);
    if (x === this.offsetX && y === this.offsetY) return;
    this.offsetX = x;
    this.offsetY = y;
    this.applyOffset();
  }

  /** Applies the offset, kept in device pixels. */
  private applyOffset(): void {
    const x = this.offsetX / this.dpr;
    const y = this.offsetY / this.dpr;
    this.canvas.style.transform = x !== 0 || y !== 0 ? `translate(${x}px, ${y}px)` : '';
  }

  /** The ball's centre on screen, in client pixels (it moves with a shake). */
  centre(): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  /** The centre of grid cell (x, y) on screen, in client pixels (the contents are never turned). */
  cellToClient(x: number, y: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [
      r.left + ((x + 0.5 - this.layout.cx) / this.side + 0.5) * r.width,
      r.top + ((y + 0.5 - this.layout.cy) / this.side + 0.5) * r.height,
    ];
  }

  /** The size of one art pixel on screen, in CSS pixels. */
  artPixel(): number {
    return this.canvas.getBoundingClientRect().width / this.side;
  }

  /**
   * A client position in the upright globe's art pixels, through the globe as drawn:
   * shifted by the shake and turned by `rotation`. With rotation 0 these are the
   * grid's cells (the contents are never turned).
   */
  toGlobe(clientX: number, clientY: number, rotation = 0): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const dx = ((clientX - r.left) / r.width - 0.5) * this.side;
    const dy = ((clientY - r.top) / r.height - 0.5) * this.side;
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    return [this.layout.cx + c * dx + s * dy, this.layout.cy - s * dx + c * dy];
  }
}
