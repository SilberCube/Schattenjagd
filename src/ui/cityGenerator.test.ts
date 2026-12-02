import { describe, expect, it } from 'vitest';
import { CITY_MAPS } from '../game';
import { generateCitySvg } from './cityGenerator';

describe('Stadtbild', () => {
  it.each(CITY_MAPS.map((c) => [c.id, c.map] as const))('%s wird ohne kaputte Werte gezeichnet', (_, map) => {
    const svg = generateCitySvg(map);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
});
