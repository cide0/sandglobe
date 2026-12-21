import { ADULT } from '../creatures/species';
import { spawnCreature } from '../creatures/store';
import { placeCell } from '../sim/brush';
import { clearGrid, FLAG_ANCHORED, ROOM_TEMP } from '../sim/grid';
import { EMPTY, START_TEMP } from '../sim/materials';
import { GROWN_MARK } from '../sim/plants';
import type { World } from '../sim/step';
import { SCENE_VOLCANO } from './ids';
import { legendEntry } from './legend';
import type { LayoutImage, SceneDef } from './scene';
import { FIRST_ERUPTION } from './scripts';

/** An animal that comes with a scene waits this long (30 s) before laying or breeding. */
const SCENE_COOLDOWN = 1800;

/**
 * Replaces the ball's contents with a scene: every live cell takes the material its
 * pixel in the layout stands for (a grid of another size samples the layout
 * nearest-neighbour), with a fresh random shade so it looks textured; structure is
 * anchored; trees are marked as grown, so animals walk past them and they burn whole; animals stand where they are marked; and the script's points (the
 * volcano's vent and chamber, the chimney) are noted in grid.scene. Cells start at
 * the scene's temperature, except materials with their own (lava hot, snow cold).
 * Nothing in a fresh scene counts as made by the sim, so it unlocks nothing.
 */
export function buildScene(w: World, scene: SceneDef, layout: LayoutImage): void {
  const g = w.grid;
  const rng = w.rng;
  clearGrid(g);
  const sc = g.scene;
  sc.id = scene.id;
  sc.ambient = scene.ambient;
  const { type, temp, flags, aux, mask, size } = g;
  const p = sc.params;
  let cx0 = size;
  let cy0 = size;
  let cx1 = -1;
  let cy1 = -1;
  const animals: number[] = [];
  for (let y = 0; y < size; y++) {
    const ly = Math.floor((y * layout.height) / size);
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (mask[i] === 0) continue;
      const lx = Math.floor((x * layout.width) / size);
      const o = (ly * layout.width + lx) * 4;
      const d = layout.data;
      const e = legendEntry(d[o], d[o + 1], d[o + 2], d[o + 3]);
      if (e.material !== EMPTY) {
        placeCell(g, i, e.material, rng.next());
        if (e.anchored) flags[i] |= FLAG_ANCHORED;
        if (e.grown) aux[i] = GROWN_MARK;
      }
      if (START_TEMP[type[i]] === ROOM_TEMP) temp[i] = scene.ambient;
      if (e.species !== 0) animals.push(e.species, x, y);
      if (e.mark === 'vent' || e.mark === 'chimney') {
        p[0] = x;
        p[1] = y;
      } else if (e.mark === 'chamber') {
        if (x < cx0) cx0 = x;
        if (y < cy0) cy0 = y;
        if (x > cx1) cx1 = x;
        if (y > cy1) cy1 = y;
      }
    }
  }
  if (cx1 >= 0) {
    p[2] = cx0;
    p[3] = cy0;
    p[4] = cx1;
    p[5] = cy1;
  }
  if (scene.id === SCENE_VOLCANO) sc.timer = FIRST_ERUPTION;

  for (let k = 0; k < animals.length; k += 3) {
    const s = spawnCreature(
      g.creatures,
      animals[k],
      ADULT,
      animals[k + 1],
      animals[k + 2],
      k % 2 === 0,
    );
    if (s >= 0) g.creatures.cooldown[s] = SCENE_COOLDOWN;
  }
  // Whatever the old globe was doing does not carry over.
  w.events.created.fill(0);
  w.events.any = false;
}
