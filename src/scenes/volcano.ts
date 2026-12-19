import { ROOM_TEMP } from '../sim/grid';
import { SCENE_VOLCANO } from './ids';
import type { SceneDef } from './scene';

/**
 * An anchored stone mountain on gravel, with a lava chamber and a vent, and trees at
 * its foot. It erupts by itself every 20 to 40 s (scripts.ts).
 */
export const VOLCANO: SceneDef = {
  id: SCENE_VOLCANO,
  key: 'volcano',
  name: 'Volcano',
  blurb: 'It erupts by itself. Pour water in the crater to plug it.',
  ambient: ROOM_TEMP,
};
