import { describe, expect, it } from 'vitest';
import { matchesSearch } from '../src/ui/search';

describe('palette search', () => {
  it('matches everything when nothing is typed', () => {
    expect(matchesSearch('Sand', '')).toBe(true);
    expect(matchesSearch('Sand', '   ')).toBe(true);
  });

  it('matches the start of any word, case ignored', () => {
    expect(matchesSearch('Molten glass', 'glass')).toBe(true);
    expect(matchesSearch('Molten glass', 'MOL')).toBe(true);
    expect(matchesSearch('Seaweed spores', 'sea')).toBe(true);
    expect(matchesSearch('Grass seeds', 'seed')).toBe(true);
  });

  it('does not match inside a word', () => {
    expect(matchesSearch('Berry juice', 'ice')).toBe(false);
    expect(matchesSearch('Ice', 'ice')).toBe(true);
  });

  it('needs every typed word', () => {
    expect(matchesSearch('Salt water', 'salt wat')).toBe(true);
    expect(matchesSearch('Salt', 'salt wat')).toBe(false);
  });
});
