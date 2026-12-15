/** Lagen für den Kleinkram der Modellstadt Friedhöfe, Bänke, Marktstände, Cafés, Container, Garagen, Kaikante, Moor-Steg, Felswände. */
import { distToPolyline, geoOf, inShape, inWaterOf, shapeBounds, shapeCenter } from '../game';
import type { GameMap, Zone } from '../game';
import type { CityBox, CityTree } from './cityGenerator';

import { ROAD_HALF, at, roadCurves } from './transitGeometry';
import { isFlat } from './terrain3d';
import { ferryRoute, resample } from './waterway';
import { landmarkClears } from './landmarkPlaces';
import type { HeightFn } from './terrain3d';

/** Rechteck [x0, y0, x1, y1] */
export type Rect = [number, number, number, number];

export function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export interface Spot {
  kind: string;
  x: number;
  y: number;
  /** Drehung um die Hochachse (0 = Vorderseite nach Süden, +Karten-y) */
  rot: number;
  scale?: number;
  /** Höhe über dem Boden (gestapelte Container) */
  lift?: number;
  /** Ungleichmäßige Größe (Container auf das Maß des Klotzes) */
  size?: [number, number, number];
  /** Instanzfarbe */
  color?: string;
}

/** Berührt die Grundfläche eines Generator-Hauses (als Kreis genähert) eines der Rechtecke? */
export function boxTouches(rects: Rect[], b: CityBox): boolean {
  const r = Math.hypot(b.w, b.d) * 0.45;
  return rects.some(([x0, y0, x1, y1]) => Math.hypot(b.cx - Math.max(x0, Math.min(x1, b.cx)), b.cy - Math.max(y0, Math.min(y1, b.cy))) < r);
}

const GRAVES = ['grabstein_grau', 'grabstein_hell', 'grabstein_sand', 'grabkreuz', 'grabplatte'];
export const STALLS = ['marktstand_rot', 'marktstand_blau', 'marktstand_gruen'];

/** Wie im Stadtplan: Grabreihen im Raster 4 × 5, um die Kapelle frei */
export function graves(z: Zone): Spot[] {
  const out: Spot[] = [];
  const b = shapeBounds(z.shape);
  const [cx, cy] = shapeCenter(z.shape);
  for (let y = b.minY + 7; y < b.maxY - 5; y += 5) {
    for (let x = b.minX + 7; x < b.maxX - 5; x += 4) {
      if (!inShape([x, y], z.shape, -3) || Math.hypot(x - cx, y - cy) < 16) continue;
      const h = hash(x, y, 3);
      if (h < 0.2) continue;
      out.push({ kind: GRAVES[Math.floor(hash(x, y, 4) * GRAVES.length)], x: x + 0.8, y: y + 1.2, rot: (hash(x, y, 5) - 0.5) * 0.12, scale: 0.9 + hash(x, y, 6) * 0.25 });
    }
  }
  return out;
}

/** Bänke ein paar Schritte innerhalb des Parkrands, Blick in den Park */
export function benches(z: Zone, trees: CityTree[]): Spot[] {
  const out: Spot[] = [];
  const [cx, cy] = shapeCenter(z.shape);
  const pts: [number, number][] =
    z.shape.type === 'poly'
      ? z.shape.points
      : Array.from({ length: 16 }, (_, i) => {
          const s = z.shape as { cx: number; cy: number; rx: number; ry: number };
          return [s.cx + Math.cos((i / 16) * Math.PI * 2) * s.rx, s.cy + Math.sin((i / 16) * Math.PI * 2) * s.ry] as [number, number];
        });
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    for (let t = 18; t < len - 10; t += 34) {
      const px = ax + ((bx - ax) * t) / len;
      const py = ay + ((by - ay) * t) / len;
      // nach innen rücken
      const dx = cx - px;
      const dy = cy - py;
      const d = Math.hypot(dx, dy) || 1;
      const x = px + (dx / d) * 7;
      const y = py + (dy / d) * 7;
      if (!inShape([x, y], z.shape, -2)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - x, tr.y - y) < tr.r + 2)) continue;
      // Vorderseite (+Karten-y bei rot 0) zur Parkmitte drehen
      out.push({ kind: 'bank', x, y, rot: Math.atan2(dx, dy) });
    }
  }
  return out;
}

