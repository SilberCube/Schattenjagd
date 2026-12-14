/**
 * Kleinkram der Modellstadt aus Blender (tools/blender/props.py → public/models/props.glb):
 * Grabsteine und Kreuze auf den Friedhöfen, Parkbänke am Rand der Parks, Marktstände auf den
 * Marktplätzen (sie ersetzen die einfachen Buden-Klötze des Stadtgenerators), Seecontainer, Moor-Steg
 * und Felswände an den Abbruchkanten. Je Form ein
 * Zeichenaufruf, fest aufgestellt. Reine Kulisse.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { distToPolyline, geoOf, inShape, inWaterOf, shapeBounds, shapeCenter } from '../game';
import type { GameMap, Zone } from '../game';
import type { CityBox, CityLawn, CityTree } from './cityGenerator';

import { loadShapes } from './glbShapes';
import { ROAD_HALF, at, curveOf, roadCurves, tramTracks } from './transitGeometry';
import { isFlat } from './terrain3d';
import { beachOf, ferryRoute, resample } from './waterway';
import { inVineyard } from './vineyards';
import { STREAM, STREAM_HALF, lakeY } from '../game/city/felsenburg';
import { KLOSTER_LIFT, floatingPlaces, landmarkClears, parkFountains, parkPlaygrounds } from './landmarks3d';
import { cascadeMeshes } from './cascades3d';
import { dryWalls } from './drywalls3d';
import { canalQuays } from './quaywall3d';
import { CLOTHES, figureMaterial, personGeometry } from './people3d';
import type { HeightFn } from './terrain3d';

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

interface Spot {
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

export interface Props {
  objects: THREE.Object3D[];
  /** Rechtecke, in denen die Generator-Klötze entfallen (Marktbuden) */
  clears: [number, number, number, number][];
  /** Rechtecke, in denen auch die Bäume entfallen (Metro-Abgänge) */
  treeClears: [number, number, number, number][];
  /** Rechtecke, in denen nur Pflanzen entfallen, Häuser bleiben (Garagen) */
  plantClears: [number, number, number, number][];
  /** Generator-Klötze, die durch ein Modell ersetzt sind (Container) */
  replaced: Set<CityBox>;
  /** Stufe 0 ohne Kleinkram */
  setDetail(q: number): void;
  /** Bewegung je Bild (Bojen schaukeln in der Dünung) */
  tick(now: number): void;
}

const GRAVES = ['grabstein_grau', 'grabstein_hell', 'grabstein_sand', 'grabkreuz', 'grabplatte'];
const STALLS = ['marktstand_rot', 'marktstand_blau', 'marktstand_gruen'];

