import { geoOf } from './cities';
import { inShape } from './geography';
import type { GameMap } from './types';

/** Das Viertel eines Feldes mit Präposition („in der Altstadt"). */
export function districtOf(map: GameMap, nodeId: number): string {
  const n = map.nodes.find((x) => x.id === nodeId);
  if (!n) return 'irgendwo';
  const d = geoOf(map).districtAt([n.x, n.y]);
  return d.at ?? `im ${d.name}`;
}

/** Wo ein Feld liegt, als Ortsangabe für Meldungen: Wahrzeichen in der Nähe, sonst das Viertel. */
export function placeOf(map: GameMap, nodeId: number): string {
  const n = map.nodes.find((x) => x.id === nodeId);
  if (!n) return `bei Feld ${nodeId}`;
  const zone = geoOf(map).zones.find((z) => z.at && inShape([n.x, n.y], z.shape, 25));
  if (zone?.at) return zone.at;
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
