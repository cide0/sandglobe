import { describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup } from '../src/progress/backup';
import { DISCOVERIES, STARTING_KEYS } from '../src/progress/recipes';
import { Progress } from '../src/progress/progress';

const settings = { sound: false, gridSize: 2 };

describe('backup codes', () => {
  it('look like SG1-XXXX-XXXX-XXXX-XXXX', () => {
    expect(encodeBackup(STARTING_KEYS, settings)).toMatch(/^SG1(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
  });

  it('round-trip the discoveries and settings', () => {
    const keys = [...STARTING_KEYS, 'stone', 'mud', 'crystal'];
    const r = decodeBackup(encodeBackup(keys, settings));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(new Set(r.backup.keys)).toEqual(new Set(keys));
    expect(r.backup.settings).toEqual(settings);
  });

  it('round-trip everything', () => {
    const keys = DISCOVERIES.map((d) => d.key);
    const r = decodeBackup(encodeBackup(keys, { sound: true, gridSize: 3 }));
    expect(r.ok && r.backup.keys).toEqual(keys);
  });

  it('accept lower case, spaces, missing dashes, O for 0 and links', () => {
    const code = encodeBackup([...STARTING_KEYS, 'steam'], settings);
    const sloppy = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
    expect(decodeBackup(sloppy).ok).toBe(true);
    expect(decodeBackup(`https://example.com/sandglobe/#restore=${code}`).ok).toBe(true);
  });

  it('reject every single mistyped character', () => {
    const code = encodeBackup([...STARTING_KEYS, 'stone'], settings);
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let p = 4; p < code.length; p++) {
      if (code[p] === '-') continue;
      for (const ch of alphabet) {
        if (ch === code[p]) continue;
        const typo = code.slice(0, p) + ch + code.slice(p + 1);
        expect(decodeBackup(typo).ok, typo).toBe(false);
      }
    }
  });

  it('reject things that are not codes', () => {
    expect(decodeBackup('').ok).toBe(false);
    expect(decodeBackup('hello').ok).toBe(false);
    expect(decodeBackup('SG1-12').ok).toBe(false);
    expect(decodeBackup('SG1-UUUU-UUUU-UUUU-UUUU').ok).toBe(false);
  });

  it('restore into a fresh browser and never remove a discovery', () => {
    const code = encodeBackup([...STARTING_KEYS, 'stone', 'mud'], settings);
    const fresh = new Progress(null);
    const r = decodeBackup(code);
    if (!r.ok) throw new Error(r.error);
    expect(fresh.merge(r.backup.keys).sort()).toEqual(['mud', 'stone']);

    const other = new Progress(null);
    other.discover('steam');
    other.merge(r.backup.keys);
    expect(other.has('steam')).toBe(true);
    expect(other.has('stone')).toBe(true);
  });
});
