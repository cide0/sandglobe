/**
 * Share links: a whole globe packed into the URL hash (…#g=…), which browsers never
 * send to the server, so sharing needs no backend.
 *
 * The data is one version byte, then the globe snapshot (sim/snapshot.ts) compressed
 * with the browser's built-in CompressionStream('deflate-raw'), as URL-safe base64
 * without padding. Version 1 is deflated; version 0 is the raw snapshot, for a
 * browser without CompressionStream. The snapshot carries its own format byte, so
 * links made before new materials were added keep loading.
 *
 * A `.sandglobe` file holds the same link as text, for when a link is too long to
 * paste somewhere: it opens the same way.
 */

const RAW = 0;
const DEFLATED = 1;

/** Links longer than this may be cut off by chat apps: Share then suggests a file. */
export const LONG_LINK = 16_000;

/** The file extension for a saved globe. */
export const FILE_EXTENSION = '.sandglobe';

/** Packs a globe snapshot into the text after #g=. */
export async function encodeShare(snapshot: Uint8Array): Promise<string> {
  if (typeof CompressionStream === 'undefined') return toBase64Url(withVersion(RAW, snapshot));
  const deflated = await pipe(snapshot, new CompressionStream('deflate-raw'));
  return toBase64Url(withVersion(DEFLATED, deflated));
}

/** The text after #g= in a link (or a whole link, or a hash), if there is one. */
export function findShare(text: string): string | null {
  const m = text.match(/(?:^|[#&\s])g=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

export type ShareResult = { ok: true; snapshot: Uint8Array } | { ok: false; error: string };

/**
 * Unpacks a globe from a share link, its hash, the text after #g= or the text of a
 * .sandglobe file. Only checks the wrapping: decodeGlobe checks the snapshot itself.
 */
export async function decodeShare(input: string): Promise<ShareResult> {
  const data = findShare(input.trim()) ?? input.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(data)) return { ok: false, error: 'This isn’t a globe link.' };
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(data);
  } catch {
    return { ok: false, error: 'This globe link is damaged.' };
  }
  if (bytes.length < 2) return { ok: false, error: 'This globe link is cut short.' };
  const body = bytes.subarray(1);
  if (bytes[0] === RAW) return { ok: true, snapshot: body };
  if (bytes[0] !== DEFLATED) {
    return { ok: false, error: 'This globe is from a newer Sandglobe: reload to update.' };
  }
  if (typeof DecompressionStream === 'undefined') {
    return { ok: false, error: 'This browser can’t unpack shared globes.' };
  }
  try {
    return { ok: true, snapshot: await pipe(body, new DecompressionStream('deflate-raw')) };
  } catch {
    return { ok: false, error: 'This globe link is damaged or cut short.' };
  }
}

/** The full link for a packed globe, on the page the game is served from. */
export function shareUrl(data: string, base: string): string {
  const url = new URL(base);
  url.search = '';
  url.hash = `g=${data}`;
  return url.toString();
}

/** A file name such as sandglobe-2026-12-19.sandglobe. */
export function shareFileName(date: string): string {
  return `sandglobe-${date}${FILE_EXTENSION}`;
}

function withVersion(version: number, bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length + 1);
  out[0] = version;
  out.set(bytes, 1);
  return out;
}

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
