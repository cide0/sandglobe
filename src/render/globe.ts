import { COLORS, packHex } from './color';

/**
 * The glass ball and its wooden base, drawn once per grid size as pixel art.
 * Everything is written pixel by pixel (no canvas paths) so no edge is ever anti-aliased.
 */
export interface GlobeLayout {
  /** Frame size in art pixels: the grid plus room for the base below it. */
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
}

export function globeLayout(size: number): GlobeLayout {
  return {
    width: size,
    height: size + Math.round(32 * (size / 256)),
    cx: size / 2,
    cy: size / 2,
    radius: size / 2 - 4,
  };
}

/**
 * The largest whole number of device pixels per art pixel at which a frame of
 * width × height art pixels fits a box of availWidth × availHeight CSS pixels.
 * Never below 1, so a tiny box overflows rather than blurring the art.
 */
export function integerScale(
  width: number,
  height: number,
  availWidth: number,
  availHeight: number,
  dpr: number,
): number {
  return Math.max(
    1,
    Math.floor(Math.min((availWidth * dpr) / width, (availHeight * dpr) / height)),
  );
}

/** Where the wooden base sits, in art pixels (scaled from a 256 design). */
export interface BaseGeometry {
  /** Top of the collar that cups the ball, and the bottom of the feet. */
  readonly top: number;
  readonly bottom: number;
  /** Half the width of the plinth, its widest part. */
  readonly half: number;
}

export function baseGeometry(l: GlobeLayout): BaseGeometry {
  const s = l.width / 256;
  return {
    top: Math.round(l.cy + 0.87 * l.radius),
    bottom: l.height - Math.round(5 * s),
    half: Math.round(98 * s),
  };
}

/** The wooden base's parts, in art pixels: a collar that cups the ball, a plinth, two feet. */
interface WoodShape {
  collarTop: number;
  collarBottom: number;
  collarHalfTop: number;
  collarHalfBottom: number;
  plinthTop: number;
  plinthBottom: number;
  plinthHalf: number;
  footBottom: number;
  /** The feet span this far from the middle, on both sides. */
  footInner: number;
  footOuter: number;
}

function woodShape(l: GlobeLayout): WoodShape {
  const s = l.width / 256;
  const base = baseGeometry(l);
  const collarBottom = Math.round(l.cy + l.radius + 6 * s);
  return {
    collarTop: base.top,
    collarBottom,
    collarHalfTop: 62 * s,
    collarHalfBottom: 84 * s,
    plinthTop: collarBottom,
    plinthBottom: l.height - Math.round(8 * s),
    plinthHalf: base.half,
    footBottom: base.bottom,
    footInner: base.half - 22 * s,
    footOuter: base.half - 6 * s,
  };
}

/** Half the collar's width on row y (it widens downwards). */
function collarHalf(w: WoodShape, y: number): number {
  const t = (y - w.collarTop) / (w.collarBottom - w.collarTop);
  return Math.round(w.collarHalfTop + (w.collarHalfBottom - w.collarHalfTop) * t);
}

/**
 * True if the upright art-pixel position (x, y) is on the wood of the base, or
 * within `margin` art pixels of it, but never on the glass rim (which sits inside
 * the collar's cup and stays the glass).
 */
export function onWood(l: GlobeLayout, x: number, y: number, margin: number): boolean {
  const dx = Math.abs(x - l.cx);
  if (Math.hypot(x - l.cx, y - l.cy) < l.radius + 4) return false; // the glass and its rim
  const w = woodShape(l);
  if (y >= w.collarTop - margin && y < w.collarBottom) {
    const row = Math.max(w.collarTop, Math.floor(y));
    if (dx < collarHalf(w, row) + margin) return true;
  }
  if (y >= w.plinthTop - margin && y < w.plinthBottom + margin && dx < w.plinthHalf + margin) {
    return true;
  }
  return (
    y >= w.plinthBottom &&
    y < w.footBottom + margin &&
    dx > w.footInner - margin &&
    dx < w.footOuter + margin
  );
}

