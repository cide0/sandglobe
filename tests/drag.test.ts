import { describe, expect, it } from 'vitest';
import { grab, letGo, moveHold, pickCreature } from '../src/creatures/hold';
import {
  ADULT,
  BABY,
  bodyH,
  bodyW,
  CAT,
  CHICK,
  DOG,
  DUCK,
  EGG,
  FISH,
  SPECIES_COUNT,
  UNICORN,
} from '../src/creatures/species';
import {
  removeCreature,
  S_DYING,
  S_FLY,
  S_HELD,
  S_IDLE,
  S_SWIM,
  S_TUMBLE,
  spawnCreature,
} from '../src/creatures/store';
import { GROW_TICKS } from '../src/creatures/update';
import { PointerInput } from '../src/input/pointer';
import { globeLayout } from '../src/render/globe';
import type { Renderer } from '../src/render/renderer';
import { Ball } from '../src/sim/ball';
import { dissolveStep, paintDisc, placeCell } from '../src/sim/brush';
import { clearGrid, idx } from '../src/sim/grid';
import { AETHER, CHICKEN_EGG, EMPTY, LAVA, SAND, STONE, WATER } from '../src/sim/materials';
import { GRAVITY } from '../src/sim/motion';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { setWorldGravity, type World } from '../src/sim/step';
import { turnContents } from '../src/sim/turn';
import { createToolState } from '../src/ui/tools';
import { Rng } from '../src/util/rng';
import { count, fillRect, run, world } from './helpers';

/** The materials inside slot k's body, but for empty and liquid cells. */
function insideBody(w: World, k: number): number[] {
  const g = w.grid;
  const c = g.creatures;
  const bw = bodyW(c.species[k], c.stage[k]);
  const bh = bodyH(c.species[k], c.stage[k]);
  const x0 = Math.round(c.x[k]) - (bw >> 1);
  const y1 = Math.round(c.y[k]);
  const found: number[] = [];
  for (let y = y1 - bh + 1; y <= y1; y++) {
    for (let x = x0; x < x0 + bw; x++) {
      const t = g.type[idx(g, x, y)];
      if (t !== EMPTY && t !== WATER) found.push(t);
    }
  }
  return found;
}

/** Spawns a grown animal in the air and picks it up by the middle of its feet row. */
function pickUp(w: World, species: number, x = 32, y = 30): number {
  const c = w.grid.creatures;
  const k = spawnCreature(c, species, ADULT, x, y, true);
  grab(c, k, x, y);
  return k;
}

describe('picking an animal', () => {
  it('takes the animal under the pointer, not one out of reach', () => {
    const c = world().grid.creatures;
    const k = spawnCreature(c, DOG, ADULT, 30, 40, true);
    expect(pickCreature(c, 30.5, 38.5, 1, 0)).toBe(k);
    expect(pickCreature(c, 24.5, 40.5, 1, 0)).toBe(k); // the end of its tail
    expect(pickCreature(c, 23.5, 40.5, 1, 0)).toBe(k); // a cell beside it
    expect(pickCreature(c, 21.5, 40.5, 1, 0)).toBe(-1);
    expect(pickCreature(c, 30.5, 45.5, 1, 0)).toBe(-1);
  });

  it('a finger reaches further round a small one', () => {
    const c = world().grid.creatures;
    const k = spawnCreature(c, CHICK, BABY, 30, 40, true);
    expect(pickCreature(c, 38, 39, 1, 0)).toBe(-1);
    expect(pickCreature(c, 38, 39, 0, 10)).toBe(k);
    expect(pickCreature(c, 41, 39, 0, 10)).toBe(-1);
  });

  it('takes the nearest of two, and the one right under it before one beside it', () => {
    const c = world().grid.creatures;
    const a = spawnCreature(c, CHICK, ADULT, 24, 40, true);
    const b = spawnCreature(c, CHICK, ADULT, 36, 40, true);
    expect(pickCreature(c, 28.5, 38, 0, 12)).toBe(a);
    expect(pickCreature(c, 32.5, 38, 0, 12)).toBe(b);
    const dog = spawnCreature(c, DOG, ADULT, 44, 40, true);
    // On the dog's tail, nearer the chick's middle than the dog's.
    expect(pickCreature(c, 39.2, 38.5, 0, 12)).toBe(dog);
  });

  it('leaves eggs and the dying alone', () => {
    const c = world().grid.creatures;
    spawnCreature(c, CHICK, EGG, 30, 40, true);
    const k = spawnCreature(c, DUCK, ADULT, 30, 40, true);
    c.state[k] = S_DYING;
    expect(pickCreature(c, 30, 38, 3, 12)).toBe(-1);
  });
});