/** Wie im Stadtplan: Grabreihen im Raster 4 × 5, um die Kapelle frei */
function graves(z: Zone): Spot[] {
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
function benches(z: Zone, trees: CityTree[]): Spot[] {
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
function stalls(z: Zone): { spots: Spot[]; clears: Props['clears'] } {
  const b = shapeBounds(z.shape);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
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
  blocked: Props['clears'],
  fountains: { x: number; y: number }[],
): { spots: Spot[]; clears: Props['clears'] } {
  const b = shapeBounds(z.shape);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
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
function containers(map: GameMap, boxes: CityBox[]): { spots: Spot[]; replaced: Set<CityBox> } {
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

/**
 * Badestege am Nordufer des Klarsees (Felsenburg): vom Sandufer 17 weit senkrecht ins Wasser, in
 * großem Abstand zueinander; nicht an Feldern, Straßen, Häusern, Bäumen, Fährweg, Booten und Strandbad.
 */
export function lakeJetties(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  const placed: number[] = [];
  for (let x = 90; x < geo.width - 90; x += 7) {
    if (placed.some((px) => Math.abs(px - x) < 160) || hash(x, 0, 71) > 0.5) continue;
    // Uferrichtung aus der Steigung der Uferlinie, Normale zeigt ins Wasser (+y)
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    const rx = x + nx * 2;
    const ry = y0 + ny * 2;
    let ok = !boxes.some((b) => Math.hypot(b.cx - rx, b.cy - ry) < Math.max(b.w, b.d) / 2 + 4);
    ok &&= !trees.some((t) => Math.hypot(t.x - rx, t.y - ry) < t.r + 3) && !inVineyard(geo.id, [rx, ry]);
    for (let k = 0; ok && k <= 18; k += 2) {
      const px = rx + nx * k;
      const py = ry + ny * k;
      if (near(nodes, px, py, 16) || near(road, px, py, 10) || near(ferry, px, py, 18) || near(boats, px, py, 12)) ok = false;
      else if (busy.some((z) => inShape([px, py], z.shape, 20))) ok = false;
    }
    if (!ok) continue;
    placed.push(x);
    // Modell: Steg läuft nach −Y (im Spiel +Karten-y); Drehung so, dass er der Normalen folgt.
    // Belag knapp über dem Wasser (Wasserspiegel 0), auch wenn das Ufer höher liegt
    out.push({ kind: 'badesteg', x: rx, y: ry, rot: Math.atan2(nx, ny), lift: Math.max(0, Math.min(hf(rx, ry), 1.2)) - hf(rx, ry) });
  }
  return out;
}

/**
 * Bootshäuser am Klarsee vor der Seepromenade (Felsenburg, Villenviertel am Wasser): auf Pfählen
 * 8 weit übers Wasser, weit auseinander; nicht an Badestegen, Feldern, Straßen, Häusern,
 * Bäumen, Fährweg, Booten, Strandbad und Bach.
 */
export function lakeBoathouses(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[], jetties: Spot[]): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  const placed: number[] = jetties.map((j) => j.x);
  for (let x = 330; x < 830; x += 6) {
    if (placed.some((px) => Math.abs(px - x) < 70) || hash(x, 0, 83) > 0.45) continue;
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    // Das Stadtbild zeichnet den Sand gut 8 über die Uferlinie: Rückwand dort, Haus über dem Wasser
    const rx = x + nx * 9;
    const ry = y0 + ny * 9;
    if (geo.inRiver([rx, ry], 25) || hf(rx - nx * 2, ry - ny * 2) > 1.6) continue;
    let ok = !boxes.some((b) => Math.hypot(b.cx - rx, b.cy - ry) < Math.max(b.w, b.d) / 2 + 6);
    ok &&= !trees.some((t) => Math.hypot(t.x - rx, t.y - ry) < t.r + 4);
    for (let k = -4; ok && k <= 8; k += 2) {
      const px = rx + nx * k;
      const py = ry + ny * k;
      if (near(nodes, px, py, 18) || near(road, px, py, 10) || near(ferry, px, py, 11) || near(boats, px, py, 14)) ok = false;
      else if (busy.some((z) => inShape([px, py], z.shape, 20))) ok = false;
    }
    if (!ok) continue;
    placed.push(x);
    out.push({ kind: 'bootshaus', x: rx, y: ry, rot: Math.atan2(nx, ny), lift: -hf(rx, ry) });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Uferbänke am Klarsee (Felsenburg): auf dem Sandstreifen, Blick aufs Wasser, in lockerer Reihe
 * (mind. 70 auseinander, nicht vor Weinbergen); nicht an Stegen, Bootshäusern, Feldern, Straßen, Häusern, Bäumen, Bach und
 * belebten Zonen.
 */
export function lakeBenches(map: GameMap, boxes: CityBox[], trees: CityTree[], avoid: Spot[]): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const others: [number, number][] = avoid.map((o) => [o.x, o.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  for (let x = 280; x < 1180; x += 5) {
    if (out.some((o) => Math.abs(o.x - x) < 70) || hash(x, 1, 59) > 0.55) continue;
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    const bx = x + nx;
    const by = y0 + ny;
    if (inVineyard(geo.id, [bx - nx * 8, by - ny * 8]) || inVineyard(geo.id, [bx, by])) continue;
    if (geo.inRiver([bx, by], 20) || near(others, bx, by, 22) || near(nodes, bx, by, 22) || near(road, bx, by, 9)) continue;
    if (busy.some((z) => inShape([bx, by], z.shape, 15))) continue;
    if (boxes.some((b) => Math.hypot(b.cx - bx, b.cy - by) < Math.max(b.w, b.d) / 2 + 3)) continue;
    if (trees.some((t) => Math.hypot(t.x - bx, t.y - by) < t.r + 2)) continue;
    out.push({ kind: 'bank', x: bx, y: by, rot: Math.atan2(nx, ny) });
  }
  return out;
}

/**
 * Holzbrücken für Fußgänger über den Wildbach in der Klamm (Felsenburg): quer zum Bach, weit weg von
 * Straßenbrücken, Feldern, Häusern und Bäumen an den Enden, höchstens zwei, mindestens 120 auseinander.
 * Deck an den Enden auf der höheren Uferhöhe.
 */
export function streamFootbridges(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const half = STREAM_HALF + 3;
  const out: Spot[] = [];
  for (let i = 0; i < STREAM.length - 1 && out.length < 2; i++) {
    const [ax, ay] = STREAM[i];
    const [bx, by] = STREAM[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const dx = (bx - ax) / len;
    const dy = (by - ay) / len;
    const cxs = -dy;
    const cys = dx;
    for (let t = 20; t < len - 20 && out.length < 2; t += 6) {
      const x = ax + dx * t;
      const y = ay + dy * t;
      if (y < 280 || y > 720 || hash(x, y, 97) > 0.5) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 120)) continue;
      if (near(road, x, y, 45) || near(nodes, x, y, 30)) continue;
      const ends: [number, number][] = [
        [x + cxs * half, y + cys * half],
        [x - cxs * half, y - cys * half],
      ];
      let ok = true;
      for (const [ex, ey] of ends) {
        if (geo.inRiver([ex, ey], 0) || near(road, ex, ey, 12) || near(nodes, ex, ey, 18)) ok = false;
        if (boxes.some((b) => Math.hypot(b.cx - ex, b.cy - ey) < Math.max(b.w, b.d) / 2 + 4)) ok = false;
      }
      // keine Baumkrone über der Brücke
      for (let k = -half; ok && k <= half; k += 4)
        if (trees.some((tr) => Math.hypot(tr.x - (x + cxs * k), tr.y - (y + cys * k)) < tr.r + 3)) ok = false;
      if (!ok) continue;
      const hb = Math.max(hf(ends[0][0], ends[0][1]), hf(ends[1][0], ends[1][1]));
      out.push({ kind: 'fussbruecke', x, y, rot: Math.atan2(-cys, cxs), lift: hb + 0.15 - hf(x, y) });
    }
  }
  return out;
}

/**
 * Verwitterte Fischerstege an der Küste der Nebelinsel: am natürlichen Ufer 15 weit senkrecht ins
 * Wasser (Richtung aus dem Mittel der nassen Punkte ringsum), weit auseinander; nicht an Häfen,
 * Strandbad, Leuchtturm, Feldern, Straßen, Häusern, Bäumen, Wahrzeichen, Fährwegen und Booten. An
 * manchen liegt längsseits ein Ruderboot.
 */
export function coastJetties(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'nebelinsel') return [];
  const wet = (x: number, y: number, pad: number) => inWaterOf(geo, [x, y], pad);
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const marks = landmarkClears(map);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen', 'leuchtturm', 'markt'].includes(z.kind));
  const out: Spot[] = [];
  const placed: [number, number][] = [];
  const STEP = 5;
  // Zweiter Durchgang: Bootshäuser auf Pfählen an Villenküsten (zusätzlich, Abstand zu den Stegen)
  const houses: [number, number][] = [];
  for (const mode of ['steg', 'haus'] as const)
  for (let gx = 30; gx < geo.width - 30; gx += STEP) {
    for (let gy = 30; gy < geo.height - 30; gy += STEP) {
      // Uferpunkt: an Land, höchstens 1,5 vom Wasser
      if (wet(gx, gy, 0) || !wet(gx, gy, 1.5)) continue;
      if (mode === 'steg' && (hash(gx, gy, 131) > 0.6 || near(placed, gx, gy, 130))) continue;
      if (mode === 'haus' && (hash(gx, gy, 138) > 0.5 || near(houses, gx, gy, 90) || near(placed, gx, gy, 45) || geo.districtAt([gx, gy]).style !== 'villen')) continue;
      let sx = 0;
      let sy = 0;
      let cnt = 0;
      for (let a = 0; a < 16; a++) {
        const c = Math.cos((a * Math.PI) / 8);
        const s = Math.sin((a * Math.PI) / 8);
        if (wet(gx + c * 10, gy + s * 10, 0)) {
          sx += c;
          sy += s;
          cnt++;
        }
      }
      // gerades Ufer: etwa die Hälfte ringsum nass (keine Landzungen, keine engen Buchten)
      if (cnt < 6 || cnt > 10) continue;
      const l = Math.hypot(sx, sy) || 1;
      const nx = sx / l;
      const ny = sy / l;
      const tx = -ny;
      const ty = nx;
      // Das Stadtbild zeichnet Sand 8 über die Uferlinie ins Wasser: Steg beginnt 3 vor dessen Kante
      // (auf dem Sand) und reicht 12 ins sichtbare Wasser – dort auch seitlich nass
      const beach = beachOf(map);
      const bx0 = gx + nx * (beach - 3);
      const by0 = gy + ny * (beach - 3);
      let ok = !boxes.some((b) => Math.hypot(b.cx - gx, b.cy - gy) < Math.max(b.w, b.d) / 2 + 5);
      ok &&= !trees.some((t) => Math.abs(t.x - gx) < 12 && Math.abs(t.y - gy) < 12 && Math.hypot(t.x - gx, t.y - gy) < t.r + 3);
      for (let k = 0; ok && k <= 18; k += 2) {
        const px = bx0 + nx * k;
        const py = by0 + ny * k;
        if (k >= 4 && !(wet(px, py, -beach - 1) && wet(px + tx * 3, py + ty * 3, -beach) && wet(px - tx * 3, py - ty * 3, -beach))) ok = false;
        else if (near(nodes, px, py, 16) || near(road, px, py, 10) || near(ferry, px, py, 18) || near(boats, px, py, 14)) ok = false;
        else if (busy.some((z) => inShape([px, py], z.shape, 25))) ok = false;
        else if (marks.some(([x0, y0, x1, y1]) => px > x0 - 10 && px < x1 + 10 && py > y0 - 10 && py < y1 + 10)) ok = false;
      }
      if (!ok) continue;
      if (mode === 'haus') {
        // Rückwand an der Sandkante, Haus über dem Wasser (wie am Klarsee)
        houses.push([gx, gy]);
        const hx = gx + nx * (beach + 1);
        const hy = gy + ny * (beach + 1);
        out.push({ kind: 'bootshaus', x: hx, y: hy, rot: Math.atan2(nx, ny), lift: -hf(hx, hy) });
        continue;
      }
      placed.push([gx, gy]);
      const rot = Math.atan2(nx, ny) + (hash(gx, gy, 132) - 0.5) * 0.12;
      out.push({ kind: 'fischersteg', x: bx0, y: by0, rot, lift: Math.max(0, Math.min(hf(bx0, by0), 1)) - hf(bx0, by0) });
      // Ruderboot längsseits am Stegende (Bug landeinwärts oder hinaus), Seite nach Zufall
      if (hash(gx, gy, 133) < 0.7) {
        const side = hash(gx, gy, 134) < 0.5 ? 1 : -1;
        const bx = bx0 + nx * 11 + tx * side * 2.7;
        const by = by0 + ny * 11 + ty * side * 2.7;
        if ([-3.2, 0, 3.2].every((s) => wet(bx + nx * s, by + ny * s, -beach - 0.9) && wet(bx + nx * s + tx * side * 1.2, by + ny * s + ty * side * 1.2, -beach - 0.5))) {
          const kinds = ['ruderboot_kai_gruen', 'ruderboot_kai_blau', 'ruderboot_kai_rot'];
          out.push({
            kind: kinds[Math.floor(hash(bx, by, 135) * kinds.length)],
            x: bx,
            y: by,
            rot: Math.atan2(-ny, nx) + (hash(bx, by, 136) - 0.5) * 0.1 + (hash(bx, by, 137) < 0.5 ? Math.PI : 0),
            lift: -hf(bx, by),
          });
        }
      }
    }
  }
  return out;
}

const GARAGES = ['garage_hell', 'garage_hell', 'garage_holz', 'garage_gruen'];

/**
 * Einzelgaragen neben Satteldachhäusern im Wohnviertel (fließend: je mehr Wohnviertel ringsum, desto
 * öfter): an einer Schmalseite des Hauses, Tor bevorzugt zur Türseite (dieselbe Regel wie wallWindows
 * in city3d.ts), Vorderkante bündig mit der Hauswand, Zufahrt endet an einer Straße. Nur wo Platz ist:
 * nicht auf Straßen, Häusern, Bäumen, Wasser, an Feldern, Wahrzeichen oder am steilen Hang.
 * Gibt die Plätze und Rechtecke zurück, in denen Pflanzen entfallen.
 */
/**
 * Gemüsebeete auf Gartenrasen: gehäuft im Klosterdorf (Felsenburg) und von dort über ein, zwei Blöcke
 * auslaufend, sonst vereinzelt in Wohn- und Villengärten (auf dem Land öfter). Längs zum nächsten
 * Haus ausgerichtet, nicht in Häusern, auf Straßen, an Feldern oder im Wasser; am Hang als Hangbeet.
 */
export function vegetableBeds(map: GameMap, lawns: CityLawn[], boxes: CityBox[], hf: HeightFn): { spots: Spot[]; clears: Props['clears'] } {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const marks = landmarkClears(map);
  const kloster = geo.districts.find((d) => d.name === 'Klosterdorf');
  const road: { x: number; y: number }[] = [];
  for (const { cv } of roadCurves(map).values()) for (let i = 0; i <= 40; i++) road.push(at(cv, i / 40));
  const roadNear = (x: number, y: number, d: number) => road.some((p) => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d);
  const base = geo.id === 'nebelhafen' ? 0.012 : 0.02;
  // Modell 7 × 4,4 auf 0,75 verkleinert (knapp 2 m lang), dazu etwas Rand
  const SCALE = 0.75;
  const W = 3.5 * SCALE + 0.3;
  const D = 2.2 * SCALE + 0.3;
  for (const l of lawns) {
    if (l.style !== 'wohn' && l.style !== 'villen') continue;
    const k = kloster ? Math.hypot(l.x - kloster.cx, l.y - kloster.cy) : Infinity;
    const p = base + 0.5 * (1 - Math.min(1, Math.max(0, (k - 50) / 90)));
    if (hash(l.x, l.y, 301) >= p) continue;
    // längs zum nächsten Haus
    let best: CityBox | null = null;
    let bd = 30;
    for (const b of boxes) {
      const d = Math.hypot(b.cx - l.x, b.cy - l.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    const ang = best ? best.ang : hash(l.x, l.y, 303) * Math.PI;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const corners = [[-W, -D], [W, -D], [W, D], [-W, D], [0, 0]].map(([u, v]) => [l.x + u * c - v * s, l.y + u * s + v * c] as [number, number]);
    const xs = corners.map((q) => q[0]);
    const ys = corners.map((q) => q[1]);
    const rect: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    // genau prüfen: keine Ecke (und nicht die Mitte) im gedrehten Haus samt 0,6 Rand
    const inHouse = (b: CityBox, x: number, y: number) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      const bc = Math.cos(b.ang);
      const bs = Math.sin(b.ang);
      return Math.abs(dx * bc + dy * bs) < b.w / 2 + 0.6 && Math.abs(-dx * bs + dy * bc) < b.d / 2 + 0.6;
    };
    if (boxes.some((b) => Math.abs(b.cx - l.x) < 25 && Math.abs(b.cy - l.y) < 25 && corners.some(([x, y]) => inHouse(b, x, y)))) continue;
    if (corners.some(([x, y]) => roadNear(x, y, ROAD_HALF + 0.5) || inWaterOf(geo, [x, y], 1))) continue;
    if (map.nodes.some((n) => Math.hypot(n.x - l.x, n.y - l.y) < 12)) continue;
    if (marks.some(([x0, y0, x1, y1]) => l.x > x0 - 6 && l.x < x1 + 6 && l.y > y0 - 6 && l.y < y1 + 6)) continue;
    if (spots.some((sp) => Math.hypot(sp.x - l.x, sp.y - l.y) < 10)) continue;
    const hs = corners.map(([x, y]) => hf(x, y));
    if (Math.max(...hs) - Math.min(...hs) > 2.4) continue;
    // Drehung: Modell-x (Beetlänge) entlang der Hausrichtung
    // am Hang knapp unter der oberen Ecke (bergseitig etwas eingegraben, talseitig Stützbretter; Modell reicht 4 × 0,75 = 3 tief)
    spots.push({ kind: 'gemuesebeet', x: l.x, y: l.y, rot: -ang, scale: SCALE, lift: Math.max(...hs) * 0.75 + Math.min(...hs) * 0.25 - hf(l.x, l.y) });
    clears.push(rect);
  }
  return { spots, clears };
}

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
export function cliffs(z: Zone, hf: HeightFn): Spot[] {
  if (z.shape.type !== 'poly') return [];
  const [a, b] = z.shape.points;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / len;
  const dy = (b[1] - a[1]) / len;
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
    if (drop < 6) continue;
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

/**
 * Metro-Abgänge: an jeder Metro-Haltestelle ein Treppenschacht in der größten Lücke zwischen den
 * Straßen, die vom Feld abgehen (dort, wo sonst ein Haus an der Ecke stünde), Einstieg zum Feld hin.
 */
export function metroEntrances(map: GameMap): { spots: Spot[]; clears: Props['clears'] } {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const stations = new Set(map.edges.filter((e) => e.transport === 'metro').flatMap((e) => [e.a, e.b]));
  for (const id of stations) {
    const n = pos.get(id);
    if (!n) continue;
    // Richtungen, in die Straßen und Gleise das Feld verlassen
    const dirs = map.edges
      .filter((e) => (e.a === id || e.b === id) && (e.transport === 'rad' || e.transport === 'tram'))
      .map((e) => {
        const p = at(curveOf(e, pos, map), e.a === id ? 0.12 : 0.88);
        return Math.atan2(p.y - n.y, p.x - n.x);
      })
      .sort((a, b) => a - b);
    let ang = Math.PI / 4;
    if (dirs.length) {
      let best = -1;
      dirs.forEach((a, i) => {
        const b = i + 1 < dirs.length ? dirs[i + 1] : dirs[0] + 2 * Math.PI;
        if (b - a > best) {
          best = b - a;
          ang = (a + b) / 2;
        }
      });
    }
    const x = n.x + Math.cos(ang) * 14;
    const y = n.y + Math.sin(ang) * 14;
    if (x < 8 || y < 8 || x > map.width - 8 || y > map.height - 8) continue;
    // Einstieg (Vorderseite, lokal +z) zeigt zum Feld
    spots.push({ kind: 'metro_eingang', x, y, rot: Math.atan2(n.x - x, n.y - y) });
    clears.push([x - 8.5, y - 8.5, x + 8.5, y + 8.5]);
  }
  return { spots, clears };
}

/**
 * Fahrradständer neben den Metro-Abgängen: parallel zur Treppe, seitlich versetzt innerhalb der
 * geräumten Fläche, 1,7-fach wie die Passanten, auf der Seite mit mehr Abstand zur Straße; entfällt, wenn beide Seiten zu nah
 * an Straße oder Wasser liegen.
 */
export function bikeRacks(map: GameMap, entrances: Spot[]): Spot[] {
  const geo = geoOf(map);
  const road: number[] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil(Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) / 2));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push(p.x, p.y);
    }
  }
  const roadDist = (x: number, y: number) => {
    let d = Infinity;
    for (let k = 0; k < road.length; k += 2) {
      const dx = road[k] - x;
      const dy = road[k + 1] - y;
      if (Math.abs(dx) < d && Math.abs(dy) < d) d = Math.min(d, Math.hypot(dx, dy));
    }
    return d;
  };
  const out: Spot[] = [];
  for (const e of entrances) {
    if (e.kind !== 'metro_eingang') continue;
    const fx = Math.sin(e.rot);
    const fy = Math.cos(e.rot);
    let best: { x: number; y: number; d: number } | null = null;
    for (const side of [1, -1]) {
      const x = e.x + fy * side * 5.4;
      const y = e.y - fx * side * 5.4;
      const pts: [number, number][] = [];
      for (const t of [-3.3, 0, 3.3]) for (const s of [-1.9, 1.9]) pts.push([x + fx * t + fy * s, y + fy * t - fx * s]);
      if (pts.some(([px, py]) => inWaterOf(geo, [px, py], 1))) continue;
      const d = Math.min(...pts.map(([px, py]) => roadDist(px, py)));
      if (d > 7.2 && (!best || d > best.d)) best = { x, y, d };
    }
    if (best) out.push({ kind: 'fahrradstaender', x: best.x, y: best.y, rot: e.rot, scale: 1.7 });
  }
  return out;
}

/**
 * Fahrradständer im Universitätsviertel (Nebelhafen): gleich hinter dem Gehweg, längs zur Straße,
 * die Räder zeigen zur Fahrbahn. Gehäuft um die Viertelmitte und nach außen weich auslaufend;
 * nicht an Feldern, in Häusern, im Wasser, an Wahrzeichen oder an anderem Kleinkram.
 */
export function studentBikeRacks(map: GameMap, boxes: CityBox[], taken: Spot[]): Spot[] {
  const geo = geoOf(map);
  const uni = geo.districts.find((d) => d.name === 'Universitätsviertel');
  if (!uni) return [];
  const marks = landmarkClears(map);
  const out: Spot[] = [];
  const inHouse = (x: number, y: number) =>
    boxes.some((b) => {
      if (Math.abs(b.cx - x) > 25 || Math.abs(b.cy - y) > 25) return false;
      const dx = x - b.cx;
      const dy = y - b.cy;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) < b.w / 2 + 0.8 && Math.abs(-dx * s + dy * c) < b.d / 2 + 0.8;
    });
  const curves = [...roadCurves(map).values()].map(({ cv }) => cv);
  const roadPts: { x: number; y: number }[] = [];
  for (const cv of curves) for (let i = 0; i <= 50; i++) roadPts.push(at(cv, i / 50));
  const tooCloseToRoad = (x: number, y: number) => roadPts.some((p) => Math.abs(p.x - x) < 9 && Math.abs(p.y - y) < 9 && Math.hypot(p.x - x, p.y - y) < ROAD_HALF + 0.4);
  curves.forEach((cv, ci) => {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y);
    const n = Math.max(1, Math.floor(len / 30));
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const p = at(cv, t);
      const q = at(cv, Math.min(1, t + 0.02));
      const tl = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const tx = (q.x - p.x) / tl;
      const ty = (q.y - p.y) / tl;
      const side = hash(ci, k, 401) < 0.5 ? 1 : -1;
      const d = Math.hypot(p.x - uni.cx, p.y - uni.cy);
      const w = 1 - Math.min(1, Math.max(0, (d - 60) / 80));
      if (hash(ci, k, 403) >= 0.75 * w) continue;
      // Mitte des Ständers knapp hinter der Gehwegkante; Räder ragen ~1,8 zur Straße
      const off = ROAD_HALF + 2.6;
      const x = p.x - ty * side * off;
      const y = p.y + tx * side * off;
      const pts: [number, number][] = [];
      for (const u of [-3.4, 0, 3.4]) for (const v of [-1.9, 1.9]) pts.push([x + tx * u - ty * side * v, y + ty * u + tx * side * v]);
      if (pts.some(([px, py]) => inHouse(px, py) || inWaterOf(geo, [px, py], 1))) continue;
      if (tooCloseToRoad(x + ty * side * 1.9, y - tx * side * 1.9)) continue;
      if (map.nodes.some((nd) => Math.hypot(nd.x - x, nd.y - y) < 14)) continue;
      if (marks.some(([x0, y0, x1, y1]) => x > x0 - 4 && x < x1 + 4 && y > y0 - 4 && y < y1 + 4)) continue;
      if ([...taken, ...out].some((sp) => Math.hypot(sp.x - x, sp.y - y) < 9)) continue;
      out.push({ kind: 'fahrradstaender', x, y, rot: Math.atan2(tx, ty), scale: 1.7 });
    }
  });
  return out;
}

