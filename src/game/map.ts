import { buildGameMap } from './mapData';
import type { MapData } from './mapData';
import { ANCHORS, DETECTIVE_STARTS, EDGES, LINES, NODES, SCHATTEN_STARTS } from './nebelhafen.data';
import type { GameMap } from './types';

/** Die Kartendaten von Nebelhafen (Grundlage für Spiel und Karten-Editor). */
export const NEBELHAFEN_DATA: MapData = {
  nodes: NODES,
  edges: EDGES,
  lines: LINES,
  anchors: ANCHORS,
  schattenStarts: SCHATTEN_STARTS,
  detectiveStarts: DETECTIVE_STARTS,
};

/**
 * Nebelhafen – Hafenstadt mit 150 Feldern, erzeugt von generator.ts (`npm run map`),
 * ggf. nachbearbeitet mit dem Karten-Editor.
 * Fluss „Nebel" mit wenigen Brücken, Tram auf den Straßen, Metro als schnelle Querverbindung,
 * Fähre den Fluss entlang (nur mit Schattenticket).
 */
export function buildMap(): GameMap {
  return buildGameMap(NEBELHAFEN_DATA, 'Nebelhafen');
}

export { ANCHORS };
export const NEBELHAFEN = buildMap();
