import type { GlobeLayout } from '../render/globe';
import { paintStroke } from '../sim/brush';
import type { World } from '../sim/step';
import { brushMaterial, brushRadius, brushSpray, type ToolState } from '../ui/tools';

/**
 * Pour and erase with one pointer (mouse, pen or a finger). A press inside the ball
 * starts pouring; it keeps pouring while held, even without moving, until released.
 * Painting happens once per sim tick in apply(), not in the event handlers, so the
 * pour rate does not depend on how often the browser sends pointer events.
 */
export class PourInput {
  private pointerId: number | null = null;
  /** Latest pointer position and the last painted one, in cells. */
  private x = 0;
  private y = 0;
  private lastX = 0;
  private lastY = 0;
  /** A tap can press and release between two ticks: it still paints once. */
  private painted = false;
  private released = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly layout: GlobeLayout,
    private readonly tools: ToolState,
  ) {
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onEnd);
    canvas.addEventListener('pointercancel', this.onEnd);
    canvas.addEventListener('lostpointercapture', this.onEnd);
  }

  /** Paints from the last painted position to the pointer. Call once per sim tick. */
  apply(w: World): void {
    if (this.pointerId === null) return;
    paintStroke(
      w,
      this.lastX,
      this.lastY,
      this.x,
      this.y,
      brushRadius(this.tools),
      brushMaterial(this.tools),
      brushSpray(this.tools),
    );
    this.lastX = this.x;
    this.lastY = this.y;
    this.painted = true;
    if (this.released) this.pointerId = null;
  }

  private toCells(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.x = ((e.clientX - r.left) / r.width) * this.layout.width;
    this.y = ((e.clientY - r.top) / r.height) * this.layout.height;
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (this.pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.toCells(e);
    const { cx, cy, radius } = this.layout;
    if (Math.hypot(this.x - cx, this.y - cy) >= radius) return; // the rim and base are for shaking (M3)
    e.preventDefault();
    this.pointerId = e.pointerId;
    this.canvas.setPointerCapture(e.pointerId);
    this.lastX = this.x;
    this.lastY = this.y;
    this.painted = false;
    this.released = false;
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId === this.pointerId) this.toCells(e);
  };

  private readonly onEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    if (this.painted) this.pointerId = null;
    else this.released = true;
  };
}
