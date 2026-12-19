import type { LayoutImage, SceneDef } from './scene';

const layouts = new Map<string, Promise<LayoutImage>>();

/**
 * A scene's layout image from public/scenes/, decoded to RGBA pixels once and kept.
 * Decoded without colour conversion, so each pixel keeps its exact legend colour.
 */
export function loadLayout(scene: SceneDef): Promise<LayoutImage> {
  let p = layouts.get(scene.key);
  if (!p) {
    p = decode(`${import.meta.env.BASE_URL}scenes/${scene.key}.png`);
    p.catch(() => layouts.delete(scene.key)); // try again next time
    layouts.set(scene.key, p);
  }
  return p;
}

async function decode(url: string): Promise<LayoutImage> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Scene layout ${url}: ${res.status}`);
  const bitmap = await createImageBitmap(await res.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width, height, data };
}
