import { SCENE_WINTER } from './ids';
import type { SceneDef } from './scene';

/** Snow, a frozen pond, pines, a snowman of packed snow and two penguins, in a ball at -5 °C. */
export const WINTER: SceneDef = {
  id: SCENE_WINTER,
  key: 'winter',
  name: 'Winter',
  blurb: 'A cold ball: poured water freezes. Shake it for a blizzard.',
  ambient: -5,
};
