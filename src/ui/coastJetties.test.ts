import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, geoOf, inWaterOf } from '../game';
import { coastJetties } from './shoreSpots';
import { heightOf } from './terrain3d';
import { beachOf } from './waterway';

describe('Fischerstege an der Küste', () => {
  it('nur auf der Nebelinsel, Steg und Boote im Wasser, nicht an Feldern', () => {
    expect(coastJetties(NEBELHAFEN, [], heightOf(NEBELHAFEN))).toEqual([]);
    expect(coastJetties(FELSENBURG, [], heightOf(FELSENBURG))).toEqual([]);
    const map = NEBELINSEL;
    const geo = geoOf(map);
    const t0 = performance.now();
    const spots = coastJetties(map, [], heightOf(map));
    const ms = performance.now() - t0;
    expect(ms, `${ms.toFixed(0)} ms`).toBeLessThan(1500);
    const stege = spots.filter((s) => s.kind === 'fischersteg');
    console.log('Bootshäuser', spots.filter((s) => s.kind === 'bootshaus').map((s) => `${s.x.toFixed(0)},${s.y.toFixed(0)} ${geo.districtAt([s.x, s.y]).name}`).join(' | '));
    expect(stege.length, 'Anzahl Stege').toBeGreaterThan(1);
    for (const s of spots) {
      const wet = (x: number, y: number, pad = 0) => inWaterOf(geo, [x, y], pad);
      if (s.kind === 'bootshaus') {
        // Haus über dem Wasser: Mitte und Vorderseite nass jenseits des Sands
        const beach = beachOf(map);
        for (const k of [0, 4]) expect(wet(s.x + Math.sin(s.rot) * k, s.y + Math.cos(s.rot) * k, -beach + 1), `Bootshaus bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(true);
        continue;
      }
      if (s.kind.startsWith('ruderboot')) {
        for (const k of [-3, 3]) expect(wet(s.x + Math.cos(s.rot) * k, s.y - Math.sin(s.rot) * k), `Boot bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(true);
        continue;
      }
      // Steg läuft vom Strand in Richtung (sin rot, cos rot): Fuß auf dem gezeichneten Sand (reicht
      // beachOf über die Uferlinie ins Wasser), ab 4 bis 15 jenseits davon im sichtbaren Wasser
      const beach = beachOf(map);
      expect(wet(s.x, s.y, -beach), `Stegfuß bei ${s.x.toFixed(0)},${s.y.toFixed(0)}`).toBe(false);
      for (let k = 4; k <= 15; k++) expect(wet(s.x + Math.sin(s.rot) * k, s.y + Math.cos(s.rot) * k, -beach),`Steg bei ${s.x.toFixed(0)},${s.y.toFixed(0)}, ${k}`).toBe(true);
      expect(map.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 14)).toBe(false);
    }
    console.log(stege.map((s) => `${s.x.toFixed(0)},${s.y.toFixed(0)} rot ${s.rot.toFixed(2)}`).join(' | '));
  });
});
