import { describe, expect, it } from 'vitest';
import { idx, type Grid } from '../src/sim/grid';
import { SAND, WALL, WATER } from '../src/sim/materials';
import { createGravity, GRAVITY, nearestDirection, setGravity } from '../src/sim/motion';
import { setWorldGravity } from '../src/sim/step';
import { count, fillRect, run, world } from './helpers';

/** Average position of every cell of a material. */
function centroid(g: Grid, material: number): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let i = 0; i < g.type.length; i++) {
    if (g.type[i] !== material) continue;
    sx += i % g.size;
    sy += Math.floor(i / g.size);
    n++;
  }
  return { x: sx / n, y: sy / n };
}

function maxSpeed(g: Grid): number {
  let m = 0;
  for (let i = 0; i < g.vx.length; i++) m = Math.max(m, Math.hypot(g.vx[i], g.vy[i]));
  return m;
}

describe('gravity direction', () => {
  it('snaps a vector to the nearest of the 8 neighbour directions', () => {
    expect(nearestDirection(0, 1)).toBe(0); // down
    expect(nearestDirection(-1, 0)).toBe(2); // left
    expect(nearestDirection(0, -1)).toBe(4); // up
    expect(nearestDirection(1, 0)).toBe(6); // right
    expect(nearestDirection(1, 1)).toBe(7); // down-right
    expect(nearestDirection(-0.3, 1)).toBe(0); // 17° off down is still down
  });

  it('shares gravity between the two nearest directions by its angle', () => {
    const m = createGravity(64);
    expect(m.dir).toBe(0);
    expect(m.farChance).toBe(0); // straight down: only down
    const at = (deg: number): [number, number] => [
      Math.sin((deg * Math.PI) / 180) * GRAVITY,
      Math.cos((deg * Math.PI) / 180) * GRAVITY,
    ];
    setGravity(m, 64, ...at(9)); // a fifth of the way to down-right
    expect(m.near.dir).toBe(0);
    expect(m.far.dir).toBe(7);
    expect(m.farChance).toBeCloseTo(0.2);
    setGravity(m, 64, ...at(-36)); // most of the way to down-left
    expect(m.near.dir).toBe(1);
    expect(m.far.dir).toBe(0);
    expect(m.farChance).toBeCloseTo(0.2);
  });

  it('is weightless when the effective gravity is close to zero', () => {
    const m = createGravity(64);
    setGravity(m, 64, 0.001, -0.005);
    expect(m.dir).toBe(-1);
    expect(m.near.down).toBe(0);
  });
});

describe('tilted gravity', () => {
  it('pointing left makes a pile slide to the left wall', () => {
    const w = world(96);
    const g = w.grid;
    fillRect(w, 35, 30, 60, 50, SAND);
    run(w, 300); // a pile on the floor
    const before = centroid(g, SAND);
    expect(Math.abs(before.x - 48)).toBeLessThan(4);

    setWorldGravity(w, -GRAVITY, 0);
    run(w, 600);
    const after = centroid(g, SAND);
    expect(after.x).toBeLessThan(25);
    // It lies against the left wall (heaped into the lower left, at its angle of repose).
    for (let y = 50; y <= 80; y++) {
      const row = idx(g, g.rowMin[y], y);
      expect(g.type[row]).toBe(SAND);
    }
  });

  it('pointing up makes sand gather at the top of the ball', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 20, 35, 44, 50, SAND);
    setWorldGravity(w, 0, -GRAVITY);
    run(w, 400);
    expect(centroid(g, SAND).y).toBeLessThan(16);
  });

  it('pointing down-right makes water pool in the lower right, its surface at 45°', () => {
    const w = world(96);
    const g = w.grid;
    const poured = fillRect(w, 25, 30, 70, 60, WATER);
    setWorldGravity(w, GRAVITY * Math.SQRT1_2, GRAVITY * Math.SQRT1_2);
    run(w, 900);
    expect(count(g, WATER)).toBe(poured);
    const c = centroid(g, WATER);
    expect(c.x).toBeGreaterThan(60);
    expect(c.y).toBeGreaterThan(60);
    // The surface is a diagonal: every water cell sits on or past one line x + y = k.
    let minSum = Infinity;
    let maxEmptySum = -Infinity;
    for (let i = 0; i < g.type.length; i++) {
      const s = (i % g.size) + Math.floor(i / g.size);
      if (g.type[i] === WATER) minSum = Math.min(minSum, s);
    }
    for (let i = 0; i < g.type.length; i++) {
      const s = (i % g.size) + Math.floor(i / g.size);
      if (g.mask[i] && g.type[i] !== WATER) maxEmptySum = Math.max(maxEmptySum, s);
    }
    expect(maxEmptySum - minSum).toBeLessThanOrEqual(4);
  });
});