/** Marktstände an der Stelle der Buden im Stadtplan (Tresen zum Platz, also nach Norden) */
export function stalls(z: Zone): { spots: Spot[]; clears: Rect[] } {
  const b = shapeBounds(z.shape);
  const spots: Spot[] = [];
  const clears: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    const x = b.minX + 8 + i * 12 + 4.5;
    const y = b.maxY - 14 + 3;
    spots.push({ kind: STALLS[i % STALLS.length], x, y, rot: 0 });
    clears.push([x - 5, y - 3.5, x + 5, y + 3.5]);
  }
  return { spots, clears };
}

/**
 * Marktcafé: drei bis fünf Bistrotische mit Sonnenschirm dicht vor einer Hausfront am Platzrand
 * (wie Außengastronomie vor einem Lokal), nicht auf Straßen, an Feldmarken, Ständen, Brunnen oder
 * Wahrzeichen. Die Rechtecke halten Gruppen und Tauben fern.
 */
export function marketCafes(
  map: GameMap,
  z: Zone,
  boxes: CityBox[],
  blocked: Rect[],
  fountains: { x: number; y: number }[],
): { spots: Spot[]; clears: Rect[] } {
  const b = shapeBounds(z.shape);
  const spots: Spot[] = [];
  const clears: Rect[] = [];
  const near = boxes.filter((bx) => bx.cx > b.minX - 30 && bx.cx < b.maxX + 30 && bx.cy > b.minY - 30 && bx.cy < b.maxY + 30);
  const road: { x: number; y: number }[] = [];
  for (const { cv } of roadCurves(map).values()) {
    for (let i = 0; i <= 60; i++) {
      const p = at(cv, i / 60);
      if (p.x > b.minX - 20 && p.x < b.maxX + 20 && p.y > b.minY - 20 && p.y < b.maxY + 20) road.push(p);
    }
  }
  const R = 3.6; // Schirmradius (Modell 3,4) + etwas Luft
  const free = (x: number, y: number) =>
    [[x, y], [x - R, y - R], [x + R, y - R], [x - R, y + R], [x + R, y + R]].every((p) => inShape(p as [number, number], z.shape)) &&
    !blocked.some(([x0, y0, x1, y1]) => x > x0 - R && x < x1 + R && y > y0 - R && y < y1 + R) &&
    !near.some((bx) => boxTouches([[x - R, y - R, x + R, y + R]], bx)) &&
    !fountains.some((f) => Math.hypot(f.x - x, f.y - y) < 8 + R) &&
    !road.some((p) => Math.hypot(p.x - x, p.y - y) < ROAD_HALF + R - 1) &&
    !map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 9 + R);
  // vor einer Hausfront oder einem Wahrzeichen (Laubengang am Rathaus) bzw. neben den Ständen
  const houseNear = (x: number, y: number) =>
    near.some((bx) => boxTouches([[x - R - 7, y - R - 7, x + R + 7, y + R + 7]], bx)) ||
    blocked.some(([x0, y0, x1, y1]) => x > x0 - R - 7 && x < x1 + R + 7 && y > y0 - R - 7 && y < y1 + R + 7);
  const cand: { x: number; y: number }[] = [];
  for (let i = 0; i < 900; i++) {
    const x = b.minX + hash(b.minX, i, 211) * (b.maxX - b.minX);
    const y = b.minY + hash(b.minY, i, 213) * (b.maxY - b.minY);
    if (free(x, y) && houseNear(x, y)) cand.push({ x, y });
  }
  if (!cand.length) return { spots, clears };
  // ein Café: Start beim ersten Kandidaten, weitere Tische in der Nähe (Abstand 8–9)
  const first = cand[0];
  const kind = hash(first.x, first.y, 215) < 0.5 ? 'cafetisch_rot' : 'cafetisch_gruen';
  const want = 3 + Math.floor(hash(first.x, first.y, 217) * 3);
  const picked = [first];
  for (const c of cand.slice(1)) {
    if (picked.length >= want) break;
    if (Math.hypot(c.x - first.x, c.y - first.y) > 26) continue;
    if (picked.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 7.5)) continue;
    picked.push(c);
  }
  for (const p of picked) {
    spots.push({ kind, x: p.x, y: p.y, rot: hash(p.x, p.y, 219) * Math.PI * 2 });
    clears.push([p.x - R, p.y - R, p.x + R, p.y + R]);
  }
  return { spots, clears };
}