/** Grundriss-Lage der Straßenlaternen (alle 72 am Straßenrand, Seite im Wechsel; city3d streetLamps). */
export function streetLampXY(map: GameMap): [number, number][] {
  const geo = geoOf(map);
  const spots: [number, number][] = [];
  let side = 1;
  for (const { cv } of roadCurves(map).values()) {
    let len = 0;
    let prev = at(cv, 0);
    const samples = Array.from({ length: 21 }, (_, i) => at(cv, i / 20));
    const cum = samples.map((p) => {
      len += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
      return len;
    });
    for (let s = 34; s < len - 20; s += 72) {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const a = samples[i - 1];
      const b = samples[i];
      const f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      side = -side;
      const x = a.x + dx * f + (-dy / l) * 8 * side;
      const y = a.y + dy * f + (dx / l) * 8 * side;
      if (geo.inRiver([x, y], 4) || geo.inSea([x, y], 2)) continue;
      spots.push([x, y]);
    }
  }
  return spots;
}

/**
 * Straßencafés im Universitätsviertel (Nebelhafen): drei, vier Bistrotische in einer Reihe auf dem
 * Gehweg vor einer Hausfront (Schirme ragen über den Gehweg, nicht über die Fahrbahn). Höchstens zwei
 * Cafés, nahe der Viertelmitte, nicht an Feldern, in Häusern, im Wasser, an Wahrzeichen oder Kleinkram.
 */
