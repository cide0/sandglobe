import { EMPTY, WALL } from './materials';
import { createPlants, resetPlants, type Plants } from './plantTable';
import { createCreatures, resetCreatures, type Creatures } from '../creatures/store';

/** Room temperature in °C; the glass slowly pulls the ball back towards it. */
export const ROOM_TEMP = 20;

/** Bits in grid.flags. */
export const FLAG_UPDATED = 1;
export const FLAG_WET = 2;
/**
 * A pool (oil) burning on its surface, or a grown plant's cell burning in place; on a
 * fire cell, a flame off such a pool or plant, which leaves no ash (see burning.ts and
 * plantFire.ts).
 */
export const FLAG_BURNING = 4;
/** Liquids: set while the cell is flowing left, so a stream keeps its direction. */
export const FLAG_FLOW_LEFT = 8;
/** Hit the glass hard enough to break (stone to gravel, glass to glitter); reactions.ts breaks it. */
export const FLAG_CRACK = 16;
/**
 * Plant cells: grown in an even or an odd plant pass. A tip that has just grown into
 * a cell the pass has still to reach must not grow again in the same pass; the
 * mark is cleared the next pass (see plants.ts).
 */
export const FLAG_GROWN_EVEN = 32;
export const FLAG_GROWN_ODD = 64;
/**
 * Part of a scene's structure (a brick wall, a stone mountain, a snowman): it does not
 * fall or tumble, however hard the ball is shaken, but still burns, melts and dissolves
 * (any change of material clears the flag). One with fewer than 2 anchored neighbours
 * comes loose (see anchor.ts), so pieces cut off crumble and fall.
 */
export const FLAG_ANCHORED = 128;

/** What a scene adds to the ball beyond its cells (see src/scenes/). */
export interface SceneState {
  /** The scene the globe started from (0: none, or Empty). */
  id: number;
  /** The temperature the glass pulls everything towards (°C): ROOM_TEMP, or a cold ball's. */
  ambient: number;
  /** The scene script's countdown (the volcano's next eruption), in ticks. */
  timer: number;
  /** The script's points and boxes (the volcano's vent and chamber, the chimney's top). */
  readonly params: Int16Array;
}

/** Number of entries in SceneState.params. */
export const SCENE_PARAMS = 8;

/**
 * The world grid as a struct of arrays (one entry per cell, index = y * size + x).
 * Only cells inside the circular mask are live; everything outside is glass wall.
 */
export interface Grid {
  readonly size: number;
  /** Ball centre and radius, in cells. */
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  /** Number of cells inside the ball. */
  readonly liveCount: number;
  readonly type: Uint8Array;
  readonly shade: Uint8Array;
  readonly temp: Int16Array;
  readonly life: Uint8Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly flags: Uint8Array;
  /** 1 inside the ball, 0 outside. Precomputed once. */
  readonly mask: Uint8Array;
  /** First and last live x of each row (rowMin > rowMax for a row with no live cells). */
  readonly rowMin: Int16Array;
  readonly rowMax: Int16Array;
  /**
   * Plant cells: which plant they belong to and, for growth tips and hanging fruit,
   * their role and state; a scene's trees have only a mark there (see plants.ts for the
   * bit layout). 0 for everything else.
   */
  readonly aux: Uint32Array;
  /** The plants growing in the ball, indexed by the plant id in aux. */
  readonly plants: Plants;
  /** The eggs and animals in the ball (not cells: see creatures/store.ts). */
  readonly creatures: Creatures;
  /** The scene the ball started from, its temperature and its script's state. */
  readonly scene: SceneState;
}

/** Ball radius for a grid size: a 4-cell margin is left for the glass rim. */
export function ballRadius(size: number): number {
  return size / 2 - 4;
}

export function createGrid(size: number): Grid {
  const n = size * size;
  const cx = size / 2;
  const cy = size / 2;
  const radius = ballRadius(size);
  const mask = new Uint8Array(n);
  const rowMin = new Int16Array(size).fill(size);
  const rowMax = new Int16Array(size).fill(-1);
  const r2 = radius * radius;
  let liveCount = 0;
  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      if (dx * dx + dy * dy < r2) {
        mask[y * size + x] = 1;
        liveCount++;
        if (x < rowMin[y]) rowMin[y] = x;
        rowMax[y] = x;
      }
    }
  }
  const grid: Grid = {
    size,
    cx,
    cy,
    radius,
    liveCount,
    type: new Uint8Array(n),
    shade: new Uint8Array(n),
    temp: new Int16Array(n),
    life: new Uint8Array(n),
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    flags: new Uint8Array(n),
    mask,
    rowMin,
    rowMax,
    aux: new Uint32Array(n),
    plants: createPlants(),
    creatures: createCreatures(),
    scene: { id: 0, ambient: ROOM_TEMP, timer: 0, params: new Int16Array(SCENE_PARAMS) },
  };
  clearGrid(grid);
  return grid;
}

/**
 * Empties the ball: every live cell becomes empty, every other cell wall, all state
 * reset, and the scene forgotten (room temperature, no script).
 */
export function clearGrid(g: Grid): void {
  const { type, mask } = g;
  for (let i = 0; i < type.length; i++) type[i] = mask[i] ? EMPTY : WALL;
  g.shade.fill(0);
  g.temp.fill(ROOM_TEMP);
  g.life.fill(0);
  g.vx.fill(0);
  g.vy.fill(0);
  g.flags.fill(0);
  g.aux.fill(0);
  resetPlants(g.plants);
  resetCreatures(g.creatures);
  resetScene(g);
}

/** Forgets the scene the ball started from: room temperature, no script. */
export function resetScene(g: Grid): void {
  const sc = g.scene;
  sc.id = 0;
  sc.ambient = ROOM_TEMP;
  sc.timer = 0;
  sc.params.fill(0);
}

/** Resets one cell to empty air at the ball's temperature. */
export function emptyCell(g: Grid, i: number): void {
  g.type[i] = EMPTY;
  g.shade[i] = 0;
  g.temp[i] = g.scene.ambient;
  g.life[i] = 0;
  g.vx[i] = 0;
  g.vy[i] = 0;
  g.flags[i] = 0;
  g.aux[i] = 0;
}

/** Swaps everything stored in two cells, so a moving cell carries its whole state. */
export function swapCells(g: Grid, a: number, b: number): void {
  const { type, shade, temp, life, vx, vy, flags, aux } = g;
  let t: number = type[a];
  type[a] = type[b];
  type[b] = t;
  t = shade[a];
  shade[a] = shade[b];
  shade[b] = t;
  t = temp[a];
  temp[a] = temp[b];
  temp[b] = t;
  t = life[a];
  life[a] = life[b];
  life[b] = t;
  t = vx[a];
  vx[a] = vx[b];
  vx[b] = t;
  t = vy[a];
  vy[a] = vy[b];
  vy[b] = t;
  t = flags[a];
  flags[a] = flags[b];
  flags[b] = t;
  t = aux[a];
  aux[a] = aux[b];
  aux[b] = t;
}

export function idx(g: Grid, x: number, y: number): number {
  return y * g.size + x;
}

/** True if (x, y) is inside the grid and inside the ball. */
export function isLive(g: Grid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < g.size && y < g.size && g.mask[y * g.size + x] === 1;
}
