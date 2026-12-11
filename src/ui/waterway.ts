/**
 * Wasserwege der Fähre: Die Anleger (Felder) liegen ein Stück landeinwärts, und die gerade bzw.
 * leicht gebogene Linie zwischen zwei Anlegern liefe oft quer über Land. Hier wird je Fährverbindung
 * ein Weg gesucht, der Land meidet: Wegsuche auf einem Raster (Land teuer, Ufernähe etwas teurer),
 * danach gestrafft und geglättet. Ergebnis: Fußweg vom Feld zum Wasser, Fahrt übers Wasser,
 * Fußweg vom Wasser zum Feld. Reine Darstellung – Felder und Verbindungen bleiben, wie sie sind.
 */
import { geoOf } from '../game';
import type { Edge, GameMap } from '../game';
import { inWaterOf } from '../game/geography';
import type { P } from './transitGeometry';

export interface FerryRoute {
  /** Feld a → Anleger a (an Land, Richtung e.a → e.b) */
  landA: P[];
  /** Anleger a → Anleger b, nur über Wasser */
  water: P[];
  /** Anleger b → Feld b */
  landB: P[];
}

/** Rastergröße der Wegsuche */
const CELL = 5;
/** Kosten je Schritt: Land, Wasser in Ufernähe, offenes Wasser */
const COST_LAND = 40;
const COST_SHORE = 3;
const COST_WATER = 1;
/** So weit vom Ufer gilt Wasser als offen */
const SHORE = 9;
/**
 * Breite des Sandstrands, den das Stadtbild auf Nebelinsel und Felsenburg über die Uferlinie ins Wasser
 * zeichnet (cityScenery: Sandstrich 14–16 breit, mittig auf der Küste). In 3D ist dort Strand, kein
 * Wasser – alle Uferabstände der Wegsuche zählen erst ab seiner Kante.
 */
export function beachOf(map: GameMap): number {
  return geoOf(map).id === 'nebelhafen' ? 0 : 8;
}

interface Grid {
  w: number;
  h: number;
  /** 0 = Land, 1 = Wasser am Ufer, 2 = offenes Wasser */
  kind: Uint8Array;
}

const grids = new WeakMap<GameMap, Grid>();
const routes = new WeakMap<GameMap, Map<Edge, FerryRoute>>();

function gridOf(map: GameMap): Grid {
  let g = grids.get(map);
  if (g) return g;
  const geo = geoOf(map);
  const w = Math.ceil(geo.width / CELL) + 1;
  const h = Math.ceil(geo.height / CELL) + 1;
  const kind = new Uint8Array(w * h);
  const beach = beachOf(map);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p: [number, number] = [i * CELL, j * CELL];
      kind[j * w + i] = inWaterOf(geo, p, -SHORE - beach) ? 2 : inWaterOf(geo, p, -2 - beach) ? 1 : 0;
    }
  }
  g = { w, h, kind };
  grids.set(map, g);
  return g;
}

/** Kleinster Binär-Heap für die Wegsuche */
class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k;
    const v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const k = this.k;
    const v = this.v;
    const top = v[0];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= k.length) break;
        if (c + 1 < k.length && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

const STEPS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Günstigster Rasterweg von a nach b (Zellen, a zuerst) */
function search(g: Grid, a: P, b: P): number[] {
  const { w, h, kind } = g;
  const cell = (p: P) => Math.min(h - 1, Math.max(0, Math.round(p.y / CELL))) * w + Math.min(w - 1, Math.max(0, Math.round(p.x / CELL)));
  const start = cell(a);
  const goal = cell(b);
  const gx = goal % w;
  const gy = (goal / w) | 0;
  const dist = new Float64Array(w * h).fill(Infinity);
  const from = new Int32Array(w * h).fill(-1);
  const heap = new Heap();
  dist[start] = 0;
  heap.push(0, start);
  const cost = [COST_LAND, COST_SHORE, COST_WATER];
  while (heap.size) {
    const c = heap.pop();
    if (c === goal) break;
    const cx = c % w;
    const cy = (c / w) | 0;
    const dc = dist[c];
    for (const [dx, dy, len] of STEPS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      const d = dc + len * (cost[kind[n]] + cost[kind[c]]) * 0.5;
      if (d < dist[n]) {
        dist[n] = d;
        from[n] = c;
        // Schätzung: Restweg über offenes Wasser
        heap.push(d + Math.hypot(nx - gx, ny - gy) * COST_WATER, n);
      }
    }
  }
  const path: number[] = [];
  for (let c = goal; c !== -1; c = from[c]) path.push(c);
  return path.reverse();
}

/** Liegt die Strecke p–q ganz im Wasser (mit etwas Abstand zum Ufer)? */
function wetLine(map: GameMap, p: P, q: P, pad: number): boolean {
  const geo = geoOf(map);
  const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2.5));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!inWaterOf(geo, [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t], pad)) return false;
  }
  return true;
}

