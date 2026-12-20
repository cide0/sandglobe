import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/scenes/build';
import { BEACH, FOREST, HOUSE, SCENES, VOLCANO, WINTER } from '../src/scenes/index';
import type { SceneDef } from '../src/scenes/scene';
import { ERUPT_MIN, ERUPT_SPREAD, FIRST_ERUPTION, stepScene } from '../src/scenes/scripts';
import { emptyCell, FLAG_ANCHORED, ROOM_TEMP } from '../src/sim/grid';
import { creatureCount } from '../src/creatures/store';
import {
  ASH,
  BRICK,
  EMPTY,
  FIRE,
  GLASS,
  ICE,
  LAVA,
  LEAVES,
  SMOKE,
  SNOW,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { MAX_SHAKE } from '../src/sim/ball';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { createWorld, setWorldGravity, step, type World } from '../src/sim/step';
import { GRAVITY } from '../src/sim/motion';
import { count, fillRect, run } from './helpers';
import { sceneLayout } from './png';

async function scene(s: SceneDef, seed = 3): Promise<World> {
  const w = createWorld(256, seed);
  buildScene(w, s, await sceneLayout(s.key));
  return w;
}

function anchored(w: World): number[] {
  const { flags } = w.grid;
  const out: number[] = [];
  for (let i = 0; i < flags.length; i++) if ((flags[i] & FLAG_ANCHORED) !== 0) out.push(i);
  return out;
}

/** Topmost row in column x holding the material, or -1. */
function topIn(w: World, x: number, m: number): number {
  for (let y = 0; y < 256; y++) if (w.grid.type[y * 256 + x] === m) return y;
  return -1;
}

describe('preset scenes', { timeout: 30_000 }, () => {
  it('build from their layouts with their structure, animals and script points', async () => {
    const expected: Record<string, { animals: number; anchored: boolean }> = {
      forest: { animals: 1, anchored: false },
      house: { animals: 2, anchored: true },
      beach: { animals: 2, anchored: false },
      volcano: { animals: 0, anchored: true },
      winter: { animals: 2, anchored: true },
    };
    for (const s of SCENES) {
      const w = await scene(s);
      const g = w.grid;
      expect(g.scene.id, s.key).toBe(s.id);
      expect(g.scene.ambient, s.key).toBe(s.ambient);
      expect(creatureCount(g.creatures), s.key).toBe(expected[s.key].animals);
      expect(anchored(w).length > 0, s.key).toBe(expected[s.key].anchored);
      expect(w.events.any, s.key).toBe(false);
    }
    const house = await scene(HOUSE);
    const [cx, cy] = house.grid.scene.params;
    expect(house.grid.type[(cy + 1) * 256 + cx]).toBe(BRICK); // the chimney's top
    const volcano = await scene(VOLCANO);
    const p = volcano.grid.scene.params;
    expect(volcano.grid.type[(p[3] + p[5]) * 128 + ((p[2] + p[4]) >> 1)]).toBe(LAVA); // chamber
    expect(volcano.grid.scene.timer).toBe(FIRST_ERUPTION);
  });

  it('do nothing by themselves that would count as a discovery', async () => {
    for (const s of [FOREST, HOUSE, BEACH, WINTER]) {
      const w = await scene(s);
      const made: number[] = [];
      for (let t = 0; t < 150; t++) {
        step(w);
        if (w.events.any) {
          w.events.created.forEach((c, m) => c !== 0 && m !== SMOKE && made.push(m));
          w.events.created.fill(0);
          w.events.any = false;
        }
      }
      expect(made, s.key).toEqual([]);
    }
  });

  it('a winter ball is cold: poured water freezes', async () => {
    const w = await scene(WINTER);
    expect(w.grid.temp[60 * 256 + 128]).toBe(-5); // the air
    const poured = fillRect(w, 130, 150, 150, 160, WATER);
    run(w, 400);
    expect(count(w.grid, WATER)).toBe(0);
    expect(count(w.grid, ICE)).toBeGreaterThan(418 + poured * 0.8);
  });

  it('anchored structure stays put however hard the ball is shaken', async () => {
    const w = await scene(HOUSE);
    const before = anchored(w);
    const types = w.grid.type.slice();
    for (let t = 0; t < 90; t++) {
      const a = (t / 15) * Math.PI;
      setWorldGravity(w, 0, GRAVITY, Math.cos(a) * MAX_SHAKE, Math.sin(a) * MAX_SHAKE);
      step(w);
    }
    setWorldGravity(w, 0, GRAVITY);
    expect(anchored(w)).toEqual(before);
    let moved = 0; // the loose ground and grass did move
    for (let i = 0; i < types.length; i++) if (types[i] !== w.grid.type[i]) moved++;
    expect(moved).toBeGreaterThan(50);
  });

  it('cut-off pieces of structure come loose and fall', () => {
    const w = createWorld(64, 1);
    const g = w.grid;
    fillRect(w, 20, 20, 24, 24, BRICK); // a block: stays
    fillRect(w, 40, 20, 40, 20, BRICK); // a lone brick: falls
    for (let i = 0; i < g.type.length; i++) if (g.type[i] === BRICK) g.flags[i] |= FLAG_ANCHORED;
    g.scene.id = HOUSE.id; // anchors are only checked in a scene
    run(w, 60);
    expect(g.type[20 * 64 + 20]).toBe(BRICK);
    expect(g.type[24 * 64 + 24]).toBe(BRICK);
    expect(g.type[20 * 64 + 40]).toBe(EMPTY);
  });

  it('lava starts a forest fire that jumps from crown to crown and leaves ash', async () => {
    const w = await scene(FOREST);
    const g = w.grid;
    const crowns = (x0: number, x1: number): number => {
      let n = 0;
      for (let i = 0; i < g.type.length; i++) {
        const x = i % 256;
        if (g.type[i] === LEAVES && x >= x0 && x <= x1) n++;
      }
      return n;
    };
    const left = crowns(25, 52);
    const right = crowns(88, 116);
    const top = topIn(w, 70, LEAVES);
    fillRect(w, 66, top - 6, 74, top - 2, LAVA);
    let burned = false;
    for (let t = 0; t < 600; t++) {
      step(w);
      if (count(g, FIRE) > 0) burned = true;
    }
    expect(burned).toBe(true);
    // The fire jumped to a neighbouring crown. Which way it jumps (and whether both) is
    // left to chance; across seeds it always reached at least one.
    expect(Math.min(crowns(25, 52) / left, crowns(88, 116) / right)).toBeLessThan(0.7);
    expect(count(g, ASH)).toBeGreaterThan(0);
    expect(count(g, WOOD)).toBeGreaterThan(0); // charred trunks are left
  });

  it('snow piles on the house roof', async () => {
    const w = await scene(HOUSE);
    const g = w.grid;
    fillRect(w, 90, 60, 166, 70, SNOW);
    run(w, 500);
    let onRoof = 0;
    for (let i = 0; i < g.type.length; i++) {
      const x = i % 256;
      if (g.type[i] === SNOW && x >= 92 && x <= 164 && i / 256 < 150) onRoof++;
    }
    expect(onRoof).toBeGreaterThan(count(g, SNOW) * 0.3);
  });

  it('lava burns the roof and door but the brick walls stand', async () => {
    const w = await scene(HOUSE);
    const g = w.grid;
    const bricks = count(g, BRICK);
    const wood = count(g, WOOD);
    const roof = topIn(w, 120, WOOD);
    fillRect(w, 104, roof - 14, 136, roof - 4, LAVA);
    run(w, 600);
    expect(count(g, WOOD)).toBeLessThan(wood * 0.9);
    expect(count(g, BRICK)).toBeGreaterThan(bricks * 0.97);
  });

  it('the chimney smokes while it stands', async () => {
    const w = await scene(HOUSE);
    const g = w.grid;
    run(w, 30);
    expect(count(g, SMOKE)).toBeGreaterThan(0);
    // Knock the chimney's top off: no more smoke from it.
    const [cx, cy] = g.scene.params;
    for (let y = cy; y <= cy + 3; y++)
      for (let x = cx - 4; x <= cx + 4; x++) emptyCell(g, y * 256 + x);
    for (let t = 0; t < 20; t++) {
      w.tick++;
      stepScene(w);
      expect(g.type[cy * 256 + cx]).toBe(EMPTY);
    }
  });

  it('the volcano erupts by itself, throwing lava out of its crater', async () => {
    const w = await scene(VOLCANO);
    const g = w.grid;
    const vent = g.scene.params[1];
    let thrown = 0;
    let erupted = 0;
    for (let t = 0; t < FIRST_ERUPTION + 120; t++) {
      const before = g.scene.timer;
      step(w);
      if (before > 0 && g.scene.timer < 0) erupted++;
      for (let x = 100; x < 156; x++) if (g.type[(vent - 20) * 256 + x] === LAVA) thrown++;
    }
    expect(erupted).toBe(1);
    expect(thrown).toBeGreaterThan(0);
    expect(g.scene.timer).toBeGreaterThanOrEqual(ERUPT_MIN - 1);
    expect(g.scene.timer).toBeLessThan(ERUPT_MIN + ERUPT_SPREAD);
  });

  it('saved and loaded, a scene keeps its anchors, temperature and script', async () => {
    for (const s of [HOUSE, WINTER, VOLCANO]) {
      const w = await scene(s);
      run(w, s === VOLCANO ? FIRST_ERUPTION + 10 : 5); // mid-eruption: a negative timer
      const before = anchored(w);
      const { id, ambient, timer } = w.grid.scene;
      const params = [...w.grid.scene.params];
      const loaded = createWorld(256, 9);
      expect(decodeGlobe(loaded.grid, encodeGlobe(w.grid), loaded.rng)).toBe(true);
      const sc = loaded.grid.scene;
      expect([sc.id, sc.ambient, sc.timer, [...sc.params]], s.key).toEqual([
        id,
        ambient,
        timer,
        params,
      ]);
      expect(anchored(loaded), s.key).toEqual(before);
      const air = loaded.grid.temp[40 * 256 + 128];
      expect(air, s.key).toBe(s.ambient === ROOM_TEMP ? ROOM_TEMP : s.ambient);
    }
  });

  it('Clear forgets the scene', async () => {
    const { dissolveStep } = await import('../src/sim/brush');
    const w = await scene(WINTER);
    for (let k = 12; k >= 1; k--) dissolveStep(w, 1 / k);
    expect(w.grid.scene.id).toBe(0);
    expect(w.grid.scene.ambient).toBe(ROOM_TEMP);
    expect(count(w.grid, GLASS) + count(w.grid, SNOW)).toBe(0);
  });
});
