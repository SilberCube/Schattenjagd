import { describe, expect, it } from 'vitest';
import { geoOf } from './cities';
import { CITY_SPECS, generateCity } from './generator';
import type { Pt } from './geography';
import { FELSENBURG, NEBELINSEL } from './map';
import * as felsenburgData from './felsenburg.data';
import * as nebelinselData from './nebelinsel.data';
import { applyMove, createGame, legalMoves } from './engine';
import { placeOf } from './places';
import type { GameMap } from './types';

function reachable(map: GameMap, start: number, allow: (t: string) => boolean): Set<number> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of map.adjacency[cur]) {
      if (allow(c.transport) && !seen.has(c.to)) {
        seen.add(c.to);
        queue.push(c.to);
      }
    }
  }
  return seen;
}

const CASES = [
  { map: NEBELINSEL, data: nebelinselData, spec: CITY_SPECS.nebelinsel, nodes: 80, transports: ['faehre', 'metro', 'rad', 'tram'] },
  { map: FELSENBURG, data: felsenburgData, spec: CITY_SPECS.felsenburg, nodes: 120, transports: ['faehre', 'rad', 'seilbahn', 'tram'] },
];

describe.each(CASES)('Karte $map.name', ({ map, data, spec, nodes, transports }) => {
  const ids = new Set(map.nodes.map((n) => n.id));
  const pos = new Map(map.nodes.map((n) => [n.id, [n.x, n.y] as Pt]));
  const geo = geoOf(map);

  it.skipIf(data.EDITED)('gespeicherte Kartendaten entsprechen dem Generator (npm run map ausgeführt?)', () => {
    const g = generateCity(spec);
    expect({ nodes: data.NODES, edges: data.EDGES, lines: data.LINES, s: data.SCHATTEN_STARTS, d: data.DETECTIVE_STARTS }).toEqual({
      nodes: g.nodes,
      edges: g.edges,
      lines: g.lines,
      s: g.schattenStarts,
      d: g.detectiveStarts,
    });
  });

  it('hat die richtige Größe und Stadt', () => {
    expect(map.nodes).toHaveLength(nodes);
    expect(map.width).toBe(geo.width);
    expect(map.city).toBe(geo.id);
  });

  it('kein Feld liegt im Wasser oder außerhalb der Karte', () => {
    for (const n of map.nodes) {
      expect(geo.inSea([n.x, n.y]) || geo.inRiver([n.x, n.y]), `Feld ${n.id}`).toBe(false);
      expect(n.x > 0 && n.y > 0 && n.x < geo.width && n.y < geo.height).toBe(true);
    }
  });

  it('alle Felder per Rad erreichbar, jedes mit mindestens zwei Straßen', () => {
    expect(reachable(map, map.nodes[0].id, (t) => t === 'rad').size).toBe(map.nodes.length);
    for (const n of map.nodes) expect(map.adjacency[n.id].filter((c) => c.transport === 'rad').length, `Feld ${n.id}`).toBeGreaterThanOrEqual(2);
  });

  it('hat die passenden Verkehrsmittel', () => {
    expect([...new Set(map.edges.map((e) => e.transport))].sort()).toEqual(transports);
  });

  it('Startfelder existieren und überschneiden sich nicht', () => {
    for (const s of [...map.schattenStarts, ...map.detectiveStarts]) expect(ids.has(s)).toBe(true);
    expect(map.schattenStarts.filter((s) => map.detectiveStarts.includes(s))).toEqual([]);
    expect(map.detectiveStarts.length).toBeGreaterThanOrEqual(5);
  });

  it('Ortsangaben stammen aus der eigenen Stadt', () => {
    const names = [...geo.districts.map((d) => d.at), ...geo.zones.map((z) => z.at)];
    for (const n of map.nodes) expect(names).toContain(placeOf(map, n.id));
  });

  it('Partien mit 1–5 Detektiven lassen sich starten', () => {
    for (let k = 1; k <= 5; k++) {
      const s = createGame(map, { schattenName: 'S', detectiveNames: Array.from({ length: k }, (_, i) => `D${i}`), seed: k });
      expect(new Set(s.players.map((p) => p.position)).size).toBe(k + 1);
    }
  });

  it('Straßen kreuzen sich nicht', () => {
    const rad = map.edges.filter((e) => e.transport === 'rad');
    const o = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    let crossings = 0;
    for (let i = 0; i < rad.length; i++) {
      for (let j = i + 1; j < rad.length; j++) {
        const [e, f] = [rad[i], rad[j]];
        if (e.a === f.a || e.a === f.b || e.b === f.a || e.b === f.b) continue;
        const [p1, p2, p3, p4] = [pos.get(e.a)!, pos.get(e.b)!, pos.get(f.a)!, pos.get(f.b)!];
        if (o(p1, p2, p3) !== o(p1, p2, p4) && o(p3, p4, p1) !== o(p3, p4, p2)) crossings++;
      }
    }
    expect(crossings).toBe(0);
  });
});

describe('Felsenburg', () => {
  it('nur wenige Brücken über den Wildbach', () => {
    const geo = geoOf(FELSENBURG);
    const pos = new Map(FELSENBURG.nodes.map((n) => [n.id, [n.x, n.y] as Pt]));
    const bridges = FELSENBURG.edges.filter((e) => {
      if (e.transport !== 'rad') return false;
      const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
      for (let t = 0.05; t < 1; t += 0.05) if (geo.inRiver([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return true;
      return false;
    });
    expect(bridges.length).toBeGreaterThanOrEqual(3);
    expect(bridges.length).toBeLessThanOrEqual(4);
  });

  it('Seilbahn statt Metro: Regeln geben Seilbahn-, aber keine Metro-Fahrscheine', () => {
    const s = createGame(FELSENBURG, { schattenName: 'S', detectiveNames: ['A', 'B', 'C'], seed: 1 });
    expect(s.players[1].tickets.metro).toBe(0);
    expect(s.players[1].tickets.seilbahn).toBeGreaterThan(0);
  });
});

describe('Seilbahn', () => {
  it('Detektive fahren mit Seilbahn-Fahrschein, der Fahrschein geht an den Schatten', () => {
    const e = FELSENBURG.edges.find((x) => x.transport === 'seilbahn')!;
    let s = createGame(FELSENBURG, { schattenName: 'S', detectiveNames: ['A', 'B', 'C'], seed: 5 });
    // Schatten weit weg, Detektiv 1 an die Talstation
    const busy = new Set([e.a, e.b]);
    s.players[1].position = e.a;
    s.players[0].position = FELSENBURG.nodes.find((n) => !busy.has(n.id) && !s.players.some((p) => p.position === n.id))!.id;
    const shadowMove = legalMoves(s, FELSENBURG).find((m) => m.ticket === 'rad' && m.to !== e.b)!;
    s = applyMove(s, FELSENBURG, shadowMove);
    const before = s.players[1].tickets.seilbahn;
    expect(legalMoves(s, FELSENBURG)).toContainEqual({ to: e.b, ticket: 'seilbahn' });
    s = applyMove(s, FELSENBURG, { to: e.b, ticket: 'seilbahn' });
    expect(s.players[1].position).toBe(e.b);
    expect(s.players[1].tickets.seilbahn).toBe(before - 1);
    expect(s.players[0].tickets.seilbahn).toBe(createGame(FELSENBURG, { schattenName: 'S', detectiveNames: ['A', 'B', 'C'], seed: 5 }).players[0].tickets.seilbahn + 1);
  });
});
