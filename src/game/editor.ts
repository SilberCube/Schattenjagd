/**
 * Karten-Editor: Bearbeitungsschritte und Prüfung – reine Logik ohne Oberfläche.
 *
 * Bearbeitet wird ein „Entwurf": Felder, Straßen (= Rad), Linien (Tram/Metro/Fähre) und Startfelder.
 * Die Verbindungen von Tram/Metro/Fähre ergeben sich aus den Linien (aufeinanderfolgende Halte).
 * Die Tram fährt dabei die Straßen entlang: der Weg zwischen zwei Halten (`via`) wird gemerkt
 * und nur neu gesucht, wenn er nicht mehr zu den Straßen passt.
 */
import { MAX_DETECTIVES } from './rules';
import { ZONES, inShape, inWater } from './geography';
import type { MapData } from './mapData';
import type { Edge, MapNode, TransitLine } from './types';

export interface MapDraft {
  nodes: MapNode[];
  /** Straßen (Rad-Verbindungen) als Feldpaare. */
  streets: [number, number][];
  lines: TransitLine[];
  /** Gemerkte Tram-Wege zwischen zwei Halten: Schlüssel "a>b" → überfahrene Felder. */
  tramVia: Record<string, number[]>;
  anchors: Record<string, number>;
  schattenStarts: number[];
  detectiveStarts: number[];
}

export type LineTransport = TransitLine['transport'];

export interface DraftIssue {
  level: 'fehler' | 'hinweis';
  text: string;
  /** Betroffene Felder (zum Hervorheben auf der Karte). */
  nodes: number[];
}

/** Mindestabstand zweier Felder, damit sich die Schilder nicht überdecken. */
export const MIN_NODE_DISTANCE = 32;

const sameStreet = (s: [number, number], a: number, b: number) => (s[0] === a && s[1] === b) || (s[0] === b && s[1] === a);

export function draftFromData(data: MapData): MapDraft {
  const tramVia: Record<string, number[]> = {};
  for (const e of data.edges) if (e.transport === 'tram' && e.via?.length) tramVia[`${e.a}>${e.b}`] = [...e.via];
  return {
    nodes: data.nodes.map((n) => ({ ...n })),
    streets: data.edges.filter((e) => e.transport === 'rad').map((e): [number, number] => [e.a, e.b]),
    lines: data.lines.map((l) => ({ ...l, stops: [...l.stops] })),
    tramVia,
    anchors: { ...data.anchors },
    schattenStarts: [...data.schattenStarts],
    detectiveStarts: [...data.detectiveStarts],
  };
}

/** Nachbarn über Straßen. */
function streetAdjacency(d: MapDraft): Map<number, number[]> {
  const adj = new Map<number, number[]>(d.nodes.map((n) => [n.id, []]));
  for (const [a, b] of d.streets) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }
  return adj;
}

/** Kürzester Straßenweg a→b; Felder mit Tramhalt werden möglichst umfahren. Null, wenn keiner existiert. */
function streetPath(d: MapDraft, adj: Map<number, number[]>, tramStops: Set<number>, from: number, to: number): number[] | null {
  const pos = new Map(d.nodes.map((n) => [n.id, n]));
  const dist = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const open = new Set([from]);
  const done = new Set<number>();
  while (open.size) {
    let u = -1;
    for (const c of open) if (u === -1 || dist.get(c)! < dist.get(u)!) u = c;
    open.delete(u);
    if (u === to) break;
    done.add(u);
    const pu = pos.get(u)!;
    for (const v of adj.get(u) ?? []) {
      if (done.has(v)) continue;
      const pv = pos.get(v)!;
      const w = Math.hypot(pv.x - pu.x, pv.y - pu.y) * (v !== to && tramStops.has(v) ? 4 : 1);
      const nd = dist.get(u)! + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        open.add(v);
      }
    }
  }
  if (!dist.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0])!);
  return path;
}