/** Wie HOUSE_SCALE in city3d.ts (Höhe der Generator-Klötze in 3D) – dort nicht importiert, um keinen Ring zu bauen */
const HOUSE_SCALE = 1.7;

/** Containerfarben wie bei Reedereien: verwittertes Rot, Blau, Grün, Ocker, Grau, Petrol, Weiß */
// (hell gewählt: sie werden mit der getönten Grundfarbe des Modells multipliziert)
const CONTAINER_COLORS = ['#e07a62', '#7eaad6', '#8dbb7e', '#f0c068', '#c4c9cc', '#6cbab4', '#fbf8f0', '#b98aad', '#ec8a52', '#e8e2d2'];

/**
 * Container: die flachen 11 × 3,4-Klötze im Containerhafen werden zu Seecontainern aus Blender.
 * Ein Teil wird ein- oder zweimal übereinander gestapelt (nur Kulisse, kein Klotz dazu).
 */
export function containers(map: GameMap, boxes: CityBox[]): { spots: Spot[]; replaced: Set<CityBox> } {
  const geo = geoOf(map);
  const harbors = geo.zones.filter((z) => z.kind === 'hafen');
  const spots: Spot[] = [];
  const replaced = new Set<CityBox>();
  for (const b of boxes) {
    if (b.roof.kind !== 'flat' || Math.abs(b.w - 11) > 0.6 || Math.abs(b.d - 3.4) > 0.4 || b.H > 2.5) continue;
    if (!harbors.some((z) => inShape([b.cx, b.cy], z.shape))) continue;
    replaced.add(b);
    const h = HOUSE_SCALE * b.H;
    const levels = 1 + (hash(b.cx, b.cy, 21) < 0.45 ? 1 : 0) + (hash(b.cx, b.cy, 22) < 0.15 ? 1 : 0);
    for (let k = 0; k < levels; k++) {
      spots.push({
        kind: 'container',
        x: b.cx + (k ? (hash(b.cx, b.cy, 23 + k) - 0.5) * 0.3 : 0),
        y: b.cy,
        rot: -b.ang + (k ? (hash(b.cx, b.cy, 25 + k) - 0.5) * 0.03 : 0),
        lift: k * h,
        size: [b.w / 11, h / 3.06, b.d / 3.4],
        color: CONTAINER_COLORS[Math.floor(hash(b.cx + k, b.cy, 27) * CONTAINER_COLORS.length)],
      });
    }
  }
  return { spots, replaced };
}

const QUAY_GOODS = ['kistenstapel', 'faesser', 'netzhaufen'];


const GARAGES = ['garage_hell', 'garage_hell', 'garage_holz', 'garage_gruen'];

/**
 * Einzelgaragen neben Satteldachhäusern im Wohnviertel (fließend: je mehr Wohnviertel ringsum, desto
 * öfter): an einer Schmalseite des Hauses, Tor bevorzugt zur Türseite (dieselbe Regel wie wallWindows
 * in city3d.ts), Vorderkante bündig mit der Hauswand, Zufahrt endet an einer Straße. Nur wo Platz ist:
 * nicht auf Straßen, Häusern, Bäumen, Wasser, an Feldern, Wahrzeichen oder am steilen Hang.
 * Gibt die Plätze und Rechtecke zurück, in denen Pflanzen entfallen.
 */
