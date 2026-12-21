// Draws the preset scenes' layout images and writes them into public/scenes/ as
// 256 x 256 PNGs: forest.png, house.png, beach.png, volcano.png, winter.png.
// Run with `npm run scenes`. No dependencies beyond Node itself.
//
// Each pixel's colour stands for a material (or an animal, or a marked point such
// as the volcano's vent), as listed in src/scenes/legend.json; src/scenes/build.ts
// reads the image back the same way. A tree's wood is 'trunk' (animals walk past it),
// anything built of it is 'wood' (solid). The images can be repainted by hand in any
// pixel editor (Aseprite, Piskel) using the legend's exact colours; running this
// script again overwrites them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const LEGEND = JSON.parse(readFileSync(new URL('../src/scenes/legend.json', import.meta.url)));
const COLOR = Object.fromEntries(LEGEND.map((e) => [e.key, e.color]));

const S = 256;
/** The ball: centre and radius in cells (as in src/sim/grid.ts). */
const C = S / 2;
const R = S / 2 - 4;

/** A small seeded random generator (mulberry32), so the scenes come out the same every run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function live(x, y) {
  const dx = x + 0.5 - C;
  const dy = y + 0.5 - C;
  return dx * dx + dy * dy < R * R;
}

/** A layout being drawn: one legend key per cell. */
class Layout {
  constructor() {
    this.cells = new Array(S * S).fill('empty');
  }
  set(x, y, key) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= S || y >= S || !live(x, y)) return;
    this.cells[y * S + x] = key;
  }
  get(x, y) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= S || y >= S) return 'outside';
    return this.cells[y * S + x];
  }
  /** Fills every cell from row `top(x)` of each column down to the floor, with `key(x, y, depth)`. */
  ground(top, key) {
    for (let x = 0; x < S; x++) {
      const t = Math.round(top(x));
      for (let y = t; y < S; y++) this.set(x, y, key(x, y, y - t));
    }
  }
  /** Fills an ellipse; `wobble` roughens its edge. */
  ellipse(cx, cy, rx, ry, key, random, wobble = 0) {
    for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) {
      for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d < 1 + (random ? (random() - 0.5) * wobble : 0)) this.set(x, y, key);
      }
    }
  }
  rect(x0, y0, x1, y1, key) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, key);
  }
  toRGBA() {
    const buf = Buffer.alloc(S * S * 4);
    for (let i = 0; i < S * S; i++) {
      // Outside the ball the image shows the empty colour too, so it reads as one picture.
      const hex = COLOR[this.cells[i]];
      if (!hex) throw new Error(`No legend colour for "${this.cells[i]}"`);
      const v = parseInt(hex.slice(1), 16);
      buf[i * 4] = (v >> 16) & 255;
      buf[i * 4 + 1] = (v >> 8) & 255;
      buf[i * 4 + 2] = v & 255;
      buf[i * 4 + 3] = 255;
    }
    return buf;
  }
}

/**
 * Turns every `from` cell within `reach` of a `next` cell into `to`: lines a pond
 * with mud, so its water never touches dirt (which would make mud by itself).
 */
function line(l, next, from, to, reach) {
  const hits = [];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (l.get(x, y) !== from) continue;
      let near = false;
      for (let dy = -reach; dy <= reach && !near; dy++) {
        for (let dx = -reach; dx <= reach && !near; dx++) near = l.get(x + dx, y + dy) === next;
      }
      if (near) hits.push([x, y]);
    }
  }
  for (const [x, y] of hits) l.set(x, y, to);
}

/** Grass blades 1 to 3 cells tall on the ground surface between x0 and x1. */
function grass(l, top, x0, x1, random) {
  for (let x = x0; x <= x1; x++) {
    const t = Math.round(top(x));
    if (l.get(x, t - 1) !== 'empty') continue;
    const h = 1 + Math.floor(random() * 3);
    for (let k = 1; k <= h; k++) l.set(x, t - k, 'grass');
  }
}

/** A broadleaf tree: a trunk with two branches and a rough round crown of leaves. */
function tree(l, x, groundY, height, crown, random) {
  const top = groundY - height;
  l.ellipse(x, top, crown, crown * 0.8, 'leaves', random, 0.35);
  for (let y = top + 2; y <= groundY + 2; y++) l.rect(x - 1, y, x + 1, y, 'trunk');
  // Two branches up into the crown.
  for (let k = 0; k < crown * 0.6; k++) {
    l.set(x - 2 - k * 0.8, top + 4 - k * 0.6, 'trunk');
    l.set(x + 2 + k * 0.8, top + 6 - k * 0.6, 'trunk');
  }
}

