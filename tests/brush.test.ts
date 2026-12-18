import { describe, expect, it } from 'vitest';
import { dissolveStep, paintDisc, paintStroke } from '../src/sim/brush';
import { idx } from '../src/sim/grid';
import { EMPTY, SAND, WALL, WATER } from '../src/sim/materials';
import { count, fillRect, world } from './helpers';

describe('brush', () => {
  it('radius 1 pours exactly one cell', () => {
    const w = world(64);
    expect(paintDisc(w, 32.7, 30.2, 1, SAND, 1)).toBe(1);
    expect(w.grid.type[idx(w.grid, 32, 30)]).toBe(SAND);
  });

  it('pours a round blob that grows with the radius', () => {
    const sizes = [3, 6, 10].map((r) => {
      const w = world(64);
      return paintDisc(w, 32, 32, r, SAND, 1);
    });
    expect(sizes[0]).toBeGreaterThan(9);
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
    expect(sizes[2]).toBeGreaterThan(sizes[1]);
    // Close to the area of a circle.
    expect(Math.abs(sizes[2] - Math.PI * 100) / (Math.PI * 100)).toBeLessThan(0.1);
  });

  it('sprays only part of the brush when spray < 1', () => {
    const w = world(64);
    const n = paintDisc(w, 32, 32, 10, SAND, 0.2);
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(120);
  });

  it('never overwrites existing material and never paints outside the ball', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 28, 28, 36, 36, WATER);
    const water = count(g, WATER);
    paintDisc(w, 32, 32, 10, SAND, 1);
    expect(count(g, WATER)).toBe(water);
    paintDisc(w, 2, 2, 10, SAND, 1); // corner: outside the ball
    for (let i = 0; i < g.type.length; i++) if (!g.mask[i]) expect(g.type[i]).toBe(WALL);
  });

  it('erases everything under it, but never the wall', () => {
    const w = world(64);
    const g = w.grid;
    fillRect(w, 20, 20, 44, 44, SAND);
    paintDisc(w, 32, 32, 6, EMPTY, 1);
    expect(g.type[idx(g, 32, 32)]).toBe(EMPTY);
    expect(g.type[idx(g, 20, 20)]).toBe(SAND);
    paintDisc(w, 0, 0, 10, EMPTY, 1);
    expect(g.type[idx(g, 0, 0)]).toBe(WALL);
  });

  it('a stroke leaves no gaps on a fast drag', () => {
    const w = world(128);
    const g = w.grid;
    paintStroke(w, 20, 64, 108, 64, 3, SAND, 1);
    for (let x = 21; x <= 108; x++) expect(g.type[idx(g, x, 64)]).toBe(SAND);
  });

  it('a stroke that has not moved keeps pouring in place', () => {
    const w = world(64);
    expect(paintStroke(w, 32, 32, 32, 32, 1, WATER, 1)).toBe(1);
  });
});

describe('clear', () => {
  it('dissolves the contents over a few steps, then empties the ball', () => {
    const w = world(64);
    const g = w.grid;
    const start = fillRect(w, 10, 10, 54, 54, SAND);
    const half = dissolveStep(w, 0.5);
    expect(half).toBeGreaterThan(start * 0.4);
    expect(half).toBeLessThan(start * 0.6);
    expect(dissolveStep(w, 1)).toBe(0);
    expect(count(g, SAND)).toBe(0);
    expect(count(g, WALL)).toBe(g.size * g.size - g.liveCount);
  });
});