/** Wandelt den Entwurf in Kartendaten um (Reihenfolge wie beim Generator: Straßen, dann Linien). */
export function draftToData(d: MapDraft): MapData {
  const edges: Edge[] = [];
  const seen = new Set<string>();
  const key = (a: number, b: number, t: string) => (a < b ? `${a}-${b}:${t}` : `${b}-${a}:${t}`);
  const add = (e: Edge) => {
    if (e.a === e.b) return;
    const k = key(e.a, e.b, e.transport);
    if (seen.has(k)) return;
    seen.add(k);
    edges.push(e);
  };
  for (const [a, b] of d.streets) add({ a, b, transport: 'rad' });

  const adj = streetAdjacency(d);
  const hasStreet = (a: number, b: number) => adj.get(a)?.includes(b) ?? false;
  const tramStops = new Set(d.lines.filter((l) => l.transport === 'tram').flatMap((l) => l.stops));
  for (const line of d.lines) {
    for (let i = 0; i < line.stops.length - 1; i++) {
      const a = line.stops[i];
      const b = line.stops[i + 1];
      if (line.transport !== 'tram') {
        add({ a, b, transport: line.transport });
        continue;
      }
      const stored = d.tramVia[`${a}>${b}`] ?? (d.tramVia[`${b}>${a}`] ? [...d.tramVia[`${b}>${a}`]].reverse() : undefined);
      const valid = (p: number[]) => p.every((v, j) => j === 0 || hasStreet(p[j - 1], v));
      let via: number[] = [];
      if (stored && valid([a, ...stored, b])) via = stored;
      else if (!hasStreet(a, b)) via = streetPath(d, adj, tramStops, a, b)?.slice(1, -1) ?? [];
      add(via.length ? { a, b, transport: 'tram', via } : { a, b, transport: 'tram' });
    }
  }
  return {
    nodes: d.nodes.map((n) => ({ ...n })),
    edges,
    lines: d.lines.filter((l) => l.stops.length >= 2).map((l) => ({ ...l, stops: [...l.stops] })),
    anchors: { ...d.anchors },
    schattenStarts: [...d.schattenStarts].sort((a, b) => a - b),
    detectiveStarts: [...d.detectiveStarts].sort((a, b) => a - b),
  };
}

/** Übernimmt die aktuell berechneten Tram-Wege in den Entwurf (damit sie stabil bleiben). */
export function rememberTramPaths(d: MapDraft, data: MapData): MapDraft {
  const tramVia: Record<string, number[]> = {};
  for (const e of data.edges) if (e.transport === 'tram' && e.via?.length) tramVia[`${e.a}>${e.b}`] = [...e.via];
  return { ...d, tramVia };
}

// ---------- Bearbeitungsschritte (liefern immer einen neuen Entwurf) ----------

export function moveNode(d: MapDraft, id: number, x: number, y: number): MapDraft {
  return { ...d, nodes: d.nodes.map((n) => (n.id === id ? { id, x: Math.round(x), y: Math.round(y) } : n)) };
}

export function addNode(d: MapDraft, x: number, y: number): { draft: MapDraft; id: number } {
  const id = Math.max(0, ...d.nodes.map((n) => n.id)) + 1;
  return { draft: { ...d, nodes: [...d.nodes, { id, x: Math.round(x), y: Math.round(y) }] }, id };
}

export function deleteNode(d: MapDraft, id: number): MapDraft {
  const tramVia: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(d.tramVia)) {
    const [a, b] = k.split('>').map(Number);
    if (a !== id && b !== id && !v.includes(id)) tramVia[k] = v;
  }
  const anchors = Object.fromEntries(Object.entries(d.anchors).filter(([, v]) => v !== id));
  return {
    nodes: d.nodes.filter((n) => n.id !== id),
    streets: d.streets.filter(([a, b]) => a !== id && b !== id),
    lines: d.lines.map((l) => ({ ...l, stops: collapse(l.stops.filter((s) => s !== id)) })),
    tramVia,
    anchors,
    schattenStarts: d.schattenStarts.filter((s) => s !== id),
    detectiveStarts: d.detectiveStarts.filter((s) => s !== id),
  };
}

/** Gleiche aufeinanderfolgende Halte zusammenfassen. */
const collapse = (stops: number[]) => stops.filter((s, i) => i === 0 || stops[i - 1] !== s);

export const hasStreet = (d: MapDraft, a: number, b: number) => d.streets.some((s) => sameStreet(s, a, b));

/** Straße zwischen a und b anlegen oder entfernen. */
export function toggleStreet(d: MapDraft, a: number, b: number): MapDraft {
  if (a === b) return d;
  return hasStreet(d, a, b)
    ? { ...d, streets: d.streets.filter((s) => !sameStreet(s, a, b)) }
    : { ...d, streets: [...d.streets, [a, b]] };
}

/** Feld als Halt ans Linienende anhängen – oder, wenn es schon Halt ist, herausnehmen. */
export function toggleLineStop(d: MapDraft, lineIndex: number, id: number): MapDraft {
  return {
    ...d,
    lines: d.lines.map((l, i) => {
      if (i !== lineIndex) return l;
      const stops = l.stops.includes(id) ? collapse(l.stops.filter((s) => s !== id)) : [...l.stops, id];
      return { ...l, stops };
    }),
  };
}

export function reverseLine(d: MapDraft, lineIndex: number): MapDraft {
  return { ...d, lines: d.lines.map((l, i) => (i === lineIndex ? { ...l, stops: [...l.stops].reverse() } : l)) };
}