/** A pine: a thin trunk and stacked tiers of needles, widest at the bottom. */
function pine(l, x, groundY, height) {
  const top = groundY - height;
  for (let y = top + 3; y <= groundY + 2; y++) l.rect(x, y, x + 1, y, 'trunk');
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const apex = top + k * (height / (tiers + 1)) * 0.9;
    const tall = height * 0.36;
    for (let dy = 0; dy < tall; dy++) {
      const half = 1 + (dy / tall) * (height * 0.2 + k * 1.5);
      l.rect(
        Math.round(x + 0.5 - half),
        Math.round(apex + dy),
        Math.round(x + 0.5 + half),
        Math.round(apex + dy),
        'needles',
      );
    }
  }
}

/** Soil: grass-topped dirt, with damp mud two rows down so the grass stays green. */
function soil(x, y, depth) {
  if (depth < 2) return 'dirt';
  if (depth < 5) return 'mud';
  return 'dirt';
}

function forest() {
  const l = new Layout();
  const random = rng(11);
  const top = (x) => 180 + 5 * Math.sin(x / 23) + 2 * Math.sin(x / 9 + 1);
  l.ground(top, soil);
  // A pond: a bowl lined with mud, filled with water to a level surface.
  const px = 172;
  const hw = 30;
  const level = Math.max(Math.round(top(px - hw)), Math.round(top(px + hw))) + 2;
  for (let x = px - hw; x <= px + hw; x++) {
    // A gentle cosine bowl, so its muddy banks do not slide in and bare the dirt.
    const bottom = Math.round(level - 2 + 6 * (1 + Math.cos((Math.PI * (x - px)) / hw)));
    for (let y = Math.round(top(x)) - 3; y < bottom; y++)
      l.set(x, y, y >= level ? 'water' : 'empty');
    for (let y = bottom; y < bottom + 3; y++) l.set(x, y, 'mud');
  }
  line(l, 'water', 'dirt', 'mud', 3);
  grass(l, top, 0, px - 26, random);
  grass(l, top, px + 26, S - 1, random);
  // Crowns overlapping, so a fire can jump from one to the next.
  tree(l, 40, Math.round(top(40)), 57, 15, random);
  tree(l, 70, Math.round(top(70)), 56, 16, random);
  tree(l, 100, Math.round(top(100)), 50, 15, random);
  tree(l, 220, Math.round(top(220)), 40, 12, random);
  l.set(96, Math.round(top(96)) - 8, 'squirrel');
  return l;
}

function house() {
  const l = new Layout();
  const random = rng(22);
  const top = (x) => 192 - 20 * Math.exp(-(((x - 128) / 64) ** 2));
  l.ground(top, soil);
  const ground = Math.round(top(128));
  // The walls: a brick front from the hilltop up, sunk a little into the ground.
  const x0 = 98;
  const x1 = 158;
  const eaves = ground - 38;
  l.rect(x0, eaves, x1, Math.round(Math.max(top(x0), top(x1))) + 3, 'brick');
  // Two windows and a door.
  l.rect(x0 + 7, eaves + 9, x0 + 18, eaves + 19, 'window');
  l.rect(x1 - 18, eaves + 9, x1 - 7, eaves + 19, 'window');
  l.rect(122, ground - 18, 133, ground - 1, 'wood');
  // The chimney, then the roof over the walls (wood planks), so the chimney rises through it.
  const chimneyX = 140;
  l.rect(chimneyX, eaves - 34, chimneyX + 7, eaves, 'brick');
  l.set(chimneyX + 3, eaves - 35, 'chimney');
  for (let k = 0; k <= 30; k++) {
    const y = eaves - 1 - k;
    const half = 36 - k * 1.15;
    for (let x = Math.round(128 - half); x <= Math.round(128 + half); x++) {
      if (l.get(x, y) !== 'brick') l.set(x, y, 'wood');
    }
  }
  // Grass, and a few flowers in the garden.
  grass(l, top, 0, x0 - 2, random);
  grass(l, top, x1 + 2, S - 1, random);
  for (const fx of [30, 46, 63, 78, 178, 196, 214, 228]) {
    const t = Math.round(top(fx));
    l.set(fx, t - 1, 'stem');
    l.set(fx, t - 2, 'stem');
    l.set(fx, t - 3, 'flower');
  }
  l.set(56, Math.round(top(56)) - 6, 'hen');
  l.set(200, Math.round(top(200)) - 6, 'hen');
  return l;
}