export function garages(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): { spots: Spot[]; clears: [number, number, number, number][] } {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: [number, number, number, number][] = [];
  if (!geo.districts.some((d) => d.style === 'wohn')) return { spots, clears };
  const roads = new Map<string, number[]>();
  const CELL = 20;
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 2));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
      const l = roads.get(key) ?? [];
      l.push(p.x, p.y);
      roads.set(key, l);
    }
  }
  const nearRoad = (x: number, y: number, r: number) => {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = roads.get(`${cx + i},${cy + j}`);
        if (l) for (let k = 0; k < l.length; k += 2) if (Math.hypot(l[k] - x, l[k + 1] - y) < r) return true;
      }
    return false;
  };
  const inBox = (x: number, y: number, pad: number) =>
    boxes.some((b) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx) > b.w + b.d || Math.abs(dy) > b.w + b.d) return false;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) <= b.w / 2 + pad && Math.abs(-dx * s + dy * c) <= b.d / 2 + pad;
    });
  const marks = landmarkClears(map);
  const taken: [number, number][] = [];
  for (const b of boxes) {
    if (b.roof.kind !== 'pitched' || Math.max(b.w, b.d) > 18) continue;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'wohn') n++;
    }
    if (hash(b.cx, b.cy, 141) > (n / 9) * 0.55) continue;
    // Türwand wie in wallWindows: eine der beiden längeren Seiten (lokal: Wand 0 → −v, 2 → +v, 1 → +u, 3 → −u)
    const long = b.w >= b.d ? [0, 2] : [1, 3];
    const door = long[Math.sin(b.cx * 3.1 + b.cy * 1.7) > 0 ? 0 : 1];
    let done = false;
    for (const wall of [door, door === long[0] ? long[1] : long[0]]) {
      if (done) break;
      const [nu, nv] = [[0, -1], [1, 0], [0, 1], [-1, 0]][wall];
      const cos = Math.cos(b.ang);
      const sin = Math.sin(b.ang);
      const nx = nu * cos - nv * sin;
      const ny = nu * sin + nv * cos;
      const ax = -ny;
      const ay = nx;
      const halfA = wall % 2 === 0 ? b.w / 2 : b.d / 2;
      const halfN = wall % 2 === 0 ? b.d / 2 : b.w / 2;
      const first = hash(b.cx, b.cy, 142) < 0.5 ? 1 : -1;
      for (const side of [first, -first]) {
        const gx = b.cx + ax * side * (halfA + 0.5 + 1.7) + nx * (halfN - 3);
        const gy = b.cy + ay * side * (halfA + 0.5 + 1.7) + ny * (halfN - 3);
        // Grundfläche (3,4 × 6) und Zufahrt (bis 4 vor dem Tor) abtasten
        const pts: [number, number][] = [];
        for (const s of [-1.9, 0, 1.9]) for (const t of [-3.2, 0, 3.2, 5.5]) pts.push([gx + ax * s + nx * t, gy + ay * s + ny * t]);
        const body = pts.filter((_, k) => k % 4 !== 3);
        const hs = body.map(([x, y]) => hf(x, y));
        if (Math.max(...hs) - Math.min(...hs) > 1.2) continue;
        if (body.some(([x, y]) => inBox(x, y, 0.3) || nearRoad(x, y, 7.6) || inWaterOf(geo, [x, y], 2))) continue;
        // Tor zur Straße: das Ende der Zufahrt (7 vor der Garagenmitte) liegt am Gehweg
        if (!nearRoad(gx + nx * 7, gy + ny * 7, 10.5)) continue;
        if (pts.some(([x, y]) => trees.some((t) => Math.abs(t.x - x) < 6 && Math.abs(t.y - y) < 6 && Math.hypot(t.x - x, t.y - y) < t.r + 1))) continue;
        if (map.nodes.some((nd) => Math.abs(nd.x - gx) < 14 && Math.abs(nd.y - gy) < 14)) continue;
        if (marks.some(([x0, y0, x1, y1]) => gx > x0 - 6 && gx < x1 + 6 && gy > y0 - 6 && gy < y1 + 6)) continue;
        if (taken.some(([x, y]) => Math.hypot(x - gx, y - gy) < 7)) continue;
        taken.push([gx, gy]);
        spots.push({ kind: GARAGES[Math.floor(hash(gx, gy, 143) * GARAGES.length)], x: gx, y: gy, rot: Math.atan2(nx, ny), lift: Math.min(...hs) - hf(gx, gy) });
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        clears.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
        done = true;
        break;
      }
    }
  }
  return { spots, clears };
}

