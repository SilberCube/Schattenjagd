import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL } from '../game';
import { Routes, headingOf, pointAt, splitAtKinks } from './vehicles3d';


describe('Hintergrund-Trams', () => {
  it('fahren durch die Kurven von Halt zu Halt, wenden nur an Spitzkehren (keine Kurve über 110° je Wagenlänge)', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const routes = new Routes(map);
      for (const l of map.lines ?? []) {
        if (l.transport !== 'tram') continue;
        const whole = routes.line(l.stops, l.transport);
        const pieces = splitAtKinks(whole.pts, whole.stopAt);
        // höchstens an jedem zweiten Halt eine Endstation – sonst pendelt die Tram nur noch kurze Stücke
        expect(pieces.length, `${map.name} ${l.name}`).toBeLessThanOrEqual(Math.ceil(l.stops.length / 2));
        for (const p of pieces) {
          const cum = [0];
          for (let i = 1; i < p.pts.length; i++) cum.push(cum[i - 1] + p.pts[i].distanceTo(p.pts[i - 1]));
          for (let s = 8; s < cum[cum.length - 1] - 8; s += 2) {
            const a = pointAt(p.pts, cum, s + 7).pos.sub(pointAt(p.pts, cum, s + 5).pos);
            const b = pointAt(p.pts, cum, s - 5).pos.sub(pointAt(p.pts, cum, s - 7).pos);
            const d = headingOf(a.x, a.z) - headingOf(b.x, b.z);
            const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * (180 / Math.PI);
            expect(turn, `${map.name} ${l.name} bei ${s.toFixed(0)}`).toBeLessThan(110);
          }
        }
      }
    }
  });
});