export function studentCafes(map: GameMap, boxes: CityBox[], taken: Spot[], lawns: CityLawn[] = []): Spot[] {
  const geo = geoOf(map);
  const uni = geo.districts.find((d) => d.name === 'Universitätsviertel');
  if (!uni) return [];
  const marks = landmarkClears(map);
  const R = 3.5; // Schirmradius 3,4 + etwas Luft
  const lamps = streetLampXY(map);
  const inHouse = (x: number, y: number, pad: number) =>
    boxes.some((b) => {
      if (Math.abs(b.cx - x) > 25 || Math.abs(b.cy - y) > 25) return false;
      const dx = x - b.cx;
      const dy = y - b.cy;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) < b.w / 2 + pad && Math.abs(-dx * s + dy * c) < b.d / 2 + pad;
    });
  const curves = [...roadCurves(map).values()].map(({ cv }) => cv);
  const roadPts: { x: number; y: number }[] = [];
  for (const cv of curves) for (let i = 0; i <= 60; i++) roadPts.push(at(cv, i / 60));
  const roadDist = (x: number, y: number) => {
    let best = Infinity;
    for (const p of roadPts) if (Math.abs(p.x - x) < 14 && Math.abs(p.y - y) < 14) best = Math.min(best, Math.hypot(p.x - x, p.y - y));
    return best;
  };
  // Kandidaten: Tischmitte so weit hinter der Fahrbahnkante, dass der Schirm gerade am Bordstein endet
  type Cand = { x: number; y: number; ci: number; side: number; t: number; w: number };
  const cand: Cand[] = [];
  curves.forEach((cv, ci) => {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y);
    const n = Math.max(2, Math.floor(len / 4));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const p = at(cv, t);
      const d = Math.hypot(p.x - uni.cx, p.y - uni.cy);
      if (d > 110) continue;
      const q = at(cv, Math.min(1, t + 0.02));
      const tl = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const tx = (q.x - p.x) / tl;
      const ty = (q.y - p.y) / tl;
      for (const side of [1, -1]) {
        const off = ROAD_HALF + R + 0.3;
        const x = p.x - ty * side * off;
        const y = p.y + tx * side * off;
        const ring: [number, number][] = [[x, y]];
        for (let a = 0; a < 8; a++) ring.push([x + Math.cos((a * Math.PI) / 4) * R, y + Math.sin((a * Math.PI) / 4) * R]);
        if (ring.some(([px, py]) => inHouse(px, py, 0.6) || inWaterOf(geo, [px, py], 1))) continue;
        if (roadDist(x, y) < ROAD_HALF + R - 0.2) continue;
        // eine Hausfront dicht dahinter (das Lokal)
        const bx = x - ty * side * (R + 3.5);
        const by = y + tx * side * (R + 3.5);
        if (!inHouse(bx, by, 0.5)) continue;
        if (map.nodes.some((nd) => Math.hypot(nd.x - x, nd.y - y) < 14 + R)) continue;
        if (marks.some(([x0, y0, x1, y1]) => x > x0 - R && x < x1 + R && y > y0 - R && y < y1 + R)) continue;
        if (taken.some((sp) => Math.hypot(sp.x - x, sp.y - y) < 6 + R)) continue;
        if (lamps.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < R + 1)) continue;
        // auf Pflaster, nicht im Vorgarten
        if (lawns.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 1)) continue;
        cand.push({ x, y, ci, side, t, w: d + hash(ci, k * side, 421) * 40 });
      }
    }
  });
  cand.sort((a, b) => a.w - b.w);
  const out: Spot[] = [];
  const cafes: { x: number; y: number }[] = [];
  for (const c of cand) {
    if (cafes.length >= 2) break;
    if (cafes.some((f) => Math.hypot(f.x - c.x, f.y - c.y) < 60)) continue;
    // Reihe entlang derselben Straßenseite, Abstand ≥ 7,5
    const row = [c];
    for (const o of cand) {
      if (row.length >= 4) break;
      if (o.ci !== c.ci || o.side !== c.side) continue;
      if (Math.hypot(o.x - c.x, o.y - c.y) > 26) continue;
      if (row.some((r) => Math.hypot(r.x - o.x, r.y - o.y) < 7.5)) continue;
      row.push(o);
    }
    if (row.length < 3) continue;
    const kind = hash(c.x, c.y, 423) < 0.5 ? 'cafetisch_rot' : 'cafetisch_gruen';
    for (const r of row) out.push({ kind, x: r.x, y: r.y, rot: hash(r.x, r.y, 425) * Math.PI * 2 });
    cafes.push(c);
  }
  return out;
}

/**
 * Fahrradständer im Ehrenhof der Universität: links und rechts der Portikus-Treppe, parallel zum
 * Hauptflügel (Modell wahrzeichen2.py uni: Hauptflügel y −27…−15, Portikus bis −9,5, Hof nach Süden offen).
 * Entfällt ein Platz, weil dort ein Feld liegt, bleibt der andere.
 */
export function uniBikeRacks(map: GameMap): Spot[] {
  const out: Spot[] = [];
  for (const z of geoOf(map).zones) {
    if (z.kind !== 'uni') continue;
    const [cx, cy] = shapeCenter(z.shape);
    for (const side of [1, -1]) {
      const x = cx + side * 16;
      const y = cy - 5;
      if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 12)) continue;
      out.push({ kind: 'fahrradstaender', x, y, rot: Math.PI / 2, scale: 1.7 });
    }
  }
  return out;
}

/** Berührt die Grundfläche eines Generator-Hauses (als Kreis genähert) eines der Rechtecke? */
export function boxTouches(rects: Props['clears'], b: CityBox): boolean {
  const r = Math.hypot(b.w, b.d) * 0.45;
  return rects.some(([x0, y0, x1, y1]) => Math.hypot(b.cx - Math.max(x0, Math.min(x1, b.cx)), b.cy - Math.max(y0, Math.min(y1, b.cy))) < r);
}

/**
 * Wartehäuschen an den Tram-Haltestellen: neben dem Gleis kurz hinter dem Kreuzungsplatz, auf der
 * Seite, wo keine andere Straße abgeht; offen zum Gleis. `taken`: schon belegte Plätze (Metro-Abgänge).
 */
export function tramShelters(map: GameMap, taken: Spot[] = [], boxes: CityBox[] = []): { spots: Spot[]; clears: Props['clears'] } {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const stops = new Set((map.lines ?? []).filter((l) => l.transport === 'tram').flatMap((l) => l.stops));
  const wrap = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  for (const id of stops) {
    const n = pos.get(id);
    if (!n) continue;
    const leave = (e: GameMap['edges'][number]) => {
      const p = at(curveOf(e, pos, map), e.a === id ? 0.12 : 0.88);
      return Math.atan2(p.y - n.y, p.x - n.x);
    };
    const mine = map.edges.filter((e) => e.a === id || e.b === id);
    const all = mine.filter((e) => e.transport === 'rad' || e.transport === 'tram').map(leave);
    let best: { x: number; y: number; rot: number; score: number } | null = null;
    for (const d of mine.filter((e) => e.transport === 'tram').map(leave)) {
      for (const side of [1, -1]) {
        const nx = -Math.sin(d) * side;
        const ny = Math.cos(d) * side;
        const x = n.x + Math.cos(d) * 15 + nx * 9.5;
        const y = n.y + Math.sin(d) * 15 + ny * 9.5;
        const a = Math.atan2(y - n.y, x - n.x);
        const score = Math.min(...all.map((b) => wrap(a - b)));
        if (score < 0.3 || taken.some((t) => Math.hypot(t.x - x, t.y - y) < 14)) continue;
        // kein Haus abreißen: Plätze, an denen ein Haus steht, entfallen
        const rect: [number, number, number, number] = [x - 4, y - 4, x + 4, y + 4];
        if (boxes.some((b) => Math.hypot(b.cx - x, b.cy - y) < 40 && boxTouches([rect], b))) continue;
        if (!best || score > best.score) best = { x, y, rot: Math.atan2(-nx, -ny), score };
      }
    }
    if (!best) continue;
    spots.push({ kind: 'wartehaeuschen', x: best.x, y: best.y, rot: best.rot });
    clears.push([best.x - 4, best.y - 4, best.x + 4, best.y + 4]);
  }
  return { spots, clears };
}

/** Almen in Felsenburg: Ostalm, Westhang über dem Kloster, Hang unter dem Gipfel (Mitte, Radius) */
const ALMS: [number, number, number][] = [[1250, 130, 240], [230, 190, 170], [1080, 300, 120]];