/** Nächster Punkt auf einer Kanalachse: Lage, Richtung (Einheitsvektor) und Abstand */
function nearestCanalSegment(canals: [number, number][][], x: number, y: number): { p: [number, number]; t: [number, number]; d: number } | null {
  let best: { p: [number, number]; t: [number, number]; d: number } | null = null;
  for (const c of canals) {
    for (let i = 0; i < c.length - 1; i++) {
      const [ax, ay] = c[i];
      const [bx, by] = c[i + 1];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const tx = (bx - ax) / l;
      const ty = (by - ay) / l;
      const s = Math.max(0, Math.min(l, (x - ax) * tx + (y - ay) * ty));
      const p: [number, number] = [ax + tx * s, ay + ty * s];
      const d = Math.hypot(x - p[0], y - p[1]);
      if (!best || d < best.d) best = { p, t: [tx, ty], d };
    }
  }
  return best;
}

/**
 * Hafenleben am Kai: Kistenstapel, Fässer und Netzhaufen in lockeren Gruppen an der Uferkante,
 * dazwischen Festmachepoller – in Hafen-/Kanalvierteln (fließend nach districtAt), im Containerhafen
 * und rund um Fischerhäfen. Nur auf ebenem Land dicht am Wasser, nicht auf Straßen, an Feldern,
 * in Häusern oder Wahrzeichen.
 */
