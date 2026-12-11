import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, distToPolyline, geoOf, inWaterOf } from '../game';
import { quayside } from './props3d';
import { heightOf } from './terrain3d';

describe('Hafenleben am Kai', () => {
  it('Kisten, Fässer, Netze und Poller stehen an Land, nicht im Wasser oder an Feldern', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const geo = geoOf(map);
      const t0 = performance.now();
      const spots = quayside(map, [], heightOf(map));
      const ms = performance.now() - t0;
      // Rechenzeit beim Laden im Blick behalten (Tablet ist ein Vielfaches langsamer)
      expect(ms, `${map.name}: ${ms.toFixed(0)} ms`).toBeLessThan(1500);
      for (const s of spots) {
        const wet = inWaterOf(geo, [s.x, s.y], 0) || geo.canals.some((c) => distToPolyline([s.x, s.y], c) < 4.75);
        expect(wet, `${map.name} ${s.kind} bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
        const field = map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 12);
        expect(field, `${map.name} ${s.kind} an einem Feld`).toBe(false);
      }
      if (map === NEBELHAFEN) expect(spots.length).toBeGreaterThan(20);
    }
  });
});