function beach() {
  const l = new Layout();
  const random = rng(33);
  const sea = 176;
  // Dunes on the left, a beach sloping into the sea, and a sandy sea floor.
  const top = (x) => {
    if (x < 100) return 158 + x * 0.08 + 6 * Math.sin(x / 13) * (1 - x / 100);
    if (x < 176) return 166 + ((x - 100) / 76) * 54;
    return 220 + 2 * Math.sin(x / 7);
  };
  l.ground(top, () => 'sand');
  for (let x = 0; x < S; x++) {
    for (let y = sea; y < Math.round(top(x)); y++) l.set(x, y, 'saltWater');
  }
  // A palm tree leaning towards the sea, its fronds hanging down.
  const baseX = 56;
  const baseY = Math.round(top(baseX)) + 2;
  let tx = baseX;
  let ty = baseY;
  for (let k = 0; k < 64; k++) {
    tx = baseX + (k / 64) ** 2 * 24;
    ty = baseY - k;
    l.rect(Math.round(tx) - 1, Math.round(ty), Math.round(tx) + 1, Math.round(ty), 'trunk');
  }
  // Fronds: each an arc out from the crown, thick at the middle and drooping at the tip.
  for (const [dir, lift, droop] of [
    [-1.1, 0.4, 0.03],
    [1.1, 0.4, 0.03],
    [-0.8, 0.8, 0.045],
    [0.8, 0.8, 0.045],
    [-0.4, 1.1, 0.06],
    [0.4, 1.1, 0.06],
  ]) {
    for (let s = 0; s < 26; s++) {
      const fx = tx + dir * s;
      const fy = ty - 1 - lift * s + droop * s * s;
      const thick = s < 4 ? 1 : s < 18 ? 3 : 2;
      for (let k = 0; k < thick; k++) l.set(fx, fy + k, 'leaves');
    }
  }
  l.ellipse(tx, ty, 3, 2.5, 'leaves');
  // Shells: little stones on the sand.
  for (const sx of [28, 96, 128, 150]) {
    const t = Math.round(top(sx));
    l.set(sx, t - 1, 'stone');
    l.set(sx + 1, t - 1, 'stone');
    if (random() < 0.6) l.set(sx, t - 2, 'stone');
  }
  l.set(86, Math.round(top(86)) - 6, 'turtle');
  l.set(140, Math.round(top(140)) - 6, 'turtle');
  return l;
}

function volcano() {
  const l = new Layout();
  const random = rng(44);
  const top = (x) => 204 + 2 * Math.sin(x / 11) + random() * 1.2;
  l.ground(top, () => 'gravel');
  // The mountain: a cone of anchored rock with a crater at the top.
  const peak = 100;
  for (let y = peak; y < 214; y++) {
    const half = 7 + (y - peak) * 0.62 + Math.sin(y / 5) * 1.5;
    for (let x = Math.round(C - half); x <= Math.round(C + half); x++) l.set(x, y, 'rock');
  }
  for (let y = peak; y < peak + 4; y++)
    l.rect(C - 6 + (y - peak), y, C + 5 - (y - peak), y, 'empty');
  // The magma chamber, and the vent up to the crater, filled with lava part of the way.
  l.ellipse(C, 180, 18, 11, 'chamber');
  const lavaTop = 146;
  for (let y = peak + 4; y < 172; y++)
    l.rect(C - 2, y, C + 2, y, y >= lavaTop ? 'chamber' : 'empty');
  l.set(C, peak + 3, 'vent');
  tree(l, 36, Math.round(top(36)), 34, 11, random);
  tree(l, 220, Math.round(top(220)), 30, 10, random);
  return l;
}

function winter() {
  const l = new Layout();
  const top = (x) => 184 + 5 * Math.sin(x / 30) + Math.sin(x / 7);
  l.ground(top, () => 'snow');
  // A frozen pond: a bowl of ice.
  const px = 176;
  for (let x = px - 26; x <= px + 26; x++) {
    const d = Math.round(9 * Math.sqrt(Math.max(0, 1 - ((x - px) / 26) ** 2)));
    const t = Math.round(top(px));
    for (let y = Math.round(top(x)) - 2; y < t; y++) l.set(x, y, 'empty');
    for (let y = t; y < t + d + 1; y++) l.set(x, y, 'ice');
  }
  pine(l, 32, Math.round(top(32)), 50);
  pine(l, 64, Math.round(top(64)), 64);
  pine(l, 226, Math.round(top(226)), 44);
  // A snowman of packed snow, with coal eyes and buttons and stick arms.
  const sx = 112;
  const g = Math.round(top(sx));
  l.ellipse(sx, g - 9, 11, 10, 'packedSnow');
  l.ellipse(sx, g - 25, 8, 7.5, 'packedSnow');
  l.ellipse(sx, g - 37, 6, 6, 'packedSnow');
  l.set(sx - 2, g - 38, 'coal');
  l.set(sx + 2, g - 38, 'coal');
  for (const by of [g - 28, g - 24, g - 20]) l.set(sx, by, 'coal');
  for (let k = 0; k < 9; k++) {
    l.set(sx - 8 - k, g - 27 - k * 0.6, 'wood');
    l.set(sx + 8 + k, g - 27 - k * 0.6, 'wood');
  }
  l.set(150, Math.round(top(150)) - 8, 'penguin');
  l.set(196, Math.round(top(196)) - 14, 'penguin');
  return l;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const SCENES = { forest, house, beach, volcano, winter };
const out = new URL('../public/scenes/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, draw] of Object.entries(SCENES)) {
  writeFileSync(new URL(`${name}.png`, out), png(S, S, draw().toRGBA()));
}
console.log(`Wrote ${Object.keys(SCENES).length} scene layouts to public/scenes/`);