export function quayside(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const inTree = (x: number, y: number) => trees.some((t) => Math.abs(t.x - x) < 12 && Math.abs(t.y - y) < 12 && Math.hypot(t.x - x, t.y - y) < t.r + 3.5);
  const geo = geoOf(map);
  // Wasser inkl. der gemauerten Kanäle (Wasserband 9,5 breit wie im Stadtplan)
  const wet = (p: [number, number], pad = 0) => inWaterOf(geo, p, pad) || geo.canals.some((c) => distToPolyline(p, c) < 4.75 + pad);
  const harbors = geo.zones.filter((z) => z.kind === 'hafen');
  const fishing = geo.zones.filter((z) => z.kind === 'fischerhafen');
  const atPort = (x: number, y: number) =>
    harbors.some((z) => inShape([x, y], z.shape, 12)) || fishing.some((z) => inShape([x, y], z.shape, 40));
  const inArea = (x: number, y: number) =>
    harbors.some((z) => inShape([x, y], z.shape, 12)) ||
    fishing.some((z) => inShape([x, y], z.shape, 40) && !inShape([x, y], z.shape, 2)) ||
    (isFlat(hf) && geo.districtAt([x, y]).style === 'kanal');
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  // Straßenpunkte in 12er-Fächern (Abfragen bis Radius 12 schauen nur in die 3 × 3 Nachbarfächer)
  const roadBins = new Map<number, [number, number][]>();
  for (const p of road) {
    const k = Math.floor(p[0] / 12) * 4096 + Math.floor(p[1] / 12);
    const list = roadBins.get(k);
    if (list) list.push(p);
    else roadBins.set(k, [p]);
  }
  const nearRoad = (x: number, y: number, r: number) => {
    const i = Math.floor(x / 12);
    const j = Math.floor(y / 12);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = roadBins.get((i + di) * 4096 + j + dj);
      if (list && near(list, x, y, r)) return true;
    }
    return false;
  };
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const marks = landmarkClears(map);
  const inMark = (x: number, y: number) => marks.some(([x0, y0, x1, y1]) => x > x0 - 3 && x < x1 + 3 && y > y0 - 3 && y < y1 + 3);
  const inHouse = (x: number, y: number, m: number) =>
    boxes.some((b) => Math.abs(b.cx - x) < 30 && Math.abs(b.cy - y) < 30 && Math.hypot(b.cx - x, b.cy - y) < Math.max(b.w, b.d) / 2 + m);
  const level = (x: number, y: number) => Math.abs(hf(x + 3, y) - hf(x - 3, y)) + Math.abs(hf(x, y + 3) - hf(x, y - 3)) < 0.8;
  // Richtung zum Wasser (Mittel der Richtungen, in denen binnen 7 Wasser liegt)
  const toWater = (x: number, y: number): [number, number] | null => {
    let wx = 0;
    let wy = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      if (wet([x + Math.cos(a) * 7, y + Math.sin(a) * 7])) {
        wx += Math.cos(a);
        wy += Math.sin(a);
      }
    }
    const l = Math.hypot(wx, wy);
    return l > 0.5 ? [wx / l, wy / l] : null;
  };
  const b = { minX: 0, minY: 0, maxX: geo.width, maxY: geo.height };
  const out: Spot[] = [];
  const groups: [number, number][] = [];
  const bollards: [number, number][] = [];
  const moor: [number, number, number, number][] = [];
  const cells = new Map<number, boolean>();
  const shoreCell = (x: number, y: number) => {
    const i = Math.floor(x / 12);
    const j = Math.floor(y / 12);
    const key = i * 4096 + j;
    let v = cells.get(key);
    if (v === undefined) {
      const cx = i * 12 + 6;
      const cy = j * 12 + 6;
      // Zellmitte höchstens 5 + halbe Diagonale (8,5) vom Wasser, aber nicht tief im Wasser
      v = wet([cx, cy], 14) && !wet([cx, cy], -9) && (inArea(cx, cy) || inArea(cx - 6, cy - 6) || inArea(cx + 6, cy + 6) || inArea(cx - 6, cy + 6) || inArea(cx + 6, cy - 6));
      cells.set(key, v);
    }
    return v;
  };
  // nicht am Kartenrand (Diorama-Schnittkante)
  for (let x = b.minX + 18; x <= b.maxX - 18; x += 3) {
    for (let y = b.minY + 18; y <= b.maxY - 18; y += 3) {
      // grobes Vorraster (12er-Zellen): nur Zellen nahe am Ufer genauer ansehen
      if (!shoreCell(x, y)) continue;
      // Land, aber Wasser binnen 5 (Uferstreifen)
      if (!inArea(x, y)) continue;
      if (wet([x, y], 1) || !wet([x, y], 5)) continue;
      if (near(nodes, x, y, 14) || nearRoad(x, y, 9) || inMark(x, y) || !level(x, y)) continue;
      const w = toWater(x, y);
      if (!w) continue;
      // Waren etwas vom Wasser weg, Poller direkt an der Kante
      const gx = x - w[0] * 3.5;
      const gy = y - w[1] * 3.5;
      if (!near(groups, gx, gy, 26) && !nearRoad(gx, gy, 10) && !inHouse(gx, gy, 6) && !inTree(gx, gy) && !near(nodes, gx, gy, 14)) {
        groups.push([gx, gy]);
        // Netzhaufen nur an Hafenbecken, nicht am Stadtkanal
        const pool = atPort(gx, gy) ? QUAY_GOODS : QUAY_GOODS.slice(0, 2);
        const kind = pool[Math.floor(hash(gx, gy, 51) * pool.length)];
        // Längsseite parallel zur Kante, leicht verdreht
        out.push({ kind, x: gx, y: gy, rot: Math.atan2(w[0], w[1]) + (hash(gx, gy, 53) - 0.5) * 0.6 });
        // manchmal ein zweites Stück daneben
        if (hash(gx, gy, 55) < 0.45) {
          const sx = gx + w[1] * 6.5;
          const sy = gy - w[0] * 6.5;
          if (!nearRoad(sx, sy, 10) && !inHouse(sx, sy, 6) && !inTree(sx, sy) && !wet([sx, sy], 2) && !near(nodes, sx, sy, 14))
            out.push({ kind: pool[Math.floor(hash(sx, sy, 57) * pool.length)], x: sx, y: sy, rot: Math.atan2(w[0], w[1]) + (hash(sx, sy, 59) - 0.5) * 0.8 });
        }
      }
      const px = x + w[0] * 0.5;
      const py = y + w[1] * 0.5;
      if (!near(bollards, px, py, 13) && !near(groups, px, py, 6) && !inHouse(px, py, 1) && !wet([px, py], 0.3)) {
        bollards.push([px, py]);
        out.push({ kind: 'poller', x: px, y: py, rot: 0 });
        moor.push([px, py, w[0], w[1]]);
      }
    }
  }
  // Vertäute Ruderboote: an manchen Pollern längsseits im Wasser (Bug und Heck mit Abstand zum Ufer),
  // nicht unter Brücken, nicht im Fährweg und nicht dicht an anderen Booten
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const boats: [number, number][] = [];
  for (const [px, py, wx, wy] of moor) {
    if (hash(px, py, 61) > 0.4) continue;
    let tx = -wy;
    let ty = wx;
    const off = 2.6 + hash(px, py, 62) * 0.6;
    const along = (hash(px, py, 63) - 0.5) * 3;
    let bx = px + wx * off + tx * along;
    let by = py + wy * off + ty * along;
    // im gemauerten Kanal: längs der Kanalachse, auf der Seite des Pollers am Rand des Wasserbands
    const seg = nearestCanalSegment(geo.canals, bx, by);
    if (seg && seg.d < 8) {
      [tx, ty] = seg.t;
      const side = (px - seg.p[0]) * -ty + (py - seg.p[1]) * tx > 0 ? 1 : -1;
      bx = seg.p[0] + -ty * side * 3.1 + tx * along;
      by = seg.p[1] + tx * side * 3.1 + ty * along;
    }
    // Richtung mit dem meisten Uferabstand des Rumpfs (an Einmündungen zeigt die Wasserrichtung in zwei
    // Arme); bei Gleichstand die zur Kante parallele
    const depth = (x: number, y: number) => {
      let k = 0;
      while (k < 3 && wet([x, y], -(k + 0.5))) k += 0.5;
      return k;
    };
    const clearance = (ax: number, ay: number) =>
      Math.min(...[-3.1, -1.5, 0, 1.5, 3.1].flatMap((s) => [-0.9, 0.9].map((q) => depth(bx + ax * s - ay * q, by + ay * s + ax * q))));
    let bestC = clearance(tx, ty) + 0.01;
    for (let a = 0; a < Math.PI; a += Math.PI / 12) {
      const c = clearance(Math.cos(a), Math.sin(a));
      if (c > bestC) {
        bestC = c;
        tx = Math.cos(a);
        ty = Math.sin(a);
      }
    }
    // Bootsrumpf 6 lang, 2,2 breit: Bug, Heck und Mitte im Wasser, mit etwas Abstand zum Ufer
    if (![-3.2, 0, 3.2].every((s) => wet([bx + tx * s, by + ty * s], -0.9))) continue;
    if (nearRoad(bx, by, 12) || near(ferry, bx, by, 12) || near(boats, bx, by, 8) || inMark(bx, by)) continue;
    boats.push([bx, by]);
    const kinds = ['ruderboot_kai_gruen', 'ruderboot_kai_blau', 'ruderboot_kai_rot'];
    // Modell-Bug zeigt nach +x; Drehung so, dass der Rumpf parallel zur Kante liegt (leicht schräg)
    out.push({
      kind: kinds[Math.floor(hash(bx, by, 64) * kinds.length)],
      x: bx,
      y: by,
      rot: Math.atan2(-ty, tx) + (hash(bx, by, 65) - 0.5) * 0.12 + (hash(bx, by, 66) < 0.5 ? Math.PI : 0),
      lift: -hf(bx, by),
    });
  }
  return out;
}

