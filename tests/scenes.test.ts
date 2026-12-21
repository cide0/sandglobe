import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/scenes/build';
import { BEACH, FOREST, HOUSE, SCENES, VOLCANO, WINTER } from '../src/scenes/index';
import type { SceneDef } from '../src/scenes/scene';
import { ERUPT_MIN, ERUPT_SPREAD, FIRST_ERUPTION, stepScene } from '../src/scenes/scripts';
import { paintDisc } from '../src/sim/brush';
import { emptyCell, FLAG_ANCHORED, ROOM_TEMP } from '../src/sim/grid';
import { ADULT, CHICK, SQUIRREL } from '../src/creatures/species';
import { creatureCount, removeCreature, S_WALK, spawnCreature } from '../src/creatures/store';
import {
  ACORN,
  ASH,
  BRICK,
  EMPTY,
  FIRE,
  GLASS,
  ICE,
  LAVA,
  LEAVES,
  NEEDLES,
  SMOKE,
  SNOW,
  WATER,
  WOOD,
} from '../src/sim/materials';
import { MAX_SHAKE } from '../src/sim/ball';
import { GROWN_MARK, isGrown } from '../src/sim/plants';
import { PLANT_FREE } from '../src/sim/plantTable';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { turnContents } from '../src/sim/turn';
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

/** The cells of the scene's trees: marked as grown, with no plant record. */
function treeCells(w: World): number[] {
  const { aux } = w.grid;
  const out: number[] = [];
  for (let i = 0; i < aux.length; i++) if (aux[i] === GROWN_MARK) out.push(i);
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

  it('trees count as grown, wood that was built does not', async () => {
    // Wood that is no tree: the house's door and roof, the snowman's arms.
    const built: Record<string, boolean> = { house: true, winter: true };
    const trees: Record<string, boolean> = {
      forest: true,
      beach: true,
      volcano: true,
      winter: true,
    };
    for (const s of SCENES) {
      const w = await scene(s);
      const g = w.grid;
      let grown = 0;
      let solid = 0;
      for (let i = 0; i < g.type.length; i++) {
        const t = g.type[i];
        if (t === LEAVES || t === NEEDLES) expect(g.aux[i], s.key).toBe(GROWN_MARK);
        else if (t === WOOD) {
          if (isGrown(g, i)) grown++;
          else solid++;
        } else expect(g.aux[i], s.key).toBe(0);
      }
      expect(grown > 40, s.key).toBe(trees[s.key] === true);
      expect(solid > 0, s.key).toBe(built[s.key] === true);
      if (s === WINTER) expect(solid).toBeLessThanOrEqual(18); // two stick arms
    }
  });

  it('trees stay marked as time goes by, when shaken, turned, saved and loaded; not what replaces them', async () => {
    for (const s of [FOREST, WINTER]) {
      const w = await scene(s);
      const g = w.grid;
      const before = treeCells(w);
      for (let t = 0; t < 60; t++) {
        setWorldGravity(w, 0, GRAVITY, Math.cos(t) * MAX_SHAKE, Math.sin(t) * MAX_SHAKE);
        step(w);
      }
      setWorldGravity(w, 0, GRAVITY);
      expect(treeCells(w), s.key).toEqual(before);
      const loaded = createWorld(256, 9);
      expect(decodeGlobe(loaded.grid, encodeGlobe(g), loaded.rng)).toBe(true);
      expect(treeCells(loaded), s.key).toEqual(before);
      for (let t = 0; t < 20; t++) turnContents(g, w.rings, Math.PI / 40);
      run(w, 4);
      expect(treeCells(w).length, s.key).toBeGreaterThan(before.length * 0.98);
      for (const i of treeCells(w)) expect([WOOD, LEAVES, NEEDLES]).toContain(g.type[i]);
    }
    // Rubbed out, and wood poured in its place: that is the player's, and blocks.
    const w = await scene(FOREST);
    paintDisc(w, 70, 150, 6, EMPTY, 1);
    paintDisc(w, 70, 150, 6, WOOD, 1);
    run(w, 4);
    expect(w.grid.type[150 * 256 + 70]).toBe(WOOD);
    expect(isGrown(w.grid, 150 * 256 + 70)).toBe(false);
  });

  it('animals walk past the trees of the forest', async () => {
    const w = await scene(FOREST);
    const c = w.grid.creatures;
    removeCreature(c, c.species.indexOf(SQUIRREL));
    const k = spawnCreature(c, CHICK, ADULT, 26, 170, true);
    let furthest = 0;
    let highest = 256;
    for (let t = 0; t < 3000 && furthest < 120; t++) {
      c.state[k] = S_WALK;
      c.timer[k] = 100;
      c.facing[k] = 1;
      step(w);
      furthest = Math.max(furthest, c.x[k]);
      highest = Math.min(highest, c.y[k]);
    }
    expect(furthest).toBeGreaterThanOrEqual(120); // past the trunks at 40, 70 and 100
    expect(highest).toBeGreaterThan(160); // on the ground
  });

  it('acorns need room beside the trees of a scene, as beside grown ones', async () => {
    const w = await scene(FOREST);
    const g = w.grid;
    removeCreature(g.creatures, g.creatures.species.indexOf(SQUIRREL));
    const oaks = (): number => g.plants.state.reduce((n, st) => n + (st === PLANT_FREE ? 0 : 1), 0);
    const drop = (x: number): void => {
      for (let y = 160; y < 200; y++)
        if (g.type[(y + 1) * 256 + x] !== EMPTY) {
          fillRect(w, x, y, x, y, ACORN);
          return;
        }
    };
    drop(64); // 5 cells from the trunk at 70
    drop(110);
    run(w, 400);
    expect(count(g, ACORN)).toBe(2);
    expect(oaks()).toBe(0);
    drop(120); // in the open
    run(w, 400);
    expect(oaks()).toBe(1);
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
    // The tree it began in burns down whole, down to the foot of its trunk in the soil.
    const middle = treeCells(w).filter((i) => g.type[i] === WOOD && Math.abs((i % 256) - 70) < 5);
    expect(middle.length).toBe(0);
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
