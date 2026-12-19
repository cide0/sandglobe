import { BEACH } from './beach';
import { FOREST } from './forest';
import { HOUSE } from './house';
import type { SceneDef } from './scene';
import { VOLCANO } from './volcano';
import { WINTER } from './winter';

/** The preset scenes, in picker order (after Empty). */
export const SCENES: readonly SceneDef[] = [FOREST, HOUSE, BEACH, VOLCANO, WINTER];

export { BEACH, FOREST, HOUSE, VOLCANO, WINTER };
