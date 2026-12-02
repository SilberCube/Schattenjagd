import { buildGameMap } from './mapData';
import type { MapData } from './mapData';
import * as felsenburg from './felsenburg.data';
import * as nebelhafen from './nebelhafen.data';
import * as nebelinsel from './nebelinsel.data';
import type { CityId, GameMap } from './types';

type DataModule = typeof nebelhafen;

const dataOf = (m: DataModule, city: CityId): MapData => ({
  city,
  nodes: m.NODES,
  edges: m.EDGES,
  lines: m.LINES,
  anchors: m.ANCHORS,
  schattenStarts: m.SCHATTEN_STARTS,
  detectiveStarts: m.DETECTIVE_STARTS,
});

/** Die Kartendaten von Nebelhafen (Grundlage für Spiel und Karten-Editor). */
export const NEBELHAFEN_DATA: MapData = dataOf(nebelhafen, 'nebelhafen');
export const NEBELINSEL_DATA: MapData = dataOf(nebelinsel, 'nebelinsel');
export const FELSENBURG_DATA: MapData = dataOf(felsenburg, 'felsenburg');

/**
 * Nebelhafen – Hafenstadt mit 150 Feldern, erzeugt von generator.ts (`npm run map`),
 * ggf. nachbearbeitet mit dem Karten-Editor.
 * Fluss „Nebel" mit wenigen Brücken, Tram auf den Straßen, Metro als schnelle Querverbindung,
 * Fähre den Fluss entlang (nur mit Schattenticket).
 */
export function buildMap(): GameMap {
  return buildGameMap(NEBELHAFEN_DATA, 'Nebelhafen');
}

export const ANCHORS = nebelhafen.ANCHORS;
export const NEBELHAFEN = buildMap();
/** Nebelinsel – 80 Felder, kurze Partien: Inselbahn, Grubenbahn, Küstenfähre. */
export const NEBELINSEL = buildGameMap(NEBELINSEL_DATA, 'Nebelinsel');
/** Felsenburg – Bergstadt mit Seilbahn, Wildbach und Klarsee. */
export const FELSENBURG = buildGameMap(FELSENBURG_DATA, 'Felsenburg');

/** Die mitgelieferten Karten, mit Kurzbeschreibung für die Kartenwahl. */
export const CITY_MAPS: { id: CityId; map: GameMap; blurb: string }[] = [
  { id: 'nebelhafen', map: NEBELHAFEN, blurb: 'Hafenstadt am Fluss · 150 Felder · Metro' },
  { id: 'nebelinsel', map: NEBELINSEL, blurb: 'Kleine Insel · 80 Felder · kurze Partie' },
  { id: 'felsenburg', map: FELSENBURG, blurb: 'Bergstadt · 120 Felder · Seilbahn' },
];

/** Mitgelieferte Karte anhand des Namens (Spielstände, Online-Räume). */
export function builtinMap(name: string): GameMap | null {
  return CITY_MAPS.find((c) => c.map.name === name)?.map ?? null;
}
