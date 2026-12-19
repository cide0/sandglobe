/**
 * Packs a globe snapshot (sim/snapshot.ts) into text for the save, and back.
 * 'd1:' + base64 of the deflated bytes, made with the browser's CompressionStream
 * (asynchronous); or 'r1:' + base64 of the raw bytes, which can be made at once, for
 * when the page is being closed and there is no time to wait.
 */

export function packGlobeNow(bytes: Uint8Array): string {
  return `r1:${toBase64(bytes)}`;
}

export async function packGlobe(bytes: Uint8Array): Promise<string> {
  if (typeof CompressionStream === 'undefined') return packGlobeNow(bytes);
  const deflated = await pipe(bytes, new CompressionStream('deflate-raw'));
  return `d1:${toBase64(deflated)}`;
}

/** The snapshot bytes, or null if the text is not a packed globe. */
export async function unpackGlobe(text: string): Promise<Uint8Array | null> {
  try {
    if (text.startsWith('r1:')) return fromBase64(text.slice(3));
    if (text.startsWith('d1:') && typeof DecompressionStream !== 'undefined') {
      return await pipe(fromBase64(text.slice(3)), new DecompressionStream('deflate-raw'));
    }
  } catch {
    // Damaged: fall through.
  }
  return null;
}

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
