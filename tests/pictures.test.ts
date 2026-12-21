import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverySwatch } from '../src/ui/book';
import { materialSwatch } from '../src/ui/icons';
import { ITEM_PICTURES, PICTURE_SIZE } from '../src/ui/pictures';
import { DISCOVERIES } from '../src/progress/recipes';
import { ACORN, MATERIALS, PINE_CONE, SAND } from '../src/sim/materials';

/** Just enough of a canvas to see what a swatch draws: its size, classes and pixels. */
class FakeCanvas {
  width = 0;
  height = 0;
  className = '';
  readonly classList = { add: (c: string) => void (this.className += ` ${c}`) };
  readonly pixels = new Map<string, string>();
  setAttribute(): void {}
  getContext() {
    const pixels = this.pixels;
    return {
      fillStyle: '',
      fillRect(x: number, y: number) {
        pixels.set(`${x},${y}`, this.fillStyle);
      },
    };
  }
}

const fake = (swatch: Element) => swatch as unknown as FakeCanvas;

describe('item pictures', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are square bitmaps whose every letter has a colour', () => {
    for (const { rows, colors } of Object.values(ITEM_PICTURES)) {
      expect(rows).toHaveLength(PICTURE_SIZE);
      for (const row of rows) {
        expect(row).toHaveLength(PICTURE_SIZE);
        for (const ch of row) if (ch !== '.') expect(colors[ch]).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('are what the swatch of an acorn and of a pine cone shows, in the palette and in the book', () => {
    vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
    for (const material of [ACORN, PINE_CONE]) {
      const { rows, colors } = ITEM_PICTURES[material];
      const entry = DISCOVERIES.find((d) => d.material === material)!;
      for (const c of [fake(materialSwatch(material)), fake(discoverySwatch(entry))]) {
        expect(c.className.split(' ')).toEqual(['swatch', 'picture']);
        expect([c.width, c.height]).toEqual([PICTURE_SIZE, PICTURE_SIZE]);
        rows.forEach((row, y) =>
          [...row].forEach((ch, x) => expect(c.pixels.get(`${x},${y}`)).toBe(colors[ch])),
        );
      }
    }
  });

  it('leave the other materials as grains of their own palette', () => {
    vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
    const c = fake(materialSwatch(SAND));
    expect(c.className).toBe('swatch');
    expect(c.pixels.size).toBe(64);
    for (const color of c.pixels.values()) expect(MATERIALS[SAND].palette).toContain(color);
  });
});
