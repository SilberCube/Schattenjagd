import { geoOf, inWaterOf } from '../game';
import type { Edge, GameMap, MapNode, Transport } from '../game';

export type P = { x: number; y: number };

/** Abstand nebeneinanderliegender Tramspuren auf einer Straße. */
const TRAM_LANE = 4.2;

/**
 * Alle Tramverbindungen als Spur entlang der Straßen. Teilen sich mehrere Linien einen
 * Straßenabschnitt, liegen ihre Spuren nebeneinander (für Stadtplan und Modellstadt gleich).
 */
export function tramTracks(map: GameMap, roads = roadCurves(map)): { e: Edge; pts: P[] }[] {
  const tramEdges = map.edges.filter((e) => e.transport === 'tram');
  const lanes = new Map<string, Edge[]>();
  for (const e of tramEdges) {
    const path = [e.a, ...(e.via ?? []), e.b];
    for (let i = 0; i < path.length - 1; i++) {
      const k = pairKey(path[i], path[i + 1]);
      lanes.set(k, [...(lanes.get(k) ?? []), e]);
    }
  }
  return tramEdges.map((e) => ({
    e,
    pts: tramPolyline(e, roads, (a, b) => {
      const list = lanes.get(pairKey(a, b)) ?? [e];
      const i = list.indexOf(e);
      return (i - (list.length - 1) / 2) * TRAM_LANE;
    }),
  }));
}

/**
 * Bézierkurve: Start a, Kontrollpunkt c, Ende b (quadratisch).
 * Mit c2 kubisch (S-Kurve) – nur für Metro/Fähre, wenn ein einfacher Bogen nicht reicht.
 */
export interface Curve {
  a: P;
  c: P;
  b: P;
  c2?: P;
}