/**
 * Kuhherden auf freien Wiesenflecken der Almen: weit genug weg von Bäumen, Häusern, Straßen, Wasser
 * und besonderen Zonen. Nur Felsenburg. Gibt Lage, Drehung und Fellfarbe je Tier zurück.
 */
export function grazing(map: GameMap, trees: CityTree[], boxes: CityBox[]): { x: number; y: number; rot: number; color: string }[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 4));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (x: number, y: number, list: [number, number][], r: number) => list.some(([a, b]) => Math.abs(a - x) < r && Math.abs(b - y) < r && Math.hypot(a - x, b - y) < r);
  const treePts = trees.map((t) => [t.x, t.y] as [number, number]);
  const free = (x: number, y: number) =>
    x > 20 && y > 20 && x < map.width - 20 && y < map.height - 20 &&
    !inWaterOf(geo, [x, y], 8) &&
    !geo.zones.some((z) => inShape([x, y], z.shape)) &&
    // keine Kuh zwischen den Rebzeilen (Fläche samt Rand von 10)
    ![[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]].some(([dx, dy]) => inVineyard(geo.id, [x + dx, y + dy])) &&
    !near(x, y, road, 15) &&
    !near(x, y, treePts, 9.5) &&
    !boxes.some((b) => Math.abs(b.cx - x) < 30 && Math.abs(b.cy - y) < 30 && Math.hypot(b.cx - x, b.cy - y) < Math.max(b.w, b.d) / 2 + 9);
  // Almkühe (Braunvieh): graubraun bis rehbraun, ab und zu eine helle oder dunkle
  const COATS = ['#8b7763', '#9c8468', '#7a6552', '#a88d6c', '#8f7a66', '#c9b79c', '#5f4e42'];
  const out: { x: number; y: number; rot: number; color: string }[] = [];
  const herds: [number, number][] = [];
  for (let i = 0; i < 900 && herds.length < 9; i++) {
    const [ax, ay, ar] = ALMS[i % ALMS.length];
    const a = hash(i, 5, 51) * Math.PI * 2;
    const r = Math.sqrt(hash(i, 7, 53)) * ar;
    const x = ax + Math.cos(a) * r;
    const y = ay + Math.sin(a) * r;
    if (herds.some(([hx, hy]) => Math.hypot(hx - x, hy - y) < 70) || !free(x, y)) continue;
    herds.push([x, y]);
    const n = 3 + Math.floor(hash(x, y, 55) * 4);
    const mine: [number, number][] = [];
    for (let k = 0; k < n * 4 && mine.length < n; k++) {
      const b = hash(x, y, 57 + k) * Math.PI * 2;
      const d = 3 + hash(x, y, 59 + k) * 13;
      const cx = x + Math.cos(b) * d;
      const cy = y + Math.sin(b) * d;
      if (mine.some(([mx, my]) => Math.hypot(mx - cx, my - cy) < 7) || !free(cx, cy)) continue;
      mine.push([cx, cy]);
      out.push({ x: cx, y: cy, rot: hash(cx, cy, 61) * Math.PI * 2, color: COATS[Math.floor(hash(cx, cy, 63) * COATS.length)] });
    }
  }
  return out;
}

/** Kuh aus gerundeten Formen: Rumpf, Hals, Kopf mit hellem Maul, Ohren und Hörnern, Beine mit Hufen, Euter, Schwanz; Fellfarbe je Instanz. */
function cowMesh(cows: { x: number; y: number; rot: number; color: string }[], hf: HeightFn): THREE.InstancedMesh {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g0: THREE.BufferGeometry, color: string, place: (g: THREE.BufferGeometry) => void) => {
    const g = (g0.index ? g0.toNonIndexed() : g0);
    place(g);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  };
  // Rumpf: liegende Kapsel, höher als breit, Blick in +x; Widerrist und Hüfthöcker
  put(new THREE.CapsuleGeometry(1.15, 3.2, 4, 14), '#ffffff', (g) => g.rotateZ(Math.PI / 2).scale(1, 1.05, 0.78).translate(0, 3.3, 0));
  put(new THREE.SphereGeometry(0.9, 12, 8), '#ffffff', (g) => g.scale(1.3, 0.75, 0.75).translate(1.55, 3.95, 0));
  for (const side of [1, -1]) put(new THREE.SphereGeometry(0.42, 8, 6), '#ffffff', (g) => g.translate(-1.95, 4.1, side * 0.5));
  // schlanker Hals, schräg nach vorn unten (grasend)
  put(new THREE.CylinderGeometry(0.45, 0.82, 1.8, 10), '#f6f6f6', (g) => g.scale(1, 1, 0.8).rotateZ(-1.1).translate(2.8, 3.15, 0));
  // Kopf: verjüngter Keil vom Schädel zum Maul, dunkles feuchtes Flotzmaul
  const dir = [0.5, -0.87];
  const hx = 3.8, hy = 2.3;
  put(new THREE.CylinderGeometry(0.3, 0.48, 1.5, 10), '#f4f0ea', (g) => g.scale(1, 1, 0.78).rotateZ(-2.62).translate(hx, hy, 0));
  put(new THREE.SphereGeometry(0.34, 10, 6), '#4a3c36', (g) => g.scale(1.05, 0.8, 1.15).translate(hx + dir[0] * 0.78, hy + dir[1] * 0.78, 0));
  for (const side of [1, -1]) {
    // Ohren seitlich abstehend, kurze helle Hörner
    put(new THREE.BoxGeometry(0.14, 0.26, 0.55), '#e6e2dc', (g) => g.rotateX(side * 0.25).translate(hx - dir[0] * 0.55, hy - dir[1] * 0.55, side * 0.6));
    put(new THREE.ConeGeometry(0.08, 0.42, 6), '#efe6cf', (g) => g.rotateX(side * 1.1).rotateZ(-0.4).translate(hx - dir[0] * 0.75, hy - dir[1] * 0.75 + 0.12, side * 0.36));
  }
  // Beine: kräftiger Oberschenkel, schlanker Unterlauf, dunkle Hufe
  for (const [lx, lz] of [[1.8, 0.48], [1.8, -0.48], [-1.9, 0.5], [-1.9, -0.5]]) {
    put(new THREE.CylinderGeometry(0.32, 0.2, 1.4, 8), '#efefef', (g) => g.translate(lx, 1.8, lz));
    put(new THREE.CylinderGeometry(0.17, 0.15, 1.1, 7), '#e4e4e4', (g) => g.translate(lx, 0.68, lz));
    put(new THREE.CylinderGeometry(0.18, 0.21, 0.24, 8), '#2e2622', (g) => g.translate(lx, 0.12, lz));
  }
  // Euter und dünner Schwanz mit Quaste
  put(new THREE.SphereGeometry(0.5, 10, 6), '#e9c2b4', (g) => g.scale(1.15, 0.75, 1).translate(-1.15, 2.05, 0));
  put(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 5), '#dddddd', (g) => g.rotateZ(-0.08).translate(-2.95, 3.15, 0));
  put(new THREE.SphereGeometry(0.17, 6, 4), '#3a302a', (g) => g.scale(1, 1.7, 1).translate(-2.88, 1.95, 0));
  // etwas kleiner als bisher: passt neben Rebzeilen und Häuser
  const geo = mergeGeometries(parts).scale(0.85, 0.85, 0.85);
  // Normalen der gerundeten Formen bleiben erhalten (weich schattiert)
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), cows.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  cows.forEach((c, i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(c.x, hf(c.x, c.y) - 0.1, c.y), q.setFromAxisAngle(up, c.rot), one));
    mesh.setColorAt(i, col.set(c.color));
  });
  mesh.name = 'props-kuehe';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Marktbrunnen (Radius 5,5 wie im Stadtplan): Steinbecken mit Wasser, Säule mit zwei Schalen und
 * Knauf, aus den Schalen fällt Wasser als feiner Schleier. Drehkörper, je Teil eine Instanzgruppe.
 */
function fountainMeshes(spots: { x: number; y: number }[], hf: HeightFn): THREE.InstancedMesh[] {
  const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const stone = new THREE.MeshLambertMaterial({ color: '#b8ad98' });
  const water = new THREE.MeshLambertMaterial({ color: '#6f97a2' });
  const veil = new THREE.MeshLambertMaterial({ color: '#e8f1f4', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  // Becken: Wand mit Deckplatte (außen gerundet), innen tiefer
  const basin = lathe([[5.0, 0.2], [5.95, 0], [6.05, 0.95], [5.9, 1.2], [5.3, 1.2], [5.15, 1.0], [5.15, 0.3]]);
  const pool = new THREE.CircleGeometry(5.16, 28).rotateX(-Math.PI / 2).translate(0, 0.85, 0);
  // Säule mit großer und kleiner Schale, oben ein Knauf
  const column = lathe([
    [0.001, 0.8], [0.95, 0.8], [0.7, 1.2], [0.55, 2.5], [1.95, 2.75], [2.05, 3.0], [1.8, 3.05],
    [0.5, 3.1], [0.42, 4.25], [1.0, 4.45], [1.05, 4.6], [0.35, 4.7], [0.3, 4.95], [0.001, 5.4],
  ], 20);
  const bowl = new THREE.CircleGeometry(1.82, 20).rotateX(-Math.PI / 2).translate(0, 2.98, 0);
  // Wasserschleier von der großen Schale ins Becken und von der kleinen in die große
  const fall = new THREE.CylinderGeometry(2.0, 2.6, 2.1, 24, 1, true).translate(0, 1.95, 0);
  const fall2 = new THREE.CylinderGeometry(1.0, 1.4, 1.5, 18, 1, true).translate(0, 3.75, 0);
  const parts: [THREE.BufferGeometry, THREE.Material, boolean][] = [
    [basin, stone, true], [pool, water, false], [column, stone, true], [bowl, water, false], [fall, veil, false], [fall2, veil, false],
  ];
  const m = new THREE.Matrix4();
  return parts.map(([g, mat, shadow]) => {
    const mesh = new THREE.InstancedMesh(g, mat, spots.length);
    spots.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, hf(p.x, p.y), p.y)));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.name = 'props-brunnen';
    mesh.computeBoundingSphere();
    return mesh;
  });
}