const PREFIX: Record<LineTransport, string> = { tram: 'T', metro: 'M', seilbahn: 'S', faehre: 'F' };

export function addLine(d: MapDraft, transport: LineTransport): { draft: MapDraft; index: number } {
  const prefix = PREFIX[transport];
  const taken = new Set(d.lines.map((l) => l.name));
  let n = 1;
  while (taken.has(`${prefix}${n}`) || (transport === 'faehre' && n === 1 && taken.has('F'))) n++;
  const line: TransitLine = { name: `${prefix}${n}`, transport, stops: [] };
  // Neue Linie hinter die letzte ihrer Art (Reihenfolge Tram, Metro, Fähre bleibt erhalten)
  const order: LineTransport[] = ['tram', 'metro', 'faehre'];
  let index = d.lines.length;
  for (let i = d.lines.length - 1; i >= 0; i--) {
    if (order.indexOf(d.lines[i].transport) <= order.indexOf(transport)) {
      index = i + 1;
      break;
    }
    index = i;
  }
  const lines = [...d.lines.slice(0, index), line, ...d.lines.slice(index)];
  return { draft: { ...d, lines }, index };
}

export function removeLine(d: MapDraft, lineIndex: number): MapDraft {
  return { ...d, lines: d.lines.filter((_, i) => i !== lineIndex) };
}

export type StartKind = 'keins' | 'schatten' | 'detektiv';

export function startKind(d: MapDraft, id: number): StartKind {
  if (d.schattenStarts.includes(id)) return 'schatten';
  if (d.detectiveStarts.includes(id)) return 'detektiv';
  return 'keins';
}

export function setStart(d: MapDraft, id: number, kind: StartKind): MapDraft {
  const s = d.schattenStarts.filter((x) => x !== id);
  const det = d.detectiveStarts.filter((x) => x !== id);
  if (kind === 'schatten') s.push(id);
  if (kind === 'detektiv') det.push(id);
  return { ...d, schattenStarts: s, detectiveStarts: det };
}

/** Startfeld der Reihe nach: keins → Schatten → Detektiv → keins. */
export function cycleStart(d: MapDraft, id: number): MapDraft {
  const next: Record<StartKind, StartKind> = { keins: 'schatten', schatten: 'detektiv', detektiv: 'keins' };
  return setStart(d, id, next[startKind(d, id)]);
}

/** Felder neu durchnummerieren: zeilenweise von links oben (wie beim Generator). */
export function renumber(d: MapDraft): MapDraft {
  const band = 64;
  const order = [...d.nodes].sort((a, b) => Math.floor(a.y / band) - Math.floor(b.y / band) || a.x - b.x);
  const map = new Map(order.map((n, i) => [n.id, i + 1]));
  const m = (id: number) => map.get(id)!;
  const tramVia: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(d.tramVia)) {
    const [a, b] = k.split('>').map(Number);
    if (map.has(a) && map.has(b) && v.every((x) => map.has(x))) tramVia[`${m(a)}>${m(b)}`] = v.map(m);
  }
  return {
    nodes: order.map((n) => ({ ...n, id: m(n.id) })),
    streets: d.streets.map(([a, b]): [number, number] => [m(a), m(b)]),
    lines: d.lines.map((l) => ({ ...l, stops: l.stops.map(m) })),
    tramVia,
    anchors: Object.fromEntries(Object.entries(d.anchors).map(([k, v]) => [k, m(v)])),
    schattenStarts: d.schattenStarts.map(m),
    detectiveStarts: d.detectiveStarts.map(m),
  };
}

// ---------- Prüfung ----------

type XY = { x: number; y: number };
function segmentsCross(p1: XY, p2: XY, p3: XY, p4: XY): boolean {
  const o = (a: XY, b: XY, c: XY) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  return o(p1, p2, p3) !== o(p1, p2, p4) && o(p3, p4, p1) !== o(p3, p4, p2);
}

/**
 * Prüft den Entwurf. Fehler machen die Karte unspielbar, Hinweise betreffen Lesbarkeit und Spielspaß.
 */
