/**
 * Klappbrücken (three-frei): Wo ein Fährweg unter einer Straßen- oder Bahnbrücke hindurchführt,
 * bekommt die Brücke ein Klappteil. Die Fahrbahn hat dort eine Lücke (roads3d), zwei Klappen
 * schließen sie und öffnen sich, wenn eine Fähre kommt (drawbridges3d). Reine Kulisse:
 * Felder, Verbindungen und Wege bleiben, wie sie sind.
 */
import { geoOf } from '../game';
import type { GameMap } from '../game';
import { ferryRoute } from './waterway';
import { at, pairKey, roadCurves, type P } from './transitGeometry';

export interface Drawbridge {
  kind: 'strasse' | 'bahn';
  /** Mitte der Lücke, Fahrtrichtung über die Brücke (Einheitsvektor) und Querrichtung */
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  /** halbe Länge der Lücke längs der Brücke (jede Klappe ist so lang) */
  half: number;
  /** halbe Breite der Brücke */
  side: number;
  /** Straße: Schlüssel der Straße (pairKey) und Kurvenbereich der Lücke */
  key?: string;
  t?: [number, number];
  /** Bahn: feste Brücke von Ufer zu Ufer */
  span?: [P, P];
}

/** Halbe Breite der Fähre (Bordwand 3,8) samt Luft beim Schaukeln */
const FERRY_HALF = 4.6;
/** Straßenbrücke: halbe Gesamtbreite wie roads3d (SIDE); Bahnbrücke etwas schmaler */
const ROAD_SIDE = 6.75;
const RAIL_SIDE = 5.5;

function cross(a: P, b: P, c: P, d: P): number | null {
  // Schnitt der Strecken a–b und c–d: Anteil auf a–b oder null
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const u = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const v = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? u : null;
}

/** Halbe Lücke: Fähre quer zur Brücke braucht wenig, schräg mehr (gedeckelt) */
function halfGap(dir: P, ferry: P): number {
  const l = Math.hypot(ferry.x, ferry.y) || 1;
  const sin = Math.abs((dir.x * ferry.y - dir.y * ferry.x) / l);
  return Math.min(15, FERRY_HALF / Math.max(0.3, sin) + 3.5);
}

const cache = new WeakMap<GameMap, Drawbridge[]>();

export function drawbridges(map: GameMap): Drawbridge[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const geo = geoOf(map);
  const water = map.edges.filter((e) => e.transport === 'faehre').map((e) => ferryRoute(map, e).water);
  const out: Drawbridge[] = [];
  const near = (x: number, y: number) => out.some((d) => Math.hypot(d.x - x, d.y - y) < 20);

  // Straßenbrücken
  for (const { e, cv } of roadCurves(map).values()) {
    const N = 400;
    const pts = Array.from({ length: N + 1 }, (_, i) => at(cv, i / N));
    const cum = [0];
    for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    for (let i = 0; i < N; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!geo.inRiver([(a.x + b.x) / 2, (a.y + b.y) / 2], 2)) continue;
      for (const w of water) {
        for (let k = 0; k < w.length - 1; k++) {
          const u = cross(a, b, w[k], w[k + 1]);
          if (u === null) continue;
          const x = a.x + (b.x - a.x) * u;
          const y = a.y + (b.y - a.y) * u;
          if (near(x, y)) continue;
          const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const dir = { x: (b.x - a.x) / dl, y: (b.y - a.y) / dl };
          const half = halfGap(dir, { x: w[k + 1].x - w[k].x, y: w[k + 1].y - w[k].y });
          const sc = cum[i] + dl * u;
          // Kurvenbereich der Lücke aus der Bogenlänge
          const tOf = (s: number) => {
            let j = 0;
            while (j < N && cum[j + 1] < s) j++;
            const seg = cum[j + 1] - cum[j] || 1;
            return (j + Math.min(1, Math.max(0, (s - cum[j]) / seg))) / N;
          };
          out.push({
            kind: 'strasse', x, y, tx: dir.x, ty: dir.y, nx: -dir.y, ny: dir.x, half, side: ROAD_SIDE,
            key: pairKey(e.a, e.b), t: [tOf(sc - half), tOf(sc + half)],
          });
        }
      }
    }
  }

  // Bahnbrücken: Strecke über den Fluss (Ufer bis Ufer), Lücke am Fährweg
  for (const r of geo.railways) {
    const pts: P[] = [];
    for (let k = 0; k < r.length - 1; k++) {
      const n = Math.ceil(Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1]) / 1.5);
      for (let s = 0; s < n; s++) pts.push({ x: r[k][0] + ((r[k + 1][0] - r[k][0]) * s) / n, y: r[k][1] + ((r[k + 1][1] - r[k][1]) * s) / n });
    }
    pts.push({ x: r[r.length - 1][0], y: r[r.length - 1][1] });
    const inside = pts.map((p) => geo.inRiver([p.x, p.y], 0));
    const i0 = inside.indexOf(true);
    if (i0 < 0) continue;
    let i1 = i0;
    while (i1 + 1 < pts.length && inside[i1 + 1]) i1++;
    // feste Brücke reicht ein Stück aufs Ufer
    const a = pts[Math.max(0, i0 - 4)];
    const b = pts[Math.min(pts.length - 1, i1 + 4)];
    const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dir = { x: (b.x - a.x) / dl, y: (b.y - a.y) / dl };
    for (const w of water) {
      for (let k = 0; k < w.length - 1; k++) {
        const u = cross(a, b, w[k], w[k + 1]);
        if (u === null) continue;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u;
        if (near(x, y)) continue;
        const half = halfGap(dir, { x: w[k + 1].x - w[k].x, y: w[k + 1].y - w[k].y });
        out.push({ kind: 'bahn', x, y, tx: dir.x, ty: dir.y, nx: -dir.y, ny: dir.x, half, side: RAIL_SIDE, span: [a, b] });
      }
    }
  }
  cache.set(map, out);
  return out;
}

/** Lücken je Straße (pairKey → Kurvenbereiche) für roads3d */
export function roadGaps(map: GameMap): Map<string, [number, number][]> {
  const m = new Map<string, [number, number][]>();
  for (const d of drawbridges(map)) {
    if (d.kind !== 'strasse' || !d.key || !d.t) continue;
    m.set(d.key, [...(m.get(d.key) ?? []), d.t]);
  }
  return m;
}
