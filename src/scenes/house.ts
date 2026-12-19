import { ROOM_TEMP } from '../sim/grid';
import { SCENE_HOUSE } from './ids';
import type { SceneDef } from './scene';

/**
 * A brick house on a grassy hill: anchored brick walls, glass windows and a
 * chimney that puffs smoke (scripts.ts), a wooden door and roof, flowers, two hens.
 */
export const HOUSE: SceneDef = {
  id: SCENE_HOUSE,
  key: 'house',
  name: 'House',
  blurb: 'Snow piles on the roof. Lava burns the roof but the walls stand.',
  ambient: ROOM_TEMP,
};
