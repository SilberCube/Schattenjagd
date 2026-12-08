import { describe, expect, it } from 'vitest';
import { generateNebelhafen } from './generator';
import { parseMapData } from './mapData';
import { inRiver } from './geography';
import type { Pt } from './geography';
import { draftFromData, validateDraft } from './editor';
import { NEBELHAFEN as map, NEBELHAFEN_DATA } from './map';
import { ANCHORS, DETECTIVE_STARTS, EDGES, EDITED, LINES, NODES, SCHATTEN_STARTS } from './nebelhafen.data';

function reachable(start: number, allow: (t: string) => boolean): Set<number> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of map.adjacency[cur]) {
      if (!allow(c.transport)) continue;
      if (!seen.has(c.to)) {
        seen.add(c.to);
        queue.push(c.to);
      }
    }
  }
  return seen;
}

const pos = new Map(map.nodes.map((n) => [n.id, [n.x, n.y] as Pt]));
const rad = map.edges.filter((e) => e.transport === 'rad');
const tram = map.edges.filter((e) => e.transport === 'tram');

describe('Karte Nebelhafen', () => {
  const ids = new Set(map.nodes.map((n) => n.id));

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('hat 150 Felder, fortlaufend nummeriert', () => {
    expect(map.nodes).toHaveLength(150);
    expect([...ids].sort((a, b) => a - b)).toEqual(Array.from({ length: 150 }, (_, i) => i + 1));
  });

  it.skipIf(EDITED)('gespeicherte Kartendaten entsprechen dem Generator (npm run map ausgeführt?)', () => {
    const g = generateNebelhafen();
    expect({ nodes: NODES, edges: EDGES, lines: LINES, anchors: ANCHORS, s: SCHATTEN_STARTS, d: DETECTIVE_STARTS }).toEqual({
      nodes: g.nodes,
      edges: g.edges,
      lines: g.lines,
      anchors: g.anchors,
      s: g.schattenStarts,
      d: g.detectiveStarts,
    });
  });

  it('Kanten zeigen nur auf existierende Felder und sind keine Schleifen', () => {
    for (const e of map.edges) {
      expect(ids.has(e.a) && ids.has(e.b)).toBe(true);
      expect(e.a).not.toBe(e.b);
    }
  });

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('jedes Feld hat mindestens zwei Straßen', () => {
    for (const n of map.nodes) {
      const count = map.adjacency[n.id].filter((c) => c.transport === 'rad').length;
      expect(count, `Feld ${n.id}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('alle Felder sind per Rad erreichbar', () => {
    expect(reachable(map.nodes[0].id, (t) => t === 'rad').size).toBe(map.nodes.length);
  });

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('Straßen kreuzen sich nicht (nur an Feldern)', () => {
    const o = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    const crossings: string[] = [];
    for (let i = 0; i < rad.length; i++) {
      for (let j = i + 1; j < rad.length; j++) {
        const [e, f] = [rad[i], rad[j]];
        if (e.a === f.a || e.a === f.b || e.b === f.a || e.b === f.b) continue;
        const [p1, p2, p3, p4] = [pos.get(e.a)!, pos.get(e.b)!, pos.get(f.a)!, pos.get(f.b)!];
        if (o(p1, p2, p3) !== o(p1, p2, p4) && o(p3, p4, p1) !== o(p3, p4, p2)) crossings.push(`${e.a}-${e.b} × ${f.a}-${f.b}`);
      }
    }
    expect(crossings).toEqual([]);
  });

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('nur wenige Brücken führen über den Fluss', () => {
    const bridges = rad.filter((e) => {
      const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
      for (let t = 0.05; t < 1; t += 0.05) if (inRiver([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return true;
      return false;
    });
    expect(bridges.length).toBeGreaterThanOrEqual(4);
    expect(bridges.length).toBeLessThanOrEqual(7);
  });

  it('Tram fährt die Straße entlang: jeder Abschnitt folgt vorhandenen Straßen', () => {
    const hasRad = (a: number, b: number) => rad.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    for (const e of tram) {
      const path = [e.a, ...(e.via ?? []), e.b];
      for (let i = 0; i < path.length - 1; i++) expect(hasRad(path[i], path[i + 1]), `${e.a}-${e.b}`).toBe(true);
    }
  });

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('Tram fährt nur an Feldern ohne Tramhalt vorbei (sonst wäre es verwirrend)', () => {
    const tramStops = new Set(tram.flatMap((e) => [e.a, e.b]));
    for (const e of tram) for (const v of e.via ?? []) expect(tramStops.has(v), `Tram ${e.a}-${e.b} über ${v}`).toBe(false);
  });

  // Feinheiten des Generators – eine im Editor bearbeitete Karte meldet sie dort nur als Hinweis
  it.skipIf(EDITED)('die Tram fährt meist mehrere Felder weit, nicht nur eine Station', () => {
    const lengths = tram.map((e) => (e.via?.length ?? 0) + 1);
    // Höchstens jeder sechste Abschnitt ist nur ein Feld lang (Umstiege, Knoten) …
    expect(lengths.filter((l) => l === 1).length).toBeLessThanOrEqual(Math.ceil(tram.length / 6));
    // … im Schnitt kommt man mit der Tram deutlich weiter als mit dem Rad
    expect(lengths.reduce((a, b) => a + b, 0) / lengths.length).toBeGreaterThanOrEqual(2.3);
    // und es gibt genug Haltestellen, um die Tram auch zu erreichen
    expect(new Set(tram.flatMap((e) => [e.a, e.b])).size).toBeGreaterThanOrEqual(25);
  });

  it('Metro und Fähre verbinden die Stadt schnell', () => {
    expect(map.edges.filter((e) => e.transport === 'metro').length).toBeGreaterThanOrEqual(8);
    expect(map.edges.filter((e) => e.transport === 'faehre').length).toBeGreaterThanOrEqual(5);
  });

  it('Startfelder existieren, überschneiden sich nicht, Detektive starten nicht neben dem Schatten', () => {
    for (const s of [...map.schattenStarts, ...map.detectiveStarts]) expect(ids.has(s)).toBe(true);
    expect(map.schattenStarts.filter((s) => map.detectiveStarts.includes(s))).toEqual([]);
    expect(map.detectiveStarts.length).toBeGreaterThanOrEqual(6);
    for (const s of map.schattenStarts) {
      for (const c of map.adjacency[s]) if (c.transport === 'rad') expect(map.detectiveStarts).not.toContain(c.to);
    }
  });

  it('der Karten-Editor findet keine Fehler', () => {
    expect(validateDraft(draftFromData(NEBELHAFEN_DATA)).filter((i) => i.level === 'fehler')).toEqual([]);
  });

  it('hat alle vier Verkehrsmittel', () => {
    const types = new Set(map.edges.map((e) => e.transport));
    expect([...types].sort()).toEqual(['faehre', 'metro', 'rad', 'tram']);
  });
});

describe('Kartenprüfung', () => {
  it('lehnt Karten ohne Startfelder ab', () => {
    const data = generateNebelhafen();
    expect(() => parseMapData({ ...data, schattenStarts: [] })).toThrow(/Startfelder/);
    expect(() => parseMapData({ ...data, detectiveStarts: [] })).toThrow(/Startfelder/);
    expect(parseMapData(data).nodes.length).toBe(data.nodes.length);
  });
});
