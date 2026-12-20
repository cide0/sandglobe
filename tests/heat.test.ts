import { describe, expect, it } from 'vitest';
import { placeCell } from '../src/sim/brush';
import { ROOM_TEMP, idx } from '../src/sim/grid';
import {
  ACID,
  AETHER,
  BERRIES,
  BERRY_JUICE,
  COAL,
  FIRE,
  GLITTER,
  GOLD_DUST,
  GUNPOWDER,
  HONEY,
  ICE,
  LAVA,
  MOLTEN_GLASS,
  MUD,
  NECTAR,
  OIL,
  SALT,
  SALT_WATER,
  SAND,
  SLIME,
  SNOW,
  SPARK,
  STONE,
  SULFUR,
  WATER,
  WOOD,
  GRAVEL,
} from '../src/sim/materials';
import { count, fillRect, run, topOf, world } from './helpers';

function maxTemp(w: ReturnType<typeof world>, material: number): number {
  let t = -Infinity;
  const g = w.grid;
  for (let i = 0; i < g.type.length; i++) if (g.type[i] === material) t = Math.max(t, g.temp[i]);
  return t;
}

describe('temperature', () => {
  it('leaves a globe with nothing hot or cold at room temperature', () => {
    const w = world(64, 1);
    fillRect(w, 8, 40, 56, 60, SAND);
    fillRect(w, 8, 30, 56, 39, WATER);
    run(w, 200);
    const g = w.grid;
    for (let i = 0; i < g.type.length; i++) if (g.mask[i]) expect(g.temp[i]).toBe(ROOM_TEMP);
  });

  it('makes stone from lava glow hot', () => {
    const w = world(64, 2);
    fillRect(w, 8, 50, 56, 60, LAVA);
    fillRect(w, 8, 36, 56, 42, WATER);
    run(w, 100);
    expect(maxTemp(w, STONE)).toBeGreaterThan(400);
  });

  it('cools hot stone away from the lava back to room temperature', () => {
    const w = world(64, 2);
    fillRect(w, 8, 50, 56, 60, SAND);
    run(w, 60);
    const g = w.grid;
    const i = idx(g, 32, 30);
    placeCell(g, i, STONE, 1);
    g.temp[i] = 1100;
    run(w, 4000);
    expect(maxTemp(w, STONE)).toBeLessThan(100);
  });

  it('keeps lava hot in the air, but sets it to stone when enough cold draws its heat', () => {
    const w = world(64, 3);
    const n = fillRect(w, 20, 54, 44, 60, LAVA);
    run(w, 3000);
    expect(count(w.grid, LAVA)).toBe(n);
    expect(count(w.grid, STONE)).toBe(0);
    // Bury it in ice: the ice keeps drawing heat until lava sets.
    fillRect(w, 8, 30, 56, 53, ICE);
    run(w, 600);
    expect(count(w.grid, LAVA)).toBeLessThan(n);
  });

  it('keeps snow cold at rest, and melts it near lava', () => {
    const w = world(64, 4);
    const n = fillRect(w, 8, 50, 56, 60, SNOW);
    run(w, 1000);
    expect(count(w.grid, SNOW)).toBe(n);
    fillRect(w, 26, 30, 38, 34, LAVA);
    run(w, 400);
    expect(count(w.grid, SNOW)).toBeLessThan(n);
  });

  it('melts ice in warm water', () => {
    const w = world(64, 5);
    fillRect(w, 8, 40, 56, 60, WATER);
    run(w, 60);
    const g = w.grid;
    placeCell(g, idx(g, 32, 38), ICE, 1);
    run(w, 1500);
    expect(count(g, ICE)).toBe(0);
  });

  it('turns sand by lava into molten glass, and that into glass once cool', () => {
    const w = world(64, 6);
    fillRect(w, 8, 52, 56, 60, LAVA);
    fillRect(w, 20, 44, 44, 46, SAND);
    run(w, 1500);
    expect(count(w.grid, MOLTEN_GLASS)).toBeGreaterThan(0);
    // Every recipe is played in recipes-sim.test.ts, glass from molten glass included.
  });

  it('bakes buried wood into coal, and sets wood in the open on fire', () => {
    const w = world(64, 7);
    const g = w.grid;
    fillRect(w, 8, 40, 56, 60, SAND);
    run(w, 100);
    placeCell(g, idx(g, 32, 50), WOOD, 1);
    g.temp[idx(g, 32, 50)] = 500;
    placeCell(g, idx(g, 32, 20), WOOD, 2);
    g.temp[idx(g, 32, 20)] = 500;
    run(w, 1);
    expect(g.type[idx(g, 32, 50)]).toBe(COAL);
    expect(g.type[idx(g, 32, 20)]).toBe(FIRE);
  });
});

describe('fire', () => {
  it('spreads through seeds and burns out', () => {
    const w = world(64, 8);
    const seeds = fillRect(w, 16, 50, 48, 60, BERRIES);
    fillRect(w, 30, 46, 34, 49, FIRE);
    run(w, 30);
    expect(count(w.grid, BERRIES)).toBeLessThan(seeds);
    run(w, 1500);
    expect(count(w.grid, FIRE)).toBe(0);
  });

  it('is put out by water', () => {
    const w = world(64, 9);
    fillRect(w, 8, 44, 56, 60, WATER);
    fillRect(w, 20, 30, 44, 34, FIRE);
    run(w, 60);
    expect(count(w.grid, FIRE)).toBe(0);
  });
});

