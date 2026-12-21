import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/sim/materials';
import { DISCOVERIES, STARTING_KEYS, discoveryOfMaterial } from '../src/progress/recipes';

describe('discoveries', () => {
  it('has 55 items with unique keys and names', () => {
    expect(DISCOVERIES.length).toBe(55);
    expect(new Set(DISCOVERIES.map((d) => d.key)).size).toBe(55);
    expect(new Set(DISCOVERIES.map((d) => d.name)).size).toBe(55);
  });

  it('starts with the starting 6, at tier 0', () => {
    expect(DISCOVERIES.slice(0, 6).map((d) => d.key)).toEqual([...STARTING_KEYS]);
    for (const d of DISCOVERIES) expect(d.tier === 0).toBe(STARTING_KEYS.includes(d.key as never));
  });

  it('gives every locked item a hint, a clue, a recipe and a description', () => {
    for (const d of DISCOVERIES) {
      expect(d.recipe, d.key).not.toBe('');
      expect(d.description, d.key).not.toBe('');
      expect(d.colors.length, d.key).toBeGreaterThan(0);
      if (d.tier > 0) {
        expect(d.hint, d.key).not.toBe('');
        expect(d.clue, d.key).not.toBe('');
      }
    }
  });

  it('makes every discovery reachable from the starting 6', () => {
    const known = new Set<string>(STARTING_KEYS);
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of DISCOVERIES) {
        if (known.has(d.key) || !d.from.every((k) => known.has(k))) continue;
        known.add(d.key);
        grew = true;
      }
    }
    const missing = DISCOVERIES.filter((d) => !known.has(d.key)).map((d) => d.key);
    expect(missing).toEqual([]);
  });

  it('only lists real ingredients, from lower tiers', () => {
    const byKey = new Map(DISCOVERIES.map((d) => [d.key, d]));
    for (const d of DISCOVERIES) {
      for (const k of d.from) {
        const ingredient = byKey.get(k);
        expect(ingredient, `${d.key} ← ${k}`).toBeDefined();
        expect(ingredient!.tier, `${d.key} ← ${k}`).toBeLessThanOrEqual(d.tier);
      }
    }
  });

  it('has a discovery for every material in the sim (except empty, wall and sparks)', () => {
    for (const m of MATERIALS.slice(2).filter((x) => !x.hidden)) {
      expect(discoveryOfMaterial(m.id)?.material, m.name).toBe(m.id);
    }
  });
});
