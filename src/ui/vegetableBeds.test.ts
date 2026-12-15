import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, geoOf, inWaterOf } from '../game';
import { generateCitySvg } from './cityGenerator';
import type { CityParts } from './cityGenerator';
import { heightOf } from './terrain3d';
import { vegetableBeds } from './gardenSpots';

describe('Gemüsebeete', () => {
  it('liegen in Gärten: nicht in Häusern, nicht im Wasser, nicht an Feldern; gehäuft am Klosterdorf', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const geo = geoOf(map);
      const parts: CityParts = { boxes: [], trees: [], lawns: [] };
      generateCitySvg(map, undefined, { ground: true, parts });
      const { spots } = vegetableBeds(map, parts.lawns!, parts.boxes, heightOf(map));
      expect(spots.length, `${map.name}: zu viele Beete (Tablet)`).toBeLessThan(70);
      for (const s of spots) {
        expect(inWaterOf(geo, [s.x, s.y], 0), `${map.name} Beet im Wasser`).toBe(false);
        expect(map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 12), `${map.name} Beet an Feld`).toBe(false);
        const inside = parts.boxes.some((b) => {
          const dx = s.x - b.cx;
          const dy = s.y - b.cy;
          const c = Math.cos(b.ang);
          const sn = Math.sin(b.ang);
          return Math.abs(dx * c + dy * sn) <= b.w / 2 && Math.abs(-dx * sn + dy * c) <= b.d / 2;
        });
        expect(inside, `${map.name} Beet in Haus bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
      }
      if (map === FELSENBURG) expect(spots.filter((s) => Math.hypot(s.x - 250, s.y - 320) < 140).length).toBeGreaterThanOrEqual(5);
    }
  }, 20000);
});
