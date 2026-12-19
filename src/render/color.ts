/**
 * Master palette helpers. Colours are packed for a Uint32Array view of ImageData,
 * which is little-endian on every platform we target: 0xAABBGGRR.
 */
export function packHex(hex: string, alpha = 255): number {
  const v = parseInt(hex.slice(1), 16);
  const r = (v >> 16) & 0xff;
  const g = (v >> 8) & 0xff;
  const b = v & 0xff;
  return ((alpha << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/** Mixes two packed colours: f = 0 gives a, 1 gives b. */
export function mix(a: number, b: number, f: number): number {
  const ch = (shift: number): number => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * f) << shift;
  };
  return (0xff000000 | ch(16) | ch(8) | ch(0)) >>> 0;
}

/** Shared UI and art colours. Material colours live in sim/materials.ts. */
export const COLORS = {
  background: '#0f1424',
  shadow: '#0a0e1a',
  emptyCenter: '#18223a',
  emptyEdge: '#141d33',
  glassInner: '#9fd0ee',
  glassInnerLit: '#d7eefb',
  glassInnerDim: '#6f9cc4',
  glass: '#5f8fb8',
  glassLit: '#7fb2d6',
  glassDim: '#3f6a93',
  glassOutline: '#1d2f4a',
  highlight: '#f4fbff',
  reflection: '#3b5a80',
  woodLight: '#b07a3f',
  wood: '#8a5a2b',
  woodDark: '#6b4220',
  woodOutline: '#3a2414',
} as const;
