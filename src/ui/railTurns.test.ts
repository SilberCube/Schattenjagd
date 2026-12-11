import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL } from '../game';
import { Routes, headingOf, pointAt, splitAtKinks } from './vehicles3d';


describe('Hintergrund-Trams und -Metros', () => {
  it('fahren nur vor und zurück: kein Abschnitt hat eine Kurve über 80° je Wagenlänge', () => {
    for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
      const routes = new Routes(map);
      for (const l of map.lines ?? []) {
        if (l.transport !== 'tram' && l.transport !== 'metro') continue;
        const whole = routes.line(l.stops, l.transport);
        for (const p of splitAtKinks(whole.pts, whole.stopAt)) {
          const cum = [0];
          for (let i = 1; i < p.pts.length; i++) cum.push(cum[i - 1] + p.pts[i].distanceTo(p.pts[i - 1]));
          for (let s = 8; s < cum[cum.length - 1] - 8; s += 2) {
            const a = pointAt(p.pts, cum, s + 7).pos.sub(pointAt(p.pts, cum, s + 5).pos);
            const b = pointAt(p.pts, cum, s - 5).pos.sub(pointAt(p.pts, cum, s - 7).pos);
            const d = headingOf(a.x, a.z) - headingOf(b.x, b.z);
            const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * (180 / Math.PI);
            expect(turn, `${map.name} ${l.name} bei ${s.toFixed(0)}`).toBeLessThan(80);
          }
        }
      }
    }
  });
});
