import './ui/styles.css';
import { MotionInput } from './input/motion';
import { PointerInput } from './input/pointer';
import { Renderer } from './render/renderer';
import { loadSprites } from './render/sprites';
import { layEgg, spawnCreature } from './creatures/store';
import { Ball } from './sim/ball';
import { dissolveStep } from './sim/brush';
import { createWorld, setWorldGravity, step } from './sim/step';
import { turnContents } from './sim/turn';
import { Progress } from './progress/progress';
import { openStorage } from './progress/save';
import { drainCreated } from './sim/events';
import { DebugOverlay } from './ui/debug';
import { DiscoveryGame } from './ui/discovery';
import { Toolbar } from './ui/toolbar';
import { createToolState } from './ui/tools';
import { Rng } from './util/rng';

const GRID_SIZE = 256;
const TICK_MS = 1000 / 60;
/** Slow devices slow the sim down instead of freezing in a catch-up spiral. */
const MAX_TICKS_PER_FRAME = 3;
/** The Clear button dissolves the contents over this many ticks (0.2 s). */
const CLEAR_TICKS = 12;

const app = document.getElementById('app')!;
const stage = document.getElementById('stage')!;
const canvas = document.getElementById('globe') as HTMLCanvasElement;

const params = new URLSearchParams(location.search);
const world = createWorld(GRID_SIZE, (Math.random() * 2 ** 32) >>> 0);
const renderer = new Renderer(canvas, world.grid);
loadSprites().then(
  (atlas) => renderer.setSprites(atlas),
  (err: unknown) => console.warn('Animal sprites failed to load', err),
);
const tools = createToolState();
const ball = new Ball();
/** Randomness for the Space-key shake; the sim keeps its own seeded generator. */
const uiRng = new Rng((Math.random() * 2 ** 32) >>> 0);
const pointer = new PointerInput(canvas, renderer, tools, ball, world.grid.creatures);
let clearTicksLeft = 0;
const motion = MotionInput.available()
  ? new MotionInput(ball, (tilt) => (ball.tiltTarget = tilt))
  : null;
const storage = openStorage();
const progress = new Progress(storage, params.has('unlockAll'));
const game = new DiscoveryGame(world, renderer, progress, document.body, stage);
const toolbar = new Toolbar(app, stage, tools, {
  clear: () => {
    if (clearTicksLeft === 0) clearTicksLeft = CLEAR_TICKS;
  },
  shake: () => ball.shake(uiRng),
  turn: (radians) => {
    ball.rotationTarget += radians;
    ball.releaseTurn();
  },
  upright: () => {
    ball.rotationTarget = Math.round(ball.rotationTarget / (2 * Math.PI)) * 2 * Math.PI;
  },
  motion: motion
    ? async (on) => {
        if (!on) {
          motion.disable();
          ball.tiltTarget = 0;
          return false;
        }
        return motion.enable();
      }
    : undefined,
  picked: (material) => game.picked(material),
  locked: (key, slot) => game.showHint(key, slot),
  mode: (mode) => void game.setMode(mode),
  book: () => game.openBook(),
  menu: () => game.openMenu(),
  scenes: () => game.openScenes(),
});

let scale = 1;
function fit(): void {
  scale = renderer.fit(stage.getBoundingClientRect(), window.devicePixelRatio || 1);
}
new ResizeObserver(fit).observe(stage);
window.addEventListener('resize', fit);
fit();

const debug = params.has('debug')
  ? new DebugOverlay(document.body, world.grid, world.gravity, () => scale)
  : null;
// With ?debug, the world, the ball, progress and ways to add animals are reachable from the
// console for testing.
if (debug) {
  Object.assign(window, {
    sandglobe: { world, ball, progress, game, spawnCreature, layEgg, renderer },
  });
}

const onCreated = (material: number, cell: number): void => game.created(material, cell);

let accumulator = 0;
let lastTime = performance.now();
let frameId = 0;

function frame(now: number): void {
  accumulator += Math.min(now - lastTime, TICK_MS * MAX_TICKS_PER_FRAME);
  lastTime = now;
  let ticks = 0;
  while (accumulator >= TICK_MS && ticks < MAX_TICKS_PER_FRAME) {
    const t0 = performance.now();
    motion?.tick();
    ball.tick();
    setWorldGravity(world, ball.gravityX(), ball.gravityY(), ball.pushX(), ball.pushY());
    turnContents(world.grid, world.rings, ball.turned);
    if (clearTicksLeft > 0) dissolveStep(world, 1 / clearTicksLeft--);
    else pointer.apply(world);
    step(world);
    drainCreated(world.events, onCreated);
    if (world.events.blasts > 0) {
      ball.jolt(world.events.blasts);
      world.events.blasts = 0;
    }
    debug?.recordTick(performance.now() - t0);
    accumulator -= TICK_MS;
    ticks++;
  }
  const r0 = performance.now();
  renderer.setOffset(ball.offsetX(), ball.offsetY());
  renderer.render(ball.rotation, world.tick);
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

/** A short note at the top when nothing will be kept after the page closes. */
function storageNote(): void {
  if (progress.persistent) return;
  const note = document.createElement('p');
  note.className = 'notice';
  note.setAttribute('role', 'status');
  note.textContent = progress.unlockAll
    ? 'Testing: everything unlocked, nothing saved.'
    : 'This browser isn’t keeping data, so progress won’t be saved.';
  document.body.append(note);
  window.setTimeout(() => note.remove(), 6000);
}

renderer.render(ball.rotation);
void game.start(toolbar).then(() => {
  storageNote();
  start();
});