/** SVG-Pfad der Kurve. */
export const curvePath = ({ a, c, b, c2 }: Curve) =>
  c2
    ? `M${a.x} ${a.y} C${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${b.x} ${b.y}`
    : `M${a.x} ${a.y} Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;

/** Halbe Breite der gezeichneten Linie inkl. weißem Rand (siehe TransitLayer). */
const LINE_HALF_WIDTH: Record<Transport, number> = { rad: 6.75, tram: 4.5, metro: 6, seilbahn: 4, faehre: 2.75 };
/** Sichtbare Lücke zwischen Linie und fremder Station. */
export const GAP = 2;
/** Abstand, den Linien zum Kartenrand halten. */
const EDGE_MARGIN = 22;
/** Halbe Breite einer Straße (Rand) – Gebäude halten mehr Abstand. */
export const ROAD_HALF = 6.75;

/** Sichtbarer Radius eines Stationsschilds (wie in Board.tsx gezeichnet). */
export function stationRadius(map: GameMap, id: number): number {
  const types = new Set(map.adjacency[id].map((c) => c.transport));
  return types.has('metro') || types.has('seilbahn') ? 22 : 18;
}

export const at = ({ a, c, b, c2 }: Curve, t: number): P => {
  const u = 1 - t;
  if (c2) {
    return {
      x: u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * c2.x + t ** 3 * b.x,
      y: u ** 3 * a.y + 3 * u * u * t * c.y + 3 * u * t * t * c2.y + t ** 3 * b.y,
    };
  }
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
};

/** Richtung (normiert) der Kurve bei t. */
export const tangentAt = ({ a, c, b }: Curve, t: number): P => {
  const x = 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x);
  const y = 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y);
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};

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
  const pts: P[] = [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 1; i < 48; i++) {
    const p = at(cv, i / 48);
    if (p.x < EDGE_MARGIN || p.y < EDGE_MARGIN || p.x > map.width - EDGE_MARGIN || p.y > map.height - EDGE_MARGIN)
      return -Infinity;
    pts.push(p);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  // Nur Stationen nahe der Kurve können die Lücke unter GAP drücken; weiter entfernte
  // ändern das Ergebnis der Vergleiche nicht (spart im Editor beim Ziehen viel Zeit).
  const reach = 22 + half + GAP + 1;
  const radius = stationRadii(map);
  let min = Infinity;
  for (const n of map.nodes) {
    if (n.id === e.a || n.id === e.b) continue;
    if (n.x < x0 - reach || n.x > x1 + reach || n.y < y0 - reach || n.y > y1 + reach) continue;
    const r = radius.get(n.id)!;
    for (const p of pts) min = Math.min(min, Math.hypot(p.x - n.x, p.y - n.y) - r - half);
  }
  return min;
}

const radiiCache = new WeakMap<GameMap, Map<number, number>>();
function stationRadii(map: GameMap): Map<number, number> {
  let m = radiiCache.get(map);
  if (!m) {
    m = new Map(map.nodes.map((n) => [n.id, stationRadius(map, n.id)]));
    radiiCache.set(map, m);
  }
  return m;
}

/** Leichte, feste Krümmung je Straße, damit das Netz organisch wirkt (nicht über Brücken). */
function styleBend(e: Edge, a: P, b: P, map: GameMap): number {
  if (e.transport !== 'rad') return 0;
  const { inRiver } = geoOf(map);
  for (let t = 0.1; t < 1; t += 0.1) if (inRiver([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t], 4)) return 0;
  const h = (e.a * 73 + e.b * 151) % 9;
  return (h - 4) * 0.025; // -0.1 … +0.1
}

const BEND_STEPS = Array.from({ length: 30 }, (_, i) => (i + 1) * 0.025); // bis 0,75

/**
 * Kurve einer direkten Verbindung (Straße, Metro, Fähre). Metro und Fähre überspringen
 * Stationen – damit niemand glaubt, sie hielten dort, weichen sie solchen Stationen im Bogen aus.
 * (Die Tram fährt dagegen die Straßen entlang, siehe tramPolyline.)
 */
export function curveOf(e: Edge, pos: Map<number, MapNode>, map: GameMap): Curve {
  const a = pos.get(e.a)!;
  const b = pos.get(e.b)!;
  const base = curveWithBend(a, b, styleBend(e, a, b, map));
  if (e.transport === 'rad' || e.transport === 'tram') return base;
  if (e.transport === 'faehre' && geoOf(map).id !== 'nebelhafen') return seaCurve(e, a, b, map);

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
  // S-Kurven: zwei Kontrollpunkte unabhängig seitlich versetzen (möglichst sanft zuerst)
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ks: number[] = [];
  for (let k = -0.7; k <= 0.701; k += 0.05) ks.push(Math.round(k * 100) / 100);
  const combos = ks.flatMap((k1) => ks.map((k2) => [k1, k2])).sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (const [k1, k2] of combos) {
    const cv: Curve = {
      a,
      b,
      c: { x: a.x + dx / 3 + nx * k1 * len, y: a.y + dy / 3 + ny * k1 * len },
      c2: { x: a.x + (2 * dx) / 3 + nx * k2 * len, y: a.y + (2 * dy) / 3 + ny * k2 * len },
    };
    const gap = stationGap(e, cv, map);
    if (gap >= GAP) return cv;
    if (gap > bestGap) {
      best = cv;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * Fähre auf Insel und See: der Bogen, der am meisten über Wasser führt (die Fähre fährt um die
 * Küste herum, nicht quer übers Land) – bei Gleichstand der sanftere, der keine Station streift.
 */
function seaCurve(e: Edge, a: P, b: P, map: GameMap): Curve {
  const geo = geoOf(map);
  let best = curveWithBend(a, b, 0);
  let bestScore = -Infinity;
  for (const bend of [0, ...BEND_STEPS.flatMap((s) => [s, -s])]) {
    const cv = curveWithBend(a, b, bend);
    const gap = stationGap(e, cv, map);
    if (gap === -Infinity) continue;
    let wet = 0;
    for (let i = 1; i < 24; i++) {
      const p = at(cv, i / 24);
      if (inWaterOf(geo, [p.x, p.y], 8)) wet++;
    }
    const score = wet * 10 + (gap >= GAP ? 5 : 0) - Math.abs(bend) * 4;
    if (score > bestScore) {
      best = cv;
      bestScore = score;
    }
  }
  return best;
}

export const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Alle Straßenkurven, nach Feldpaar. */
export function roadCurves(map: GameMap): Map<string, { e: Edge; cv: Curve }> {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const out = new Map<string, { e: Edge; cv: Curve }>();
  for (const e of map.edges) if (e.transport === 'rad') out.set(pairKey(e.a, e.b), { e, cv: curveOf(e, pos, map) });
  return out;
}

/**
 * Verlauf einer Tramverbindung als Punktfolge entlang der Straßen, seitlich versetzt
 * (mehrere Linien auf derselben Straße liegen nebeneinander).
 * offsetOf(a, b) liefert den Versatz für den Straßenabschnitt a–b (bezogen auf Richtung kleinere→größere Nummer).
 */
export function tramPolyline(
  e: Edge,
  roads: Map<string, { e: Edge; cv: Curve }>,
  offsetOf: (a: number, b: number) => number,
): P[] {
  const path = [e.a, ...(e.via ?? []), e.b];
  const pts: P[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [from, to] = [path[i], path[i + 1]];
    const road = roads.get(pairKey(from, to));
    if (!road) continue;
    const forward = road.e.a === from;
    // Versatz bezogen auf die Straßenrichtung (nicht die Fahrtrichtung) → Linien bleiben auf ihrer Spur
    const off = offsetOf(road.e.a, road.e.b);
    for (let k = 0; k <= 14; k++) {
      const t = forward ? k / 14 : 1 - k / 14;
      const p = at(road.cv, t);
      const tg = tangentAt(road.cv, t);
      pts.push({ x: p.x - tg.y * off, y: p.y + tg.x * off });
    }
  }
  return pts;
}