describe('gunpowder', () => {
  it('explodes when lit, throwing sparks and kicking things outward', () => {
    const w = world(64, 10);
    const g = w.grid;
    fillRect(w, 8, 54, 56, 60, SAND);
    const n = fillRect(w, 24, 46, 40, 53, GUNPOWDER);
    run(w, 30);
    // A flame right on top of the pile.
    placeCell(g, idx(g, 32, topOf(g, 32, GUNPOWDER) - 1), FIRE, 1);
    let sparks = 0;
    let fastest = 0;
    for (let t = 0; t < 120; t++) {
      run(w, 1);
      sparks = Math.max(sparks, count(g, SPARK));
      for (let i = 0; i < g.type.length; i++) {
        if (g.type[i] === SAND) fastest = Math.max(fastest, Math.hypot(g.vx[i], g.vy[i]));
      }
    }
    expect(count(g, GUNPOWDER)).toBeLessThan(n / 4);
    expect(sparks).toBeGreaterThan(5);
    expect(fastest).toBeGreaterThan(1);
  });

  it('is made when coal, sulfur and salt touch', () => {
    const w = world(64, 11);
    const g = w.grid;
    // Stripes of the three, side by side, so all three touch.
    for (let x = 12; x < 52; x++) {
      for (let y = 46; y < 56; y++) {
        placeCell(g, idx(g, x, y), [COAL, SULFUR, SALT][x % 3], w.rng.next());
      }
    }
    run(w, 400);
    expect(count(w.grid, GUNPOWDER)).toBeGreaterThan(0);
  });
});

describe('liquids layer by density', () => {
  it('a liquid sunk under another still spreads out flat', () => {
    const w = world(64, 13);
    const g = w.grid;
    fillRect(w, 8, 46, 56, 58, WATER);
    run(w, 100);
    fillRect(w, 28, 20, 36, 30, SLIME); // a lump dropped in the middle
    run(w, 1500);
    // The slime lies in a flat layer along the bottom, not a heap under the water.
    let lo = 64;
    let hi = 0;
    for (let x = 0; x < 64; x++) {
      const y = topOf(g, x, SLIME);
      if (y < 0) continue;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    expect(hi - lo).toBeGreaterThan(24);
    expect(topOf(g, 32, SLIME)).toBeGreaterThan(54);
  });

  it('floats oil on water and sinks honey under it', () => {
    const w = world(64, 12);
    fillRect(w, 8, 50, 56, 60, OIL);
    fillRect(w, 8, 40, 56, 49, WATER);
    fillRect(w, 8, 34, 56, 37, HONEY);
    run(w, 3000);
    const g = w.grid;
    expect(topOf(g, 32, OIL)).toBeLessThan(topOf(g, 32, WATER));
    expect(topOf(g, 32, HONEY)).toBeGreaterThan(topOf(g, 32, WATER));
  });

  it('floats aether on oil, and sinks gold dust through everything', () => {
    const w = world(64, 13);
    fillRect(w, 8, 52, 56, 60, WATER);
    fillRect(w, 8, 46, 56, 51, OIL);
    fillRect(w, 8, 42, 56, 45, AETHER);
    fillRect(w, 30, 30, 34, 32, GOLD_DUST);
    run(w, 1200);
    const g = w.grid;
    expect(topOf(g, 32, AETHER)).toBeLessThan(topOf(g, 32, OIL));
    expect(topOf(g, 32, GOLD_DUST)).toBeGreaterThan(topOf(g, 32, WATER));
  });
});

describe('more reactions', () => {
  it('lets acid eat stone and use itself up', () => {
    const w = world(64, 14);
    const stone = fillRect(w, 8, 52, 56, 60, STONE);
    const acid = fillRect(w, 8, 44, 56, 48, ACID);
    run(w, 1500);
    expect(count(w.grid, STONE)).toBeLessThan(stone);
    expect(count(w.grid, ACID)).toBeLessThan(acid);
  });

  it('dissolves salt in water as salt water', () => {
    const w = world(64, 15);
    fillRect(w, 8, 44, 56, 60, WATER);
    fillRect(w, 28, 36, 36, 38, SALT);
    run(w, 800);
    expect(count(w.grid, SALT_WATER)).toBeGreaterThan(0);
  });

  it('mixes mud and nectar into slime', () => {
    const w = world(64, 16);
    fillRect(w, 8, 52, 56, 60, MUD);
    fillRect(w, 8, 44, 56, 48, NECTAR);
    run(w, 300);
    expect(count(w.grid, SLIME)).toBeGreaterThan(0);
  });

  it('dissolves glitter in warm nectar as Aether, but not in cold nectar', () => {
    const cold = world(64, 17);
    fillRect(cold, 8, 52, 56, 60, NECTAR);
    fillRect(cold, 28, 44, 36, 46, GLITTER);
    run(cold, 600);
    expect(count(cold.grid, AETHER)).toBe(0);

    const warm = world(64, 17);
    fillRect(warm, 8, 52, 56, 60, NECTAR);
    fillRect(warm, 28, 44, 36, 46, GLITTER);
    const g = warm.grid;
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === NECTAR) g.temp[i] = 44;
    run(warm, 30);
    expect(count(g, AETHER)).toBeGreaterThan(0);
  });

  it('turns stone that Aether touches into gold dust', () => {
    const w = world(64, 18);
    fillRect(w, 8, 52, 56, 60, STONE);
    fillRect(w, 8, 44, 56, 51, AETHER);
    run(w, 1500);
    expect(count(w.grid, GOLD_DUST)).toBeGreaterThan(0);
  });

  it('crushes berries under gravel into juice', () => {
    const w = world(64, 19);
    fillRect(w, 8, 56, 56, 60, BERRIES);
    fillRect(w, 8, 46, 56, 50, GRAVEL);
    run(w, 300);
    expect(count(w.grid, BERRY_JUICE)).toBeGreaterThan(0);
  });
});
