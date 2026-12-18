import { describe, expect, it } from 'vitest';
import { ballRadius, clearGrid, createGrid, idx, isLive, ROOM_TEMP } from '../src/sim/grid';
import { EMPTY, WALL } from '../src/sim/materials';

describe('createGrid', () => {
  const g = createGrid(256);

  it('uses a ball radius of 124 cells for a 256 grid', () => {
    expect(ballRadius(256)).toBe(124);
    expect(g.radius).toBe(124);
  });

  it('has about pi * r^2 live cells (about 50,000 for 256)', () => {
    const expected = Math.PI * g.radius * g.radius;
    expect(Math.abs(g.liveCount - expected) / expected).toBeLessThan(0.01);
    let sum = 0;
    for (let i = 0; i < g.mask.length; i++) sum += g.mask[i];
    expect(sum).toBe(g.liveCount);
  });

  it('is symmetric horizontally and vertically', () => {
    const n = g.size;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const m = g.mask[idx(g, x, y)];
        expect(g.mask[idx(g, n - 1 - x, y)]).toBe(m);
        expect(g.mask[idx(g, x, n - 1 - y)]).toBe(m);
      }
    }
  });

  it('marks cells outside the ball as wall and inside as empty', () => {
    for (let i = 0; i < g.type.length; i++) {
      expect(g.type[i]).toBe(g.mask[i] ? EMPTY : WALL);
    }
  });

  it('starts every cell at room temperature', () => {
    expect(g.temp.every((t) => t === ROOM_TEMP)).toBe(true);
  });

  it('reports live cells only inside the ball and inside bounds', () => {
    expect(isLive(g, 128, 128)).toBe(true);
    expect(isLive(g, 0, 0)).toBe(false);
    expect(isLive(g, 255, 255)).toBe(false);
    expect(isLive(g, -1, 128)).toBe(false);
    expect(isLive(g, 256, 128)).toBe(false);
  });

  it('supports the smaller benchmark sizes', () => {
    for (const size of [224, 192]) {
      const s = createGrid(size);
      expect(s.radius).toBe(size / 2 - 4);
      expect(isLive(s, size / 2, size / 2)).toBe(true);
    }
  });
});

describe('clearGrid', () => {
  it('empties the ball, keeps the walls and resets per-cell state', () => {
    const g = createGrid(64);
    const inside = idx(g, 32, 32);
    g.type[inside] = 7;
    g.temp[inside] = 900;
    g.vx[inside] = 3;
    g.life[inside] = 5;
    g.aux[inside] = 42;
    clearGrid(g);
    expect(g.type[inside]).toBe(EMPTY);
    expect(g.temp[inside]).toBe(ROOM_TEMP);
    expect(g.vx[inside]).toBe(0);
    expect(g.life[inside]).toBe(0);
    expect(g.aux[inside]).toBe(0);
    expect(g.type[idx(g, 0, 0)]).toBe(WALL);
  });
});
