import { describe, expect, it } from 'vitest';
import { baseGeometry, globeLayout, onWood } from '../src/render/globe';

describe('grabbing the wooden base', () => {
  const l = globeLayout(256);
  const base = baseGeometry(l);

  it('counts the collar, plinth and feet as wood', () => {
    // The collar just below the glass, beside the middle.
    expect(onWood(l, l.cx + 40, l.cy + l.radius + 5, 0)).toBe(true);
    // The plinth, in the middle and near its ends.
    expect(onWood(l, l.cx, base.bottom - 10, 0)).toBe(true);
    expect(onWood(l, l.cx - base.half + 2, base.bottom - 10, 0)).toBe(true);
  });

  it('leaves the glass rim to shaking, even where the collar holds it', () => {
    for (let deg = 30; deg <= 150; deg += 10) {
      const a = (deg * Math.PI) / 180;
      for (const r of [l.radius + 0.5, l.radius + 2, l.radius + 3.5]) {
        expect(onWood(l, l.cx + r * Math.cos(a), l.cy + r * Math.sin(a), 3)).toBe(false);
      }
    }
  });

  it('is not wood beside the glass above the collar, or out past the plinth', () => {
    expect(onWood(l, l.cx + l.radius + 10, l.cy, 3)).toBe(false);
    expect(onWood(l, l.cx + base.half + 10, base.bottom - 10, 3)).toBe(false);
  });
});
