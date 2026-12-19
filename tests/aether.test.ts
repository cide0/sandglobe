import { describe, expect, it } from 'vitest';
import {
  AETHER_LEVELS,
  AETHER_STEPS,
  aetherIndex,
  aetherLevel,
  aetherTable,
} from '../src/render/aether';
import { COLORS, packHex } from '../src/render/color';

const rgb = (c: number) => [c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff];
const luma = (c: number) => {
  const [r, g, b] = rgb(c);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};

describe('aether colours', () => {
  const table = aetherTable();

  it('has a colour for every step at every depth level', () => {
    expect(table.length).toBe(AETHER_STEPS * AETHER_LEVELS);
  });

  it('never draws a cell near-black against the empty globe', () => {
    const empty = luma(packHex(COLORS.emptyCenter));
    for (const c of table) expect(luma(c)).toBeGreaterThan(empty * 1.8);
  });

  it('keeps shimmering through its colours however deep it is', () => {
    const deepest = table.subarray((AETHER_LEVELS - 1) * AETHER_STEPS);
    // Purple to pink to cyan: red and green carry the change of hue.
    for (let ch = 0; ch < 2; ch++) {
      const v = [...deepest].map((c) => rgb(c)[ch]);
      expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(40);
    }
  });

  it('darkens smoothly with depth, without a checkerboard', () => {
    let prev = 0;
    for (let d = 0; d < 120; d++) {
      const level = aetherLevel(d);
      expect(level).toBeGreaterThanOrEqual(prev);
      expect(level).toBeLessThan(AETHER_LEVELS);
      prev = level;
    }
    expect(aetherLevel(0)).toBe(0);
    expect(aetherLevel(119)).toBe(AETHER_LEVELS - 1);
  });

  it('takes its colour from the cell (its shade and depth), so the colour moves with it', () => {
    // Same cell state, same tick: same colour wherever it is on screen.
    expect(aetherIndex(200, 3, 90)).toBe(aetherIndex(200, 3, 90));
    // Cells of the same depth still differ by their own shade.
    const seen = new Set<number>();
    for (let s = 0; s < 256; s += 32) seen.add(aetherIndex(s, 3, 90));
    expect(seen.size).toBeGreaterThan(4);
    // And the colours drift over time.
    expect(aetherIndex(200, 3, 90)).not.toBe(aetherIndex(200, 3, 90 + 12));
    for (let d = 0; d < 60; d += 7)
      expect(aetherIndex(17, d, 5)).toBeLessThan(AETHER_STEPS * AETHER_LEVELS);
  });
});
