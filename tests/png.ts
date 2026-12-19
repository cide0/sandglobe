import type { LayoutImage } from '../src/scenes/scene';
import forest from '../public/scenes/forest.png?inline';
import house from '../public/scenes/house.png?inline';
import beach from '../public/scenes/beach.png?inline';
import volcano from '../public/scenes/volcano.png?inline';
import winter from '../public/scenes/winter.png?inline';

const DATA_URLS: Record<string, string> = { forest, house, beach, volcano, winter };

/** A scene's layout image from public/scenes/ (inlined by Vite as a data URL). */
export function sceneLayout(key: string): Promise<LayoutImage> {
  const b64 = DATA_URLS[key].split(',')[1];
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return readPng(bytes);
}

/**
 * Reads an 8-bit RGB or RGBA PNG (not interlaced) into RGBA pixels: enough for the
 * scene layouts in tests, where there is no browser to decode them.
 */
export async function readPng(buf: Uint8Array): Promise<LayoutImage> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ascii = (a: number, b: number): string => String.fromCharCode(...buf.subarray(a, b));
  let p = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat: Uint8Array[] = [];
  while (p < buf.length) {
    const len = view.getUint32(p);
    const kind = ascii(p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') {
      width = view.getUint32(p + 8);
      height = view.getUint32(p + 12);
      colorType = body[9];
      if (body[8] !== 8 || (colorType !== 2 && colorType !== 6) || body[12] !== 0) {
        throw new Error('Only 8-bit RGB or RGBA PNGs without interlacing');
      }
    } else if (kind === 'IDAT') idat.push(body);
    p += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stream = new Blob(idat as BlobPart[])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = width * bpp;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? rows[y * stride + x - bpp] : 0;
      const b = y > 0 ? rows[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? rows[(y - 1) * stride + x - bpp] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      rows[y * stride + x] = v & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rows[i * bpp];
    data[i * 4 + 1] = rows[i * bpp + 1];
    data[i * 4 + 2] = rows[i * bpp + 2];
    data[i * 4 + 3] = bpp === 4 ? rows[i * bpp + 3] : 255;
  }
  return { width, height, data };
}
