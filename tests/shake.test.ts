import { describe, expect, it } from 'vitest';
import { Ball, MAX_OFFSET, MAX_SHAKE, SHAKE_TICKS } from '../src/sim/ball';
import { idx } from '../src/sim/grid';
import { SAND, WALL, WATER } from '../src/sim/materials';
import { GRAVITY } from '../src/sim/motion';
import { setWorldGravity, step, type World } from '../src/sim/step';
import { CARRY, turnContents } from '../src/sim/turn';
import { Rng } from '../src/util/rng';
import { count, fillRect, run, world } from './helpers';

/** Runs the world with the ball driving its gravity, as main.ts does. */
function runWithBall(w: World, ball: Ball, ticks: number): void {
  for (let t = 0; t < ticks; t++) {
    ball.tick();
    setWorldGravity(w, ball.gravityX(), ball.gravityY(), ball.pushX(), ball.pushY());
    step(w);
  }
}

describe('ball spring', () => {
  it('feels plain gravity and no push at rest', () => {
    const ball = new Ball();
    ball.tick();
    expect(ball.gravityX()).toBeCloseTo(0);
    expect(ball.gravityY()).toBeCloseTo(GRAVITY);
    expect(ball.pushX()).toBeCloseTo(0);
    expect(ball.pushY()).toBeCloseTo(0);
  });

  it('throws the contents opposite to a drag, and back when let go', () => {
    const ball = new Ball();
    ball.pull(40, 0); // jerk right
    ball.tick();
    expect(ball.pushX()).toBeLessThan(0); // contents thrown left
    for (let t = 0; t < 60; t++) ball.tick();
    // It follows the finger all the way.
    expect(ball.x).toBeCloseTo(40, 0);
    ball.release();
    ball.tick();
    expect(ball.pushX()).toBeGreaterThan(0); // springing back throws them right
    for (let t = 0; t < 120; t++) ball.tick();
    expect(Math.abs(ball.x)).toBeLessThan(0.5); // and it comes to rest
    expect(Math.hypot(ball.pushX(), ball.pushY())).toBeLessThan(0.01);
  });

  it('follows a long drag far across the screen, easing in near the edge of its reach', () => {
    const ball = new Ball();
    ball.pull(-150, 0);
    for (let t = 0; t < 120; t++) ball.tick();
    expect(ball.x).toBeLessThan(-110);
    expect(ball.x).toBeGreaterThan(-150);
    expect(ball.offsetX()).toBeCloseTo(ball.x);
  });

  it('clamps the pull and the shake push, so nothing goes wild', () => {
    const ball = new Ball();
    ball.pull(1000, -1000);
    let strongest = 0;
    for (let t = 0; t < 100; t++) {
      ball.tick();
      strongest = Math.max(strongest, Math.hypot(ball.pushX(), ball.pushY()));
    }
    expect(strongest).toBeLessThanOrEqual(MAX_SHAKE + 1e-9);
    expect(Math.hypot(ball.x, ball.y)).toBeLessThan(MAX_OFFSET + 1);
    expect(Math.abs(ball.offsetX())).toBeLessThanOrEqual(MAX_OFFSET);
  });

  it('turns gravity smoothly towards a new tilt', () => {
    const ball = new Ball();
    ball.tiltTarget = Math.PI / 2; // gravity to the right
    ball.tick();
    expect(ball.tilt).toBeGreaterThan(0);
    expect(ball.tilt).toBeLessThan(Math.PI / 2);
    for (let t = 0; t < 60; t++) ball.tick();
    expect(ball.gravityX()).toBeCloseTo(GRAVITY);
    expect(ball.gravityY()).toBeCloseTo(0);
  });

  it('a Space-key shake lasts 0.8 s, then the ball comes to rest', () => {
    const ball = new Ball();
    ball.shake(new Rng(5));
    let swings = 0;
    let last = 0;
    for (let t = 0; t < SHAKE_TICKS; t++) {
      expect(ball.shaking).toBe(true);
      ball.tick();
      const s = Math.sign(ball.pushX());
      if (s !== 0 && s !== last) swings++;
      last = s;
    }
    expect(ball.shaking).toBe(false);
    expect(swings).toBeGreaterThanOrEqual(4); // back and forth, not one push
    for (let t = 0; t < 120; t++) ball.tick();
    expect(Math.hypot(ball.x, ball.y)).toBeLessThan(0.5);
  });
});

