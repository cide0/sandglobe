import type { Grid } from '../sim/grid';
import { EMPTY, FAMILY, FAMILY_LIQUID, MATERIALS, WALL } from '../sim/materials';
import { COLORS } from './color';

/**
 * A small picture of a globe's contents for the scene picker: every second cell,
 * in the material's own colours (liquids in their body shade), inside a ring of glass.
 * The canvas is size / 2 pixels wide; CSS shows it pixelated.
 */
export function drawThumb(g: Grid): HTMLCanvasElement {
  const side = g.size >> 1;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(side, side);
  const d = image.data;
  const empty = rgb(COLORS.emptyCenter);
  const glass = rgb(COLORS.glass);
  const { type, shade, mask, size } = g;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * 2 + 1) * size + x * 2 + 1;
      const t = type[i];
      let c: number[] | null = null;
      if (mask[i] === 1) {
        if (t === EMPTY) c = empty;
        else {
          const pal = MATERIALS[t].palette;
          c = rgb(
            FAMILY[t] === FAMILY_LIQUID
              ? pal[Math.min(2, pal.length - 1)]
              : pal[shade[i] % pal.length],
          );
        }
      } else if (t === WALL && touchesLive(g, i)) c = glass;
      if (!c) continue;
      const o = (y * side + x) * 4;
      d[o] = c[0];
      d[o + 1] = c[1];
      d[o + 2] = c[2];
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function touchesLive(g: Grid, i: number): boolean {
  const s = g.size;
  for (const j of [i - 2, i + 2, i - 2 * s, i + 2 * s])
    if (j >= 0 && j < g.mask.length && g.mask[j] === 1) return true;
  return false;
}

const cache = new Map<string, number[]>();
function rgb(hex: string): number[] {
  let c = cache.get(hex);
  if (!c) {
    const v = parseInt(hex.slice(1), 16);
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    cache.set(hex, c);
  }
  return c;
}
