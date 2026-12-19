import { describe, expect, it } from 'vitest';
import { paletteSlots } from '../src/progress/palette';
import { Progress } from '../src/progress/progress';
import { DISCOVERIES, isPlayable } from '../src/progress/recipes';

describe('palette', () => {
  it('starts with the 6 starting materials and the locked things within reach', () => {
    const p = new Progress(null);
    const slots = paletteSlots(p, 'discovery');
    expect(slots.filter((s) => s.kind === 'material').map((s) => s.key)).toEqual([
      'sand',
      'water',
      'dirt',
      'snow',
      'lava',
      'grass-seeds',
    ]);
    expect(slots.filter((s) => s.kind === 'locked').map((s) => s.key)).toEqual([
      'steam',
      'stone',
      'mud',
    ]);
  });

  it('moves a discovery from locked to the materials, with a new dot until used', () => {
    const p = new Progress(null);
    p.discover('stone');
    const stone = paletteSlots(p, 'discovery').find((s) => s.key === 'stone');
    expect(stone).toEqual({
      kind: 'material',
      key: 'stone',
      material: expect.any(Number),
      fresh: true,
    });
    p.markUsed('stone');
    expect(paletteSlots(p, 'discovery').find((s) => s.key === 'stone')).toMatchObject({
      fresh: false,
    });
  });

  it('shows everything pourable in Sandbox, with nothing locked and no dots', () => {
    const p = new Progress(null);
    p.discover('mud');
    const slots = paletteSlots(p, 'sandbox');
    expect(slots.length).toBe(DISCOVERIES.filter(isPlayable).length);
    expect(slots.every((s) => s.kind === 'material' && !s.fresh)).toBe(true);
  });
});