describe('shaking the globe', () => {
  it('throws sand up the glass, then it settles naturally', () => {
    const w = world(128, 11);
    const g = w.grid;
    const sand = fillRect(w, 0, 80, 127, 127, SAND);
    run(w, 300); // a settled bed of sand
    let surface = g.size;
    for (let i = 0; i < g.type.length; i++) {
      if (g.type[i] === SAND) surface = Math.min(surface, Math.floor(i / g.size));
    }

    const ball = new Ball();
    ball.shake(new Rng(3));
    let highest = g.size;
    for (let t = 0; t < SHAKE_TICKS + 20; t++) {
      runWithBall(w, ball, 1);
      for (let i = 0; i < g.type.length; i++) {
        if (g.type[i] === SAND) highest = Math.min(highest, Math.floor(i / g.size));
      }
    }
    // Some sand is flung well above the surface it rested at.
    expect(surface - highest).toBeGreaterThan(20);

    // Then it settles: nothing still moving fast, and the grid stops changing.
    runWithBall(w, ball, 900);
    let fast = 0;
    for (let i = 0; i < g.vx.length; i++) if (Math.hypot(g.vx[i], g.vy[i]) >= 1) fast++;
    expect(fast).toBe(0);
    const settled = Array.from(g.type);
    runWithBall(w, ball, 10);
    expect(Array.from(g.type)).toEqual(settled);
    expect(count(g, SAND)).toBe(sand);
  });

  it('stirs sand and water, and the sand ends up back under the water', () => {
    const w = world(128, 11);
    const g = w.grid;
    const sand = fillRect(w, 30, 70, 98, 95, SAND);
    const water = fillRect(w, 30, 50, 98, 69, WATER);
    run(w, 600);
    const settled = Array.from(g.type);
    const ball = new Ball();
    ball.shake(new Rng(3));
    runWithBall(w, ball, SHAKE_TICKS);
    expect(Array.from(g.type)).not.toEqual(settled);

    runWithBall(w, ball, 1500);
    expect(count(g, SAND)).toBe(sand);
    expect(count(g, WATER)).toBe(water);
    let sandAboveWater = 0;
    for (let x = 0; x < g.size; x++) {
      let water = -1;
      for (let y = g.size - 1; y >= 0; y--) if (g.type[idx(g, x, y)] === WATER) water = y;
      if (water < 0) continue;
      for (let y = 0; y < water; y++) if (g.type[idx(g, x, y)] === SAND) sandAboveWater++;
    }
    // A few grains can stay perched on the glass above the waterline; nearly all sink.
    expect(sandAboveWater).toBeLessThan(sand * 0.02);
  }, 20_000); // about 3 s alone; slower while the other test files run alongside

  it('never leaves the ball or loses a cell, however hard it is shaken', () => {
    const w = world(96, 9);
    const g = w.grid;
    const sand = fillRect(w, 15, 40, 80, 70, SAND);
    const water = fillRect(w, 15, 71, 80, 90, WATER);
    const ball = new Ball();
    const rng = new Rng(1);
    for (let k = 0; k < 10; k++) {
      ball.pull((rng.float() - 0.5) * 400, (rng.float() - 0.5) * 400);
      runWithBall(w, ball, 4);
      ball.release();
      runWithBall(w, ball, 4);
      for (let i = 0; i < g.type.length; i++) if (!g.mask[i]) expect(g.type[i]).toBe(WALL);
    }
    expect(count(g, SAND)).toBe(sand);
    expect(count(g, WATER)).toBe(water);
  });

  it('repeats exactly for the same seed and the same shake', () => {
    const results = [1, 2].map(() => {
      const w = world(64, 42);
      fillRect(w, 15, 30, 50, 50, SAND);
      const ball = new Ball();
      ball.shake(new Rng(8));
      runWithBall(w, ball, 120);
      return Array.from(w.grid.type);
    });
    expect(results[0]).toEqual(results[1]);
  });
});

