import { describe, expect, it } from 'vitest';
import { lateness } from './windows3d';

describe('lateness (Fenster gehen nachts nach und nach aus)', () => {
  it('tagsüber und abends brennt alles, tief in der Nacht nur noch ein Viertel', () => {
    expect(lateness(13)).toBe(0);
    expect(lateness(21)).toBe(0);
    expect(lateness(0)).toBeCloseTo(0.375);
    expect(lateness(2)).toBeCloseTo(0.75);
    expect(lateness(5)).toBeCloseTo(0.55);
    expect(lateness(26)).toBeCloseTo(0.75);
  });
});
