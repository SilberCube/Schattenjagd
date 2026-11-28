import { MAP_HEIGHT, MAP_WIDTH, riverCenterY } from './geography';
import { ANCHORS, DETECTIVE_STARTS, EDGES, LINES, NODES, SCHATTEN_STARTS } from './nebelhafen.data';
import type { Connection, GameMap } from './types';

/**
 * Nebelhafen – Hafenstadt mit 150 Feldern, erzeugt von generator.ts (`npm run map`).
 * Fluss „Nebel" mit wenigen Brücken, Tram auf den Straßen, Metro als schnelle Querverbindung,
 * Fähre den Fluss entlang (nur mit Schattenticket).
 */
export function buildMap(): GameMap {
  const adjacency: Record<number, Connection[]> = {};
  for (const n of NODES) adjacency[n.id] = [];
  for (const e of EDGES) {
    adjacency[e.a].push({ to: e.b, transport: e.transport });
    adjacency[e.b].push({ to: e.a, transport: e.transport });
  }
  const river: [number, number][] = [];
  for (let x = -20; x <= MAP_WIDTH; x += 20) river.push([x, riverCenterY(x)]);

  return {
    name: 'Nebelhafen',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    nodes: NODES,
    edges: EDGES,
    adjacency,
    schattenStarts: SCHATTEN_STARTS,
    detectiveStarts: DETECTIVE_STARTS,
    river,
    lines: LINES,
  };
}

export { ANCHORS };
export const NEBELHAFEN = buildMap();