describe('holding an animal', () => {
  it('hangs in the air without falling or walking, every kind', () => {
    for (let sp = 1; sp < SPECIES_COUNT; sp++) {
      const w = world();
      const c = w.grid.creatures;
      const k = pickUp(w, sp);
      run(w, 120);
      expect([sp, c.state[k], c.x[k], c.y[k]]).toEqual([sp, S_HELD, 32, 30]);
    }
  });

  it('follows the pointer, keeping the place it was taken by', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = spawnCreature(c, CAT, ADULT, 32, 40, true);
    grab(c, k, 34, 36);
    moveHold(c, 24, 26);
    run(w, 1);
    expect([c.x[k], c.y[k]]).toEqual([22, 30]);
  });

  it('is held through a shake', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, CAT);
    setWorldGravity(w, 0, GRAVITY, 1, 0);
    run(w, 10);
    expect([c.state[k], c.x[k]]).toEqual([S_HELD, 32]);
  });

  it('stays inside the glass wherever the pointer goes, and slides along it', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, DOG);
    for (let a = 0; a < 64; a++) {
      const angle = (a / 64) * Math.PI * 2;
      moveHold(c, 32 + Math.cos(angle) * 200, 32 + Math.sin(angle) * 200);
      run(w, 4);
      expect(insideBody(w, k)).toEqual([]);
      // Out by the glass on the pointer's side, not left behind in the middle.
      const out = (c.x[k] - 32) * Math.cos(angle) + (c.y[k] - 32) * Math.sin(angle);
      expect(out).toBeGreaterThan(14);
    }
    moveHold(c, 32, 30);
    run(w, 4);
    expect([c.x[k], c.y[k]]).toEqual([32, 30]);
  });

  it('stops at a wall however fast it is dragged, and follows again round the end of it', () => {
    const w = world();
    const c = w.grid.creatures;
    fillRect(w, 34, 20, 34, 63, STONE); // one cell thick, open above
    const k = pickUp(w, CHICK, 20, 40);
    moveHold(c, 50, 40);
    run(w, 5);
    expect(c.x[k]).toBeLessThan(34);
    expect(insideBody(w, k)).toEqual([]);
    for (const [x, y] of [
      [30, 14],
      [50, 14],
      [50, 40],
    ]) {
      moveHold(c, x, y);
      run(w, 4);
    }
    expect([c.x[k], c.y[k]]).toEqual([50, 40]);
  });

  it('cannot be pushed into the ground, and climbs out of sand poured over it', () => {
    const w = world();
    const c = w.grid.creatures;
    fillRect(w, 0, 44, 63, 63, SAND);
    run(w, 60);
    const k = pickUp(w, CAT, 32, 30);
    moveHold(c, 32, 60);
    run(w, 10);
    expect(c.y[k]).toBeGreaterThan(38);
    expect(insideBody(w, k)).toEqual([]);
    fillRect(w, 26, 30, 38, 46, SAND);
    run(w, 120);
    expect(insideBody(w, k)).toEqual([]);
  });

  it('dies in lava, even dragged right through it in one tick, and the hold ends', () => {
    const w = world();
    const c = w.grid.creatures;
    fillRect(w, 30, 1, 34, 62, LAVA);
    const k = pickUp(w, CHICK, 18, 32);
    moveHold(c, 48, 32);
    run(w, 1);
    expect(c.state[k]).toBe(S_DYING);
    expect(c.x[k]).toBeLessThan(35);
    expect(c.hold.slot).toBe(-1);
    const x = c.x[k];
    moveHold(c, 20, 20);
    run(w, 5);
    expect(c.x[k]).toBe(x);
  });

  it('carries on as a unicorn, and through growing up', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, DOG);
    placeCell(w.grid, idx(w.grid, 32, 24), AETHER, 1);
    run(w, 6);
    expect([c.species[k], c.state[k], c.hold.slot]).toEqual([UNICORN, S_HELD, k]);
    c.stage[k] = BABY;
    c.age[k] = GROW_TICKS;
    run(w, 1);
    expect([c.stage[k], c.state[k]]).toEqual([ADULT, S_HELD]);
    moveHold(c, 26, 34);
    run(w, 2);
    expect([c.x[k], c.y[k]]).toEqual([26, 34]);
  });

  it('comes back to the pointer when the globe is turned', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, CAT, 44, 30);
    turnContents(w.grid, w.rings, 0.5);
    expect(c.x[k]).not.toBe(44);
    run(w, 1);
    expect([c.state[k], c.x[k], c.y[k]]).toEqual([S_HELD, 44, 30]);
  });
});

