import type { Grid } from '../sim/grid';
import { EMPTY, MATERIALS, WALL } from '../sim/materials';
import { COLORS, packHex } from './color';
import { drawBack, drawFront, globeLayout, integerScale, type GlobeLayout } from './globe';

const SHADES = 4;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Draws the grid one pixel per cell into an ImageData, composites it between the
 * backdrop and the glass layer, and scales the frame to the screen by a whole number.
 */
export class Renderer {
  readonly layout: GlobeLayout;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly simCanvas: HTMLCanvasElement;
  private readonly simCtx: CanvasRenderingContext2D;
  private readonly simImage: ImageData;
  private readonly simPixels: Uint32Array;
  private readonly back: HTMLCanvasElement;
  private readonly front: HTMLCanvasElement;
  /** Empty-cell colour per cell (a dithered vignette towards the glass). */
  private readonly emptyColors: Uint32Array;
  /** Material colours, SHADES per material. */
  private readonly materialColors: Uint32Array;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly grid: Grid,
  ) {
    const size = grid.size;
    this.layout = globeLayout(size);
    canvas.width = this.layout.width;
    canvas.height = this.layout.height;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;

    this.simCanvas = makeCanvas(size, size);
    this.simCtx = this.simCanvas.getContext('2d')!;
    this.simImage = this.simCtx.createImageData(size, size);
    this.simPixels = new Uint32Array(this.simImage.data.buffer);

    this.back = makeCanvas(this.layout.width, this.layout.height);
    this.back.getContext('2d')!.putImageData(drawBack(this.layout), 0, 0);
    this.front = makeCanvas(this.layout.width, this.layout.height);
    this.front.getContext('2d')!.putImageData(drawFront(this.layout), 0, 0);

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

    this.materialColors = new Uint32Array(MATERIALS.length * SHADES);
    for (const m of MATERIALS) {
      for (let s = 0; s < SHADES; s++) {
        this.materialColors[m.id * SHADES + s] = packHex(m.palette[s % m.palette.length]);
      }
    }
  }

  render(): void {
    const { type, shade } = this.grid;
    const px = this.simPixels;
    const empty = this.emptyColors;
    const colors = this.materialColors;
    for (let i = 0; i < px.length; i++) {
      const t = type[i];
      if (t === WALL) px[i] = 0;
      else if (t === EMPTY) px[i] = empty[i];
      else px[i] = colors[t * SHADES + (shade[i] & (SHADES - 1))];
    }
    this.simCtx.putImageData(this.simImage, 0, 0);
    const ctx = this.ctx;
    ctx.drawImage(this.back, 0, 0);
    ctx.drawImage(this.simCanvas, 0, 0);
    ctx.drawImage(this.front, 0, 0);
  }

  /**
   * Sizes the canvas to the largest whole number of device pixels per art pixel
   * that fits the available CSS box, so pixels stay perfectly square.
   */
  fit(availWidth: number, availHeight: number, dpr: number): number {
    const { width, height } = this.layout;
    const scale = integerScale(width, height, availWidth, availHeight, dpr);
    const style = this.canvas.style;
    style.width = `${(width * scale) / dpr}px`;
    style.height = `${(height * scale) / dpr}px`;

    // Centring can leave the canvas on a fraction of a device pixel (e.g. left = 542.5),
    // which makes art pixels uneven or soft. Nudge it onto the device-pixel grid.
    style.transform = '';
    const r = this.canvas.getBoundingClientRect();
    const nudgeX = (Math.round(r.left * dpr) - r.left * dpr) / dpr;
    const nudgeY = (Math.round(r.top * dpr) - r.top * dpr) / dpr;
    if (nudgeX !== 0 || nudgeY !== 0) style.transform = `translate(${nudgeX}px, ${nudgeY}px)`;
    return scale;
  }
}
