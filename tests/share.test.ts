import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/scenes/build';
import { FOREST } from '../src/scenes/index';
import { decodeShare, encodeShare, findShare, LONG_LINK, shareUrl } from '../src/share/link';
import { ADULT, CHICK } from '../src/creatures/species';
import { creatureCount, spawnCreature } from '../src/creatures/store';
import { SAND, STONE, WATER } from '../src/sim/materials';
import { decodeGlobe, encodeGlobe } from '../src/sim/snapshot';
import { createWorld, type World } from '../src/sim/step';
import { Rng } from '../src/util/rng';
import { fillRect, run } from './helpers';
import { sceneLayout } from './png';

function sameContents(a: World, b: World): void {
  expect(Array.from(b.grid.type)).toEqual(Array.from(a.grid.type));
  expect(Array.from(b.grid.aux)).toEqual(Array.from(a.grid.aux));
  expect(creatureCount(b.grid.creatures)).toBe(creatureCount(a.grid.creatures));
}

async function roundTrip(w: World): Promise<World> {
  const link = shareUrl(
    await encodeShare(encodeGlobe(w.grid)),
    'https://x.github.io/sandglobe/?debug',
  );
  const r = await decodeShare(link);
  expect(r.ok).toBe(true);
  const back = createWorld(w.grid.size, 9);
  if (r.ok) expect(decodeGlobe(back.grid, r.snapshot, new Rng(1))).toBe(true);
  return back;
}

describe('share links', { timeout: 30_000 }, () => {
  it('carry a globe through a link unchanged', async () => {
    const w = createWorld(128, 2);
    fillRect(w, 20, 80, 110, 110, SAND);
    fillRect(w, 30, 60, 100, 79, WATER);
    fillRect(w, 60, 40, 70, 50, STONE);
    spawnCreature(w.grid.creatures, CHICK, ADULT, 64, 59, true);
    run(w, 60);
    sameContents(w, await roundTrip(w));
  });

  it('carry a whole scene, and a typical globe is a short link', async () => {
    const w = createWorld(256, 3);
    buildScene(w, FOREST, await sceneLayout(FOREST.key));
    run(w, 30);
    const data = await encodeShare(encodeGlobe(w.grid));
    expect(data.length).toBeLessThan(LONG_LINK);
    sameContents(w, await roundTrip(w));
  });

  it('are URL-safe and drop the page’s query', async () => {
    const w = createWorld(64, 1);
    fillRect(w, 10, 40, 50, 60, SAND);
    const link = shareUrl(
      await encodeShare(encodeGlobe(w.grid)),
      'https://x.github.io/sandglobe/?debug#restore=1',
    );
    expect(link).toMatch(/^https:\/\/x\.github\.io\/sandglobe\/#g=[A-Za-z0-9_-]+$/);
  });

  it('are found in a link, a hash or a file’s text', () => {
    expect(findShare('https://a.b/#g=AbC_-1')).toBe('AbC_-1');
    expect(findShare('#g=xyz')).toBe('xyz');
    expect(findShare('https://a.b/#g=xyz\n')).toBe('xyz');
    expect(findShare('https://a.b/#restore=SG1-AAAA')).toBeNull();
  });

  it('reject damaged, cut-short and unknown links', async () => {
    const w = createWorld(64, 1);
    fillRect(w, 10, 40, 50, 60, SAND);
    const data = await encodeShare(encodeGlobe(w.grid));
    expect((await decodeShare('#g=')).ok).toBe(false);
    expect((await decodeShare('not a link!')).ok).toBe(false);
    expect((await decodeShare(`#g=${data.slice(0, data.length >> 1)}`)).ok).toBe(false);
    expect((await decodeShare(`#g=CQ${data.slice(2)}`)).ok).toBe(false); // version byte 9
  });
});