describe('turning the globe by its base', () => {
  it('keeps gravity and the push in screen axes: the glass is round, so its inside never turns', () => {
    const ball = new Ball();
    ball.rotationTarget = Math.PI / 2;
    for (let t = 0; t < 60; t++) ball.tick();
    expect(ball.rotation).toBe(Math.PI / 2);
    expect(ball.gravityX()).toBeCloseTo(0);
    expect(ball.gravityY()).toBeCloseTo(GRAVITY);
    ball.pull(60, 0); // jerk right: the contents are thrown left
    ball.tick();
    expect(ball.pushX()).toBeLessThan(0);
    expect(ball.pushY()).toBeCloseTo(0);
  });

  it('stands upright when let go close to upright, and stays put otherwise', () => {
    const ball = new Ball();
    ball.rotationTarget = 0.05;
    ball.releaseTurn();
    expect(ball.rotationTarget).toBe(0);
    ball.rotationTarget = 2 * Math.PI - 0.05; // a whole turn round, nearly
    ball.releaseTurn();
    expect(ball.rotationTarget).toBeCloseTo(2 * Math.PI);
    ball.rotationTarget = 0.6;
    ball.releaseTurn();
    expect(ball.rotationTarget).toBe(0.6);
  });

  it('carries the contents round with the glass, losing and copying nothing', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 0, 48, 63, 63, SAND);
    fillRect(w, 0, 40, 63, 47, WATER);
    const sand = count(g, SAND);
    const water = count(g, WATER);
    // A quarter turn of the contents, in small steps.
    const steps = 50;
    for (let k = 0; k < steps; k++) turnContents(g, w.rings, Math.PI / 2 / CARRY / steps);
    expect(count(g, SAND)).toBe(sand);
    expect(count(g, WATER)).toBe(water);
    // Turned clockwise a quarter, the bottom of the ball is now its left side.
    let left = 0;
    let bottom = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if (g.type[idx(g, x, y)] !== SAND) continue;
        if (x < 20) left++;
        if (y > 44) bottom++;
      }
    }
    expect(left).toBeGreaterThan(sand * 0.8);
    expect(bottom).toBeLessThan(sand * 0.2);
  });

  it('carries water round too, but less far than sand: water slips on the glass', () => {
    // The same bed, once as water and once as sand, turned a quarter.
    const share = (t: number): number => {
      const w = world(64);
      const g = w.grid;
      fillRect(w, 0, 40, 63, 63, t);
      for (let k = 0; k < 50; k++) turnContents(g, w.rings, Math.PI / 2 / 50);
      let left = 0;
      for (let i = 0; i < g.type.length; i++) if (g.type[i] === t && i % 64 < 32) left++;
      return left / count(g, t);
    };
    const water = share(WATER);
    const sand = share(SAND);
    // Carried clockwise, the bed swings up the left side: sand farther than water.
    expect(water).toBeGreaterThan(0.6);
    expect(sand).toBeGreaterThan(water + 0.05);
  });

  it('carries sand through water, and the water closes up round it', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 0, 54, 63, 63, SAND);
    fillRect(w, 0, 34, 63, 53, WATER);
    const sand = count(g, SAND);
    const water = count(g, WATER);
    for (let k = 0; k < 50; k++) turnContents(g, w.rings, Math.PI / 2 / CARRY / 50);
    expect(count(g, SAND)).toBe(sand);
    expect(count(g, WATER)).toBe(water);
    // The sand went a quarter round, to the left side; the water, slipping, less far:
    // its middle is still lower down than the sand's.
    let sandLeft = 0;
    let sandY = 0;
    let waterY = 0;
    for (let i = 0; i < g.type.length; i++) {
      if (g.type[i] === SAND) {
        if (i % 64 < 24) sandLeft++;
        sandY += Math.floor(i / 64);
      }
      if (g.type[i] === WATER) waterY += Math.floor(i / 64);
    }
    expect(sandLeft).toBeGreaterThan(sand * 0.7);
    expect(waterY / water).toBeGreaterThan(sandY / sand);
  });

  it('never lets water jump past sand while turning: every cell moves a step at most', () => {
    const w = world(128);
    const g = w.grid;
    fillRect(w, 0, 100, 127, 127, SAND);
    fillRect(w, 0, 70, 127, 99, WATER);
    // Tag each water cell, then follow it.
    let id = 1;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === WATER) g.aux[i] = id++;
    const where = new Int32Array(id);
    let worst = 0;
    for (let k = 0; k < 120; k++) {
      for (let i = 0; i < g.type.length; i++) if (g.type[i] === WATER) where[g.aux[i]] = i;
      turnContents(g, w.rings, k < 60 ? 0.02 : -0.03);
      for (let i = 0; i < g.type.length; i++) {
        if (g.type[i] !== WATER) continue;
        const p = where[g.aux[i]];
        const d = Math.hypot((p % 128) - (i % 128), Math.floor(p / 128) - Math.floor(i / 128));
        worst = Math.max(worst, d);
      }
    }
    expect(count(g, WATER)).toBe(id - 1);
    expect(worst).toBeLessThan(4);
  });

  it('turning the globe a whole way round brings the contents back where they were', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 0, 44, 63, 63, SAND);
    const before = g.type.slice();
    for (let k = 0; k < 360; k++) turnContents(g, w.rings, (2 * Math.PI) / CARRY / 360);
    let differ = 0;
    for (let i = 0; i < before.length; i++) if (g.type[i] !== before[i]) differ++;
    expect(differ).toBe(0);
  });

  it('a turned pile falls back down and settles', () => {
    const w = world(128, 4);
    const g = w.grid;
    fillRect(w, 0, 90, 127, 127, SAND);
    run(w, 300);
    const ball = new Ball();
    ball.rotationTarget = Math.PI / 2;
    for (let t = 0; t < 600; t++) {
      ball.tick();
      setWorldGravity(w, ball.gravityX(), ball.gravityY(), ball.pushX(), ball.pushY());
      turnContents(g, w.rings, ball.turned);
      step(w);
    }
    // Turned a quarter, the bed stood up along the left side (top near row 0); it
    // has slid back down into a heap on the left, where it was carried, and stopped.
    let top = 128;
    for (let i = 0; i < g.type.length; i++) {
      if (g.type[i] === SAND) top = Math.min(top, Math.floor(i / 128));
    }
    expect(top).toBeGreaterThan(45);
    let left = 0;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === SAND && i % 128 < 64) left++;
    expect(left).toBeGreaterThan(count(g, SAND) * 0.6);
    const before = g.type.slice();
    run(w, 60);
    let moved = 0;
    for (let i = 0; i < before.length; i++) if (g.type[i] !== before[i]) moved++;
    expect(moved).toBeLessThan(20);
  });
});

