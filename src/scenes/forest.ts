import { ROOM_TEMP } from '../sim/grid';
import { SCENE_FOREST } from './ids';
import type { SceneDef } from './scene';

/** Grass on damp dirt, four broadleaf trees close enough for a fire to jump, a pond and a squirrel. */
export const FOREST: SceneDef = {
  id: SCENE_FOREST,
  key: 'forest',
  name: 'Forest',
  blurb: 'Drop lava on a tree and watch the fire jump. Water stops it.',
  ambient: ROOM_TEMP,
};