describe('momentum', () => {
  it('carries a cell along its velocity when weightless', () => {
    const w = world(96);
    const g = w.grid;
    setWorldGravity(w, 0, 0);
    fillRect(w, 30, 48, 30, 48, SAND);
    g.vx[idx(g, 30, 48)] = 4;
    run(w, 5);
    const at = g.type.indexOf(SAND);
    expect(at % g.size).toBeGreaterThanOrEqual(46);
    expect(at % g.size).toBeLessThanOrEqual(54);
  });

  it('bounces off the glass instead of sticking or leaving the ball', () => {
    const w = world(96);
    const g = w.grid;
    setWorldGravity(w, 0, 0);
    fillRect(w, 48, 48, 48, 48, SAND);
    g.vx[idx(g, 48, 48)] = 5; // straight at the right wall
    run(w, 10);
    const at = g.type.indexOf(SAND);
    expect(g.vx[at]).toBeLessThan(0); // on its way back
    expect(g.vx[at]).toBeGreaterThan(-2.5); // but the glass took most of the speed
    run(w, 200);
    expect(count(g, SAND)).toBe(1);
    expect(count(g, WALL)).toBe(g.size * g.size - g.liveCount);
  });

  it('slides round the curved glass rather than stopping dead', () => {
    const w = world(96);
    const g = w.grid;
    setWorldGravity(w, 0, 0);
    // Thrown up-right at the wall: it should travel up along the curve.
    fillRect(w, 60, 60, 60, 60, SAND);
    g.vx[idx(g, 60, 60)] = 4;
    g.vy[idx(g, 60, 60)] = -1;
    run(w, 30);
    const at = g.type.indexOf(SAND);
    expect(Math.floor(at / g.size)).toBeLessThan(45);
  });

  it('settles: velocities die away and the grid stops changing', () => {
    const w = world(96, 3);
    const g = w.grid;
    fillRect(w, 20, 20, 75, 40, SAND);
    fillRect(w, 20, 41, 75, 55, WATER);
    for (let i = 0; i < g.vx.length; i++) {
      if (g.type[i] > WALL) {
        g.vx[i] = 3;
        g.vy[i] = -2;
      }
    }
    run(w, 1200);
    expect(maxSpeed(g)).toBeLessThan(1);
  });
});

describe('gravity between two directions', () => {
  it('levels water at the true angle, not the nearest 45°', () => {
    const w = world(128, 5);
    const g = w.grid;
    fillRect(w, 0, 70, 127, 127, WATER);
    const angle = (20 * Math.PI) / 180; // gravity 20° to the right of straight down
    setWorldGravity(w, GRAVITY * Math.sin(angle), GRAVITY * Math.cos(angle));
    run(w, 2500);
    // Fit the surface: the top water cell of each column, x against y.
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 30; x < 98; x++) {
      for (let y = 0; y < g.size; y++) {
        if (g.type[idx(g, x, y)] === WATER) {
          xs.push(x);
          ys.push(y);
          break;
        }
      }
    }
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b) / n;
    const my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0;
    let sxx = 0;
    for (let k = 0; k < n; k++) {
      sxy += (xs[k] - mx) * (ys[k] - my);
      sxx += (xs[k] - mx) ** 2;
    }
    const slope = (Math.atan(sxy / sxx) * 180) / Math.PI;
    // Level means perpendicular to gravity: water piles towards the right, so the
    // surface rises 20° to the right (y falls as x grows). Snapped to the nearest
    // direction it would lie flat, at 0°.
    expect(slope).toBeLessThan(-12);
    expect(slope).toBeGreaterThan(-28);
  }, 30_000); // 2,500 ticks on a 128 grid: slow when every test file runs at once
});
