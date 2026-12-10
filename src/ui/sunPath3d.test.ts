import { describe, expect, it } from 'vitest';
import { sunAt } from './sunPath3d';

describe('Sonnenlauf', () => {
  it('steht um 13 Uhr wie das bisherige feste Licht (Südwesten, gut 50° hoch)', () => {
    const s = sunAt(13);
    const old = [-520, 900, 380];
    const len = Math.hypot(...old);
    s.dir.forEach((v, i) => expect(v).toBeCloseTo(old[i] / len, 1));
    expect(s.warm).toBe(0);
  });

  it('ist abends tief, warm und kommt aus dem Westen', () => {
    const s = sunAt(19.8);
    expect(s.elevation).toBeLessThan(20);
    expect(s.warm).toBeGreaterThan(0.5);
    expect(s.dir[0]).toBeLessThan(0);
  });

  it('morgens kommt sie aus dem Osten', () => {
    expect(sunAt(6.5).dir[0]).toBeGreaterThan(0);
  });

  it('Richtung hat immer Länge 1 und liegt über dem Horizont', () => {
    for (let h = 0; h < 24; h += 0.5) {
      for (const n of [0, 0.5, 1]) {
        const s = sunAt(h, n);
        expect(Math.hypot(...s.dir)).toBeCloseTo(1, 6);
        expect(s.dir[1]).toBeGreaterThan(0.18);
      }
    }
  });

  it('nachts mittlere Höhe, kein warmes Licht', () => {
    const s = sunAt(1, 1);
    expect(s.elevation).toBeCloseTo(38, 5);
    expect(s.warm).toBe(0);
  });
});