/** Straffen: Ecken weglassen, solange die Abkürzung im Wasser bleibt. */
function pull(map: GameMap, pts: P[]): P[] {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !wetLine(map, pts[i], pts[j], -4 - beachOf(map))) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

/** Ecken abrunden (Chaikin); bleibt nur, wenn alles im Wasser liegt. */
function round(map: GameMap, pts: P[]): P[] {
  let cur = pts;
  for (let k = 0; k < 3; k++) {
    if (cur.length < 3) return cur;
    const next: P[] = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const p = cur[i];
      const q = cur[i + 1];
      next.push({ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 }, { x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 });
    }
    next.push(cur[cur.length - 1]);
    if (!next.every((p, i) => i === 0 || wetLine(map, next[i - 1], p, -1 - beachOf(map)))) return cur;
    cur = next;
  }
  return cur;
}

/** Wasserweg einer Fährverbindung (Richtung e.a → e.b); zwischengespeichert je Karte. */
export function ferryRoute(map: GameMap, e: Edge): FerryRoute {
  let cache = routes.get(map);
  if (!cache) routes.set(map, (cache = new Map()));
  const hit = cache.get(e);
  if (hit) return hit;
  const g = gridOf(map);
  const a = map.nodes.find((n) => n.id === e.a)!;
  const b = map.nodes.find((n) => n.id === e.b)!;
  const cells = search(g, a, b);
  const pt = (c: number): P => ({ x: (c % g.w) * CELL, y: ((c / g.w) | 0) * CELL });
  // erstes und letztes offenes Wasser = Anleger; dazwischen der Weg übers Wasser
  const first = cells.findIndex((c) => g.kind[c] === 2);
  let last = -1;
  for (let i = cells.length - 1; i >= 0; i--) if (g.kind[cells[i]] === 2) {
    last = i;
    break;
  }
  let route: FerryRoute;
  if (first < 0 || last <= first) {
    // kein Wasser dazwischen (sollte nicht vorkommen): gerade Linie als Notbehelf
    route = { landA: [a, a], water: [a, b], landB: [b, b] };
  } else {
    const water = round(map, pull(map, cells.slice(first, last + 1).map(pt)));
    route = {
      landA: [{ x: a.x, y: a.y }, water[0]],
      water,
      landB: [water[water.length - 1], { x: b.x, y: b.y }],
    };
  }
  cache.set(e, route);
  return route;
}

/** Wasserweg in Fahrtrichtung from → to */
export function ferryRouteFrom(map: GameMap, e: Edge, from: number): FerryRoute {
  const r = ferryRoute(map, e);
  if (e.a === from) return r;
  return { landA: [...r.landB].reverse(), water: [...r.water].reverse(), landB: [...r.landA].reverse() };
}

/** Punkte in gleichmäßigem Abstand entlang einer Linie (für Fahrzeuge und Bänder) */
export function resample(pts: P[], step: number): P[] {
  if (pts.length < 2) return pts.slice();
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step));
    for (let k = 1; k <= n; k++) out.push({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n });
  }
  return out;
}

/** SVG-Pfad einer Linie */
export const polyPath = (pts: P[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
