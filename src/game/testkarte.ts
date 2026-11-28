import type { Connection, Edge, GameMap, MapNode, Transport } from './types';

/**
 * Testkarte (alte Nebelhafen-Karte) mit 60 Feldern – nur für die Engine-Tests.
 * Bewusst unverändert, damit die Tests feste Feldnummern nutzen können.
 * (10 Spalten × 6 Reihen).
 * Ein Fluss trennt Nord (Reihen 0–2) und Süd (Reihen 3–5).
 *
 * Besonderheiten für spannende Züge:
 * - Nur drei Rad-Brücken (Spalten 1, 4, 8) über den Fluss.
 * - Metro-Knoten 25 und 27 („Zentrale" und „Ostkreuz") verbinden die ganze Stadt.
 * - Die Fähre fährt im Zickzack über den Fluss – nur mit Schattenticket nutzbar.
 * - Tram-Diagonale T5 quert die Stadt von Südwest nach Nordost.
 */

const COLS = 10;
const ROWS = 6;
const RIVER_BETWEEN = 2; // Fluss zwischen Reihe 2 und 3

/** Gesamtbreite inkl. Hafen/Meer am Ostrand. */
export const MAP_WIDTH = 1100;
const RIVER_BASE_Y = (70 + RIVER_BETWEEN * 110 + 70 + (RIVER_BETWEEN + 1) * 110 + 20) / 2;

/** Mittellinie des Flusses an Stelle x. */
export function riverCenterY(x: number): number {
  return RIVER_BASE_Y + Math.sin(x / 120) * 14;
}

/** Halbe Flussbreite an Stelle x (leicht schwankend). */
export function riverHalfWidth(x: number): number {
  return 25 + Math.sin(x / 90 + 1) * 4;
}

/** Feld-ID aus Reihe/Spalte. */
export const nodeId = (r: number, c: number) => r * COLS + c + 1;

function jitter(id: number, axis: number): number {
  const v = Math.sin(id * 12.9898 + axis * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1; // [-1, 1)
}

const nodes: MapNode[] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const id = nodeId(r, c);
    nodes.push({
      id,
      x: Math.round(80 + c * 95 + jitter(id, 1) * 22),
      y: Math.round(70 + r * 110 + (r > RIVER_BETWEEN ? 20 : 0) + jitter(id, 2) * 20),
    });
  }
}

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// --- Rad: Gitter mit Lücken (Parks, Blöcke) und wenigen Brücken ---
const BRIDGE_COLS = new Set([1, 4, 8]);
const REMOVED_RAD = new Set([
  key(nodeId(0, 4), nodeId(0, 5)),
  key(nodeId(1, 7), nodeId(1, 8)),
  key(nodeId(4, 2), nodeId(4, 3)),
  key(nodeId(5, 6), nodeId(5, 7)),
  key(nodeId(0, 6), nodeId(1, 6)),
  key(nodeId(3, 5), nodeId(4, 5)),
  key(nodeId(4, 8), nodeId(5, 8)),
]);
const DIAGONAL_RAD: [number, number][] = [
  [nodeId(0, 2), nodeId(1, 3)],
  [nodeId(1, 5), nodeId(2, 6)],
  [nodeId(3, 6), nodeId(4, 7)],
  [nodeId(4, 3), nodeId(5, 4)],
  [nodeId(3, 0), nodeId(4, 1)],
];

const radPairs: [number, number][] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    if (c < COLS - 1) radPairs.push([nodeId(r, c), nodeId(r, c + 1)]);
    if (r < ROWS - 1) {
      const crossesRiver = r === RIVER_BETWEEN;
      if (!crossesRiver || BRIDGE_COLS.has(c)) radPairs.push([nodeId(r, c), nodeId(r + 1, c)]);
    }
  }
}
radPairs.push(...DIAGONAL_RAD);

// --- Linien (aufeinanderfolgende Halte sind verbunden) ---
const LINES: { transport: Transport; name: string; stops: number[] }[] = [
  { transport: 'tram', name: 'T1', stops: [11, 13, 16, 18, 20] },
  { transport: 'tram', name: 'T2', stops: [41, 44, 46, 48, 50] },
  { transport: 'tram', name: 'T3', stops: [3, 13, 23, 33, 53] },
  { transport: 'tram', name: 'T4', stops: [8, 28, 38, 58] },
  { transport: 'tram', name: 'T5', stops: [52, 43, 35, 26, 17, 9] },
  { transport: 'metro', name: 'M1', stops: [1, 25, 46, 60] },
  { transport: 'metro', name: 'M2', stops: [10, 27, 42, 51] },
  { transport: 'metro', name: 'M3', stops: [21, 25, 27, 30] },
  { transport: 'faehre', name: 'F', stops: [21, 32, 24, 36, 27, 39, 30] },
];

export function buildMap(): GameMap {
  const edges: Edge[] = [];
  const seen = new Set<string>();
  const add = (a: number, b: number, transport: Transport) => {
    const k = `${key(a, b)}:${transport}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push({ a, b, transport });
  };

  for (const [a, b] of radPairs) if (!REMOVED_RAD.has(key(a, b))) add(a, b, 'rad');
  for (const line of LINES) {
    for (let i = 0; i < line.stops.length - 1; i++) add(line.stops[i], line.stops[i + 1], line.transport);
  }

  const adjacency: Record<number, Connection[]> = {};
  for (const n of nodes) adjacency[n.id] = [];
  for (const e of edges) {
    adjacency[e.a].push({ to: e.b, transport: e.transport });
    adjacency[e.b].push({ to: e.a, transport: e.transport });
  }

  const river: [number, number][] = [];
  for (let x = -20; x <= MAP_WIDTH; x += 20) river.push([x, riverCenterY(x)]);

  return {
    name: 'Testkarte',
    width: MAP_WIDTH,
    height: 720,
    nodes,
    edges,
    adjacency,
    schattenStarts: [5, 14, 19, 32, 39, 47, 54, 57],
    detectiveStarts: [2, 7, 12, 20, 24, 29, 35, 41, 45, 49, 52, 59],
    river,
  };
}

export const LINE_DEFINITIONS = LINES;
export const TESTKARTE = buildMap();
