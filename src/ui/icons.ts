import { SPECIES_OF_EGG } from '../creatures/species';
import { eggFrame } from '../render/sprites';
import { STICK_ICON, stickShade } from '../sim/dynamite';
import { DYNAMITE, MATERIALS } from '../sim/materials';
import { Rng } from '../util/rng';
import { ITEM_PICTURES, PICTURE_SIZE } from './pictures';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * A pixel-art icon from a bitmap: one string per row, one character per pixel,
 * '.' for transparent and any other character looked up in `colors`.
 * Drawn as SVG rects with crisp edges, so it stays sharp at any size.
 */
export function pixelIcon(rows: readonly string[], colors: Record<string, string>): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${rows[0].length} ${rows.length}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  rows.forEach((row, y) => {
    // Merge runs of one colour into a single rect.
    for (let x = 0; x < row.length;) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      if (ch !== '.') {
        const r = document.createElementNS(SVG_NS, 'rect');
        r.setAttribute('x', String(x));
        r.setAttribute('y', String(y));
        r.setAttribute('width', String(end - x));
        r.setAttribute('height', '1');
        r.setAttribute('fill', colors[ch]);
        svg.append(r);
      }
      x = end;
    }
  });
  return svg;
}

const INK = '#1d2f4a';

export function eraserIcon(): SVGSVGElement {
  return pixelIcon(
    [
      '................',
      '................',
      '................',
      '.......oooooooo.',
      '......oppppppwwo',
      '.....oplppppwwwo',
      '....opppppppwwo.',
      '...oppppppwwwo..',
      '..oppppppwwwo...',
      '.ooooooooooo....',
      '..ddddddddd.....',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    { o: INK, p: '#e98aa2', l: '#f7c3cf', w: '#d7eefb', d: '#0a0e1a' },
  );
}

export function clearIcon(): SVGSVGElement {
  // An empty ball with a few sparkles: what the globe looks like after Clear.
  return pixelIcon(
    [
      '................',
      '.....oooooo.....',
      '...oo......oo...',
      '..o..h.......o..',
      '..o.h....s...o..',
      '.o.h....sss...o.',
      '.o.......s....o.',
      '.o..s.........o.',
      '.o.sss.....s..o.',
      '.o..s.........o.',
      '..o.......s..o..',
      '..o..........o..',
      '...oo......oo...',
      '.....oooooo.....',
      '....bbbbbbbb....',
      '...bbbbbbbbbb...',
    ],
    { o: '#7fb2d6', h: '#f4fbff', s: '#f4d27a', b: '#8a5a2b' },
  );
}

export function resetIcon(): SVGSVGElement {
  // A globe turned back upright: a curved arrow round an upright ball on its base.
  return pixelIcon(
    [
      '................',
      '....aaaaa.......',
      '..aa.....aa.....',
      '.a.........a.a..',
      '.a..........aa..',
      'a.....oooo..aaa.',
      'a....o....o.....',
      'a...o.h....o....',
      '....o.h....o....',
      '....o......o....',
      '....o..ww..o....',
      '.....owwwwo.....',
      '......oooo......',
      '.....bbbbbb.....',
      '....bbbbbbbb....',
      '................',
    ],
    { a: '#f4d27a', o: '#7fb2d6', h: '#f4fbff', w: '#3a7ddc', b: '#8a5a2b' },
  );
}

/** A dot whose size shows the brush radius (index 0 to 3). */
export function brushIcon(index: number): SVGSVGElement {
  const r = [0.9, 2.6, 4.4, 6.6][index];
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      row += d < r - 1 ? 'f' : d < r ? 'o' : '.';
    }
    rows.push(row);
  }
  return pixelIcon(rows, { f: '#d7eefb', o: '#9fd0ee' });
}

/**
 * A grainy swatch of a material, drawn from its own palette with a fixed seed,
 * so the toolbar uses exactly the colours you will see in the globe. An egg is
 * drawn as the egg itself, as it looks in the globe, with nothing round it, and an
 * item in ITEM_PICTURES as its picture.
 */