/** Höhe der Schienenoberkante über dem Boden (wie das Tramband in city3d.transitMeshes) */
export function railHeight(hf: HeightFn): number {
  return 1.1 + (isFlat(hf) ? 0 : 1.2);
}

/**
 * Tram-Fahrleitung: Masten am Gehweg etwa alle 34 Einheiten (nicht auf den Kreuzungsplätzen),
 * Ausleger über die Gleismitte, dazu der Fahrdraht als feine Linie über dem ganzen Gleis.
 */
export function catenary(map: GameMap, hf: HeightFn): { spots: Spot[]; wire: number[] } {
  const spots: Spot[] = [];
  const wire: number[] = [];
  const wireY = railHeight(hf) + 9.4;
  const nodes = map.nodes;
  const nearNode = (x: number, y: number, r: number) => nodes.some((n) => Math.abs(n.x - x) < r && Math.abs(n.y - y) < r && Math.hypot(n.x - x, n.y - y) < r);
  for (const { pts } of tramTracks(map)) {
    if (pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const len = cum[cum.length - 1];
    const sample = (d: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])));
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      return { x: a.x + dx * t, y: a.y + dy * t, tx: dx / l, ty: dy / l };
    };
    // Fahrdraht in kurzen Stücken (folgt Kurven und Gelände)
    const n = Math.max(2, Math.ceil(len / 6));
    for (let i = 0; i < n; i++) {
      const p = sample((i / n) * len);
      const q = sample(((i + 1) / n) * len);
      wire.push(p.x, hf(p.x, p.y) + wireY, p.y, q.x, hf(q.x, q.y) + wireY, q.y);
    }
    // Masten auf einer Seite des Gleises
    for (let d = 17; d < len - 8; d += 34) {
      const p = sample(d);
      const mx = p.x - p.ty * 6.6;
      const my = p.y + p.tx * 6.6;
      if (nearNode(p.x, p.y, 16)) continue;
      // Ausleger (lokal +x) zeigt zur Gleismitte
      spots.push({ kind: 'fahrleitungsmast', x: mx, y: my, rot: Math.atan2(-(p.y - my), p.x - mx) });
    }
  }
  return { spots, wire };
}

/**
 * Fahrwasser-Tonnen entlang der Fährwege: etwa alle 70 Einheiten links rot, rechts grün
 * (in Fahrtrichtung vom kleineren Feld aus), nur wo rundum genug Wasser ist.
 */
export function buoys(map: GameMap): Spot[] {
  const geo = geoOf(map);
  const out: Spot[] = [];
  // nicht auf oder dicht neben Brücken: Straßen fein abgetastet
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const nearRoad = (x: number, y: number) => road.some(([rx, ry]) => Math.abs(rx - x) < 12 && Math.abs(ry - y) < 12 && Math.hypot(rx - x, ry - y) < 12);
  for (const e of map.edges.filter((x) => x.transport === 'faehre')) {
    const pts = resample(ferryRoute(map, e).water, 5);
    let cum = 0;
    let next = 35;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      cum += Math.hypot(b.x - a.x, b.y - a.y);
      if (cum < next) continue;
      next += 70;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      for (const side of [1, -1]) {
        const x = b.x - (dy / l) * 11 * side;
        const y = b.y + (dx / l) * 11 * side;
        if (!inWaterOf(geo, [x, y], -6) || nearRoad(x, y)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 20)) continue;
        out.push({ kind: side > 0 ? 'boje_rot' : 'boje_gruen', x, y, rot: hash(x, y, 9) * 6.28 });
      }
    }
  }
  return out;
}

/**
 * Leben auf den Marktplätzen: freie Pflasterstellen (nicht in Häusern, Wahrzeichen, Ständen, am
 * Brunnen oder an Feldmarken). Darauf stehen kleine Gruppen, die miteinander reden, und Tauben picken.
 */
function plazaLife(map: GameMap, boxes: CityBox[], stallRects: Props['clears'], fountains: { x: number; y: number }[]) {
  const geo = geoOf(map);
  const blocked = [...landmarkClears(map), ...stallRects];
  const people: { x: number; y: number; yaw: number }[] = [];
  // on: Boden eines Wahrzeichen-Modells (Mitte x, y und Höhe des Belags darüber) statt des Geländes
  const birds: { x: number; y: number; yaw: number; ph: number; on?: [number, number, number] }[] = [];
  for (const z of geo.zones.filter((zz) => zz.kind === 'markt')) {
    const b = shapeBounds(z.shape);
    const free = (x: number, y: number, pad: number) =>
      inShape([x, y], z.shape) &&
      !blocked.some(([x0, y0, x1, y1]) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad) &&
      !boxes.some((bx) => Math.abs(bx.cx - x) < 25 && Math.abs(bx.cy - y) < 25 && boxTouches([[x - pad, y - pad, x + pad, y + pad]], bx)) &&
      !fountains.some((f) => Math.hypot(f.x - x, f.y - y) < 7 + pad) &&
      !map.nodes.some((n) => Math.abs(n.x - x) < 9 && Math.abs(n.y - y) < 9 && Math.hypot(n.x - x, n.y - y) < 7 + pad);
    // Gruppen: zwei bis vier Leute im lockeren Kreis, einander zugewandt
    const centers: [number, number][] = [];
    for (let i = 0; i < 60 && centers.length < 4; i++) {
      const cx = b.minX + hash(b.minX, i, 71) * (b.maxX - b.minX);
      const cy = b.minY + hash(b.minY, i, 73) * (b.maxY - b.minY);
      if (!free(cx, cy, 2.5) || centers.some(([x, y]) => Math.hypot(x - cx, y - cy) < 12)) continue;
      centers.push([cx, cy]);
      const n = 2 + Math.floor(hash(cx, cy, 75) * 3);
      const a0 = hash(cx, cy, 77) * Math.PI * 2;
      const r = n === 2 ? 1.4 : 1.7;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + (hash(cx, cy, 79 + k) - 0.5) * 0.5;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        // Blick zur Kreismitte (Figuren schauen in ihre lokale +x-Richtung)
        const look = Math.atan2(cy - y, cx - x);
        people.push({ x, y, yaw: -look + (hash(x, y, 81) - 0.5) * 0.5 });
      }
    }
    // Tauben: Schwärme von 6–12 Vögeln, picken verstreut
    const flocks: [number, number][] = [];
    for (let i = 0; i < 80 && flocks.length < 3; i++) {
      const fx = b.minX + hash(b.maxX, i, 83) * (b.maxX - b.minX);
      const fy = b.minY + hash(b.maxY, i, 85) * (b.maxY - b.minY);
      if (!free(fx, fy, 1.5) || flocks.some(([x, y]) => Math.hypot(x - fx, y - fy) < 14) || centers.some(([x, y]) => Math.hypot(x - fx, y - fy) < 5)) continue;
      flocks.push([fx, fy]);
      const n = 6 + Math.floor(hash(fx, fy, 87) * 7);
      for (let k = 0; k < n * 3 && birds.filter((bd) => Math.hypot(bd.x - fx, bd.y - fy) < 6).length < n; k++) {
        const a = hash(fx, fy, 89 + k) * Math.PI * 2;
        const d = Math.sqrt(hash(fx, fy, 91 + k)) * 4.5;
        const x = fx + Math.cos(a) * d;
        const y = fy + Math.sin(a) * d;
        if (!free(x, y, 0.3) || birds.some((bd) => Math.hypot(bd.x - x, bd.y - y) < 0.7)) continue;
        birds.push({ x, y, yaw: hash(x, y, 93) * Math.PI * 2, ph: hash(x, y, 95) * 100 });
      }
    }
  }
  // Tauben auch auf dem Kiesplatz vor dem Uni-Portikus (zwischen den Fahrradständern) und auf dem
  // Wegkreuz im Klostergarten (Modelle wahrzeichen2.py uni, wahrzeichen3.py kloster; Mitte = Zonenmitte)
  const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const z of geo.zones) {
    if (z.kind !== 'uni' && z.kind !== 'kloster') continue;
    const [cx, cy] = shapeCenter(z.shape);
    const spots: [number, number][] = [];
    for (let k = 0; k < 9; k++) {
      if (z.kind === 'uni') spots.push([cx - 9 + hash(cx, k, 101) * 18, cy - 8.5 + hash(cy, k, 103) * 6.5]);
      else {
        const [ax, ay] = ARMS[k % 4];
        const d = 4 + hash(cx, k, 105) * 9;
        const s = (hash(cy, k, 107) - 0.5) * 1.8;
        spots.push([cx + ax * d + ay * s, cy + ay * d + ax * s]);
      }
    }
    for (const [x, y] of spots) {
      if (birds.some((bd) => Math.hypot(bd.x - x, bd.y - y) < 0.7) || map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 8)) continue;
      birds.push({ x, y, yaw: hash(x, y, 93) * Math.PI * 2, ph: hash(x, y, 95) * 100, on: [cx, cy, z.kind === 'uni' ? 0.18 : KLOSTER_LIFT + 0.12] });
    }
  }
  return { people, birds };
}

