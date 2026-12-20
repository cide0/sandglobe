import { describe, expect, it } from 'vitest';
import { placeCell } from '../src/sim/brush';
import { drainCreated } from '../src/sim/events';
import { idx } from '../src/sim/grid';
import { CRATER, FUSE_TICKS, placeStick, STICK } from '../src/sim/dynamite';
import { CLAY, DYNAMITE, FIRE, GUNPOWDER, LAVA, SAND, STONE, WALL } from '../src/sim/materials';
import { count, fillRect, run, topOf, world } from './helpers';
import type { World } from '../src/sim/step';

/** The crater's edge is ragged by up to this much (dynamite.ts RAGGED). */
const RAGGED_MAX = 8;

/** Cells of a stick drawing that hold dynamite. */
const STICK_CELLS = STICK.join('').replace(/\./g, '').length;

/** Full size: the blast is too big to judge in a small test ball. */
const SIZE = 256;
const MID = SIZE / 2;

/** A sand bed in a full-size ball, with a stick dropped above its middle and left to land. */
function stickOnSand(seed: number): World {
  const w = world(SIZE, seed);
  fillRect(w, 0, 160, SIZE - 1, SIZE - 1, SAND);
  expect(placeStick(w, MID, 100)).toBe(STICK_CELLS);
  return w;
}

function filledWithin(w: World, cx: number, cy: number, r: number): number {
  const g = w.grid;
  let n = 0;
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      const t = g.type[idx(g, x, y)];
      if (t !== 0 && t !== WALL && t !== DYNAMITE) n++;
    }
  return n;
}

describe('dynamite', { timeout: 30000 }, () => {
  it('drops as one standing stick that waits for its fuse', () => {
    const w = stickOnSand(1);
    run(w, FUSE_TICKS - 10);
    const g = w.grid;
    // Landed, still whole, and standing as tall as it was drawn.
    expect(count(g, DYNAMITE)).toBe(STICK_CELLS);
    const top = topOf(g, MID, DYNAMITE);
    expect(g.type[idx(g, MID, top + STICK.length - 1)]).toBe(DYNAMITE);
    expect(w.events.blasts).toBe(0);
  });

  it('blows a big crater when the fuse runs out, sparing the glass', () => {
    const w = stickOnSand(2);
    const g = w.grid;
    const walls = count(g, WALL);
    run(w, FUSE_TICKS - 10);
    const cy = topOf(g, MID, DYNAMITE) + 6;
    const r = CRATER - 2;
    const before = filledWithin(w, MID, cy, r);
    expect(before).toBeGreaterThan(1000); // the sand under the stick
    run(w, 12);
    expect(w.events.blasts).toBe(1);
    expect(count(g, DYNAMITE)).toBe(0);
    // Everything near the stick is gone at once (only smoke and sparks drift in).
    let solid = 0;
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = MID - r; x <= MID + r; x++) {
        if ((x - MID) ** 2 + (y - cy) ** 2 > r * r) continue;
        if (g.type[idx(g, x, y)] === SAND) solid++;
      }
    expect(solid).toBeLessThan(before / 10);
    expect(count(g, WALL)).toBe(walls);
    // Sand well beyond the blast is still there.
    expect(g.type[idx(g, 40, 200)]).toBe(SAND);
  });

  it('can be planted inside rock, and blows a hole right through it', () => {
    const w = world(SIZE, 3);
    const g = w.grid;
    fillRect(w, 0, 120, SIZE - 1, SIZE - 1, STONE);
    // Pressed into the rock, the stick takes the place of the stone there.
    expect(placeStick(w, MID, 180)).toBe(STICK_CELLS);
    run(w, FUSE_TICKS - 10);
    expect(count(g, DYNAMITE)).toBe(STICK_CELLS);
    run(w, 12);
    expect(w.events.blasts).toBe(1);
    // The rock all round the stick is gone, as far as the crater reaches.
    for (const d of [-28, -14, 14, 28]) {
      expect(g.type[idx(g, MID, 180 + d)], `dy ${d}`).not.toBe(STONE);
      expect(g.type[idx(g, MID + d, 180)], `dx ${d}`).not.toBe(STONE);
    }
  });

  it('goes off at once when fire touches it', () => {
    const w = stickOnSand(4);
    const g = w.grid;
    run(w, 80);
    const top = topOf(g, MID, DYNAMITE);
    placeCell(g, idx(g, MID - 1, top + 4), FIRE, 1);
    run(w, 10);
    expect(w.events.blasts).toBe(1);
  });

  it('sets off other sticks nearby', () => {
    const w = world(SIZE, 5);
    fillRect(w, 0, 160, SIZE - 1, SIZE - 1, SAND);
    // Far enough apart that the second stick lies in the first one's rim, past its crater.
    placeStick(w, 100, 100);
    run(w, 60);
    placeStick(w, 100 + CRATER + RAGGED_MAX + 3, 100);
    run(w, FUSE_TICKS - 50);
    // The first blast lit the second, long before its own fuse was out.
    expect(w.events.blasts).toBe(2);
    expect(count(w.grid, DYNAMITE)).toBe(0);
  });

  it('is discovered when gunpowder goes off packed in clay, not in sand', () => {
    const made = (bed: number): boolean => {
      const w = world(64, 6);
      fillRect(w, 8, 36, 56, 60, bed);
      // A pocket of gunpowder with a thin trail up to the surface, lit by a drop of lava.
      const g = w.grid;
      for (let y = 36; y <= 50; y++)
        for (let x = 26; x <= 38; x++) {
          if (y >= 44 || x === 32) placeCell(g, idx(g, x, y), GUNPOWDER, 1);
        }
      fillRect(w, 30, 30, 34, 34, LAVA);
      drainCreated(w.events, () => {});
      let found = false;
      for (let t = 0; t < 400 && !found; t++) {
        run(w, 1);
        drainCreated(w.events, (m) => {
          if (m === DYNAMITE) found = true;
        });
      }
      expect(count(g, GUNPOWDER)).toBe(0);
      return found;
    };
    expect(made(CLAY)).toBe(true);
    expect(made(SAND)).toBe(false);
  });
});