export function validateDraft(d: MapDraft, data: MapData = draftToData(d)): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const err = (text: string, nodes: number[] = []) => issues.push({ level: 'fehler', text, nodes });
  const hint = (text: string, nodes: number[] = []) => issues.push({ level: 'hinweis', text, nodes });
  const pos = new Map(d.nodes.map((n) => [n.id, n]));
  const adj = streetAdjacency(d);

  if (d.nodes.length < 10) err(`Nur ${d.nodes.length} Felder – das ist zu wenig für ein Spiel.`);

  // Straßennetz
  const noStreet = d.nodes.filter((n) => adj.get(n.id)!.length === 0).map((n) => n.id);
  if (noStreet.length) err(`${noStreet.length === 1 ? 'Feld' : 'Felder'} ohne Straße: ${noStreet.join(', ')}`, noStreet);
  const deadEnds = d.nodes.filter((n) => adj.get(n.id)!.length === 1).map((n) => n.id);
  if (deadEnds.length) hint(`Sackgasse (nur eine Straße): ${deadEnds.join(', ')}`, deadEnds);

  if (d.nodes.length) {
    const seen = new Set([d.nodes[0].id]);
    const queue = [d.nodes[0].id];
    while (queue.length) for (const v of adj.get(queue.shift()!) ?? []) if (!seen.has(v)) (seen.add(v), queue.push(v));
    const cut = d.nodes.filter((n) => !seen.has(n.id) && adj.get(n.id)!.length > 0).map((n) => n.id);
    if (cut.length) err(`Straßennetz zerfällt – nicht mit dem Rad erreichbar: ${cut.join(', ')}`, cut);
  }

  const crossings: number[] = [];
  const crossText: string[] = [];
  for (let i = 0; i < d.streets.length; i++) {
    for (let j = i + 1; j < d.streets.length; j++) {
      const [a, b] = d.streets[i];
      const [c, e] = d.streets[j];
      if (a === c || a === e || b === c || b === e) continue;
      if (segmentsCross(pos.get(a)!, pos.get(b)!, pos.get(c)!, pos.get(e)!)) {
        crossings.push(a, b, c, e);
        crossText.push(`${a}–${b} × ${c}–${e}`);
      }
    }
  }
  if (crossText.length) hint(`Straßen kreuzen sich ohne Feld: ${crossText.slice(0, 6).join(', ')}${crossText.length > 6 ? ' …' : ''}`, crossings);

  // Lage der Felder
  const close: number[] = [];
  for (let i = 0; i < d.nodes.length; i++) {
    for (let j = i + 1; j < d.nodes.length; j++) {
      const [p, q] = [d.nodes[i], d.nodes[j]];
      if (Math.hypot(p.x - q.x, p.y - q.y) < MIN_NODE_DISTANCE) close.push(p.id, q.id);
    }
  }
  if (close.length) hint(`Felder liegen zu dicht beieinander: ${[...new Set(close)].join(', ')}`, close);
  const wet = d.nodes.filter((n) => inWater([n.x, n.y])).map((n) => n.id);
  if (wet.length) hint(`Feld im Wasser: ${wet.join(', ')}`, wet);
  const inZone = d.nodes.filter((n) => ZONES.some((z) => inShape([n.x, n.y], z.shape))).map((n) => n.id);
  if (inZone.length) hint(`Feld in Park/Gelände: ${inZone.join(', ')}`, inZone);

  // Linien
  const hasStreetFn = (a: number, b: number) => adj.get(a)?.includes(b) ?? false;
  for (const l of d.lines) {
    if (l.stops.length < 2) err(`Linie ${l.name} hat weniger als zwei Halte.`, l.stops);
    if (new Set(l.stops).size !== l.stops.length) hint(`Linie ${l.name} hält mehrmals am selben Feld.`, l.stops);
  }
  const tram = data.edges.filter((e) => e.transport === 'tram');
  const offRoad = tram.filter((e) => !e.via?.length && !hasStreetFn(e.a, e.b));
  if (offRoad.length) {
    hint(`Tram ohne Straße (kein Straßenweg gefunden): ${offRoad.map((e) => `${e.a}–${e.b}`).join(', ')}`, offRoad.flatMap((e) => [e.a, e.b]));
  }
  const tramStops = new Set(tram.flatMap((e) => [e.a, e.b]));
  const passed = tram.flatMap((e) => (e.via ?? []).filter((v) => tramStops.has(v)));
  if (passed.length) hint(`Tram fährt an Tramhalten vorbei, ohne zu halten: ${[...new Set(passed)].join(', ')}`, passed);

  // Startfelder
  if (d.schattenStarts.length < 1) err('Kein Startfeld für den Schatten.');
  else if (d.schattenStarts.length < 5) hint(`Nur ${d.schattenStarts.length} Startfelder für den Schatten – leicht zu erraten.`);
  if (d.detectiveStarts.length < MAX_DETECTIVES) {
    err(`Mindestens ${MAX_DETECTIVES} Startfelder für Detektive nötig (jetzt ${d.detectiveStarts.length}).`);
  }
  const nearby = d.detectiveStarts.filter((s) => d.schattenStarts.some((t) => adj.get(t)?.includes(s)));
  if (nearby.length) hint(`Detektiv-Start direkt neben einem Schatten-Start: ${nearby.join(', ')}`, nearby);

  return issues;
}
