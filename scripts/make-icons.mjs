// Draws the 32 x 32 pixel-art Sandglobe icon and writes every icon file into public/:
// favicon.svg, favicon.ico (16/32/48), apple-touch-icon.png, icon-192.png, icon-512.png.
// Run with `npm run icons`. No dependencies beyond Node itself.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const N = 32;
const BG = '#0f1424';

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The icon: returns a hex colour or null (transparent) for each art pixel. */
function pixel(x, y) {
  const cx = 16;
  const cy = 14;
  const dx = x + 0.5 - cx;
  const dy = y + 0.5 - cy;
  const d = Math.hypot(dx, dy);
  const a = (Math.atan2(dy, dx) * 180) / Math.PI;

  // Wooden base, cupping the bottom of the ball.
  const ax = Math.abs(x + 0.5 - 16);
  if (y >= 23 && y < 27 && d >= 11) {
    const half = 8 + (y - 23) * 0.75;
    if (ax < half) return ax >= half - 1 || d < 12 ? '#3a2414' : y === 26 ? '#6b4220' : '#8a5a2b';
  }
  if (y >= 27 && y < 31) {
    if (ax < 13) {
      if (ax >= 12 || y === 30) return '#3a2414';
      if (y === 27) return '#b07a3f';
      return '#6b4220';
    }
    return null;
  }

  if (d < 11) {
    // Highlight arc on the glass.
    if (d >= 7.5 && d < 8.7 && a > -158 && a < -116) return '#f4fbff';
    // Lava speck glowing in the sand.
    if ((x === 9 || x === 10) && (y === 21 || y === 22))
      return x === 10 && y === 21 ? '#ffd23f' : '#ff6a1f';
    // Pool of water on the right.
    if (x >= 17 && y >= 20) return y === 20 ? '#7fb8ff' : (x + y) % 3 === 0 ? '#5a9bef' : '#3d7bd9';
    // Sand dune.
    const duneTop = 17 + Math.abs(x - 10) * 0.5;
    if (y >= duneTop) return hash(x, y) % 3 === 0 ? '#d4a85a' : '#e8c27a';
    // Falling snow.
    const snow = ['8,7', '13,4', '19,6', '23,10', '11,11', '16,9', '21,14', '6,13', '14,14'];
    if (snow.includes(`${x},${y}`)) return '#ffffff';
    return d > 9.5 ? '#141d33' : '#18223a';
  }
  if (d < 12) {
    const lit = (-dx - dy) / (d * Math.SQRT2);
    return lit > 0.45 ? '#d7eefb' : lit < -0.45 ? '#5f8fb8' : '#9fd0ee';
  }
  if (d < 13) return '#1d2f4a';
  return null;
}

const art = [];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) art.push(pixel(x, y));

function rgba(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255, 255];
}

/** Renders the art into an RGBA buffer of side `size`, nearest-neighbour, with optional padding and background. */
function raster(size, { pad = 0, bg = null } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const inner = size - pad * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ix = x - pad;
      const iy = y - pad;
      let c = bg;
      if (ix >= 0 && iy >= 0 && ix < inner && iy < inner) {
        const p = art[Math.floor((iy * N) / inner) * N + Math.floor((ix * N) / inner)];
        if (p) c = p;
      }
      if (c) rgba(c).forEach((v, k) => (buf[(y * size + x) * 4 + k] = v));
    }
  }
  return buf;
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
function png(size, rgbaBuf) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgbaBuf.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}
function svg() {
  const rects = [];
  for (let y = 0; y < N; y++) {
    let x = 0;
    while (x < N) {
      const c = art[y * N + x];
      let run = 1;
      while (x + run < N && art[y * N + x + run] === c) run++;
      if (c) rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${c}"/>`);
      x += run;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`;
}

const out = new URL('../public/', import.meta.url);
writeFileSync(new URL('favicon.svg', out), svg());
writeFileSync(
  new URL('favicon.ico', out),
  ico([16, 32, 48].map((size) => ({ size, data: png(size, raster(size)) }))),
);
writeFileSync(new URL('apple-touch-icon.png', out), png(180, raster(180, { pad: 10, bg: BG })));
writeFileSync(new URL('icon-192.png', out), png(192, raster(192, { pad: 16, bg: BG })));
writeFileSync(new URL('icon-512.png', out), png(512, raster(512, { pad: 32, bg: BG })));
console.log('Icons written to public/');
