import { describe, expect, it } from 'vitest';
import { EMPTY, MATERIALS, WALL } from '../src/sim/materials';

describe('material table', () => {
  it('indexes every material by its own id', () => {
    MATERIALS.forEach((m, i) => expect(m.id).toBe(i));
  });

  it('starts with empty (0) and wall (1)', () => {
    expect(EMPTY).toBe(0);
    expect(WALL).toBe(1);
    expect(MATERIALS[EMPTY].family).toBe('empty');
    expect(MATERIALS[WALL].family).toBe('static');
  });

  it('has unique names and at least one colour each', () => {
    const names = new Set(MATERIALS.map((m) => m.name));
    expect(names.size).toBe(MATERIALS.length);
    for (const m of MATERIALS) expect(m.palette.length).toBeGreaterThan(0);
  });
});
