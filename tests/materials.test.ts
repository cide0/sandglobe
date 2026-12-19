import { describe, expect, it } from 'vitest';
import {
  DIRT,
  EMPTY,
  GRASS_SEED,
  LAVA,
  MATERIALS,
  MUD,
  SNOW,
  WALL,
  WATER,
} from '../src/sim/materials';
import { count, fillRect, floorY, run, topOf, world } from './helpers';

describe('material table', () => {
  it('indexes every material by its own id', () => {
    MATERIALS.forEach((m, i) => expect(m.id).toBe(i));
  });

  it('starts with empty (0) and wall (1)', () => {
    expect(EMPTY).toBe(0);
    expect(WALL).toBe(1);
    expect(MATERIALS[EMPTY].family).toBe('empty');
    expect(MATERIALS[WALL].family).toBe('static');
  });

  it('has unique names and at least one colour each', () => {
    const names = new Set(MATERIALS.map((m) => m.name));
    expect(names.size).toBe(MATERIALS.length);
    for (const m of MATERIALS) expect(m.palette.length).toBeGreaterThan(0);
  });
});

describe('starting materials', () => {
  it('snow floats on water', () => {
    const w = world(64, 2);
    fillRect(w, 8, 44, 56, 58, WATER);
    run(w, 60);
    fillRect(w, 28, 20, 36, 24, SNOW);
    run(w, 200);
    expect(topOf(w.grid, 32, SNOW)).toBeLessThan(topOf(w.grid, 32, WATER));
  });

  it('lava falls freely (thick, not floating), then oozes, keeping its cells', () => {
    const w = world(64, 3);
    const n = fillRect(w, 28, 10, 36, 14, LAVA);
    run(w, 60);
    // In free fall it is as quick as anything else: nothing hangs in mid-air.
    for (let x = 20; x <= 44; x++) {
      const top = topOf(w.grid, x, LAVA);
      expect(top === -1 || top >= 40, `column ${x}`).toBe(true);
    }
    run(w, 400);
    expect(count(w.grid, LAVA)).toBe(n);
    expect(topOf(w.grid, 32, LAVA)).toBeGreaterThan(floorY(w.grid, 32) - 12);
  });

  it('dirt, grass seeds and mud fall and pile', () => {
    for (const m of [DIRT, GRASS_SEED, MUD]) {
      const w = world(64, 4);
      fillRect(w, 30, 10, 34, 14, m);
      run(w, 200);
      expect(topOf(w.grid, 32, m)).toBeGreaterThan(floorY(w.grid, 32) - 12);
    }
  });
});
