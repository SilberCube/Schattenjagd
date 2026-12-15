import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, distToPolyline, geoOf, inWaterOf } from '../game';
import { quayside } from './propSpots';
import { heightOf } from './terrain3d';

describe('Hafenleben am Kai', () => {
  it('Kisten, Fässer, Netze und Poller stehen an Land, Boote im Wasser, nichts an Feldern', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const geo = geoOf(map);
      const t0 = performance.now();
      const spots = quayside(map, [], heightOf(map));
      const ms = performance.now() - t0;
      // Rechenzeit beim Laden im Blick behalten (Tablet ist ein Vielfaches langsamer)
      expect(ms, `${map.name}: ${ms.toFixed(0)} ms`).toBeLessThan(1500);
      const wetAt = (x: number, y: number) => inWaterOf(geo, [x, y], 0) || geo.canals.some((c) => distToPolyline([x, y], c) < 4.75);
      for (const s of spots) {
        if (s.kind.startsWith('ruderboot')) {
          // Boote: Bug und Heck (Modell 6 lang, Bug nach +x, Drehung um die Hochachse) im Wasser
          for (const k of [-3, 3]) {
            const x = s.x + Math.cos(s.rot) * k;
            const y = s.y - Math.sin(s.rot) * k;
            expect(wetAt(x, y), `${map.name} ${s.kind} bei ${s.x.toFixed(0)},${s.y.toFixed(0)} liegt an Land`).toBe(true);
          }
          continue;
        }
        const wet = wetAt(s.x, s.y);
        expect(wet, `${map.name} ${s.kind} bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
        const field = map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 12);
        expect(field, `${map.name} ${s.kind} an einem Feld`).toBe(false);
      }
      if (map === NEBELHAFEN) expect(spots.length).toBeGreaterThan(20);
    }
  });
});