describe('letting go', () => {
  it('drops it: it falls, lands and carries on', () => {
    const w = world();
    const c = w.grid.creatures;
    fillRect(w, 0, 50, 63, 63, STONE);
    const k = pickUp(w, CHICK, 32, 25);
    run(w, 10);
    letGo(c);
    expect([c.hold.slot, c.state[k]]).toEqual([-1, S_IDLE]);
    run(w, 40);
    expect(Math.round(c.y[k])).toBe(49);
    expect(c.species[k]).toBe(CHICK);
  });

  it('carries over a little of the drag, however wild, and none once it is held still', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, CAT, 16, 32);
    for (let x = 16; x <= 46; x += 6) {
      moveHold(c, x, 32);
      run(w, 1);
    }
    letGo(c);
    expect(c.state[k]).toBe(S_TUMBLE);
    expect(c.vx[k]).toBeGreaterThan(0.4);
    expect(Math.hypot(c.vx[k], c.vy[k])).toBeLessThanOrEqual(1.5001);

    grab(c, k, 46, 32);
    moveHold(c, 20, 32);
    run(w, 40);
    letGo(c);
    expect(Math.abs(c.vx[k])).toBeLessThan(0.01);
    expect(c.state[k]).toBe(S_IDLE);
  });

  it('puts a fish back in the water, swimming', () => {
    const w = world();
    const c = w.grid.creatures;
    fillRect(w, 0, 32, 63, 63, WATER);
    const k = pickUp(w, FISH, 32, 20);
    run(w, 5);
    moveHold(c, 32, 45);
    run(w, 30);
    letGo(c);
    run(w, 30);
    expect(c.state[k]).toBe(S_SWIM);
  });

  it('an animal on angel wings flies on', () => {
    const w = world();
    const c = w.grid.creatures;
    const k = pickUp(w, CHICK);
    c.wings[k] = 200;
    run(w, 5);
    expect(c.state[k]).toBe(S_HELD);
    letGo(c);
    run(w, 1);
    expect(c.state[k]).toBe(S_FLY);
  });

  it('a hold never passes to a newcomer in the same slot', () => {
    for (const end of [
      (w: World, k: number) => removeCreature(w.grid.creatures, k),
      (w: World) => void paintDisc(w, 32, 28, 6, EMPTY, 1),
      (w: World) => clearGrid(w.grid),
      (w: World) => void dissolveStep(w, 1),
    ]) {
      const w = world();
      const c = w.grid.creatures;
      const k = pickUp(w, CHICK);
      end(w, k);
      expect(c.hold.slot).toBe(-1);
      expect(spawnCreature(c, DUCK, ADULT, 32, 30, true)).toBe(k);
      moveHold(c, 20, 20);
      run(w, 5);
      expect(c.state[k]).not.toBe(S_HELD);
      expect(c.x[k]).toBe(32);
    }
  });

  it('Clear lets go at its first step', () => {
    const w = world();
    pickUp(w, CHICK);
    dissolveStep(w, 0);
    expect(w.grid.creatures.hold.slot).toBe(-1);
  });

  it('is not saved, and loading a globe ends it', () => {
    const w = world();
    const c = w.grid.creatures;
    pickUp(w, CHICK);
    run(w, 3);
    const bytes = encodeGlobe(w.grid);
    const other = world();
    expect(decodeGlobe(other.grid, bytes, new Rng(1))).toBe(true);
    expect(other.grid.creatures.hold.slot).toBe(-1);
    expect(other.grid.creatures.state[0]).toBe(S_IDLE);
    expect(decodeGlobe(w.grid, bytes, new Rng(1))).toBe(true);
    expect(c.hold.slot).toBe(-1);
  });
});

/** The pointer code on a pretend canvas and renderer: one client pixel per cell unless told. */
function pointerRig(size = 64, pixel = 1) {
  const w = world(size);
  const c = w.grid.creatures;
  const handlers = new Map<string, (e: unknown) => void>();
  const layout = globeLayout(size);
  const canvas = {
    style: { cursor: '' },
    addEventListener: (name: string, f: (e: unknown) => void) => handlers.set(name, f),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ width: layout.width * pixel }),
  };
  const renderer = {
    layout,
    side: layout.width,
    toGlobe: (x: number, y: number) => [x / pixel, y / pixel],
    centre: () => [layout.cx * pixel, layout.cy * pixel],
  };
  const tools = createToolState();
  const input = new PointerInput(
    canvas as unknown as HTMLCanvasElement,
    renderer as unknown as Renderer,
    tools,
    new Ball(),
    c,
  );
  const send = (name: string, x: number, y: number, id = 1, pointerType = 'mouse'): void =>
    handlers.get(name)!({
      pointerId: id,
      pointerType,
      button: 0,
      clientX: x * pixel,
      clientY: y * pixel,
      preventDefault: () => {},
    });
  const tick = (n = 1): void => {
    for (let t = 0; t < n; t++) {
      input.apply(w);
      run(w, 1);
    }
  };
  return { w, c, tools, canvas, send, tick };
}

