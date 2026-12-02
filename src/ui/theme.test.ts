import { describe, expect, it } from 'vitest';
import { INDIGO, SCHATTEN_COLOR, playerColor, playerColors } from './theme';

describe('Spielerfarben', () => {
  it('Indigo ist die erste Detektivfarbe', () => {
    const c = playerColors(['Schatten', 'Anna', 'Ben']);
    expect(c[0]).toBe(SCHATTEN_COLOR);
    expect(c[1]).toBe(INDIGO);
    expect(c[2]).not.toBe(INDIGO);
  });

  it('Vincent bekommt immer Indigo, sonst niemand', () => {
    for (const name of ['Vincent', 'vinc', ' VINC ']) {
      const c = playerColors(['Schatten', 'Anna', 'Ben', name]);
      expect(c[3]).toBe(INDIGO);
      expect(c.filter((x) => x === INDIGO)).toHaveLength(1);
      expect(new Set(c).size).toBe(c.length);
    }
  });

  it('nur der erste Vincent, und nie der Schatten', () => {
    const c = playerColors(['Vincent', 'Anna', 'Vinc', 'Vincent']);
    expect(c[0]).toBe(SCHATTEN_COLOR);
    expect(c[2]).toBe(INDIGO);
    expect(c[3]).not.toBe(INDIGO);
  });

  it('Namen wie Vincenzo zählen nicht', () => {
    expect(playerColors(['S', 'Anna', 'Vincenzo'])[2]).not.toBe(INDIGO);
  });

  it('playerColor füllt fehlende Namen auf', () => {
    expect(playerColor(4, ['S', 'Vinc'])).toBe(playerColors(['S', 'Vinc', '', '', ''])[4]);
  });
});
