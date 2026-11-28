import { describe, expect, it } from 'vitest';
import {
  addLine,
  addNode,
  cycleStart,
  deleteNode,
  draftFromData,
  draftToData,
  renumber,
  toggleLineStop,
  toggleStreet,
  validateDraft,
} from './editor';
import { generateNebelhafen } from './generator';
import { buildGameMap, parseMapData } from './mapData';

// Feste Grundlage (Generator), damit die Tests auch nach Bearbeiten der echten Karte stimmen
const NEBELHAFEN_DATA = generateNebelhafen();
const base = () => draftFromData(NEBELHAFEN_DATA);

describe('Karten-Editor', () => {
  it('Entwurf ↔ Kartendaten ohne Verlust', () => {
    const data = draftToData(base());
    expect(data.edges).toEqual(NEBELHAFEN_DATA.edges);
    expect(data.lines).toEqual(NEBELHAFEN_DATA.lines);
    expect(data.nodes).toEqual(NEBELHAFEN_DATA.nodes);
  });

  it('die Originalkarte hat keine Fehler', () => {
    expect(validateDraft(base()).filter((i) => i.level === 'fehler')).toEqual([]);
  });

  it('Straße an- und abschalten', () => {
    let d = base();
    const n = d.streets.length;
    d = toggleStreet(d, 1, 150);
    expect(d.streets).toHaveLength(n + 1);
    d = toggleStreet(d, 150, 1);
    expect(d.streets).toHaveLength(n);
  });

  it('neues Feld ohne Straße ist ein Fehler, mit Straßen nicht mehr', () => {
    const { draft, id } = addNode(base(), 700, 500);
    expect(id).toBe(151);
    expect(validateDraft(draft).some((i) => i.level === 'fehler' && i.nodes.includes(id))).toBe(true);
    const linked = toggleStreet(toggleStreet(draft, id, 77), id, 90);
    expect(validateDraft(linked).some((i) => i.level === 'fehler' && i.nodes.includes(id))).toBe(false);
  });

  it('Feld löschen entfernt es überall', () => {
    const d = deleteNode(base(), 65); // Markt: Tram, Metro, viele Straßen
    const data = draftToData(d);
    expect(data.nodes.some((n) => n.id === 65)).toBe(false);
    for (const e of data.edges) expect([e.a, e.b, ...(e.via ?? [])]).not.toContain(65);
    for (const l of data.lines) expect(l.stops).not.toContain(65);
    // Spielkarte lässt sich weiterhin bauen
    expect(() => buildGameMap(data, 'x')).not.toThrow();
  });

  it('Tram-Linie sucht sich den Weg über die Straßen', () => {
    const { draft, index } = addLine(base(), 'tram');
    let d = toggleLineStop(draft, index, 1);
    d = toggleLineStop(d, index, 8);
    const data = draftToData(d);
    const e = data.edges.find((x) => x.transport === 'tram' && x.a === 1 && x.b === 8)!;
    expect(e.via?.length).toBeGreaterThan(0);
    const streets = new Set(d.streets.flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`]));
    const path = [1, ...e.via!, 8];
    for (let i = 0; i < path.length - 1; i++) expect(streets.has(`${path[i]}-${path[i + 1]}`)).toBe(true);
    expect(d.lines[index].name).toBe('T7');
  });

  it('Halt erneut antippen nimmt ihn aus der Linie', () => {
    const d = base();
    const t1 = d.lines.findIndex((l) => l.name === 'T1');
    const stops = d.lines[t1].stops;
    const after = toggleLineStop(d, t1, stops[3]);
    expect(after.lines[t1].stops).toEqual(stops.filter((s) => s !== stops[3]));
  });

  it('Startfelder durchschalten', () => {
    let d = base();
    const id = 30;
    expect(d.schattenStarts.includes(id) || d.detectiveStarts.includes(id)).toBe(false);
    d = cycleStart(d, id);
    expect(d.schattenStarts).toContain(id);
    d = cycleStart(d, id);
    expect(d.detectiveStarts).toContain(id);
    expect(d.schattenStarts).not.toContain(id);
    d = cycleStart(d, id);
    expect(d.detectiveStarts).not.toContain(id);
  });

  it('neu nummerieren schließt Lücken und behält die Verbindungen', () => {
    const d = renumber(deleteNode(base(), 10));
    expect(d.nodes.map((n) => n.id).sort((a, b) => a - b)).toEqual(Array.from({ length: 149 }, (_, i) => i + 1));
    expect(draftToData(d).edges.length).toBeGreaterThan(300);
    expect(validateDraft(d).filter((i) => i.level === 'fehler')).toEqual([]);
  });

  it('Import prüft die Daten', () => {
    expect(parseMapData(JSON.parse(JSON.stringify(NEBELHAFEN_DATA)))).toEqual(NEBELHAFEN_DATA);
    expect(() => parseMapData({ nodes: [] })).toThrow(/Keine gültige Karte/);
    const bad = { ...NEBELHAFEN_DATA, edges: [{ a: 1, b: 999, transport: 'rad' }] };
    expect(() => parseMapData(bad)).toThrow(/999/);
  });
});
