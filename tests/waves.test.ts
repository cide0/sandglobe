import { describe, expect, it } from 'vitest';
import { idx } from '../src/sim/grid';
import { SAND, WATER } from '../src/sim/materials';
import { GRAVITY } from '../src/sim/motion';
import { setWorldGravity, step, type World } from '../src/sim/step';
import { count, fillRect, run, world } from './helpers';

/** The top water cell of column x, or -1. */
function top(w: World, x: number): number {
  const g = w.grid;
  for (let y = 0; y < g.size; y++) if (g.type[idx(g, x, y)] === WATER) return y;
  return -1;
}

/** A settled pool of water filling the ball from row 80 down. */
function pool(seed = 3): World {
  const w = world(128, seed);
  fillRect(w, 0, 80, 127, 127, WATER);
  run(w, 100);
  return w;
}

function push(w: World, px: number, ticks: number): void {
  for (let t = 0; t < ticks; t++) {
    setWorldGravity(w, 0, GRAVITY, px, 0);
    step(w);
  }
}

describe('waves', () => {
  it('a sideways shove sloshes the whole pool up the glass, losing nothing', () => {
    const w = pool();
    const water = count(w.grid, WATER);
    push(w, -2 * GRAVITY, 20); // the ball jerks right: the water runs left
    expect(count(w.grid, WATER)).toBe(water);
    // Piled up the left side and drawn down on the right, as a body.
    expect(top(w, 20)).toBeLessThan(80 - 10);
    const right = top(w, 108);
    expect(right === -1 || right > 80 + 3).toBe(true); // lower, or drained dry
  });

  it('then sloshes back and settles flat', () => {
    const w = pool();
    push(w, -2 * GRAVITY, 20);
    push(w, 0, 400);
    for (let x = 16; x < 112; x++) {
      expect(top(w, x)).toBeGreaterThanOrEqual(79);
      expect(top(w, x)).toBeLessThanOrEqual(81);
    }
  });

  it('leaves a pool at rest lying perfectly still', () => {
    const w = pool();
    push(w, 0, 200);
    const before = w.grid.type.slice();
    push(w, 0, 100);
    let differ = 0;
    for (let i = 0; i < before.length; i++) if (w.grid.type[i] !== before[i]) differ++;
    expect(differ).toBe(0);
  });

  it('does not push water through sand', () => {
    const w = world(128, 4);
    fillRect(w, 0, 100, 127, 127, SAND);
    fillRect(w, 0, 80, 127, 99, WATER);
    run(w, 100);
    const sand = w.grid.type.map((t) => (t === SAND ? 1 : 0));
    push(w, -2 * GRAVITY, 20);
    // The sand bed is left as it was below its surface: no water got under it.
    let water = 0;
    for (let i = 0; i < sand.length; i++) {
      if (sand[i] && Math.floor(i / 128) > 106 && w.grid.type[i] === WATER) water++;
    }
    expect(water).toBe(0);
  });

  it('repeats exactly for the same seed', () => {
    const a = pool(9);
    const b = pool(9);
    push(a, 1.5 * GRAVITY, 30);
    push(b, 1.5 * GRAVITY, 30);
    expect(Array.from(a.grid.type)).toEqual(Array.from(b.grid.type));
  });
});