/** Straßentaube: gedrungener Rumpf, runder Kopf mit Schnabel, Schwanz, rötliche Beinchen; Farbe je Instanz. */
function pigeonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g0: THREE.BufferGeometry, color: string) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  };
  // Maße in Spieleinheiten (Figur ~5 hoch = 1,75 m → Taube gut 0,9 lang)
  put(new THREE.SphereGeometry(0.3, 8, 6).scale(1.45, 0.95, 0.9).rotateZ(0.15).translate(0, 0.42, 0), '#ffffff');
  put(new THREE.SphereGeometry(0.15, 7, 5).translate(0.4, 0.66, 0), '#d8d8e0');
  put(new THREE.ConeGeometry(0.045, 0.14, 4).rotateZ(-Math.PI / 2).translate(0.58, 0.64, 0), '#3a3432');
  put(new THREE.BoxGeometry(0.42, 0.05, 0.22).rotateZ(0.3).translate(-0.48, 0.42, 0), '#9a9aa2');
  for (const side of [1, -1]) put(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 4).translate(0.02, 0.11, side * 0.08), '#b4564a');
  return mergeGeometries(parts);
}

const GARDEN_SETS = ['gartengarnitur_gruen', 'gartengarnitur_rot', 'liegestuehle_blau', 'liegestuehle_gelb'];

/**
 * Gartenmöbel auf Gartenrasen in Villen- und Wohnvierteln: Holztisch mit Bänken und Sonnenschirm
 * oder zwei Liegen mit Beistelltisch, längs zum nächsten Haus. Villengärten öfter als Wohngärten.
 * Nicht auf Rasenflecken mit Blumenbeet (vegetation3d addGardens) oder Gemüsebeet, nicht in Häusern
 * (samt Schirm), an Straßen, Feldern, Wahrzeichen, im Wasser oder am Hang.
 */