/**
 * Bohlensteg durchs Moor – dieselbe Kurve wie der gestrichelte Weg im Stadtplan
 * (cityGenerator, Fall 'moor'). Gibt Mittelpunkte und Richtung der Stegstücke zurück.
 */
export function moorWalk(z: Zone, step = 2.0): { x: number; y: number; ang: number }[] {
  const b = shapeBounds(z.shape);
  const [cx, cy] = shapeCenter(z.shape);
  const p0 = [b.minX + 10, cy + 14];
  const c = [cx, cy - 18];
  const p2 = [b.maxX - 12, cy + 6];
  const at = (t: number) => {
    const u = 1 - t;
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]];
  };
  const N = 400;
  const pts = Array.from({ length: N + 1 }, (_, i) => at(i / N));
  const out: { x: number; y: number; ang: number }[] = [];
  let next = step / 2;
  let len = 0;
  for (let i = 1; i <= N; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const d = Math.hypot(bx - ax, by - ay);
    while (len + d >= next) {
      const f = (next - len) / d;
      out.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f, ang: Math.atan2(by - ay, bx - ax) });
      next += step;
    }
    len += d;
  }
  return out;
}

const ROCKS = ['felswand_a', 'felswand_b', 'felswand_c'];
/** Halbe Breite des Felsbands quer zur Kante (das Gelände fällt in etwa ±7 um die Kante ab) */
const CLIFF_HALF = 12;
/** Abstand der Felsstücke entlang der Kante; die Stücke sind etwas breiter und überlappen */
const CLIFF_STEP = 7;

