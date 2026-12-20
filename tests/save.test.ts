import { describe, expect, it } from 'vitest';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { packGlobe, packGlobeNow, unpackGlobe } from '../src/progress/globeStore';
import { Progress, type KeyValueStore } from '../src/progress/progress';
import { parseSave, SAVE_KEY, SAVE_VERSION } from '../src/progress/save';
import { STARTING_KEYS } from '../src/progress/recipes';
import { LAVA, SAND, WATER } from '../src/sim/materials';
import { Rng } from '../src/util/rng';
import { fillRect, run, world } from './helpers';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('save', () => {
  it('starts with the starting 6', () => {
    const p = new Progress(memory());
    expect(p.count).toBe(6);
    for (const k of STARTING_KEYS) expect(p.has(k)).toBe(true);
  });

  it('keeps discoveries across a reload (a new Progress on the same storage)', () => {
    const store = memory();
    const p = new Progress(store);
    expect(p.discover('stone', '2026-12-19')).toBe(true);
    expect(p.discover('stone')).toBe(false);
    const again = new Progress(store);
    expect(again.has('stone')).toBe(true);
    expect(again.dateOf('stone')).toBe('2026-12-19');
    expect(again.isFresh('stone')).toBe(true);
    again.markUsed('stone');
    expect(new Progress(store).isFresh('stone')).toBe(false);
  });

  it('ignores unknown ids and broken fields, so a newer or damaged save still loads', () => {
    const s = parseSave(
      JSON.stringify({
        version: SAVE_VERSION + 5,
        discovered: { stone: '2026-01-02', 'unicorn-egg': '2030-01-01', mud: 7 },
        fresh: ['unicorn-egg', 'stone', 3],
        settings: { sound: 'yes', gridSize: 99 },
        mode: 'sandbox',
        globes: { discovery: 5, sandbox: 'r1:AAAA' },
      }),
      '2026-12-19',
    );
    expect(s.discovered.stone).toBe('2026-01-02');
    expect(s.discovered.mud).toBe('2026-12-19');
    expect('unicorn-egg' in s.discovered).toBe(false);
    expect(s.fresh).toEqual(['stone']);
    expect(s.settings).toEqual({ sound: true, gridSize: 0 });
    expect(s.mode).toBe('sandbox');
    expect(s.globes).toEqual({ sandbox: 'r1:AAAA' });
  });

  it('loads an old version-1 save', () => {
    const v1 =
      '{"version":1,"discovered":{"sand":"2026-12-01","steam":"2026-12-02"},"fresh":[],"settings":{"sound":false,"gridSize":0},"mode":"discovery","globes":{}}';
    const s = parseSave(v1, '2026-12-19');
    expect(s.discovered.sand).toBe('2026-12-01');
    expect(s.discovered.steam).toBe('2026-12-02');
    expect(s.discovered.lava).toBe('2026-12-19'); // the starting set is always there
    expect(s.settings.sound).toBe(false);
  });

  it('survives garbage', () => {
    expect(parseSave('{not json').discovered.sand).toBeDefined();
    expect(parseSave('[1,2]').discovered.sand).toBeDefined();
    expect(parseSave(null).discovered.sand).toBeDefined();
  });

  it('with ?unlockAll has everything and writes nothing', () => {
    const store = memory();
    const p = new Progress(store, true);
    expect(p.count).toBe(p.total);
    p.discover('stone');
    p.setMode('sandbox');
    expect(store.data.has(SAVE_KEY)).toBe(false);
  });

  it('reset goes back to the starting set', () => {
    const store = memory();
    const p = new Progress(store);
    p.discover('stone');
    p.reset();
    expect(new Progress(store).count).toBe(6);
  });

  it('reset empties the Discovery globe and keeps the Sandbox one', () => {
    const store = memory();
    const p = new Progress(store);
    p.setGlobe('discovery', 'r1:AAAA');
    p.setGlobe('sandbox', 'r1:BBBB');
    p.reset();
    const q = new Progress(store);
    expect(q.globe('discovery')).toBeUndefined();
    expect(q.globe('sandbox')).toBe('r1:BBBB');
  });

  it('a reset in another tab empties this tab’s Discovery globe too', () => {
    const store = memory();
    const a = new Progress(store);
    const b = new Progress(store);
    b.setGlobe('discovery', 'r1:AAAA', false);
    const before = b.resetAt;
    a.reset();
    b.sync();
    expect(b.resetAt).not.toBe(before);
    expect(b.globe('discovery')).toBeUndefined();
    b.setMode('sandbox'); // b writes: the old globe must not come back
    expect(new Progress(store).globe('discovery')).toBeUndefined();
  });

  it('keeps discoveries even when the globes do not fit', () => {
    const data = new Map<string, string>();
    const store: KeyValueStore = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        if (v.length > 2000) throw new Error('QuotaExceededError');
        data.set(k, v);
      },
    };
    const p = new Progress(store);
    p.setGlobe('discovery', 'r1:' + 'A'.repeat(5000), false);
    p.discover('mud');
    expect(new Progress(store).has('mud')).toBe(true);
  });
});

