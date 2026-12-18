import { describe, expect, it } from 'vitest';
import { globeLayout, integerScale } from '../src/render/globe';

/** The page pads the stage by 8 px on every side (more where there are safe-area insets). */
const PAD = 16;
const { width, height } = globeLayout(256);

function scaleFor(viewW: number, viewH: number, dpr: number): number {
  return integerScale(width, height, viewW - PAD, viewH - PAD, dpr);
}

describe('integerScale', () => {
  it.each([
    // [viewport width, height, devicePixelRatio, expected device pixels per art pixel]
    [360, 740, 3, 4], // small Android at 3x: ball 341 CSS px wide
    [390, 844, 3, 4], // iPhone portrait
    [360, 740, 2, 2], // 360 px at 2x: only 2 fits (3 would need 384 device px per 128 CSS px)
    [412, 915, 2.625, 4], // Pixel portrait
    [844, 390, 3, 3], // iPhone landscape: height is the limit
    [1920, 1080, 1, 3], // desktop
  ])('%i × %i at %fx → %i', (w, h, dpr, expected) => {
    expect(scaleFor(w, h, dpr)).toBe(expected);
  });

  it('never drops below 1, even when the box is too small', () => {
    expect(integerScale(width, height, 100, 100, 1)).toBe(1);
  });

  it('always picks the largest whole scale that fits, from 360 px wide up', () => {
    for (const dpr of [1, 1.5, 2, 2.625, 3, 3.5]) {
      for (let w = 360; w <= 1920; w += 7) {
        for (const h of [568, 640, 740, 844, 932, 1080]) {
          const s = scaleFor(w, h, dpr);
          // The canvas (CSS px) fits the available box...
          expect((width * s) / dpr).toBeLessThanOrEqual(w - PAD);
          expect((height * s) / dpr).toBeLessThanOrEqual(h - PAD);
          // ...and one step bigger would not.
          const fitsBigger =
            (width * (s + 1)) / dpr <= w - PAD && (height * (s + 1)) / dpr <= h - PAD;
          expect(fitsBigger).toBe(false);
        }
      }
    }
  });
});