/**
 * Felswände (Zonenart 'fels'): Die Abbruchkante läuft wie im Stadtplan vom ersten zum zweiten
 * Eckpunkt der Zone, das Gelände (terrain3d) bildet dort schon eine Stufe. Darauf kommen
 * zerklüftete Felsstücke, gestreckt auf die tatsächliche Fallhöhe – auch über die Enden der
 * Zone hinaus, solange die Stufe noch hoch genug ist.
 */
export function cliffs(z: Zone, hf: HeightFn, map?: GameMap): Spot[] {
  if (z.shape.type !== 'poly') return [];
  const [a, b] = z.shape.points;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / len;
  const dy = (b[1] - a[1]) / len;
  // Straßen, die die Stufe hinter den Zonenenden queren: dort kein Felsstück auf die Fahrbahn
  const road: { x: number; y: number }[] = [];
  if (map) {
    for (const { cv } of roadCurves(map).values()) {
      const n = Math.max(8, Math.ceil(Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) / 2));
      for (let i = 0; i <= n; i++) road.push(at(cv, i / n));
    }
  }
  const onRoad = (x: number, y: number) =>
    road.some((p) => {
      const u = (p.x - x) * dx + (p.y - y) * dy;
      const v = (p.x - x) * -dy + (p.y - y) * dx;
      return Math.abs(u) < (CLIFF_STEP * 1.35) / 2 + ROAD_HALF + 1 && Math.abs(v) < CLIFF_HALF + 2;
    });
  // quer zur Kante, zeigt bergab (wie in felsenHeight: across > 0 liegt unterhalb)
  const nx = -dy;
  const ny = dx;
  const out: Spot[] = [];
  for (let t = -56; t <= len + 56; t += CLIFF_STEP) {
    const j = (hash(t, len, 1) - 0.5) * 2;
    const x = a[0] + dx * t + nx * j;
    const y = a[1] + dy * t + ny * j;
    const top = hf(x - nx * CLIFF_HALF, y - ny * CLIFF_HALF);
    const bottom = hf(x + nx * CLIFF_HALF, y + ny * CLIFF_HALF);
    const drop = top - bottom;
    if (drop < 6 || onRoad(x, y)) continue;
    out.push({
      kind: ROCKS[Math.floor(hash(t, len, 2) * ROCKS.length)],
      x,
      y,
      rot: Math.atan2(nx, ny) + (hash(t, len, 3) - 0.5) * 0.12,
      lift: bottom - hf(x, y),
      size: [CLIFF_STEP * 1.35, drop, CLIFF_HALF * 2],
    });
  }
  return out;
}