describe('globe snapshots', () => {
  function filled() {
    const w = world(64, 9);
    fillRect(w, 10, 40, 54, 56, SAND);
    fillRect(w, 10, 30, 54, 39, WATER);
    fillRect(w, 20, 20, 30, 24, LAVA);
    run(w, 5);
    return w;
  }

  it('round-trip every cell’s material', () => {
    const w = filled();
    const bytes = encodeGlobe(w.grid);
    const back = world(64, 1);
    expect(decodeGlobe(back.grid, bytes, new Rng(1))).toBe(true);
    expect(Array.from(back.grid.type)).toEqual(Array.from(w.grid.type));
  });

  it('pack and unpack, compressed or raw', async () => {
    const bytes = encodeGlobe(filled().grid);
    for (const packed of [await packGlobe(bytes), packGlobeNow(bytes)]) {
      expect(Array.from((await unpackGlobe(packed))!)).toEqual(Array.from(bytes));
    }
    expect((await packGlobe(bytes)).startsWith('d1:')).toBe(true);
    expect(await unpackGlobe('d1:!!!')).toBeNull();
    expect(await unpackGlobe('zz')).toBeNull();
  });

  it('reject a snapshot for another grid size or a damaged one', () => {
    const bytes = encodeGlobe(filled().grid);
    expect(decodeGlobe(world(32, 1).grid, bytes, new Rng(1))).toBe(false);
    const g = world(64, 1).grid;
    expect(decodeGlobe(g, bytes.subarray(0, bytes.length - 1), new Rng(1))).toBe(false);
    expect(g.type.every((t, i) => t === (g.mask[i] ? 0 : 1))).toBe(true);
  });
});

describe('two tabs open at once', () => {
  it('keeps the discoveries of both, whichever writes last', () => {
    const store = memory();
    const a = new Progress(store);
    const b = new Progress(store);
    a.discover('stone');
    b.discover('mud'); // b never saw stone, but must not drop it
    expect(new Progress(store).has('stone')).toBe(true);
    expect(new Progress(store).has('mud')).toBe(true);
    // a hears about mud when it next syncs (the storage event).
    expect(a.sync()).toEqual(['mud']);
    expect(a.has('mud')).toBe(true);
  });

  it('lets a reset in one tab win over older discoveries in another', () => {
    const store = memory();
    const a = new Progress(store);
    a.discover('stone');
    const b = new Progress(store);
    a.reset();
    b.setMode('sandbox'); // b writes: it must take the reset, not bring stone back
    expect(new Progress(store).has('stone')).toBe(false);
    expect(b.has('stone')).toBe(false);
    // Discoveries after the reset still merge.
    b.discover('mud');
    a.discover('steam');
    const c = new Progress(store);
    expect(c.has('mud') && c.has('steam')).toBe(true);
  });
});