export function materialSwatch(material: number, pixels = 8): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = pixels;
  c.height = pixels;
  c.className = 'swatch';
  c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d')!;
  const picture = ITEM_PICTURES[material];
  if (picture !== undefined) {
    c.classList.add('picture');
    c.width = PICTURE_SIZE;
    c.height = PICTURE_SIZE;
    picture.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        ctx.fillStyle = picture.colors[row[x]];
        ctx.fillRect(x, y, 1, 1);
      }
    });
    return c;
  }
  const palette = MATERIALS[material].palette;
  const species = SPECIES_OF_EGG[material];
  if (species !== 0) {
    c.classList.add('egg');
    // The sprite sheet is usually loaded already; until it is, the swatch is empty.
    eggFrame(species).then(
      (egg) =>
        ctx.drawImage(
          egg,
          Math.floor((pixels - egg.width) / 2),
          Math.floor((pixels - egg.height) / 2),
        ),
      () => {},
    );
    return c;
  }
  if (material === DYNAMITE) {
    // The stick itself, as it stands in the globe.
    c.classList.add('egg');
    const w = STICK_ICON[0].length;
    const x0 = Math.floor((pixels - w) / 2);
    const y0 = Math.floor((pixels - STICK_ICON.length) / 2);
    STICK_ICON.forEach((row, y) => {
      for (let x = 0; x < w; x++) {
        const s = stickShade(row[x]);
        if (s < 0) continue;
        ctx.fillStyle = palette[s];
        ctx.fillRect(x0 + x, y0 + y, 1, 1);
      }
    });
    return c;
  }
  const rng = new Rng(material * 7919 + 1);
  for (let y = 0; y < pixels; y++) {
    for (let x = 0; x < pixels; x++) {
      ctx.fillStyle = palette[rng.int(palette.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

export function motionIcon(): SVGSVGElement {
  // A phone with shake marks either side.
  return pixelIcon(
    [
      '................',
      '.....oooooo.....',
      '.....o....o.....',
      '..m..o.ss.o..m..',
      '.m...o....o...m.',
      '.m...o....o...m.',
      '..m..o....o..m..',
      '.....o....o.....',
      '..m..o....o..m..',
      '.m...o....o...m.',
      '.m...o....o...m.',
      '..m..o....o..m..',
      '.....o.ll.o.....',
      '.....oooooo.....',
      '................',
      '................',
    ],
    { o: '#7fb2d6', s: '#4a6a8a', l: '#d7eefb', m: '#d7eefb' },
  );
}

/** A locked palette slot: a dark swatch with a "?". */
export function lockedSwatch(): SVGSVGElement {
  const svg = pixelIcon(
    [
      'dddddddd',
      'dddqqddd',
      'ddqddqdd',
      'dddddqdd',
      'ddddqddd',
      'dddqdddd',
      'dddddddd',
      'dddqdddd',
    ],
    { d: '#1f2b47', q: '#7f9cc4' },
  );
  svg.classList.remove('icon');
  svg.classList.add('swatch', 'locked');
  return svg;
}

/** A swatch from a list of colours, for discoveries the globe cannot make yet (the book). */
export function colorSwatch(
  colors: readonly string[],
  seed: number,
  pixels = 8,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = pixels;
  c.height = pixels;
  c.className = 'swatch';
  c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d')!;
  const rng = new Rng(seed * 7919 + 1);
  for (let y = 0; y < pixels; y++) {
    for (let x = 0; x < pixels; x++) {
      ctx.fillStyle = colors[rng.int(colors.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

export function bookIcon(): SVGSVGElement {
  // An open book: the left page, mirrored for the right.
  const left = [
    '........',
    '........',
    '........',
    '.ooooooo',
    'oppppppo',
    'opllllpo',
    'oppppppo',
    'oplllppo',
    'oppppppo',
    'opllllpo',
    'oppppppo',
    'oppppppo',
    'oooooooo',
    '.......s',
    '........',
    '........',
  ];
  return pixelIcon(
    left.map((r) => r + [...r].reverse().join('')),
    { o: INK, p: '#e6d3a8', l: '#a08860', s: '#e98aa2' },
  );
}

export function menuIcon(): SVGSVGElement {
  // A gear.
  return pixelIcon(
    [
      '................',
      '.......oo.......',
      '...oo.oggo.oo...',
      '...ogoggggoggo..',
      '....oggggggo....',
      '..ooggooooggoo..',
      '.ogggo....ogggo.',
      '..oggo....oggo..',
      '..oggo....oggo..',
      '.ogggo....ogggo.',
      '..ooggooooggoo..',
      '....oggggggo....',
      '...ogoggggoggo..',
      '...oo.oggo.oo...',
      '.......oo.......',
      '................',
    ],
    { o: INK, g: '#9fb4cf' },
  );
}

export function searchIcon(): SVGSVGElement {
  // A magnifying glass.
  return pixelIcon(
    [
      '................',
      '....oooooo......',
      '...orrrrrro.....',
      '..orggggggro....',
      '.orgglgggggro...',
      '.orglggggggro...',
      '.orggggggggro...',
      '.orggggggggro...',
      '.orggggggggro...',
      '..orggggggro....',
      '...orrrrrrho....',
      '....oooooohho...',
      '..........ohhho.',
      '...........ohhho',
      '............ohho',
      '.............oo.',
    ],
    { o: INK, r: '#9fb4cf', g: '#2b4566', l: '#d7eefb', h: '#a0703a' },
  );
}

export function scenesIcon(): SVGSVGElement {
  // A little framed picture: a tree beside a glowing volcano.
  return pixelIcon(
    [
      '................',
      '.oooooooooooooo.',
      '.osssssssssssso.',
      '.ossssssssslsso.',
      '.ossgssssssllso.',
      '.osgggssssrllso.',
      '.osgggsssrrrlso.',
      '.ossbsssrrrrrlo.',
      '.ossbssrrrrrrro.',
      '.oddddddddddddo.',
      '.oddddddddddddo.',
      '.oooooooooooooo.',
      '................',
      '................',
      '................',
      '................',
    ],
    { o: INK, s: '#3b5a80', g: '#5aa83c', b: '#8a5a2b', r: '#7a7a84', l: '#ff8a2a', d: '#7a5233' },
  );
}