describe('the pointer on an animal', () => {
  it('drags it instead of pouring, and lets go on release', () => {
    const { w, c, canvas, send, tick } = pointerRig();
    const k = spawnCreature(c, CAT, ADULT, 32, 30, true);
    send('pointermove', 32, 28);
    expect(canvas.style.cursor).toBe('grab');
    send('pointerdown', 32, 28);
    expect(canvas.style.cursor).toBe('grabbing');
    send('pointermove', 22, 24);
    tick(3);
    expect([c.x[k], c.y[k]]).toEqual([22, 26]);
    expect(count(w.grid, SAND)).toBe(0);
    send('pointerup', 22, 24);
    expect(c.hold.slot).toBe(-1);
    tick(10);
    expect(c.y[k]).toBeGreaterThan(28);
  });

  it('pours a little way off it with a mouse, where a finger would still catch it', () => {
    const mouse = pointerRig(64, 3);
    spawnCreature(mouse.c, CHICK, ADULT, 32, 30, true);
    mouse.send('pointermove', 37, 28);
    expect(mouse.canvas.style.cursor).toBe('crosshair');
    mouse.send('pointerdown', 37, 28);
    expect(mouse.c.hold.slot).toBe(-1);
    mouse.tick();
    expect(count(mouse.w.grid, SAND)).toBeGreaterThan(0);

    const finger = pointerRig(64, 3);
    const k = spawnCreature(finger.c, CHICK, ADULT, 32, 30, true);
    finger.send('pointerdown', 37, 28, 1, 'touch');
    expect(finger.c.hold.slot).toBe(k);
  });

  it('keeps pouring when the pour passes over it, and drops no egg on it', () => {
    const { w, c, tools, send, tick } = pointerRig();
    const k = spawnCreature(c, CHICK, ADULT, 32, 50, true);
    send('pointerdown', 32, 20);
    tick();
    send('pointermove', 32, 48);
    tick();
    expect(c.hold.slot).toBe(-1);
    expect(count(w.grid, SAND)).toBeGreaterThan(0);
    send('pointerup', 32, 48);
    tools.material = CHICKEN_EGG;
    send('pointerdown', c.x[k], c.y[k] - 2);
    tick();
    expect(c.hold.slot).toBe(k);
    expect(c.species.filter((s) => s !== 0).length).toBe(1);
  });

  it('still rubs it out with the eraser', () => {
    const { c, tools, canvas, send, tick } = pointerRig();
    const k = spawnCreature(c, CHICK, ADULT, 32, 30, true);
    tools.erasing = true;
    send('pointermove', 32, 28);
    expect(canvas.style.cursor).toBe('crosshair');
    send('pointerdown', 32, 28);
    tick();
    expect(c.species[k]).toBe(0);
  });

  it('lets go at a second finger, a cancel or a lost capture', () => {
    for (const end of ['pointerdown', 'pointercancel', 'lostpointercapture']) {
      const { w, c, send, tick } = pointerRig();
      spawnCreature(c, CHICK, ADULT, 32, 30, true);
      send('pointerdown', 32, 28, 1, 'touch');
      expect(c.hold.slot).toBe(0);
      send(end, 32, 28, end === 'pointerdown' ? 2 : 1, 'touch');
      expect(c.hold.slot).toBe(-1);
      send('pointermove', 20, 20, 1, 'touch');
      tick(3);
      expect(c.hold.slot).toBe(-1);
      expect(count(w.grid, SAND)).toBe(0);
    }
  });

  it('does nothing more with a press whose animal has gone', () => {
    const { w, c, canvas, send, tick } = pointerRig();
    const k = spawnCreature(c, CHICK, ADULT, 32, 30, true);
    send('pointerdown', 32, 28);
    removeCreature(c, k);
    spawnCreature(c, DUCK, ADULT, 32, 30, true);
    send('pointermove', 24, 24);
    tick(3);
    expect(canvas.style.cursor).toBe('');
    expect(c.hold.slot).toBe(-1);
    expect(c.x[k]).toBe(32);
    expect(count(w.grid, SAND)).toBe(0);
  });
});
