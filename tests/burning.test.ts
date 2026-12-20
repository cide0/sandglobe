import { describe, expect, it } from 'vitest';
import { FLAG_BURNING, type Grid } from '../src/sim/grid';
import { openToAir } from '../src/sim/burning';
import { AETHER, ASH, FIRE, OIL, WATER } from '../src/sim/materials';
import { count, fillRect, run, topOf, world } from './helpers';

function burning(g: Grid): number {
  let n = 0;
  for (let i = 0; i < g.type.length; i++) if (g.type[i] === OIL && g.flags[i] & FLAG_BURNING) n++;
  return n;
}

/** Fire painted over the middle of the pool's surface, filling the air there. */
function light(w: ReturnType<typeof world>): void {
  const top = topOf(w.grid, 32, OIL);
  fillRect(w, 29, top - 3, 34, top + 1, FIRE);
}

describe('burning oil', () => {
  it('catches from a flame and burns across its surface only', () => {
    const w = world(64, 3);
    const g = w.grid;
    const oil = fillRect(w, 8, 40, 56, 58, OIL);
    run(w, 200);
    light(w);
    run(w, 150);
    // The fire has run across the surface (about 50 cells wide)...
    expect(burning(g)).toBeGreaterThan(30);
    // ...but only cells open to the air burn, and the pool is still nearly all there.
    for (let i = 0; i < g.type.length; i++) {
      if (g.type[i] === OIL && g.flags[i] & FLAG_BURNING) {
        expect(openToAir(g.type, i, g.size)).toBe(true);
      }
    }
    expect(count(g, OIL)).toBeGreaterThan(oil * 0.95);
  });

  it('burns the pool down slowly, layer by layer, leaving no ash on it', () => {
    const w = world(64, 4);
    const g = w.grid;
    const oil = fillRect(w, 8, 40, 56, 58, OIL);
    run(w, 200);
    light(w);
    run(w, 1500);
    const left = count(g, OIL);
    expect(left).toBeLessThan(oil * 0.85);
    expect(left).toBeGreaterThan(oil * 0.3);
    expect(burning(g)).toBeGreaterThan(20);
    // Thousands of pool flames rose: none left ash (a speck may come from the painted fire).
    expect(count(g, ASH)).toBeLessThan(8);
  });

  it('burns on top of water', () => {
    const w = world(64, 5);
    const g = w.grid;
    fillRect(w, 8, 50, 56, 58, WATER);
    fillRect(w, 8, 44, 56, 49, OIL);
    run(w, 200);
    light(w);
    run(w, 200);
    expect(burning(g)).toBeGreaterThan(20);
  });

  it('does not catch under a layer that floats on it', () => {
    const w = world(64, 6);
    const g = w.grid;
    const oil = fillRect(w, 8, 46, 56, 58, OIL);
    fillRect(w, 8, 40, 56, 45, AETHER); // aether floats on oil and covers it
    run(w, 400);
    const top = topOf(g, 32, AETHER);
    fillRect(w, 29, top - 3, 34, top - 1, FIRE);
    run(w, 300);
    expect(burning(g)).toBe(0);
    expect(count(g, OIL)).toBe(oil);
  });
});
