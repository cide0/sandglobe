import { creatureCount } from '../creatures/store';
import type { Grid } from '../sim/grid';
import type { Gravity } from '../sim/motion';
import { EMPTY, WALL } from '../sim/materials';

/** Small fps / tick-time / cell-count overlay, shown with ?debug in the URL. */
export class DebugOverlay {
  private readonly el: HTMLElement;
  private frames = 0;
  private tickTime = 0;
  private ticks = 0;
  private renderTime = 0;
  private last = performance.now();

  constructor(
    parent: HTMLElement,
    private readonly grid: Grid,
    private readonly gravity: Gravity,
    private readonly scale: () => number,
  ) {
    this.el = document.createElement('pre');
    this.el.className = 'debug';
    this.el.setAttribute('aria-hidden', 'true');
    parent.append(this.el);
  }

  recordTick(ms: number): void {
    this.tickTime += ms;
    this.ticks++;
  }

  recordFrame(renderMs: number): void {
    this.frames++;
    this.renderTime += renderMs;
    const now = performance.now();
    const elapsed = now - this.last;
    if (elapsed < 500) return;
    const fps = (this.frames * 1000) / elapsed;
    const tick = this.ticks ? this.tickTime / this.ticks : 0;
    const render = this.renderTime / this.frames;
    this.el.textContent =
      `fps    ${fps.toFixed(0)}\n` +
      `tick   ${tick.toFixed(2)} ms\n` +
      `render ${render.toFixed(2)} ms\n` +
      `cells  ${this.countCells()} / ${this.grid.liveCount}\n` +
      `grid   ${this.grid.size}  x${this.scale()}\n` +
      `life   ${creatureCount(this.grid.creatures)}\n` +
      `grav   ${this.gravityText()}`;
    this.frames = 0;
    this.ticks = 0;
    this.tickTime = 0;
    this.renderTime = 0;
    this.last = now;
  }

  private gravityText(): string {
    const { gx, gy, dir } = this.gravity;
    const arrow = dir < 0 ? '·' : '↓↙←↖↑↗→↘'[dir];
    return `${arrow} ${Math.hypot(gx, gy).toFixed(2)}`;
  }

  private countCells(): number {
    const { type } = this.grid;
    let n = 0;
    for (let i = 0; i < type.length; i++) if (type[i] !== EMPTY && type[i] !== WALL) n++;
    return n;
  }
}
