import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, geoOf, inWaterOf } from '../game';
import { generateCitySvg } from './cityGenerator';
import type { CityParts } from './cityGenerator';
import { garages } from './propSpots';
import { heightOf } from './terrain3d';

describe('Garagen im Wohnviertel', () => {
  it('stehen frei: nicht in Häusern, nicht im Wasser, nicht an Feldern', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const geo = geoOf(map);
      const parts: CityParts = { boxes: [], trees: [] };
      generateCitySvg(map, undefined, { ground: true, parts });
      const t0 = performance.now();
      const { spots } = garages(map, parts.boxes, heightOf(map), parts.trees);
      const ms = performance.now() - t0;
      expect(ms, `${map.name}: ${ms.toFixed(0)} ms`).toBeLessThan(1500);
      for (const s of spots) {
        expect(inWaterOf(geo, [s.x, s.y], 0), `${map.name} Garage im Wasser`).toBe(false);
        expect(map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 12), `${map.name} Garage an Feld`).toBe(false);
        const inside = parts.boxes.some((b) => {
          const dx = s.x - b.cx;
          const dy = s.y - b.cy;
          const c = Math.cos(b.ang);
          const sn = Math.sin(b.ang);
          return Math.abs(dx * c + dy * sn) <= b.w / 2 && Math.abs(-dx * sn + dy * c) <= b.d / 2;
        });
        expect(inside, `${map.name} Garage in Haus bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
      }
      console.log(map.name, spots.length, spots.slice(0, 4).map((s) => `${s.x.toFixed(0)},${s.y.toFixed(0)} ${s.rot.toFixed(2)}`).join(' | '));
    }
  }, 20000);
});
