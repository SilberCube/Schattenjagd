import type { Edge, GameMap, MapNode, Transport } from '../game';

export type P = { x: number; y: number };

/** Quadratische Bézierkurve: Start a, Kontrollpunkt c, Ende b. */
export interface Curve {
  a: P;
  c: P;
  b: P;
}

/** Halbe Breite der gezeichneten Linie inkl. weißem Rand (siehe TransitLayer). */
const LINE_HALF_WIDTH: Record<Transport, number> = { rad: 6.75, tram: 4.5, metro: 6, faehre: 2.75 };
/** Sichtbare Lücke zwischen Linie und fremder Station. */
export const GAP = 2;
/** Abstand, den Linien zum Kartenrand halten. */
const EDGE_MARGIN = 22;

/** Sichtbarer Radius einer Station (wie in Board.tsx gezeichnet, inkl. Rand). */
export function stationRadius(map: GameMap, id: number): number {
  const types = new Set(map.adjacency[id].map((c) => c.transport));
  if (types.has('metro')) return 20 + 5 + 1.75;
  if (types.has('tram')) return 17 + 2;
  return 15 + 1;
}

export const at = ({ a, c, b }: Curve, t: number): P => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
});

function curveWithBend(a: P, b: P, bend: number): Curve {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const k = bend * len;
  return { a, b, c: { x: (a.x + b.x) / 2 - (dy / len) * k, y: (a.y + b.y) / 2 + (dx / len) * k } };
}

/**
 * Kleinste Lücke zwischen der gezeichneten Linie und einer fremden Station
 * (Stationen außer Start und Ziel). Verlässt die Linie die Karte, ist das Ergebnis -Infinity.
 */
export function stationGap(e: Edge, cv: Curve, map: GameMap): number {
  const half = LINE_HALF_WIDTH[e.transport];
  let min = Infinity;
  for (let i = 1; i < 48; i++) {
    const p = at(cv, i / 48);
    if (p.x < EDGE_MARGIN || p.y < EDGE_MARGIN || p.x > map.width - EDGE_MARGIN || p.y > map.height - EDGE_MARGIN)
      return -Infinity;
    for (const n of map.nodes) {
      if (n.id === e.a || n.id === e.b) continue;
      min = Math.min(min, Math.hypot(p.x - n.x, p.y - n.y) - stationRadius(map, n.id) - half);
    }
  }
  return min;
}

/** Leichte, feste Krümmung je Straße/Tram, damit das Netz organisch wirkt. */
function styleBend(e: Edge): number {
  if (e.transport === 'metro' || e.transport === 'faehre') return 0;
  const h = (e.a * 73 + e.b * 151 + (e.transport === 'tram' ? 29 : 0)) % 7;
  return (h - 3) * 0.028; // -0.084 … +0.084
}

const BEND_STEPS = Array.from({ length: 30 }, (_, i) => (i + 1) * 0.025); // bis 0,75

/**
 * Kurve einer Verbindung. Tram, Metro und Fähre überspringen Stationen (Expresslinien) –
 * damit niemand glaubt, sie hielten dort, weichen sie solchen Stationen im Bogen aus
 * (so wenig gekrümmt wie möglich).
 */
export function curveOf(e: Edge, pos: Map<number, MapNode>, map: GameMap): Curve {
  const a = pos.get(e.a)!;
  const b = pos.get(e.b)!;
  const base = curveWithBend(a, b, styleBend(e));
  if (e.transport === 'rad') return base;

  let best = base;
  let bestGap = stationGap(e, base, map);
  if (bestGap >= GAP) return base;
  for (const step of BEND_STEPS) {
    for (const bend of [step, -step]) {
      const cv = curveWithBend(a, b, bend);
      const gap = stationGap(e, cv, map);
      if (gap >= GAP) return cv;
      if (gap > bestGap) {
        best = cv;
        bestGap = gap;
      }
    }
  }
  return best;
}
