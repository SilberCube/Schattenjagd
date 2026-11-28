import { describe, expect, it } from 'vitest';
import { NEBELHAFEN as map } from './map';

function reachable(start: number, allowFerry: boolean): Set<number> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of map.adjacency[cur]) {
      if (!allowFerry && c.transport === 'faehre') continue;
      if (!seen.has(c.to)) {
        seen.add(c.to);
        queue.push(c.to);
      }
    }
  }
  return seen;
}

describe('Karte Nebelhafen', () => {
  const ids = new Set(map.nodes.map((n) => n.id));

  it('hat 60 eindeutige Felder', () => {
    expect(map.nodes).toHaveLength(60);
    expect(ids.size).toBe(60);
  });

  it('Kanten zeigen nur auf existierende Felder und sind keine Schleifen', () => {
    for (const e of map.edges) {
      expect(ids.has(e.a) && ids.has(e.b)).toBe(true);
      expect(e.a).not.toBe(e.b);
    }
  });

  it('jedes Feld hat mindestens zwei Verbindungen ohne Fähre', () => {
    for (const n of map.nodes) {
      const count = map.adjacency[n.id].filter((c) => c.transport !== 'faehre').length;
      expect(count, `Feld ${n.id}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('ist für Detektive (ohne Fähre) komplett zusammenhängend', () => {
    expect(reachable(1, false).size).toBe(60);
  });

  it('alle Felder sind per Rad erreichbar (Detektive mit wenig Tickets kommen überall hin)', () => {
    const seen = new Set([1]);
    const queue = [1];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const c of map.adjacency[cur]) {
        if (c.transport === 'rad' && !seen.has(c.to)) {
          seen.add(c.to);
          queue.push(c.to);
        }
      }
    }
    expect(seen.size).toBe(60);
  });

  it('Startfelder existieren und überschneiden sich nicht', () => {
    for (const s of [...map.schattenStarts, ...map.detectiveStarts]) expect(ids.has(s)).toBe(true);
    const overlap = map.schattenStarts.filter((s) => map.detectiveStarts.includes(s));
    expect(overlap).toEqual([]);
    expect(map.detectiveStarts.length).toBeGreaterThanOrEqual(5);
  });

  it('hat alle vier Verkehrsmittel', () => {
    const types = new Set(map.edges.map((e) => e.transport));
    expect([...types].sort()).toEqual(['faehre', 'metro', 'rad', 'tram']);
  });
});
