import { FLAG_ANCHORED, type Grid } from './grid';
import { FAMILY, FAMILY_STATIC, WALL } from './materials';

/** The anchor pass runs every this many ticks. */
export const ANCHOR_EVERY = 4;

const LOOSEN = ~FLAG_ANCHORED & 0xff;

/**
 * Anchored structure that has lost its hold comes loose: an anchored cell with fewer
 * than 2 anchored neighbours (of its 8), counting fixed material such as wood and
 * leaves but not the glass, drops its anchor and falls like any other. A wall burnt
 * through crumbles from the cut inwards, a few cells a pass, rather than hanging in
 * the air.
 */
export function loosenAnchors(g: Grid): void {
  const { type, flags, rowMin, rowMax, size } = g;
  for (let y = 1; y < size - 1; y++) {
    const x0 = rowMin[y];
    const x1 = rowMax[y];
    for (let i = y * size + x0, end = y * size + x1; i <= end; i++) {
      if ((flags[i] & FLAG_ANCHORED) === 0) continue;
      let held = 0;
      for (let dy = -size; dy <= size; dy += size) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy + dx;
          if (j === i) continue;
          const t = type[j];
          if ((flags[j] & FLAG_ANCHORED) !== 0 || (FAMILY[t] === FAMILY_STATIC && t !== WALL)) {
            held++;
          }
        }
      }
      if (held < 2) flags[i] &= LOOSEN;
    }
  }
}