/** Cheap integer hash for repeatable wood grain. */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Background layer: backdrop colour and the soft dithered shadow under the base. */
export function drawBack(l: GlobeLayout): ImageData {
  const img = new ImageData(l.width, l.height);
  const px = new Uint32Array(img.data.buffer);
  const bg = packHex(COLORS.background);
  const shadow = packHex(COLORS.shadow);
  const s = l.width / 256;
  const shadowTop = l.height - Math.round(5 * s);
  const shadowHalf = Math.round(104 * s);
  for (let y = 0; y < l.height; y++) {
    for (let x = 0; x < l.width; x++) {
      const inShadow =
        y >= shadowTop && Math.abs(x + 0.5 - l.cx) < shadowHalf - (y - shadowTop) * 2;
      px[y * l.width + x] = inShadow && (x + y) % 2 === 0 ? shadow : bg;
    }
  }
  return img;
}

/** Front layer: glass rim, highlight arc, faint reflection and the wooden base. */
export function drawFront(l: GlobeLayout): ImageData {
  const img = new ImageData(l.width, l.height);
  const px = new Uint32Array(img.data.buffer);
  const R = l.radius;
  const s = l.width / 256;
  const c = {
    inner: [
      packHex(COLORS.glassInnerDim),
      packHex(COLORS.glassInner),
      packHex(COLORS.glassInnerLit),
    ],
    body: [packHex(COLORS.glassDim), packHex(COLORS.glass), packHex(COLORS.glassLit)],
    outline: packHex(COLORS.glassOutline),
    highlight: packHex(COLORS.highlight),
    reflection: packHex(COLORS.reflection),
    woodLight: packHex(COLORS.woodLight),
    wood: packHex(COLORS.wood),
    woodDark: packHex(COLORS.woodDark),
    woodOutline: packHex(COLORS.woodOutline),
  };

  // Base geometry (scaled from a 256 design).
  const wood = woodShape(l);
  const { collarTop, collarBottom, plinthTop, plinthBottom, plinthHalf, footBottom } = wood;

  for (let y = 0; y < l.height; y++) {
    const dy = y + 0.5 - l.cy;
    for (let x = 0; x < l.width; x++) {
      const dx = x + 0.5 - l.cx;
      const d = Math.sqrt(dx * dx + dy * dy);
      const i = y * l.width + x;

      // Glass rim, lit from the upper left in three bands.
      if (d >= R && d < R + 4) {
        const lit = (-dx - dy) / (d * Math.SQRT2);
        const band = lit > 0.45 ? 2 : lit < -0.45 ? 0 : 1;
        if (d < R + 1) px[i] = c.inner[band];
        else if (d < R + 3) px[i] = c.body[band];
        else px[i] = c.outline;
      }

      // Highlight arc in the upper left, inside the glass.
      if (d < R) {
        const a = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (d >= R - 6 * s && d < R - 4 * s && a > -160 && a < -122) px[i] = c.highlight;
        else if (d >= R - 6 * s && d < R - 4 * s && a > -116 && a < -108) px[i] = c.highlight;
        else if (d >= R - 5 * s && d < R - 3 * s && a > 18 && a < 52 && (x + y) % 4 === 0)
          px[i] = c.reflection;
      }

      // Wooden base: a collar that cups the ball, then a wider plinth.
      // The collar sits just outside the rim, so the whole glass edge stays visible.
      if (y >= collarTop && y < collarBottom && d >= R + 4) {
        const half = collarHalf(wood, y);
        const ax = Math.abs(dx);
        if (ax < half) {
          if (ax >= half - 1) px[i] = c.woodOutline;
          else if (d < R + 5) px[i] = c.woodDark;
          else if (y === collarBottom - 1) px[i] = c.woodDark;
          else if ((y - collarTop) % 5 === 2 && hash(x >> 3, y) % 3 !== 0) px[i] = c.woodDark;
          else px[i] = dx < 0 && ax >= half - 3 ? c.woodLight : c.wood;
        }
      } else if (y >= plinthTop && y < plinthBottom) {
        const ax = Math.abs(dx);
        if (ax < plinthHalf) {
          if (ax >= plinthHalf - 1 || y === plinthBottom - 1) px[i] = c.woodOutline;
          else if (y === plinthTop) px[i] = c.woodLight;
          else if ((y - plinthTop) % 4 === 3 && hash(x >> 4, y) % 4 !== 0) px[i] = c.wood;
          else px[i] = c.woodDark;
        }
      } else if (y >= plinthBottom && y < footBottom) {
        const ax = Math.abs(dx);
        if (ax < wood.footOuter && ax > wood.footInner) px[i] = c.woodOutline;
      }
    }
  }
  return img;
}
