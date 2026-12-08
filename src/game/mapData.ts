/**
 * Kartendaten als reine Daten (ohne Nachbarschaftsliste) – so wie sie in nebelhafen.data.ts
 * stehen, vom Karten-Editor exportiert oder in einem Spielstand mitgespeichert werden.
 * Läuft auch unter Node (npm run map, Vite-Plugin), daher Imports mit .ts-Endung.
 */
import { cityGeo, cityIdFromName, isCityId } from './cities.ts';
import { riverCenterY } from './geography.ts';
import type { CityId, Connection, Edge, GameMap, MapNode, TransitLine } from './types.ts';

export interface MapData {
  /** Stadt (Geografie und Regeln); fehlt = aus dem Namen oder Nebelhafen */
  city?: CityId;
  nodes: MapNode[];
  edges: Edge[];
  lines: TransitLine[];
  anchors: Record<string, number>;
  schattenStarts: number[];
  detectiveStarts: number[];
}

/** Baut aus Kartendaten die Spielkarte. */
export function buildGameMap(data: MapData, name: string): GameMap {
  const adjacency: Record<number, Connection[]> = {};
  for (const n of data.nodes) adjacency[n.id] = [];
  for (const e of data.edges) {
    adjacency[e.a].push({ to: e.b, transport: e.transport });
    adjacency[e.b].push({ to: e.a, transport: e.transport });
  }
  const city: CityId = data.city ?? cityIdFromName(name) ?? 'nebelhafen';
  const geo = cityGeo(city);
  const river: [number, number][] = [];
  if (city === 'nebelhafen') for (let x = -20; x <= geo.width; x += 20) river.push([x, riverCenterY(x)]);
  return {
    name,
    city,
    width: geo.width,
    height: geo.height,
    nodes: data.nodes,
    edges: data.edges,
    adjacency,
    schattenStarts: data.schattenStarts,
    detectiveStarts: data.detectiveStarts,
    river,
    lines: data.lines,
  };
}

/** Kurzer Fingerabdruck der Kartendaten (für Bild-Cache und Spielstände). */
export function mapHash(data: MapData): string {
  const s = JSON.stringify([data.nodes, data.edges, data.lines, data.schattenStarts, data.detectiveStarts]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const TRANSPORTS = new Set(['rad', 'tram', 'metro', 'seilbahn', 'faehre']);
const isInt = (v: unknown): v is number => Number.isInteger(v);
const isIntArr = (v: unknown): v is number[] => Array.isArray(v) && v.every(isInt);

/**
 * Prüft, ob unbekannte Daten (Datei-Import, Anfrage an den Dev-Server) gültige Kartendaten sind.
 * Liefert die bereinigten Daten oder wirft einen Fehler mit verständlicher Meldung.
 */
export function parseMapData(raw: unknown): MapData {
  const fail = (msg: string): never => {
    throw new Error(`Keine gültige Karte: ${msg}`);
  };
  if (!raw || typeof raw !== 'object') fail('kein Objekt');
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.nodes) || r.nodes.length === 0) fail('Felder fehlen');
  const nodes: MapNode[] = (r.nodes as unknown[]).map((n) => {
    const o = n as Record<string, unknown>;
    if (!o || !isInt(o.id) || typeof o.x !== 'number' || typeof o.y !== 'number') fail('Feld ohne id/x/y');
    return { id: o.id as number, x: Math.round(o.x as number), y: Math.round(o.y as number) };
  });
  const ids = new Set(nodes.map((n) => n.id));
  if (ids.size !== nodes.length) fail('Feldnummer doppelt');
  const known = (id: number) => ids.has(id) || fail(`Feld ${id} existiert nicht`);
  if (!Array.isArray(r.edges)) fail('Verbindungen fehlen');
  const edges: Edge[] = (r.edges as unknown[]).map((e) => {
    const o = e as Record<string, unknown>;
    if (!o || !isInt(o.a) || !isInt(o.b) || !TRANSPORTS.has(o.transport as string)) fail('ungültige Verbindung');
    known(o.a as number);
    known(o.b as number);
    const edge: Edge = { a: o.a as number, b: o.b as number, transport: o.transport as Edge['transport'] };
    if (o.via !== undefined) {
      if (!isIntArr(o.via)) fail('ungültiges via');
      (o.via as number[]).forEach(known);
      if ((o.via as number[]).length) edge.via = o.via as number[];
    }
    return edge;
  });
  const lines: TransitLine[] = Array.isArray(r.lines)
    ? (r.lines as unknown[]).map((l) => {
        const o = l as Record<string, unknown>;
        if (!o || typeof o.name !== 'string' || !['tram', 'metro', 'seilbahn', 'faehre'].includes(o.transport as string) || !isIntArr(o.stops)) {
          fail('ungültige Linie');
        }
        (o.stops as number[]).forEach(known);
        return { name: (o.name as string).slice(0, 12), transport: o.transport as TransitLine['transport'], stops: o.stops as number[] };
      })
    : [];
  const anchors: Record<string, number> = {};
  if (r.anchors && typeof r.anchors === 'object') {
    for (const [k, v] of Object.entries(r.anchors as Record<string, unknown>)) if (isInt(v) && ids.has(v)) anchors[k] = v;
  }
  if (!isIntArr(r.schattenStarts) || !isIntArr(r.detectiveStarts)) fail('Startfelder fehlen');
  if (!(r.schattenStarts as number[]).length || !(r.detectiveStarts as number[]).length) fail('Startfelder fehlen');
  (r.schattenStarts as number[]).forEach(known);
  (r.detectiveStarts as number[]).forEach(known);
  if (r.city !== undefined && !isCityId(r.city)) fail('unbekannte Stadt');
  return {
    ...(r.city !== undefined ? { city: r.city as CityId } : {}),
    nodes,
    edges,
    lines,
    anchors,
    schattenStarts: r.schattenStarts as number[],
    detectiveStarts: r.detectiveStarts as number[],
  };
}

/** Quelltext von nebelhafen.data.ts. `edited`: Karte stammt aus dem Editor, nicht vom Generator. */
export function serializeMapData(m: MapData, edited: boolean): string {
  const json = (v: unknown) => JSON.stringify(v);
  const head = edited
    ? '// BEARBEITET mit dem Karten-Editor. `npm run map` würde diese Änderungen überschreiben (nur mit --force).'
    : '// AUTOMATISCH ERZEUGT mit `npm run map` (scripts/generate-map.ts) – nicht von Hand ändern.';
  return `${head}
import type { Edge, MapNode, TransitLine } from './types';

/** true = mit dem Karten-Editor bearbeitet (dann prüft der Test nicht mehr gegen den Generator). */
export const EDITED = ${edited};

export const NODES: MapNode[] = ${json(m.nodes)};

export const EDGES: Edge[] = [
${m.edges.map((e) => '  ' + json(e)).join(',\n')},
];

export const LINES: TransitLine[] = ${json(m.lines)};

/** Feldnummern markanter Orte. */
export const ANCHORS: Record<string, number> = ${json(m.anchors)};

export const SCHATTEN_STARTS = ${json(m.schattenStarts)};
export const DETECTIVE_STARTS = ${json(m.detectiveStarts)};
`;
}

/** Kartendaten einer Spielkarte (Umkehrung von buildGameMap). */
export function mapDataOf(map: GameMap): MapData {
  return {
    ...(map.city ? { city: map.city } : {}),
    nodes: map.nodes,
    edges: map.edges,
    lines: map.lines ?? [],
    anchors: {},
    schattenStarts: map.schattenStarts,
    detectiveStarts: map.detectiveStarts,
  };
}
