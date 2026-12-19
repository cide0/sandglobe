import { ROOM_TEMP } from '../sim/grid';
import { SCENE_BEACH } from './ids';
import type { SceneDef } from './scene';

/** Sand dunes sloping into salt water, a palm tree, stone shells and two turtles. */
export const BEACH: SceneDef = {
  id: SCENE_BEACH,
  key: 'beach',
  name: 'Beach',
  blurb: 'Shake it to make waves. Lava in the sea makes steam and stone.',
  ambient: ROOM_TEMP,
};
