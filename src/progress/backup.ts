import { DISCOVERIES } from './recipes';

/**
 * Backup codes such as SG1-7KQ2-M9XA-4TRB-HC3P: the discoveries (one bit each) and
 * the settings, in base32 text short enough to write down.
 *
 * After the SG1 prefix (the scheme's version), the first 4 characters are a 20-bit
 * checksum of the rest, so a mistyped character is caught instead of silently loading
 * the wrong thing. The rest is 4 settings bits, then one bit per item in DISCOVERIES
 * order, padded to whole groups of 4 characters. Newer versions only append items, so
 * a longer code from a newer game still loads (unknown items are ignored), and an
 * older, shorter code simply has fewer bits.
 */

/** Crockford's base32: no I, L, O or U, so it is hard to misread. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'SG1';
const CHECK_CHARS = 4;
const SETTINGS_BITS = 4;

export interface BackupSettings {
  sound: boolean;
  /** Index into the grid sizes (0 = automatic). */
  gridSize: number;
}

export interface Backup {
  /** Discovered keys. */
  keys: string[];
  settings: BackupSettings;
}

export function encodeBackup(keys: Iterable<string>, settings: BackupSettings): string {
  const found = new Set(keys);
  const bits: number[] = [
    settings.sound ? 1 : 0,
    (settings.gridSize >> 1) & 1,
    settings.gridSize & 1,
    0, // spare
  ];
  for (const d of DISCOVERIES) bits.push(found.has(d.key) ? 1 : 0);
  while (bits.length % 20 !== 0) bits.push(0);
  let body = '';
  for (let i = 0; i < bits.length; i += 5) {
    let v = 0;
    for (let k = 0; k < 5; k++) v = (v << 1) | bits[i + k];
    body += ALPHABET[v];
  }
  const all = checksum(body) + body;
  const groups = all.match(/.{4}/g) ?? [];
  return [PREFIX, ...groups].join('-');
}

export type DecodeResult = { ok: true; backup: Backup } | { ok: false; error: string };

/**
 * Reads a backup code, or a restore link containing one (…#restore=CODE). Accepts
 * lower case, spaces and missing dashes, and reads O as 0 and I or L as 1.
 */
export function decodeBackup(input: string): DecodeResult {
  let text = input.trim();
  const hash = text.match(/restore=([^&\s]+)/i);
  if (hash) text = decodeURIComponent(hash[1]);
  text = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!text.startsWith(PREFIX)) return { ok: false, error: 'A backup code starts with SG1.' };
  text = text.slice(PREFIX.length);
  if (text.length < CHECK_CHARS + 1) return { ok: false, error: 'This code is too short.' };
  for (const ch of text) {
    if (!ALPHABET.includes(ch)) return { ok: false, error: `“${ch}” can’t be in a backup code.` };
  }
  const check = text.slice(0, CHECK_CHARS);
  const body = text.slice(CHECK_CHARS);
  if (checksum(body) !== check) {
    return { ok: false, error: 'This code has a typo: check each character.' };
  }
  const bits: number[] = [];
  for (const ch of body) {
    const v = ALPHABET.indexOf(ch);
    for (let k = 4; k >= 0; k--) bits.push((v >> k) & 1);
  }
  const keys: string[] = [];
  DISCOVERIES.forEach((d, i) => {
    if (bits[SETTINGS_BITS + i] === 1) keys.push(d.key);
  });
  return {
    ok: true,
    backup: {
      keys,
      settings: { sound: bits[0] === 1, gridSize: (bits[1] << 1) | bits[2] },
    },
  };
}

/** A 20-bit checksum of the text, as 4 base32 characters (FNV-1a with a final mix). */
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  let out = '';
  for (let k = 3; k >= 0; k--) out += ALPHABET[(h >>> (k * 5)) & 31];
  return out;
}
