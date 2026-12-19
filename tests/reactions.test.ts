import { describe, expect, it } from 'vitest';
import { idx } from '../src/sim/grid';
import { placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { DIRT, LAVA, MUD, SNOW, STEAM, STONE, WATER } from '../src/sim/materials';
import { count, fillRect, run, world } from './helpers';

function created(w: ReturnType<typeof world>): Map<number, number> {
  const out = new Map<number, number>();
  drainCreated(w.events, (m, cell) => out.set(m, cell));
  return out;
}

describe('reactions', () => {
  it('lava meeting water makes stone and steam, and reports both', () => {
    const w = world(64, 3);
    fillRect(w, 20, 44, 44, 50, LAVA);
    run(w, 30);
    fillRect(w, 20, 30, 44, 34, WATER);
    run(w, 60);
    expect(count(w.grid, STONE)).toBeGreaterThan(0);
    const made = created(w);
    expect(made.has(STONE)).toBe(true);
    expect(made.has(STEAM)).toBe(true);
    // The reported cell is where it was first made (it may have moved since).
    expect(w.grid.mask[made.get(STONE)!]).toBe(1);
  });

  it('dirt soaks up water and turns to mud', () => {
    const w = world(64, 4);
    fillRect(w, 16, 46, 48, 56, DIRT);
    run(w, 60);
    fillRect(w, 16, 30, 48, 34, WATER);
    run(w, 600);
    expect(count(w.grid, MUD)).toBeGreaterThan(20);
    expect(created(w).has(MUD)).toBe(true);
  });

  it('lava melts snow into water', () => {
    const w = world(64, 5);
    fillRect(w, 20, 46, 44, 52, LAVA);
    run(w, 30);
    const snow = fillRect(w, 26, 36, 38, 40, SNOW);
    run(w, 300);
    expect(count(w.grid, SNOW)).toBeLessThan(snow);
  });

  it('does not report materials that were only painted', () => {
    const w = world(64, 6);
    fillRect(w, 20, 40, 44, 50, STONE);
    run(w, 30);
    expect(created(w).size).toBe(0);
  });
});

describe('steam', () => {
  it('rises and later condenses or vanishes', () => {
    const w = world(64, 7);
    const g = w.grid;
    const start = idx(g, 32, 50);
    placeCell(g, start, STEAM, 1);
    run(w, 20);
    let y = -1;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === STEAM) y = (i / g.size) | 0;
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(40);
    run(w, 400);
    expect(count(g, STEAM)).toBe(0);
    expect(count(g, WATER)).toBeLessThanOrEqual(1);
  });

  it('bubbles up through water', () => {
    const w = world(64, 8);
    fillRect(w, 8, 40, 56, 58, WATER);
    run(w, 30);
    const g = w.grid;
    placeCell(g, idx(g, 32, 56), STEAM, 1);
    run(w, 30);
    let lowest = -1;
    for (let i = 0; i < g.type.length; i++)
      if (g.type[i] === STEAM) lowest = Math.max(lowest, (i / g.size) | 0);
    expect(lowest).toBeLessThan(45);
  });
});
