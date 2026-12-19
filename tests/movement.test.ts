import { describe, expect, it } from 'vitest';
import { idx } from '../src/sim/grid';
import { EMPTY, MATERIALS, SAND, WALL, WATER } from '../src/sim/materials';
import { count, fillRect, floorY, run, topOf, world } from './helpers';

describe('sand', () => {
  it('lands on the floor of the ball within N ticks', () => {
    const w = world(256);
    const g = w.grid;
    const x = 128;
    fillRect(w, x, 10, x, 10, SAND);
    // About 250 cells to fall, accelerating to 5 cells per tick: well under 2 seconds.
    // It may bounce a little off the glass, but comes to rest on the floor near where it fell.
    run(w, 90);
    expect(count(g, SAND)).toBe(1);
    const at = g.type.indexOf(SAND);
    const ax = at % g.size;
    expect(Math.abs(ax - x)).toBeLessThanOrEqual(24);
    expect(at).toBe(idx(g, ax, floorY(g, ax)));
  });

  it('piles up into a heap instead of a one-cell tower', () => {
    const w = world(128);
    const g = w.grid;
    // Drop a steady stream from one point.
    for (let t = 0; t < 600; t++) {
      fillRect(w, 64, 20, 64, 20, SAND);
      run(w, 1);
    }
    run(w, 300);
    const sand = count(g, SAND);
    expect(sand).toBeGreaterThan(400);
    // Measure the heap: its height above the floor and its width at the floor.
    const top = topOf(g, 64, SAND);
    const height = floorY(g, 64) - top + 1;
    let width = 0;
    const row = floorY(g, 64) - 2;
    for (let x = 0; x < g.size; x++) if (g.type[idx(g, x, row)] === SAND) width++;
    expect(width).toBeGreaterThan(height); // a heap, not a column
    expect(height).toBeGreaterThan(8); // but it does pile up
  });

  it('sinks below water', () => {
    const w = world(96);
    const g = w.grid;
    fillRect(w, 20, 60, 75, 90, WATER);
    run(w, 200); // let the water settle into a pool
    fillRect(w, 40, 20, 55, 25, SAND);
    run(w, 600);
    expect(count(g, SAND)).toBe(16 * 6);
    // In every column, no sand sits above water.
    for (let x = 0; x < g.size; x++) {
      const water = topOf(g, x, WATER);
      if (water < 0) continue;
      for (let y = 0; y < water; y++) expect(g.type[idx(g, x, y)]).not.toBe(SAND);
    }
    // And the sand really went in: it lies under the pool, not beside it.
    expect(topOf(g, 48, SAND)).toBeGreaterThan(topOf(g, 48, WATER));
  });
});

describe('water', () => {
  it('poured on one side levels out across the bottom', () => {
    const w = world(128);
    const g = w.grid;
    // A tall block of water against the left side of the ball.
    const poured = fillRect(w, 20, 40, 45, 100, WATER);
    run(w, 900);
    expect(count(g, WATER)).toBe(poured);
    // The surface is flat: every column with water has its top within 2 cells of the rest.
    const tops: number[] = [];
    for (let x = 0; x < g.size; x++) {
      const t = topOf(g, x, WATER);
      if (t >= 0) tops.push(t);
    }
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
    // And it reaches both sides of the ball.
    const columns = tops.length;
    let floorWidth = 0;
    for (let x = 0; x < g.size; x++) if (g.mask[idx(g, x, Math.min(...tops))]) floorWidth++;
    expect(columns).toBeGreaterThanOrEqual(floorWidth - 2);
  });
});

describe('movement rules', () => {
  it('never leaves the ball and conserves every cell (no reactions yet)', () => {
    const w = world(96, 7);
    const g = w.grid;
    const sand = fillRect(w, 15, 10, 80, 30, SAND);
    const water = fillRect(w, 15, 31, 80, 50, WATER);
    for (let t = 0; t < 400; t++) {
      run(w, 1);
      if (t % 50 === 0) {
        for (let i = 0; i < g.type.length; i++) {
          if (!g.mask[i]) expect(g.type[i]).toBe(WALL);
        }
      }
    }
    expect(count(g, SAND)).toBe(sand);
    expect(count(g, WATER)).toBe(water);
    expect(count(g, WALL)).toBe(g.size * g.size - g.liveCount);
  });

  it('repeats exactly for the same seed', () => {
    const a = world(64, 42);
    const b = world(64, 42);
    for (const w of [a, b]) {
      fillRect(w, 20, 10, 40, 20, SAND);
      fillRect(w, 22, 25, 44, 35, WATER);
      run(w, 200);
    }
    expect(Array.from(a.grid.type)).toEqual(Array.from(b.grid.type));
  });

  it('leaves a settled pile alone', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 20, 30, 44, 40, SAND);
    run(w, 400);
    const before = Array.from(g.type);
    run(w, 10);
    expect(Array.from(g.type)).toEqual(before);
  });

  it('has sand heavier than water and both movable', () => {
    expect(MATERIALS[SAND].family).toBe('powder');
    expect(MATERIALS[WATER].family).toBe('liquid');
    expect(MATERIALS[SAND].density).toBeGreaterThan(MATERIALS[WATER].density);
    expect(MATERIALS[EMPTY].density).toBeLessThan(MATERIALS[WATER].density);
  });
});
