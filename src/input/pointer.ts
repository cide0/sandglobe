import { onWood } from '../render/globe';
import type { Renderer } from '../render/renderer';
import type { Ball } from '../sim/ball';
import { SPECIES_OF_EGG } from '../creatures/species';
import { layEgg } from '../creatures/store';
import { placeStick } from '../sim/dynamite';
import { DYNAMITE } from '../sim/materials';
import { paintStroke } from '../sim/brush';
import type { World } from '../sim/step';
import { brushMaterial, brushRadius, brushSpray, type ToolState } from '../ui/tools';

type Mode = 'idle' | 'pour' | 'shake' | 'turn';

/** Art pixels beyond the glass that still count as grabbing it, so it is easy to catch with a finger. */
const GLASS_GRAB = 28;
/** Art pixels round the wood of the base that still count as grabbing it (never the glass rim). */
const BASE_GRAB = 3;

/**
 * Every pointer on the globe (mouse, pen, fingers), in one code path:
 * - one pointer pressed inside the ball pours (or erases) while held, even when still;
 * - one pointer pressed on the glass (or just outside it) grabs the ball to shake:
 *   it follows the drag on a spring, as hard and in any direction, and springs back;
 * - one pointer pressed on the wood of the base (not the glass rim it holds) turns
 *   the whole globe round its centre, following the pointer's angle; it stays where
 *   it is let go (upright if close);
 * - a second finger anywhere turns the gesture into a shake, so phones can shake
 *   without aiming. It keeps shaking until every finger is up.
 * Positions go through the globe as drawn (shifted and turned), so you pour and grab
 * what you see. Painting happens once per sim tick in apply(), not in the event
 * handlers, so the pour rate does not depend on how often the browser sends events.
 */
export class PointerInput {
  /** Every pressed pointer, in client (CSS) pixels. */
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private mode: Mode = 'idle';

  /** Pouring: the pointer, its latest and last painted position in cells. */
  private pourId: number | null = null;
  private x = 0;
  private y = 0;
  private lastX = 0;
  private lastY = 0;
  /** A tap can press and release between two ticks: it still paints once. */
  private painted = false;
  private released = false;

  /** Shaking: client position of the grab, and the pull last given to the ball, in cells. */
  private grabX = 0;
  private grabY = 0;
  private pullX = 0;
  private pullY = 0;

  /** Turning: the pointer's last angle round the ball's centre. */
  private turnAngle = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: Renderer,
    private readonly tools: ToolState,
    private readonly ball: Ball,
  ) {
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onEnd);
    canvas.addEventListener('pointercancel', this.onEnd);
    canvas.addEventListener('lostpointercapture', this.onEnd);
  }

  /** Paints from the last painted position to the pointer. Call once per sim tick. */
  apply(w: World): void {
    if (this.pourId === null) return;
    const material = brushMaterial(this.tools);
    const species = SPECIES_OF_EGG[material];
    if (species !== 0 || material === DYNAMITE) {
      // Eggs and dynamite: one per tap, where it was pressed.
      if (!this.painted) {
        if (species !== 0) layEgg(w.grid.creatures, species, this.x, this.y);
        else placeStick(w, this.x, this.y);
      }
      this.painted = true;
      if (this.released) this.pourId = null;
      return;
    }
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
    if (this.released) this.pourId = null;
  }

  /** What a press at this client position would grab. */
  private hit(cx: number, cy: number): Mode {
    const [x, y] = this.renderer.toGlobe(cx, cy, this.ball.rotation);
    const l = this.renderer.layout;
    const d = Math.hypot(x - l.cx, y - l.cy);
    if (d < l.radius) return 'pour'; // round: the same whichever way it is turned
    // Only the wood itself turns; the glass rim where it sits in the collar still shakes.
    if (onWood(l, x, y, BASE_GRAB)) return 'turn';
    if (d < l.radius + GLASS_GRAB) return 'shake';
    return 'idle';
  }

  /** CSS pixels per art pixel. */
  private pixel(): number {
    return this.canvas.getBoundingClientRect().width / this.renderer.side;
  }

  private centroid(): [number, number] {
    let x = 0;
    let y = 0;
    for (const p of this.pointers.values()) {
      x += p.x;
      y += p.y;
    }
    const n = Math.max(1, this.pointers.size);
    return [x / n, y / n];
  }

  /** (Re)anchors the shake so the current pull carries on smoothly with the new set of pointers. */
  private anchorShake(): void {
    const [x, y] = this.centroid();
    if (this.mode !== 'shake') {
      if (this.mode === 'turn') this.ball.releaseTurn();
      this.pullX = 0;
      this.pullY = 0;
      this.mode = 'shake';
      this.canvas.style.cursor = 'grabbing';
    }
    const px = this.pixel();
    this.grabX = x - this.pullX * px;
    this.grabY = y - this.pullY * px;
  }

  private angleAt(cx: number, cy: number): number {
    const [ox, oy] = this.renderer.centre();
    return Math.atan2(cy - oy, cx - ox);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const first = this.pointers.size === 0;
    const grab = first ? this.hit(e.clientX, e.clientY) : 'shake';
    if (grab === 'idle') return; // empty space beside the globe
    e.preventDefault();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (released before this handler ran): carry on uncaptured.
    }

    if (!first) {
      // A second finger: stop pouring or turning and shake with all of them.
      this.pourId = null;
      this.anchorShake();
      return;
    }
    if (grab === 'pour') {
      this.mode = 'pour';
      this.pourId = e.pointerId;
      [this.x, this.y] = this.renderer.toGlobe(e.clientX, e.clientY);
      this.lastX = this.x;
      this.lastY = this.y;
      this.painted = false;
      this.released = false;
    } else if (grab === 'turn') {
      this.mode = 'turn';
      this.turnAngle = this.angleAt(e.clientX, e.clientY);
      this.canvas.style.cursor = 'grabbing';
    } else {
      this.anchorShake();
    }
  };

  private readonly onMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      // Hovering with a mouse: show what a press would do.
      if (e.pointerType === 'mouse' && this.pointers.size === 0) {
        const grab = this.hit(e.clientX, e.clientY);
        this.canvas.style.cursor = grab === 'pour' ? 'crosshair' : grab === 'idle' ? '' : 'grab';
      }
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.mode === 'pour' && e.pointerId === this.pourId) {
      [this.x, this.y] = this.renderer.toGlobe(e.clientX, e.clientY);
    } else if (this.mode === 'shake') {
      const [x, y] = this.centroid();
      const px = this.pixel();
      this.pullX = (x - this.grabX) / px;
      this.pullY = (y - this.grabY) / px;
      this.ball.pull(this.pullX, this.pullY);
    } else if (this.mode === 'turn') {
      const a = this.angleAt(e.clientX, e.clientY);
      let turn = a - this.turnAngle;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; // across the ±180° seam
      this.turnAngle = a;
      this.ball.rotationTarget += turn;
    }
  };

  private readonly onEnd = (e: PointerEvent): void => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (e.pointerId === this.pourId) {
      if (this.painted) this.pourId = null;
      else this.released = true;
    }
    if (this.mode === 'shake') {
      if (this.pointers.size > 0) {
        this.anchorShake();
        return;
      }
      this.ball.release();
    }
    if (this.mode === 'turn') this.ball.releaseTurn();
    if (this.pointers.size === 0) {
      this.mode = 'idle';
      this.canvas.style.cursor = '';
    }
  };
}