export function gardenFurniture(map: GameMap, lawns: CityLawn[], boxes: CityBox[], hf: HeightFn, taken: Spot[]): { spots: Spot[]; clears: Props['clears'] } {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const marks = landmarkClears(map);
  const road: { x: number; y: number }[] = [];
  for (const { cv } of roadCurves(map).values()) for (let i = 0; i <= 40; i++) road.push(at(cv, i / 40));
  const roadNear = (x: number, y: number, d: number) => road.some((p) => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d);
  const R = 3.4;
  for (const l of lawns) {
    if (l.style !== 'wohn' && l.style !== 'villen') continue;
    if (hash(l.x, l.y, 331) >= (l.style === 'villen' ? 0.16 : 0.07)) continue;
    // nicht an der Tischkante (Schnittkante des Modells)
    if (l.x < R + 4 || l.y < R + 4 || l.x > geo.width - R - 4 || l.y > geo.height - R - 4) continue;
    // dort wächst schon ein Blumenbeet (gleiche Regel wie addGardens)
    if (hash(l.x, l.y, 91) < 0.22) continue;
    if (taken.some((t) => Math.hypot(t.x - l.x, t.y - l.y) < 9) || spots.some((t) => Math.hypot(t.x - l.x, t.y - l.y) < 14)) continue;
    let best: CityBox | null = null;
    let bd = 30;
    for (const b of boxes) {
      const d = Math.hypot(b.cx - l.x, b.cy - l.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    const ang = best ? best.ang : hash(l.x, l.y, 333) * Math.PI;
    const corners = [[-R, -R], [R, -R], [R, R], [-R, R], [0, -R], [0, R], [-R, 0], [R, 0], [0, 0]].map(([u, v]) => [l.x + u, l.y + v] as [number, number]);
    const inHouse = (b: CityBox, x: number, y: number) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      const bc = Math.cos(b.ang);
      const bs = Math.sin(b.ang);
      return Math.abs(dx * bc + dy * bs) < b.w / 2 + 0.8 && Math.abs(-dx * bs + dy * bc) < b.d / 2 + 0.8;
    };
    if (boxes.some((b) => Math.abs(b.cx - l.x) < 25 && Math.abs(b.cy - l.y) < 25 && corners.some(([x, y]) => inHouse(b, x, y)))) continue;
    if (corners.some(([x, y]) => roadNear(x, y, ROAD_HALF + 1.5) || inWaterOf(geo, [x, y], 1))) continue;
    if (map.nodes.some((n) => Math.hypot(n.x - l.x, n.y - l.y) < 12)) continue;
    if (marks.some(([x0, y0, x1, y1]) => l.x > x0 - 6 && l.x < x1 + 6 && l.y > y0 - 6 && l.y < y1 + 6)) continue;
    const hs = corners.map(([x, y]) => hf(x, y));
    if (Math.max(...hs) - Math.min(...hs) > 1.2) continue;
    const u = hash(l.x, l.y, 335);
    const kind = GARDEN_SETS[Math.min(3, Math.floor(u * 4))];
    spots.push({ kind, x: l.x, y: l.y, rot: -ang + (hash(l.x, l.y, 337) < 0.5 ? 0 : Math.PI), scale: 0.85 });
    clears.push([l.x - R, l.y - R, l.x + R, l.y + R]);
  }
  return { spots, clears };
}

export async function buildProps(map: GameMap, trees: CityTree[], hf: HeightFn, boxes: CityBox[] = [], lawns: CityLawn[] = []): Promise<Props | null> {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const cont = containers(map, boxes);
  spots.push(...cont.spots);
  const metro = metroEntrances(map);
  spots.push(...metro.spots);
  spots.push(...bikeRacks(map, metro.spots));
  const uniRacks = uniBikeRacks(map);
  spots.push(...uniRacks);
  const studentRacks = studentBikeRacks(map, boxes, spots);
  spots.push(...studentRacks);
  const shelters = tramShelters(map, metro.spots, boxes);
  spots.push(...shelters.spots);
  const cat = catenary(map, hf);
  spots.push(...cat.spots);
  spots.push(...buoys(map));
  spots.push(...quayside(map, boxes, hf, trees));
  const jetties = lakeJetties(map, boxes, hf, trees);
  spots.push(...jetties);
  const boathouses = lakeBoathouses(map, boxes, hf, trees, jetties);
  spots.push(...boathouses);
  spots.push(...lakeBenches(map, boxes, trees, [...jetties, ...boathouses]));
  spots.push(...streamFootbridges(map, boxes, hf, trees));
  spots.push(...coastJetties(map, boxes, hf, trees));
  const uniCafes = studentCafes(map, boxes, spots, lawns);
  spots.push(...uniCafes);
  for (const z of geo.zones) {
    if (z.kind === 'friedhof') spots.push(...graves(z));
    else if (z.kind === 'moor') for (const w of moorWalk(z)) spots.push({ kind: 'steg', x: w.x, y: w.y, rot: -w.ang });
    else if (z.kind === 'fels') spots.push(...cliffs(z, hf));
    else if (z.kind === 'park') spots.push(...benches(z, trees));
    else if (z.kind === 'markt') {
      const s = stalls(z);
      spots.push(...s.spots);
      clears.push(...s.clears);
    }
  }
  // Garagen erst jetzt: Häuser, die Marktständen, Metro-Abgängen oder Wartehäuschen weichen, bekommen keine
  const gone = [...clears, ...metro.clears, ...shelters.clears];
  const garage = garages(map, boxes.filter((b) => !gone.some(([x0, y0, x1, y1]) => b.cx >= x0 && b.cx <= x1 && b.cy >= y0 && b.cy <= y1)), hf, trees);
  spots.push(...garage.spots);
  const beds = vegetableBeds(map, lawns, boxes, hf);
  spots.push(...beds.spots);
  const garden = gardenFurniture(map, lawns, boxes, hf, beds.spots);
  spots.push(...garden.spots);
  // Marktbrunnen: dort, wo der Stadtplan ihn als Wasserkreis zeichnet (cityGenerator, Fall 'markt')
  const fountains = geo.zones.filter((z) => z.kind === 'markt').map((z) => {
    const b = shapeBounds(z.shape);
    return { x: b.maxX - 14, y: b.maxY - 12 };
  });
  // Marktcafés vor einer Hausfront am Platzrand (vor dem Platzleben, damit Gruppen und Tauben ausweichen)
  const cafeBlocked = [...landmarkClears(map), ...clears];
  for (const z of geo.zones) {
    if (z.kind !== 'markt') continue;
    const cafe = marketCafes(map, z, boxes, cafeBlocked, fountains);
    spots.push(...cafe.spots);
    clears.push(...cafe.clears);
  }
  if (!spots.length) return null;
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    shapes = await loadShapes('props', 0.35);
  } catch {
    return null;
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const byKind = new Map<string, Spot[]>();
  for (const s of spots) {
    if (!shapes.has(s.kind)) continue;
    const list = byKind.get(s.kind) ?? [];
    list.push(s);
    byKind.set(s.kind, list);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const objects: THREE.InstancedMesh[] = [];
  // Bojen: Lage merken, damit sie je Bild schaukeln können
  const floating: { mesh: THREE.InstancedMesh; i: number; pos: THREE.Vector3; rot: number; ph: number; amp: number }[] = [];
  for (const [kind, list] of byKind) {
    const mesh = new THREE.InstancedMesh(shapes.get(kind)!, material, list.length);
    mesh.name = `props-${kind}`;
    const col = new THREE.Color();
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      pos.set(s.x, hf(s.x, s.y) + (s.lift ?? 0), s.y);
      if (s.size) scl.set(...s.size);
      else scl.setScalar(s.scale ?? 1);
      mesh.setMatrixAt(i, m.compose(pos, q, scl));
      if (s.color) mesh.setColorAt(i, col.set(s.color));
      // Bojen schaukeln kräftig, vertäute Boote im Stadtwasser nur sacht
      if (kind.startsWith('boje') || kind.startsWith('ruderboot')) floating.push({ mesh, i, pos: pos.clone(), rot: s.rot, ph: hash(s.x, s.y, 17) * 6.28, amp: kind.startsWith('boje') ? 1 : 0.4 });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    objects.push(mesh);
  }
  // Kaskaden des Wildbachs in der Klamm (Felsenburg)
  if (geo.id === 'felsenburg') objects.push(...(cascadeMeshes(hf) as THREE.InstancedMesh[]));
  // Trockenmauern an steilen Bergstraßen (nur Karten mit Gelände)
  objects.push(...(dryWalls(map, hf, boxes) as THREE.InstancedMesh[]));
  objects.push(...(canalQuays(map, hf) as THREE.InstancedMesh[]));
  // Weidetiere auf den Almwiesen (Felsenburg)
  const herd = grazing(map, trees, boxes);
  if (herd.length) objects.push(cowMesh(herd, hf));
  // dazu Springbrunnen in den Parks (Bäume dort entfallen, siehe treeClears)
  const wells = parkFountains(map);
  if (fountains.length || wells.length) objects.push(...fountainMeshes([...fountains, ...wells], hf));
  // Marktplatz-Leben: plaudernde Gruppen und pickende Tauben
  const plaza = plazaLife(map, boxes, clears, fountains);
  const pecking: { i: number; pos: THREE.Vector3; yaw: number; ph: number }[] = [];
  let pigeons: THREE.InstancedMesh | null = null;
  if (plaza.people.length) {
    const g = personGeometry();
    g.setAttribute('aWalk', new THREE.InstancedBufferAttribute(new Float32Array(plaza.people.length * 2), 2));
    const mesh = new THREE.InstancedMesh(g, figureMaterial(new THREE.Vector2(0, 2.6), 4.5), plaza.people.length);
    mesh.name = 'props-plaudernde';
    const col = new THREE.Color();
    plaza.people.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      pos.set(p.x, hf(p.x, p.y) + 0.05, p.y);
      mesh.setMatrixAt(i, m.compose(pos, q, scl.setScalar(1)));
      mesh.setColorAt(i, col.set(CLOTHES[Math.floor(hash(p.x, p.y, 97) * CLOTHES.length)]));
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    objects.push(mesh);
  }
  if (plaza.birds.length) {
    // Taubengrau, ab und zu eine dunkle, eine braune oder eine helle
    const FEATHERS = ['#6f727c', '#777a84', '#656872', '#7b7d87', '#45464d', '#8a7262', '#bdbab4', '#72747e'];
    pigeons = new THREE.InstancedMesh(pigeonGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), plaza.birds.length);
    pigeons.name = 'props-tauben';
    const col = new THREE.Color();
    plaza.birds.forEach((b, i) => {
      const p = new THREE.Vector3(b.x, (b.on ? hf(b.on[0], b.on[1]) + b.on[2] : hf(b.x, b.y)) + 0.03, b.y);
      q.setFromAxisAngle(up, b.yaw);
      pigeons!.setMatrixAt(i, m.compose(p, q, scl.setScalar(1.25)));
      pigeons!.setColorAt(i, col.set(FEATHERS[Math.floor(hash(b.x, b.y, 99) * FEATHERS.length)]));
      pecking.push({ i, pos: p, yaw: b.yaw, ph: b.ph });
    });
    pigeons.castShadow = true;
    pigeons.computeBoundingSphere();
    objects.push(pigeons);
  }
  // Wartende an den Tram-Häuschen: ein bis drei Leute auf dem Gehweg davor, meist zum Gleis gewandt
  if (byKind.has('wartehaeuschen')) {
    const people: { x: number; y: number; yaw: number }[] = [];
    for (const sp of shelters.spots) {
      const fx = Math.sin(sp.rot);
      const fy = Math.cos(sp.rot);
      const n = 1 + Math.floor(hash(sp.x, sp.y, 31) * 3);
      for (let k = 0; k < n; k++) {
        const along = (hash(sp.x, sp.y, 33 + k) - 0.5) * 7;
        const out = 3.2 + hash(sp.x, sp.y, 37 + k) * 0.9;
        const x = sp.x + fx * out + fy * along;
        const y = sp.y + fy * out - fx * along;
        if (people.some((p) => Math.hypot(p.x - x, p.y - y) < 1.6)) continue;
        // Blick zum Gleis, etwas gedreht; manche schauen die Straße entlang (kommt die Tram?)
        const look = hash(sp.x, sp.y, 41 + k) < 0.3 ? Math.atan2(fx, fy) + (along > 0 ? 1 : -1) * Math.PI / 2 : Math.atan2(fx, fy);
        const dx = Math.sin(look);
        const dy = Math.cos(look);
        people.push({ x, y, yaw: Math.atan2(-dy, dx) + (hash(sp.x, sp.y, 43 + k) - 0.5) * 0.7 });
      }
    }
    if (people.length) {
      const geo = personGeometry();
      geo.setAttribute('aWalk', new THREE.InstancedBufferAttribute(new Float32Array(people.length * 2), 2));
      const mesh = new THREE.InstancedMesh(geo, figureMaterial(new THREE.Vector2(0, 2.6), 4.5), people.length);
      mesh.name = 'props-wartende';
      // auf dem Gehweg (roads3d: 0,55 hoch, am Hang 0,6 mehr)
      const walk = 0.55 + (isFlat(hf) ? 0 : 0.6);
      const col = new THREE.Color();
      people.forEach((p, i) => {
        q.setFromAxisAngle(up, p.yaw);
        pos.set(p.x, hf(p.x, p.y) + walk, p.y);
        mesh.setMatrixAt(i, m.compose(pos, q, scl.setScalar(1)));
        mesh.setColorAt(i, col.set(CLOTHES[Math.floor(hash(p.x, p.y, 47) * CLOTHES.length)]));
      });
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      objects.push(mesh);
    }
  }
  // Fahrdraht als feine dunkle Linie (nur wenn die Masten geladen sind)
  if (byKind.has('fahrleitungsmast') && cat.wire.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(cat.wire, 3));
    const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2b2724' }));
    line.name = 'props-fahrdraht';
    objects.push(line as unknown as THREE.InstancedMesh);
  }
  // Marktstände nur, wenn sie auch geladen sind – sonst bleiben die Buden stehen
  const stallsLoaded = STALLS.some((k) => byKind.has(k));
  const free = [...(byKind.has('metro_eingang') ? metro.clears : []), ...(byKind.has('wartehaeuschen') ? shelters.clears : []), ...wells.map((w): [number, number, number, number] => [w.x - 9, w.y - 9, w.x + 9, w.y + 9])];
  return {
    objects,
    clears: [...(stallsLoaded ? clears : []), ...free],
    treeClears: free,
    // Garagen räumen nur Pflanzen (ihr Hüllrechteck kann Ecken von Nachbarhäusern streifen)
    plantClears: [
      ...(byKind.has('garage_hell') ? garage.clears : []),
      ...(byKind.has('gemuesebeet') ? beds.clears : []),
      ...(byKind.has('gartengarnitur_gruen') ? garden.clears : []),
      ...uniRacks.map((r): [number, number, number, number] => [r.x - 7, r.y - 4, r.x + 7, r.y + 4]),
      ...studentRacks.map((r): [number, number, number, number] => [r.x - 4.5, r.y - 4.5, r.x + 4.5, r.y + 4.5]),
      ...uniCafes.map((c): [number, number, number, number] => [c.x - 6.5, c.y - 6.5, c.x + 6.5, c.y + 6.5]),
      // Spielplätze: keine Bäume, Büsche oder Grasbüschel im Sand (Kronen ragen weit herein)
      ...parkPlaygrounds(map).map((p): [number, number, number, number] => [p.x - 19, p.y - 19, p.x + 19, p.y + 19]),
    ],
    replaced: byKind.has('container') ? cont.replaced : new Set(),
    tick(now: number) {
      const t = now / 1000;
      const e = new THREE.Euler();
      if (pigeons && pigeons.visible) {
        // Picken: kurz nach vorn kippen, dazwischen Kopf hoch; ab und zu ein kleiner Schwenk
        for (const b of pecking) {
          const c = (t * 0.9 + b.ph) % 3;
          const dip = c < 0.5 ? Math.sin((c / 0.5) * Math.PI) * 0.55 : c > 1.6 && c < 1.9 ? Math.sin(((c - 1.6) / 0.3) * Math.PI) * 0.4 : 0;
          const turn = Math.sin(t * 0.3 + b.ph) * 0.4;
          e.set(0, b.yaw + turn, -dip, 'YXZ');
          q.setFromEuler(e);
          pigeons.setMatrixAt(b.i, m.compose(b.pos, q, scl.setScalar(1.25)));
        }
        pigeons.instanceMatrix.needsUpdate = true;
      }
      if (!floating.length) return;
      for (const b of floating) {
        // langsames Kippen in zwei Richtungen und leichtes Auf und Ab
        e.set(Math.sin(t * 1.1 + b.ph) * 0.13 * b.amp, b.rot, Math.sin(t * 0.83 + b.ph * 1.3) * 0.11 * b.amp, 'YXZ');
        q.setFromEuler(e);
        pos.copy(b.pos);
        pos.y += (Math.sin(t * 1.4 + b.ph * 0.7) * 0.18 - 0.05) * b.amp;
        b.mesh.setMatrixAt(b.i, m.compose(pos, q, scl.setScalar(1)));
        b.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    setDetail(level: number) {
      // Container ersetzen Klötze und bleiben daher auch in Stufe 0 stehen
      for (const o of objects) o.visible = level > 0 || o.name === 'props-container' || o.name === 'props-metro_eingang' || o.name === 'props-wartehaeuschen';
    },
  };
}
