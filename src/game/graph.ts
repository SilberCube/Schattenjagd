import type { GameMap } from './types';

/** Kürzeste Zahl von Feldern zwischen zwei Haltestellen (egal mit welchem Verkehrsmittel). */
export function hopsBetween(map: GameMap, from: number, to: number): number {
  if (from === to) return 0;
  const seen = new Set([from]);
  let frontier = [from];
  for (let d = 1; frontier.length; d++) {
    const next: number[] = [];
    for (const id of frontier) {
      for (const c of map.adjacency[id] ?? []) {
        if (c.to === to) return d;
        if (!seen.has(c.to)) {
          seen.add(c.to);
          next.push(c.to);
        }
      }
    }
    frontier = next;
  }
  return Infinity;
}
