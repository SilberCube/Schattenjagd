import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, geoOf, inShape, shapeBounds } from '../game';
import { generateCitySvg } from './cityGenerator';
import type { CityParts } from './cityGenerator';
import { marketCafes } from './propSpots';
import { landmarkClears } from './landmarks3d';

describe('Marktcafés', () => {
  it('stehen auf dem Platz, nicht in Häusern und nicht an Feldern', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const geo = geoOf(map);
      const parts: CityParts = { boxes: [], trees: [] };
      generateCitySvg(map, undefined, { ground: true, parts });
      for (const z of geo.zones.filter((zz) => zz.kind === 'markt')) {
        const b = shapeBounds(z.shape);
        // Stände wie in props3d stalls()
        const stalls: [number, number, number, number][] = [0, 1, 2, 3].map((i) => {
          const x = b.minX + 8 + i * 12 + 4.5;
          const y = b.maxY - 11;
          return [x - 5, y - 3.5, x + 5, y + 3.5];
        });
        const { spots } = marketCafes(map, z, parts.boxes, [...landmarkClears(map), ...stalls], [{ x: b.maxX - 14, y: b.maxY - 12 }]);
        for (const s of spots) {
          expect(inShape([s.x, s.y], z.shape)).toBe(true);
          expect(map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 12), `${map.name} Café an Feld`).toBe(false);
          const inside = parts.boxes.some((bx) => {
            const dx = s.x - bx.cx;
            const dy = s.y - bx.cy;
            const c = Math.cos(bx.ang);
            const sn = Math.sin(bx.ang);
            return Math.abs(dx * c + dy * sn) <= bx.w / 2 + 3 && Math.abs(-dx * sn + dy * c) <= bx.d / 2 + 3;
          });
          expect(inside, `${map.name} Café in Haus bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
        }
      }
    }
  }, 20000);
});
