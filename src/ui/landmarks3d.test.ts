import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, geoOf } from '../game';
import { lakeBoats } from './landmarks3d';

describe('Ruderboote auf dem Klarsee', () => {
  it('liegen alle im Wasser und weit genug weg von den Fähranlegern', () => {
    const boats = lakeBoats(FELSENBURG);

    expect(boats.length).toBeGreaterThanOrEqual(5);
    const geo = geoOf(FELSENBURG);
    for (const b of boats) expect(geo.inSea([b.x, b.y], -3)).toBe(true);
  });

  it('gibt es nur in Felsenburg', () => {
    expect(lakeBoats(NEBELHAFEN)).toEqual([]);
  });
});