/** A settled bed of one material across the bottom of a 128 ball, and its top row. */
function bed(material: number, seed = 4): { w: World; top: number } {
  const w = world(128, seed);
  fillRect(w, 0, 90, 127, 127, material);
  run(w, 400);
  return { w, top: highest(w, material) };
}

function highest(w: World, material: number): number {
  const g = w.grid;
  for (let i = 0; i < g.type.length; i++) if (g.type[i] === material) return Math.floor(i / g.size);
  return g.size;
}

/** How many cells of the material are no longer where they were. */
function moved(before: Uint8Array, after: Uint8Array, material: number): number {
  let n = 0;
  for (let i = 0; i < before.length; i++) if (before[i] === material && after[i] !== material) n++;
  return n;
}

/**
 * Sways the glass side to side by `reach` (in cells), the finger moving smoothly
 * through `swings` swings of `period` ticks (20: 3 shakes a second); returns the
 * highest row the material reached.
 */
function wobble(w: World, ball: Ball, reach: number, period: number, material: number): number {
  let top = w.grid.size;
  for (let t = 0; t < period * 6; t++) {
    ball.pull(reach * Math.sin((2 * Math.PI * t) / period), 0);
    runWithBall(w, ball, 1);
    top = Math.min(top, highest(w, material));
  }
  ball.release();
  return top;
}

describe('shaking in proportion', () => {
  it('a gentle sway leaves sand lying still on its grip, while water ripples', () => {
    const sand = bed(SAND);
    const sandBefore = sand.w.grid.type.slice();
    wobble(sand.w, new Ball(), 8, 60, SAND);
    const water = bed(WATER);
    const waterBefore = water.w.grid.type.slice();
    wobble(water.w, new Ball(), 8, 60, WATER);
    const sandMoved = moved(sandBefore, sand.w.grid.type, SAND);
    const waterMoved = moved(waterBefore, water.w.grid.type, WATER);
    expect(sandMoved).toBe(0);
    expect(waterMoved).toBeGreaterThan(10);
  });

  it('a hard shake throws sand far up the glass', () => {
    const { w, top } = bed(SAND);
    const reached = wobble(w, new Ball(), 60, 20, SAND);
    expect(top - reached).toBeGreaterThan(40);
  });

  it('a single yank moves the contents about as far as the glass moved, no farther', () => {
    const { w, top } = bed(SAND);
    const ball = new Ball();
    ball.pull(0, 200); // yank the globe down as hard as possible: the sand lifts
    let reached = w.grid.size;
    for (let t = 0; t < 40; t++) {
      runWithBall(w, ball, 1);
      reached = Math.min(reached, highest(w, SAND));
    }
    expect(top - reached).toBeGreaterThan(4);
    expect(top - reached).toBeLessThanOrEqual(MAX_OFFSET);
  });
});
