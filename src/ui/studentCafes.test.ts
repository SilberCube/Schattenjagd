import { describe, expect, it } from 'vitest';
import { NEBELHAFEN, geoOf } from '../game';
import { generateCitySvg } from './cityGenerator';
import type { CityParts } from './cityGenerator';
import { studentCafes } from './streetSpots';
import { ROAD_HALF, at, roadCurves } from './transitGeometry';

describe('Straßencafés im Universitätsviertel', () => {
  it('stehen vor Häusern, nicht in ihnen, nicht auf der Fahrbahn und nicht an Feldern', () => {
    const map = NEBELHAFEN;
    const geo = geoOf(map);
    const parts: CityParts = { boxes: [], trees: [], lawns: [] };
    generateCitySvg(map, undefined, { ground: true, parts });
    const spots = studentCafes(map, parts.boxes, [], parts.lawns);
    expect(spots.length).toBeGreaterThanOrEqual(3);
    const uni = geo.districts.find((d) => d.name === 'Universitätsviertel')!;
    const road: { x: number; y: number }[] = [];
    for (const { cv } of roadCurves(map).values()) for (let i = 0; i <= 80; i++) road.push(at(cv, i / 80));
    for (const s of spots) {
      expect(Math.hypot(s.x - uni.cx, s.y - uni.cy)).toBeLessThan(115);
      expect(map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 14)).toBe(false);
      const inside = parts.boxes.some((bx) => {
        const dx = s.x - bx.cx;
        const dy = s.y - bx.cy;
        const c = Math.cos(bx.ang);
        const sn = Math.sin(bx.ang);
        return Math.abs(dx * c + dy * sn) <= bx.w / 2 + 3 && Math.abs(-dx * sn + dy * c) <= bx.d / 2 + 3;
      });
      expect(inside, `Café in Haus bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
      expect(road.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < ROAD_HALF + 2.5), 'Café auf der Fahrbahn').toBe(false);
    }
  });
});
