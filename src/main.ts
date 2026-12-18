import './ui/styles.css';
import { PourInput } from './input/pointer';
import { Renderer } from './render/renderer';
import { dissolveStep } from './sim/brush';
import { createWorld, step } from './sim/step';
import { DebugOverlay } from './ui/debug';
import { Toolbar } from './ui/toolbar';
import { createToolState } from './ui/tools';

const GRID_SIZE = 256;
const TICK_MS = 1000 / 60;
/** Slow devices slow the sim down instead of freezing in a catch-up spiral. */
const MAX_TICKS_PER_FRAME = 3;
/** The Clear button dissolves the contents over this many ticks (0.2 s). */
const CLEAR_TICKS = 12;

const app = document.getElementById('app')!;
const stage = document.getElementById('stage')!;
const canvas = document.getElementById('globe') as HTMLCanvasElement;

const world = createWorld(GRID_SIZE, (Math.random() * 2 ** 32) >>> 0);
const renderer = new Renderer(canvas, world.grid);
const tools = createToolState();
const pour = new PourInput(canvas, renderer.layout, tools);
let clearTicksLeft = 0;
new Toolbar(app, tools, () => {
  if (clearTicksLeft === 0) clearTicksLeft = CLEAR_TICKS;
});

let scale = 1;
function fit(): void {
  const rect = stage.getBoundingClientRect();
  scale = renderer.fit(rect.width, rect.height, window.devicePixelRatio || 1);
}
new ResizeObserver(fit).observe(stage);
window.addEventListener('resize', fit);
fit();

const debug = new URLSearchParams(location.search).has('debug')
  ? new DebugOverlay(document.body, world.grid, () => scale)
  : null;

let accumulator = 0;
let lastTime = performance.now();
let frameId = 0;

function frame(now: number): void {
  accumulator += Math.min(now - lastTime, TICK_MS * MAX_TICKS_PER_FRAME);
  lastTime = now;
  let ticks = 0;
  while (accumulator >= TICK_MS && ticks < MAX_TICKS_PER_FRAME) {
    const t0 = performance.now();
    if (clearTicksLeft > 0) dissolveStep(world, 1 / clearTicksLeft--);
    else pour.apply(world);
    step(world);
    debug?.recordTick(performance.now() - t0);
    accumulator -= TICK_MS;
    ticks++;
  }
  const r0 = performance.now();
  renderer.render();
  debug?.recordFrame(performance.now() - r0);
  frameId = requestAnimationFrame(frame);
}

function start(): void {
  cancelAnimationFrame(frameId); // never run two loops at once
  lastTime = performance.now();
  accumulator = 0;
  frameId = requestAnimationFrame(frame);
}

// Pause when the tab is hidden, to save battery.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAnimationFrame(frameId);
  else start();
});

renderer.render();
start();
