import { describe, expect, it } from 'vitest';
import { createWorld, step } from '../src/sim/step';

describe('step', () => {
  it('advances the tick counter and alternates the horizontal scan direction', () => {
    const w = createWorld(64, 1);
    expect(w.tick).toBe(0);
    const first = w.scanLeftToRight;
    step(w);
    expect(w.tick).toBe(1);
    expect(w.scanLeftToRight).toBe(!first);
    step(w);
    expect(w.scanLeftToRight).toBe(first);
  });
});
