import { describe, expect, it } from 'vitest';
import { clockLabel, hourAfter, skyAt } from './daytime';

const MIN = 60000;

describe('Tageszeit nach Spieldauer', () => {
  it('beginnt um 13 Uhr und schafft einen Tag in 30 Minuten', () => {
    expect(hourAfter(0)).toBe(13);
    expect(hourAfter(15 * MIN)).toBeCloseTo(1); // halber Tag später: 1 Uhr nachts
    expect(hourAfter(30 * MIN)).toBeCloseTo(13);
    expect(clockLabel(hourAfter(7.5 * MIN))).toBe('19:00');
  });

  it('ist mittags hell und nachts dunkel mit Laternen', () => {
    expect(skyAt(13).tintOpacity).toBe(0);
    expect(skyAt(13).lamps).toBe(0);
    expect(skyAt(1).tintOpacity).toBeGreaterThan(0.5);
    expect(skyAt(1).lamps).toBe(1);
  });

  it('rundet die Uhr über Mitternacht richtig', () => {
    expect(clockLabel(23.99)).toBe('00:00');
  });
});
