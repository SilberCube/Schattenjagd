import { ZONES, districtAt, inShape } from './geography';
import type { GameMap } from './types';

/** Wahrzeichen mit passender Präposition („am Hauptbahnhof"). */
const ZONE_AT: Record<string, string> = {
  stadtpark: 'im Stadtpark',
  burg: 'am Burgberg',
  rennbahn: 'an der Rennbahn',
  friedhof: 'am Alten Friedhof',
  kirmes: 'auf der Festwiese',
  hafen: 'im Containerhafen',
  bahnhof: 'am Hauptbahnhof',
  markt: 'auf dem Marktplatz',
  stadion: 'am Stadion',
  uni: 'an der Universität',
  muehle: 'an der Windmühle',
  suedpark: 'im Südpark',
};

const DISTRICT_AT: Record<string, string> = {
  Westend: 'im Westend',
  Burgviertel: 'im Burgviertel',
  Universitätsviertel: 'im Universitätsviertel',
  Altstadt: 'in der Altstadt',
  Nordstadt: 'in der Nordstadt',
  Parkviertel: 'im Parkviertel',
  Bahnhofsviertel: 'im Bahnhofsviertel',
  Gartenstadt: 'in der Gartenstadt',
  Ostend: 'im Ostend',
  Kanalviertel: 'im Kanalviertel',
  Südstadt: 'in der Südstadt',
  Neustadt: 'in der Neustadt',
  Werft: 'an der Werft',
  Vorstadt: 'in der Vorstadt',
  Hafenviertel: 'im Hafenviertel',
};

/** Das Viertel eines Feldes mit Präposition („in der Altstadt"). */
export function districtOf(map: GameMap, nodeId: number): string {
  const n = map.nodes.find((x) => x.id === nodeId);
  if (!n) return 'irgendwo in der Stadt';
  const d = districtAt([n.x, n.y]);
  return DISTRICT_AT[d.name] ?? `im ${d.name}`;
}

/** Wo ein Feld liegt, als Ortsangabe für Meldungen: Wahrzeichen in der Nähe, sonst das Viertel. */
export function placeOf(map: GameMap, nodeId: number): string {
  const n = map.nodes.find((x) => x.id === nodeId);
  if (!n) return `bei Feld ${nodeId}`;
  const zone = ZONES.find((z) => inShape([n.x, n.y], z.shape, 25));
  if (zone && ZONE_AT[zone.id]) return ZONE_AT[zone.id];
  return districtOf(map, nodeId);
}

const HEADLINES: ((place: string) => string)[] = [
  (p) => `Schatten ${p} gesichtet!`,
  (p) => `Zeugen melden: Verdächtiger ${p}!`,
  (p) => `Unheimliche Gestalt ${p} gesehen!`,
  (p) => `Polizei alarmiert – Schatten ${p}!`,
];

/** Schlagzeile für das Auftauchen des Schattens (wechselt mit der Runde). */
export function sightingHeadline(map: GameMap, nodeId: number, round: number): string {
  return HEADLINES[round % HEADLINES.length](placeOf(map, nodeId));
}
