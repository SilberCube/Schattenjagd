import { describe, expect, it } from 'vitest';
import { FELSENBURG, NEBELHAFEN, NEBELINSEL, PARK_LAKE, geoOf } from '../game';
import { floatingPlaces } from './landmarks3d';
import { inWaterOf } from '../game/geography';
import { beachOf, ferryRoute, resample } from './waterway';
import { buoys } from './shoreSpots';
import { at, roadCurves } from './transitGeometry';

describe('Wasserwege der Fähre', () => {
  for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
    const geo = geoOf(map);
    it(`${geo.id}: Boote fahren nur über Wasser, die Wege zum Anleger bleiben kurz`, () => {
      const problems: string[] = [];
      const ferries = map.edges.filter((e) => e.transport === 'faehre');
      expect(ferries.length).toBeGreaterThan(0);
      for (const e of ferries) {
        const r = ferryRoute(map, e);
        // auch nicht über dem Sandstrand, den das Stadtbild auf die Uferlinie zeichnet
        const dry = resample(r.water, 2).filter((p) => !inWaterOf(geo, [p.x, p.y], -beachOf(map)));
        if (dry.length) problems.push(`${e.a}–${e.b}: ${dry.length} Punkte an Land, z. B. ${Math.round(dry[0].x)},${Math.round(dry[0].y)}`);
        for (const [name, leg] of [['a', r.landA], ['b', r.landB]] as const) {
          const len = Math.hypot(leg[1].x - leg[0].x, leg[1].y - leg[0].y);
          if (len > 130) problems.push(`${e.a}–${e.b}: Fußweg ${name} zum Anleger ${Math.round(len)} lang`);
        }
      }
      expect(problems).toEqual([]);
    });
  }
});

describe('Schwimmende Kulissen-Boote', () => {
  for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
    const geo = geoOf(map);
    it(`${geo.id}: kein Boot liegt an Land (Bug und Heck im Wasser)`, () => {
      const wet = (x: number, y: number) =>
        inWaterOf(geo, [x, y], 0) || (geo.id === 'nebelhafen' && ((x - PARK_LAKE.cx) / PARK_LAKE.rx) ** 2 + ((y - PARK_LAKE.cy) / PARK_LAKE.ry) ** 2 < 1);
      const problems: string[] = [];
      for (const b of floatingPlaces(map)) {
        // Bootsachse: Modelle zeigen mit dem Bug nach +x, rot dreht um die Hochachse
        const L = b.model === 'dampfer' ? 14 : b.model.startsWith('kutter') ? 6 : 2.5;
        const dx = Math.cos(b.rot) * L;
        const dy = -Math.sin(b.rot) * L;
        for (const [x, y] of [[b.x, b.y], [b.x + dx, b.y + dy], [b.x - dx, b.y - dy]])
          if (!wet(x, y)) problems.push(`${b.model} bei ${Math.round(b.x)},${Math.round(b.y)}`);
      }
      expect([...new Set(problems)]).toEqual([]);
    });
  }
});

describe('Fahrwasser-Tonnen', () => {
  for (const map of [NEBELHAFEN, NEBELINSEL, FELSENBURG]) {
    const geo = geoOf(map);
    it(`${geo.id}: Tonnen schwimmen im Wasser und nicht auf Brücken`, () => {
      const road: [number, number][] = [];
      for (const { cv } of roadCurves(map).values()) for (let k = 0; k <= 200; k++) {
        const p = at(cv, k / 200);
        road.push([p.x, p.y]);
      }
      const problems = buoys(map)
        .filter((b) => !inWaterOf(geo, [b.x, b.y], 0) || road.some(([x, y]) => Math.hypot(x - b.x, y - b.y) < 9))
        .map((b) => `${b.kind} bei ${Math.round(b.x)},${Math.round(b.y)}`);
      expect(problems).toEqual([]);
    });
  }
});
