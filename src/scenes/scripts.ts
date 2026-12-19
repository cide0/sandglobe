import { placeCell } from '../sim/brush';
import { FLAG_ANCHORED } from '../sim/grid';
import { BRICK, EMPTY, LAVA, SMOKE, WALL } from '../sim/materials';
import type { World } from '../sim/step';
import { SCENE_HOUSE, SCENE_VOLCANO } from './ids';

/*
 * Scene scripts: what a scene does by itself, run once a tick after everything else.
 * Pure sim code (no DOM). Each script's points come from marks in the scene's layout
 * (see build.ts), kept in grid.scene.params so a saved globe keeps them:
 *   volcano: 0 vent x, 1 vent y (the crater), 2..5 the chamber's box x0, y0, x1, y1
 *   house:   0, 1 the cell just above the chimney
 */

/** The volcano: the first eruption after this many ticks, then every ERUPT_MIN to ERUPT_MIN + ERUPT_SPREAD. */
export const FIRST_ERUPTION = 480;
export const ERUPT_MIN = 1200;
export const ERUPT_SPREAD = 1200;
/** An eruption lasts this many ticks. */
export const ERUPT_TICKS = 120;
/** Half the width of the band up the vent where lava is thrown up (cells). */
const VENT_HALF = 2;
/** Upward speed of thrown lava (cells per tick): at least this, plus up to LAUNCH_SPREAD. */
const LAUNCH = 2.2;
const LAUNCH_SPREAD = 1.6;
/** Sideways spread of thrown lava. */
const LAUNCH_SIDE = 1.8;
/** What an eruption heats a plug in the vent to (°C): stone melts, water boils. */
const PLUG_HEAT = 1500;
/** Fresh lava welling up into the chamber: tries per eruption tick. */
const REFILL = 8;
/** The chimney puffs smoke every this many ticks. */
const SMOKE_EVERY = 5;

/** Runs the scene's script for one tick (the app calls it from step()). */
export function stepScene(w: World): void {
  const id = w.grid.scene.id;
  if (id === SCENE_VOLCANO) volcano(w);
  else if (id === SCENE_HOUSE) chimney(w);
}

/**
 * The volcano erupts every 20 to 40 s: for 2 s, lava up the vent is thrown out of
 * the crater, fresh lava wells up into the chamber, and anything plugging the vent
 * (a stone crust from water poured in) is heated until it melts back into lava.
 * grid.scene.timer counts down to the next eruption, then (negative) through it.
 */
function volcano(w: World): void {
  const g = w.grid;
  const sc = g.scene;
  const rng = w.rng;
  if (sc.timer > 0) {
    sc.timer--;
    if (sc.timer === 0) sc.timer = -ERUPT_TICKS;
    return;
  }
  sc.timer++;
  if (sc.timer === 0) sc.timer = ERUPT_MIN + rng.int(ERUPT_SPREAD);

  const p = sc.params;
  const vx0 = p[0];
  const vy0 = p[1];
  const { type, flags, temp, vx, vy, mask, size } = g;
  // Up the vent, from the bottom of the chamber to the crater.
  for (let y = vy0; y <= p[5]; y++) {
    for (let x = vx0 - VENT_HALF; x <= vx0 + VENT_HALF; x++) {
      const i = y * size + x;
      if (mask[i] === 0 || (flags[i] & FLAG_ANCHORED) !== 0) continue;
      const t = type[i];
      if (t === LAVA) {
        vy[i] = -(LAUNCH + rng.float() * LAUNCH_SPREAD);
        vx[i] = (rng.float() - 0.5) * LAUNCH_SIDE;
      } else if (t !== EMPTY && t !== WALL && temp[i] < PLUG_HEAT) {
        temp[i] = PLUG_HEAT;
      }
    }
  }
  // The chamber refills from below.
  const w0 = p[4] - p[2] + 1;
  const h0 = p[5] - p[3] + 1;
  for (let k = 0; k < REFILL; k++) {
    const i = (p[3] + rng.int(h0)) * size + p[2] + rng.int(w0);
    if (mask[i] === 1 && type[i] === EMPTY) placeCell(g, i, LAVA, rng.next());
  }
}

/** The house's chimney puffs smoke while it stands. */
function chimney(w: World): void {
  const g = w.grid;
  if (w.tick % SMOKE_EVERY !== 0) return;
  const p = g.scene.params;
  const i = p[1] * g.size + p[0];
  const below = i + g.size;
  if (g.type[i] !== EMPTY || g.type[below] !== BRICK || (g.flags[below] & FLAG_ANCHORED) === 0) {
    return;
  }
  placeCell(g, i, SMOKE, w.rng.next());
}
