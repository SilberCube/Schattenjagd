import {
  PARK_LAKE,
  coastX,
  distToPolyline,
  geoOf,
  inShape,
  inWaterOf,
  pointInPolygon,
  riverCenterY,
  riverHalfWidth,
  shapeBounds,
  shapeCenter,
} from '../game';
import type { DistrictStyle, GameMap, Pt, Zone } from '../game';
import { createRng } from '../game/rng';
import { FELSENBURG_SCENERY, NEBELINSEL_SCENERY } from './cityScenery';
import { ROAD_HALF, at, roadCurves, tangentAt } from './transitGeometry';
import { inVineyard, vineRows } from './vineyards';
import type { Curve } from './transitGeometry';
import { parkFountains, parkPlaygrounds, pavilions } from './parkSpots';
import { placesFor } from './landmarkPlaces';
import { gardenFurniture, vegetableBeds } from './gardenSpots';
import { buoys, coastJetties, lakeBenches, lakeBoathouses, lakeJetties, streamFootbridges } from './shoreSpots';
import { heightOf } from './terrain3d';

/**
 * Illustrierter Stadtplan als SVG-Text (deterministisch): Häuser in Schrägansicht stehen
 * entlang der echten Straßen, dahinter Höfe und Gärten; Parks, Wasser, Bahn und Wahrzeichen.
 * Keine Schrift und keine Straßen – die liegen als Vektor darüber.
 */

export const COLORS = {
  ground: '#e9e4d5',
  /** Weinberg: Erde zwischen den Zeilen und Laub der Reben */
  vineSoil: '#b49c76',
  vine: '#5f8a34',
  water: '#4ea9de',
  waterDeep: '#3a96cf',
  waterEdge: '#2f7fb4',
  ripple: '#86c9ee',
  quay: '#a5a49c',
  grass: '#86c75c',
  lawn: '#cfe1ad',
  park: '#7cc152',
  parkEdge: '#5ea23a',
  path: '#f4efdf',
  pavement: '#e4ded0',
  treeDark: '#3d8b2e',
  treeLight: '#6dbd44',
};

const RED_ROOFS = ['#bd553a', '#c8653f', '#ab4a34', '#d27048', '#a34431', '#c45e44'];
const BROWN_ROOFS = ['#9b5b3f', '#a8694a', '#8e533c'];
const GREY_ROOFS = ['#c4c9cd', '#b3b9be', '#d1d4d6', '#a9b0b6', '#bcc2c2'];
const BLUE_ROOFS = ['#8fa3b5', '#9aaebf', '#7f95a8'];
const WALLS = ['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0'];
const BRICK_WALLS = ['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72'];
const MODERN_WALLS = ['#dfe3e6', '#d3d8dc', '#e7e9ea'];

export type RoofKind = 'pitched' | 'flat' | 'saw';
export interface Roof {
  kind: RoofKind;
  color: string;
  wall: string;
}

/** Bebauung je Viertel-Stil. */
interface Frontage {
  w: [number, number];
  d: [number, number];
  H: [number, number];
  gap: [number, number];
  setback: number;
  roof: 'red' | 'mixed' | 'grey' | 'brick' | 'industry' | 'villa';
  second: number;
  trees: number;
  lawn: number;
}

const FRONTAGE: Record<DistrictStyle, Frontage> = {
  altstadt: { w: [6, 10], d: [8, 11], H: [4.5, 7], gap: [0, 0.5], setback: 0, roof: 'red', second: 0.75, trees: 0.12, lawn: 0.15 },
  blockrand: { w: [9, 15], d: [8, 10], H: [7, 10], gap: [0, 0.4], setback: 0, roof: 'mixed', second: 0.45, trees: 0.45, lawn: 0.45 },
  wohn: { w: [10, 17], d: [7, 9], H: [6, 9], gap: [3, 7], setback: 2.5, roof: 'mixed', second: 0.35, trees: 0.55, lawn: 0.6 },
  villen: { w: [8, 11], d: [7, 9], H: [3, 4.5], gap: [8, 15], setback: 4, roof: 'villa', second: 0.12, trees: 0.85, lawn: 0.85 },
  kanal: { w: [6, 9], d: [7, 9], H: [5, 7.5], gap: [0, 0.8], setback: 0, roof: 'brick', second: 0.55, trees: 0.25, lawn: 0.3 },
  neubau: { w: [22, 34], d: [8, 10], H: [10, 15], gap: [10, 16], setback: 4, roof: 'grey', second: 0.3, trees: 0.6, lawn: 0.7 },
  industrie: { w: [20, 38], d: [14, 22], H: [6, 9], gap: [5, 10], setback: 2, roof: 'industry', second: 0.25, trees: 0.08, lawn: 0.05 },
};

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + ((1 << 24) + (c((n >> 16) & 255) << 16) + (c((n >> 8) & 255) << 8) + c(n & 255)).toString(16).slice(1);
}

/** Einfaches Raster für schnelle Nachbarsuchen. */
class Grid<T> {
  private cells = new Map<string, T[]>();
  constructor(private size: number) {}
  private key(x: number, y: number) {
    return `${Math.floor(x / this.size)},${Math.floor(y / this.size)}`;
  }
  add(x: number, y: number, item: T) {
    const k = this.key(x, y);
    const list = this.cells.get(k);
    if (list) list.push(item);
    else this.cells.set(k, [item]);
  }
  near(x: number, y: number, radius = 1): T[] {
    const cx = Math.floor(x / this.size);
    const cy = Math.floor(y / this.size);
    const out: T[] = [];
    for (let i = -radius; i <= radius; i++) {
      for (let j = -radius; j <= radius; j++) {
        const list = this.cells.get(`${cx + i},${cy + j}`);
        if (list) out.push(...list);
      }
    }
    return out;
  }
}

/** Überlappen zwei konvexe Vierecke? (Trennachsen-Test) */
function polysOverlap(a: Pt[], b: Pt[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y2 - y1;
      const ny = x1 - x2;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const [x, y] of a) {
        const v = x * nx + y * ny;
        minA = Math.min(minA, v);
        maxA = Math.max(maxA, v);
      }
      for (const [x, y] of b) {
        const v = x * nx + y * ny;
        minB = Math.min(minB, v);
        maxB = Math.max(maxB, v);
      }
      if (maxA <= minB || maxB <= minA) return false;
    }
  }
  return true;
}

/** Ein Gebäude für die 3D-Ansicht: Mittelpunkt, Drehung, Grundriss und Höhe in Karteneinheiten. */
export interface CityBox {
  cx: number;
  cy: number;
  ang: number;
  w: number;
  d: number;
  H: number;
  roof: Roof;
  /** Nur 3D: besonderes Aussehen (Speicher mit Ladeluken, Gründerzeit mit Stuck, Villa mit Walmdach), vom Generator nicht gesetzt */
  look?: 'speicher' | 'gruenderzeit' | 'villa' | 'neubau' | 'reihen';
}

/** Baum, Nadelbaum oder Felsbrocken für die 3D-Ansicht. */
export interface CityTree {
  x: number;
  y: number;
  r: number;
  kind: 'tree' | 'conifer' | 'rock';
}

/** Rasenfleck im Garten oder Hof (für Blumenbeete und Hecken in 3D). */
export interface CityLawn {
  x: number;
  y: number;
  r: number;
  style: DistrictStyle;
}

/** Was der Generator für die 3D-Ansicht sammelt. */
export interface CityParts {
  boxes: CityBox[];
  trees: CityTree[];
  /** Gärten und Höfe – optional, nur wenn gesammelt werden soll */
  lawns?: CityLawn[];
  /** Rebstöcke der Weinberge (Lage und Zeilenrichtung) – optional */
  vines?: { x: number; y: number; ang: number }[];
}

export interface CityOptions {
  /** Nur der Boden (Wasser, Parks, Plätze) – Häuser und Bäume kommen als 3D-Körper dazu */
  ground?: boolean;
  /** Hier landen alle Häuser und Bäume (gleicher Zufall wie im 2D-Bild) */
  parts?: CityParts;
}

export function generateCitySvg(map: GameMap, seed = 20261128, opts: CityOptions = {}): string {
  const { width, height } = map;
  // Häuser und Bäume auch im Stadtplan sammeln (nur gelesen, ändert das Bild nicht): die Ufer-Plätze
  // (Stege, Bootshäuser) richten sich danach wie in der Modellstadt
  const parts: CityParts | undefined = opts.parts ?? (opts.ground ? undefined : { boxes: [], trees: [], lawns: [] });
  /** Lage des gerade gezeichneten Hauses (box() bekommt lokale Koordinaten) */
  let frame = { cx: 0, cy: 0, ang: 0 };
  const geo = geoOf(map);
  const rng = createRng(seed);
  const rand = (a: number, b: number) => a + rng() * (b - a);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const f = (n: number) => n.toFixed(1);
  const pts = (p: Pt[]) => p.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
    w > 0.3 && h > 0.3 ? `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${extra}/>` : '';
  const polygon = (p: Pt[], fill: string, extra = '') => `<polygon points="${pts(p)}" fill="${fill}"${extra}/>`;
  const path = (p: Pt[]) => 'M' + p.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L');
  const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') =>
    `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}"${extra}/>`;

  /** Leuchtturm mit Lichtkegel; (lx, ly) = Fuß. */
  const lighthouse = (lx: number, ly: number) =>
    `<circle cx="${f(lx)}" cy="${f(ly + 2)}" r="8" fill="#cfc8b4" stroke="#8f8a7a" stroke-width="1"/>` +
    rect(lx - 3.5, ly - 20, 7, 20, '#f4f1ea', ' stroke="#9a9a9a" stroke-width="0.6"') +
    rect(lx - 3.5, ly - 16, 7, 4, '#d23b2f') +
    rect(lx - 3.5, ly - 8, 7, 4, '#d23b2f') +
    `<circle cx="${f(lx)}" cy="${f(ly - 20)}" r="4.5" fill="#f7d35a" stroke="#8a6d1c" stroke-width="0.8"/>` +
    `<circle cx="${f(lx)}" cy="${f(ly - 20)}" r="13" fill="none" stroke="#f7d35a" stroke-width="1" stroke-dasharray="2 3"/>`;

  // Geländehöhe (nur Bergstädte): oben Nadelwald, Fels und Geröll, weniger Häuser
  const elev = (p: Pt) => geo.elevation?.(p) ?? 0;
  const ramp = (h: number, from: number, to: number) => Math.min(1, Math.max(0, (h - from) / (to - from)));
  const steep = (p: Pt) => {
    if (!geo.elevation) return 0;
    const dx = elev([p[0] + 3, p[1]]) - elev([p[0] - 3, p[1]]);
    const dy = elev([p[0], p[1] + 3]) - elev([p[0], p[1] - 3]);
    return (Math.hypot(dx, dy) / 6) * 520;
  };
  const rock = (x: number, y: number, s: number) =>
    (parts?.trees.push({ x, y, r: s, kind: 'rock' }), '') +
    ellipse(x + s * 0.4, y + s * 0.5, s * 1.3, s * 0.8, 'rgba(40,35,25,0.22)') +
    ellipse(x, y, s * 1.3, s * 0.85, '#b4ad9c', ' stroke="#837c6c" stroke-width="0.6"') +
    ellipse(x - s * 0.35, y - s * 0.3, s * 0.6, s * 0.35, '#d0cabd');
  const conifer = (x: number, y: number, r: number) =>
    (parts?.trees.push({ x, y, r, kind: 'conifer' }), '') +
    ellipse(x + r * 0.6, y + r * 0.55, r * 0.95, r * 0.55, 'rgba(20,40,10,0.25)') +
    polygon([[x, y - r * 2], [x + r, y + r * 0.5], [x - r, y + r * 0.5]], '#2b5f35') +
    polygon([[x, y - r * 2], [x, y + r * 0.5], [x - r, y + r * 0.5]], '#3f7c45');
  const tree = (x: number, y: number, r: number) => {
    if (geo.elevation) {
      const h = elev([x, y]);
      if (h > 0.84 && rng() < ramp(h, 0.84, 0.95)) return rock(x, y, r * 0.8);
      if (rng() < ramp(h, 0.4, 0.62)) return conifer(x, y, r * 0.95);
    }
    parts?.trees.push({ x, y, r, kind: 'tree' });
    return (
      `<circle cx="${f(x + r * 0.35)}" cy="${f(y + r * 0.45)}" r="${f(r)}" fill="rgba(20,50,10,0.22)"/>` +
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${COLORS.treeDark}"/>` +
      `<circle cx="${f(x - r * 0.28)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.6)}" fill="${COLORS.treeLight}"/>`
    );
  };

  /**
   * Gebäude in Schrägansicht. (ox, oy) ist die Richtung „Welt-unten" im lokalen (gedrehten)
   * Koordinatensystem; die Wände ragen um H Einheiten in diese Richtung.
   */
  const box = (x: number, y: number, w: number, h: number, H: number, roof: Roof, ox = 0, oy = 1) => {
    const dx = H * ox;
    const dy = H * oy;
    const A: Pt = [x, y];
    const B: Pt = [x + w, y];
    const C: Pt = [x + w, y + h];
    const D: Pt = [x, y + h];
    const sh = ([px, py]: Pt, k = 1): Pt => [px + dx * k, py + dy * k];
    if (parts) {
      const c = Math.cos(frame.ang);
      const n = Math.sin(frame.ang);
      const u = x + w / 2;
      const v = y + h / 2;
      parts.boxes.push({ cx: frame.cx + u * c - v * n, cy: frame.cy + u * n + v * c, ang: frame.ang, w, d: h, H, roof });
    }
    let s = rect(x + dx * 0.9 + 1.6, y + dy * 0.9 + 1.2, w, h, 'rgba(40,35,25,0.18)');
    // sichtbare Seitenwände (die „unteren" Kanten im Weltsystem)
    const faces: [Pt, Pt, number][] = [
      [D, C, oy],
      [B, C, ox],
      [A, D, -ox],
      [A, B, -oy],
    ];
    for (const [p, q, facing] of faces) {
      if (facing > 0.2) s += polygon([p, q, sh(q), sh(p)], shade(roof.wall, facing > 0.7 ? 1 : 0.76));
    }
    if (w > 6 && H > 2.5 && oy > 0.5) {
      const p = sh(D, 0.45);
      const q = sh(C, 0.45);
      s += `<line x1="${f(p[0] + 1.4)}" y1="${f(p[1])}" x2="${f(q[0] - 1.4)}" y2="${f(q[1])}" stroke="${shade(roof.wall, 0.55)}" stroke-width="1.2" stroke-dasharray="1.3 1.7"/>`;
    }
    if (roof.kind === 'pitched') {
      const light = shade(roof.color, 1.14);
      if (w >= h) s += rect(x, y, w, h / 2, light) + rect(x, y + h / 2, w, h / 2, roof.color);
      else s += rect(x, y, w / 2, h, light) + rect(x + w / 2, y, w / 2, h, roof.color);
      s += rect(x, y, w, h, 'none', ` stroke="${shade(roof.color, 0.7)}" stroke-width="0.6"`);
    } else {
      s += rect(x, y, w, h, roof.color, ` stroke="${shade(roof.color, 0.72)}" stroke-width="0.6"`);
      s += rect(x + 1.1, y + 1.1, w - 2.2, h - 2.2, shade(roof.color, 1.07));
      if (roof.kind === 'saw') {
        const vertical = w >= h;
        const len = vertical ? w : h;
        for (let l = 3; l < len - 1; l += 3.4) {
          s += vertical
            ? `<line x1="${f(x + l)}" y1="${f(y + 1.2)}" x2="${f(x + l)}" y2="${f(y + h - 1.2)}" stroke="${shade(roof.color, 0.8)}" stroke-width="0.9"/>`
            : `<line x1="${f(x + 1.2)}" y1="${f(y + l)}" x2="${f(x + w - 1.2)}" y2="${f(y + l)}" stroke="${shade(roof.color, 0.8)}" stroke-width="0.9"/>`;
        }
      } else if (w > 8 && h > 8 && rng() < 0.45) {
        s += rect(x + rand(2, w - 6), y + rand(2, h - 6), 3.5, 3, shade(roof.color, 0.85));
      }
    }
    return s;
  };

  const roofFor = (kind: Frontage['roof']): Roof => {
    switch (kind) {
      case 'red':
        return rng() < 0.9 ? { kind: 'pitched', color: pick(RED_ROOFS), wall: pick(WALLS) } : { kind: 'flat', color: pick(GREY_ROOFS), wall: pick(WALLS) };
      case 'villa':
        return { kind: 'pitched', color: pick([...RED_ROOFS, ...BROWN_ROOFS, ...BLUE_ROOFS]), wall: pick(WALLS) };
      case 'brick':
        return { kind: 'pitched', color: pick([...RED_ROOFS, ...BROWN_ROOFS]), wall: pick(BRICK_WALLS) };
      case 'grey':
        return { kind: 'flat', color: pick(GREY_ROOFS), wall: pick(MODERN_WALLS) };
      case 'industry':
        return { kind: rng() < 0.55 ? 'saw' : 'flat', color: pick([...GREY_ROOFS, ...BLUE_ROOFS]), wall: pick(MODERN_WALLS) };
      default:
        return rng() < 0.6 ? { kind: 'pitched', color: pick(RED_ROOFS), wall: pick(WALLS) } : { kind: 'flat', color: pick(GREY_ROOFS), wall: pick(MODERN_WALLS) };
    }
  };

  // ---------- Straßen-Geometrie für Abstandsprüfungen ----------
  const roads = [...roadCurves(map).values()];
  const roadGrid = new Grid<[Pt, Pt]>(40);
  const roadPolys: { cv: Curve; pts: Pt[]; len: number; bridge: boolean }[] = [];
  for (const { cv } of roads) {
    const p: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const q = at(cv, i / 24);
      p.push([q.x, q.y]);
    }
    let len = 0;
    for (let i = 0; i < p.length - 1; i++) {
      len += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
      const mx = (p[i][0] + p[i + 1][0]) / 2;
      const my = (p[i][1] + p[i + 1][1]) / 2;
      roadGrid.add(mx, my, [p[i], p[i + 1]]);
    }
    roadPolys.push({ cv, pts: p, len, bridge: p.some((q) => geo.inRiver(q, 2)) });
  }
  const roadDist = (p: Pt): number => {
    let d = Infinity;
    for (const [a, b] of roadGrid.near(p[0], p[1], 1)) d = Math.min(d, distToSegLocal(p, a, b));
    return d;
  };
  function distToSegLocal([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  const stationGrid = new Grid<Pt>(40);
  for (const n of map.nodes) stationGrid.add(n.x, n.y, [n.x, n.y]);
  const nearStation = (p: Pt, r: number) => stationGrid.near(p[0], p[1], 1).some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < r);

  const blocked = (p: Pt, pad: number): boolean => {
    if (p[0] < -5 || p[1] < -5 || p[0] > width + 5 || p[1] > height + 5) return true;
    if (inWaterOf(geo, p, pad)) return true;
    if (geo.zones.some((z) => inShape(p, z.shape, pad))) return true;
    if (geo.railways.some((r) => distToPolyline(p, r) < 9 + pad)) return true;
    if (geo.canals.some((c) => distToPolyline(p, c) < 7 + pad)) return true;
    return false;
  };

  // ---------- Häuser entlang der Straßen ----------
  type Building = { poly: Pt[]; ext: Pt[]; cx: number; cy: number };
  const buildingGrid = new Grid<Building>(30);
  const tall: { y: number; svg: string }[] = [];

  const tryPlace = (cx: number, cy: number, ang: number, w: number, d: number, H: number, roof: Roof): boolean => {
    // Am Berg wird es oben und an steilen Hängen dünn besiedelt
    if (geo.elevation && rng() < 0.75 * Math.max(ramp(elev([cx, cy]), 0.6, 0.85), ramp(steep([cx, cy]), 0.9, 1.6))) return false;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const toW = (u: number, v: number): Pt => [cx + u * cos - v * sin, cy + u * sin + v * cos];
    const poly = [toW(-w / 2, -d / 2), toW(w / 2, -d / 2), toW(w / 2, d / 2), toW(-w / 2, d / 2)];
    const ext = poly.map(([x, y]): Pt => [x, y + H]);
    const checks: Pt[] = [...poly, ...ext, [cx, cy], toW(0, -d / 2), toW(0, d / 2), toW(-w / 2, 0), toW(w / 2, 0)];
    for (const p of checks) {
      if (blocked(p, 1.5)) return false;
      if (roadDist(p) < ROAD_HALF + 0.8) return false;
      if (nearStation(p, 20)) return false;
    }
    const hull = [...poly, ...ext];
    const bbox = (pp: Pt[]) => [Math.min(...pp.map((p) => p[0])), Math.min(...pp.map((p) => p[1])), Math.max(...pp.map((p) => p[0])), Math.max(...pp.map((p) => p[1]))];
    const [x0, y0, x1, y1] = bbox(hull);
    for (const b of buildingGrid.near(cx, cy, 2)) {
      const [bx0, by0, bx1, by1] = bbox([...b.poly, ...b.ext]);
      if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue;
      if (polysOverlap(poly, b.poly)) return false;
    }
    buildingGrid.add(cx, cy, { poly, ext, cx, cy });
    const deg = (ang * 180) / Math.PI;
    frame = { cx, cy, ang };
    tall.push({
      y: cy,
      svg: `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${deg.toFixed(1)})">${box(-w / 2, -d / 2, w, d, H, roof, Math.sin(ang), Math.cos(ang))}</g>`,
    });
    frame = { cx: 0, cy: 0, ang: 0 };
    return true;
  };

  for (const road of roadPolys) {
    if (road.bridge) continue;
    // Bogenlänge → Punkt
    const cum: number[] = [0];
    for (let i = 1; i < road.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(road.pts[i][0] - road.pts[i - 1][0], road.pts[i][1] - road.pts[i - 1][1]));
    const tAt = (s: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t0 = (i - 1) / (road.pts.length - 1);
      const t1 = i / (road.pts.length - 1);
      return t0 + ((s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])) * (t1 - t0);
    };
    for (const side of [-1, 1]) {
      for (let s = 15; s < road.len - 15; ) {
        const mid = tAt(Math.min(road.len - 15, s + 6));
        const mp = at(road.cv, mid);
        const st = FRONTAGE[geo.districtAt([mp.x, mp.y]).style];
        const w = rand(st.w[0], st.w[1]);
        if (s + w > road.len - 14) break;
        const t = tAt(s + w / 2);
        const p = at(road.cv, t);
        const tg = tangentAt(road.cv, t);
        const nx = -tg.y * side;
        const ny = tg.x * side;
        const ang = Math.atan2(tg.y, tg.x);
        const d = rand(st.d[0], st.d[1]);
        const H = rand(st.H[0], st.H[1]);
        const roof = roofFor(st.roof);
        let placed = false;
        for (const extra of [0, H * Math.max(0, -ny), 3]) {
          const off = ROAD_HALF + 1.6 + st.setback + extra + d / 2;
          if (tryPlace(p.x + nx * off, p.y + ny * off, ang, w, d, H, roof)) {
            placed = true;
            // zweite Reihe (Hinterhaus)
            if (rng() < st.second) {
              const d2 = rand(st.d[0], st.d[1]) * 0.9;
              const off2 = off + d / 2 + rand(2.5, 6) + d2 / 2;
              tryPlace(p.x + nx * off2, p.y + ny * off2, ang, w * rand(0.7, 1), d2, rand(st.H[0], st.H[1]) * 0.9, roofFor(st.roof));
            }
            break;
          }
        }
        s += placed ? w + rand(st.gap[0], st.gap[1]) : 4;
      }
    }
  }

  // ---------- Höfe, Gärten, Bäume ----------
  const insideBuilding = (p: Pt) =>
    buildingGrid.near(p[0], p[1], 1).some((b) => pointInPolygon(p, b.poly) || pointInPolygon(p, [b.poly[3], b.poly[2], b.ext[2], b.ext[3]]));
  const lawns: string[] = [];
  const treesOut: { y: number; svg: string }[] = [];
  for (let gy = 4; gy < height; gy += 8) {
    for (let gx = 4; gx < width; gx += 8) {
      const p: Pt = [gx + rand(-3, 3), gy + rand(-3, 3)];
      if (blocked(p, 2) || roadDist(p) < ROAD_HALF + 3 || nearStation(p, 18) || insideBuilding(p)) continue;
      const st = FRONTAGE[geo.districtAt(p).style];
      if (geo.elevation) {
        // Fels und Geröll oben und unter steilen Wänden
        const h = elev(p);
        if (rng() < 0.2 * Math.max(ramp(h, 0.72, 0.95), ramp(steep(p), 1, 1.8))) {
          treesOut.push({ y: p[1], svg: rock(p[0], p[1], rand(1.4, 2.8)) });
          continue;
        }
      }
      const h = elev(p);
      // oben keine Gärten mehr, dafür ein Nadelwaldgürtel unter dem Fels
      const forest = 0.4 * ramp(h, 0.45, 0.65) * (1 - ramp(h, 0.8, 0.9));
      // In Weinbergen wachsen weder Bäume noch Rasen – der Zufall läuft trotzdem gleich weiter,
      // damit alles andere (Häuser, Bäume außerhalb) unverändert bleibt
      const vine = inVineyard(geo.id, p);
      if (rng() < st.lawn * (1 - ramp(h, 0.45, 0.7))) {
        // gleiche Zufallsfolge wie vorher: erst der Radius, dann weiter
        const r = rand(5, 7);
        if (!vine) {
          lawns.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r)}" fill="${COLORS.lawn}"/>`);
          parts?.lawns?.push({ x: p[0], y: p[1], r, style: geo.districtAt(p).style });
        }
      }
      if (rng() < st.trees * 0.45 * (1 - ramp(h, 0.82, 0.95)) + forest && roadDist(p) > ROAD_HALF + 4) {
        const before = parts?.trees.length ?? 0;
        const svg = tree(p[0], p[1], rand(2.3, 3.6));
        if (!vine) treesOut.push({ y: p[1], svg });
        else if (parts) parts.trees.length = before;
      }
    }
  }
  // Weinberge: Rebzeilen quer zum Hang, unterbrochen an Straßen, Häusern, Haltestellen und Zonen
  for (const row of vineRows(geo.id, geo.elevation ? (q) => geo.elevation!(q) : undefined, (p) => !blocked(p, 2) && roadDist(p) > ROAD_HALF + 3 && !nearStation(p, 16) && !insideBuilding(p) && !geo.zones.some((z) => inShape(p, z.shape, 3)))) {
    const d = row.pts.map((q, i) => `${i ? 'L' : 'M'}${f(q[0])} ${f(q[1])}`).join(' ');
    lawns.push(`<path d="${d}" fill="none" stroke="${COLORS.vineSoil}" stroke-width="2.6" stroke-linecap="round"/>`);
    lawns.push(`<path d="${d}" fill="none" stroke="${COLORS.vine}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="1.8 0.6"/>`);
    for (const q of row.pts) parts?.vines?.push({ x: q[0], y: q[1], ang: row.ang });
  }

  // Uferpromenade mit Bäumen (Nebelhafen)
  for (const side of geo.id === 'nebelhafen' ? [-1, 1] : []) {
    for (let x = 6; x < coastX(riverCenterY(1300)) - 10; x += rand(8, 12)) {
      const p: Pt = [x, riverCenterY(x) + side * (riverHalfWidth(x) + 6)];
      if (roadDist(p) < ROAD_HALF + 3 || nearStation(p, 18) || insideBuilding(p)) continue;
      if (geo.railways.some((r) => distToPolyline(p, r) < 12) || geo.canals.some((c) => distToPolyline(p, c) < 10)) continue;
      if (rng() < 0.8) treesOut.push({ y: p[1], svg: tree(p[0], p[1], rand(2.5, 3.4)) });
    }
  }
  tall.push(...treesOut);

  // ---------- Wahrzeichen ----------
  const flat: string[] = [];
  for (const z of geo.zones) drawZone(z);

  function drawZone(z: Zone) {
    const b = shapeBounds(z.shape);
    const [cx, cy] = shapeCenter(z.shape);
    const shapeSvg = (fill: string, extra = '') =>
      z.shape.type === 'ellipse' ? ellipse(z.shape.cx, z.shape.cy, z.shape.rx, z.shape.ry, fill, extra) : polygon(z.shape.points, fill, extra);
    const scatterTrees = (count: number, avoid: (p: Pt) => boolean) => {
      for (let i = 0; i < count; i++) {
        const p: Pt = [rand(b.minX + 3, b.maxX - 3), rand(b.minY + 3, b.maxY - 3)];
        if (!inShape(p, z.shape) || avoid(p)) continue;
        tall.push({ y: p[1], svg: tree(p[0], p[1], rand(2.6, 4.6)) });
      }
    };

    switch (z.kind) {
      case 'park': {
        flat.push(shapeSvg(COLORS.park, ` stroke="${COLORS.parkEdge}" stroke-width="1.6" stroke-linejoin="round"`));
        const lake = z.id === 'stadtpark' ? PARK_LAKE : null;
        // geschwungene Wege
        if (z.shape.type === 'poly') {
          const ps = z.shape.points;
          for (let i = 0; i < ps.length; i += 2) {
            const a = ps[i];
            const c = ps[(i + Math.floor(ps.length / 2)) % ps.length];
            const ctrl: Pt = [cx + rand(-30, 30), cy + rand(-30, 30)];
            flat.push(`<path d="M${f(a[0])} ${f(a[1])} Q${f(ctrl[0])} ${f(ctrl[1])} ${f(c[0])} ${f(c[1])}" fill="none" stroke="${COLORS.path}" stroke-width="2.2"/>`);
          }
        }
        if (lake) {
          flat.push(ellipse(lake.cx, lake.cy, lake.rx + 3, lake.ry + 3, '#d8cfae'));
          flat.push(ellipse(lake.cx, lake.cy, lake.rx, lake.ry, COLORS.water, ` stroke="${COLORS.waterEdge}" stroke-width="1.2"`));
          flat.push(ellipse(lake.cx + 14, lake.cy - 4, 11, 6, COLORS.park));
          tall.push({ y: lake.cy - 4, svg: tree(lake.cx + 14, lake.cy - 6, 3.8) });
          for (let i = 0; i < 6; i++) {
            flat.push(`<path d="M${f(lake.cx - 40 + i * 12)} ${f(lake.cy + 12 - (i % 2) * 18)} q3 -1.6 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1"/>`);
          }
          // Ruderboot und Glashaus
          flat.push(`<g transform="translate(${lake.cx - 22} ${lake.cy + 6}) rotate(-15)"><ellipse rx="6" ry="2.4" fill="#8a5a33"/><ellipse rx="4" ry="1.4" fill="#c59a6a"/></g>`);
          const gx = 690;
          const gy = 132;
          tall.push({
            y: gy,
            svg:
              ellipse(gx + 2, gy + 9, 20, 9, 'rgba(40,35,25,0.2)') +
              ellipse(gx, gy + 6, 19, 8.5, '#9fc6c8') +
              rect(gx - 19, gy - 2, 38, 8, '#bcdcdd') +
              ellipse(gx, gy - 2, 19, 8.5, '#d8eeee', ' stroke="#7aa6a8" stroke-width="0.8"') +
              ellipse(gx, gy - 7, 9, 5, '#e9f6f6', ' stroke="#7aa6a8" stroke-width="0.8"') +
              `<line x1="${gx - 19}" y1="${gy - 2}" x2="${gx + 19}" y2="${gy - 2}" stroke="#7aa6a8" stroke-width="0.5"/>`,
          });
        }
        const area = (b.maxX - b.minX) * (b.maxY - b.minY);
        scatterTrees(Math.round(area / 60), (p) =>
          lake ? ((p[0] - lake.cx) / (lake.rx + 6)) ** 2 + ((p[1] - lake.cy) / (lake.ry + 6)) ** 2 < 1 || Math.hypot(p[0] - 690, p[1] - 132) < 26 : false,
        );
        break;
      }
      case 'burg': {
        if (z.shape.type !== 'ellipse') break;
        const { rx, ry } = z.shape;
        // Burghügel: grün in der Stadt, auf dem Berggipfel kahler Fels mit Almrasen
        const hill = geo.elevation ? ['#c9c1aa', '#a39a82', '#d6cfba', '#cfd9a8'] : ['#8fc463', '#6a9c45', '#9ccd6e', '#a9d67b'];
        flat.push(ellipse(cx + 3, cy + 5, rx, ry, 'rgba(40,60,20,0.25)'));
        flat.push(ellipse(cx, cy, rx, ry, hill[0], ` stroke="${hill[1]}" stroke-width="1.4"`));
        flat.push(ellipse(cx - 4, cy - 5, rx * 0.75, ry * 0.72, hill[2]));
        flat.push(ellipse(cx - 7, cy - 9, rx * 0.5, ry * 0.47, hill[3]));
        // Serpentinenweg
        flat.push(`<path d="M${f(cx + rx - 4)} ${f(cy + 18)} Q${f(cx + 20)} ${f(cy + 30)} ${f(cx + 6)} ${f(cy + 14)} Q${f(cx - 14)} ${f(cy + 2)} ${f(cx + 8)} ${f(cy - 2)}" fill="none" stroke="${COLORS.path}" stroke-width="2.2"/>`);
        // Felsen und Bäume am Hang
        for (let i = 0; i < 26; i++) {
          const a = rand(0, Math.PI * 2);
          const r = rand(0.62, 0.92);
          const p: Pt = [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r];
          tall.push({ y: p[1], svg: i % 4 === 0 ? ellipse(p[0], p[1], 3.4, 2.4, '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.6, 3.8)) });
        }
        // Burg: Mauerring mit Türmen, Bergfried
        const bx = cx - 6;
        const by = cy - 12;
        const ring: Pt[] = [];
        for (let i = 0; i < 6; i++) ring.push([bx + Math.cos((i / 6) * Math.PI * 2) * 30, by + Math.sin((i / 6) * Math.PI * 2) * 20]);
        let s = polygon(ring.map(([x, y]) => [x + 2, y + 9] as Pt), 'rgba(40,35,25,0.22)');
        s += polygon(ring.map(([x, y]) => [x, y + 7] as Pt), '#a99d82');
        s += polygon(ring, '#d2c7a8', ' stroke="#8f8468" stroke-width="1.2"');
        s += polygon(ring.map(([x, y]) => [bx + (x - bx) * 0.82, by + (y - by) * 0.82] as Pt), '#c8bc9b');
        s += box(bx - 9, by - 9, 18, 14, 20, { kind: 'flat', color: '#9b9078', wall: '#d9cfb3' });
        s += box(bx + 4, by + 2, 16, 8, 9, { kind: 'pitched', color: '#6f8496', wall: '#d9cfb3' });
        for (const [x, y] of ring) {
          s += rect(x - 4, y - 8, 8, 10, '#c4b896') + ellipse(x, y + 2, 4, 2, '#b3a786') + ellipse(x, y - 8, 4.4, 2.4, '#7d6f57');
          s += `<path d="M${f(x - 4.6)} ${f(y - 8)} L${f(x)} ${f(y - 16)} L${f(x + 4.6)} ${f(y - 8)} Z" fill="#6f8496"/>`;
        }
        s += `<line x1="${bx}" y1="${by - 29}" x2="${bx}" y2="${by - 40}" stroke="#5c4f38" stroke-width="0.9"/><path d="M${bx} ${by - 40} l9 2.5 l-9 2.5 z" fill="#d23b2f"/>`;
        tall.push({ y: by + 20, svg: s });
        break;
      }
      case 'rennbahn': {
        if (z.shape.type !== 'ellipse') break;
        const { rx, ry } = z.shape;
        flat.push(ellipse(cx, cy, rx, ry, '#8fca61', ' stroke="#6aa847" stroke-width="1.2"'));
        flat.push(ellipse(cx, cy, rx - 9, ry - 9, 'none', ' stroke="#c98b55" stroke-width="10"'));
        flat.push(ellipse(cx, cy, rx - 3.5, ry - 3.5, 'none', ' stroke="#fff" stroke-width="0.9"'));
        flat.push(ellipse(cx, cy, rx - 14.5, ry - 14.5, 'none', ' stroke="#fff" stroke-width="0.9"'));
        flat.push(ellipse(cx, cy, rx - 15, ry - 15, '#9ad46c'));
        flat.push(ellipse(cx + 18, cy + 2, 12, 6, COLORS.water, ` stroke="${COLORS.waterEdge}" stroke-width="0.8"`));
        flat.push(`<line x1="${f(cx - 6)}" y1="${f(cy + ry - 14)}" x2="${f(cx - 6)}" y2="${f(cy + ry - 4)}" stroke="#fff" stroke-width="1.6"/>`);
        tall.push({ y: cy - ry + 6, svg: box(cx - 34, cy - ry + 4, 68, 8, 8, { kind: 'flat', color: '#8aa0b2', wall: '#e9e2d0' }) });
        for (const k of [-1, 0, 1]) {
          const hx = cx - 30 + k * 7;
          flat.push(ellipse(hx, cy + ry - 9.5 - Math.abs(k) * 0.5, 2.2, 1.3, ['#5b3a24', '#2b2b2b', '#8b5a2b'][k + 1]));
        }
        break;
      }
      case 'friedhof': {
        flat.push(shapeSvg('#8fc06c', ' stroke="#5e9a42" stroke-width="1.4"'));
        for (let y = b.minY + 7; y < b.maxY - 5; y += 5) {
          for (let x = b.minX + 7; x < b.maxX - 5; x += 4) {
            if (inShape([x, y], z.shape) && rng() < 0.75 && Math.hypot(x - cx, y - cy) > 14) flat.push(rect(x, y, 1.6, 2.4, '#b9b7ad'));
          }
        }
        if (z.shape.type === 'poly') {
          const ps = z.shape.points;
          for (let i = 0; i < ps.length; i++) {
            const [ax, ay] = ps[i];
            const [qx, qy] = ps[(i + 1) % ps.length];
            for (let t = 0.08; t < 1; t += 0.14) tall.push({ y: ay + (qy - ay) * t, svg: tree(ax + (qx - ax) * t, ay + (qy - ay) * t, 3) });
          }
        }
        const chapel: Roof = { kind: 'pitched', color: '#6f8496', wall: '#dccfb5' };
        tall.push({ y: cy, svg: box(cx - 3, cy - 9, 6, 15, 7, chapel) + box(cx - 8, cy - 4, 16, 5, 7, chapel) });
        break;
      }
      case 'kirmes': {
        flat.push(shapeSvg('#e9d9a8', ' stroke="#cbb77f" stroke-width="1.2"'));
        // Riesenrad
        const wx = cx - 18;
        const wy = cy - 6;
        const R = 22;
        let s = `<line x1="${wx - 12}" y1="${wy + R + 8}" x2="${wx}" y2="${wy}" stroke="#7a7f86" stroke-width="2"/><line x1="${wx + 12}" y1="${wy + R + 8}" x2="${wx}" y2="${wy}" stroke="#7a7f86" stroke-width="2"/>`;
        s += `<circle cx="${wx}" cy="${wy}" r="${R}" fill="none" stroke="#e4e7ea" stroke-width="2.4"/><circle cx="${wx}" cy="${wy}" r="${R}" fill="none" stroke="#9aa1a8" stroke-width="0.8"/>`;
        const gondola = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6', '#e67e22'];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const gx = wx + Math.cos(a) * R;
          const gy = wy + Math.sin(a) * R;
          s += `<line x1="${wx}" y1="${wy}" x2="${f(gx)}" y2="${f(gy)}" stroke="#b7bdc3" stroke-width="0.7"/>`;
          s += rect(gx - 2.4, gy, 4.8, 4, gondola[i % gondola.length], ' stroke="#444" stroke-width="0.4"');
        }
        s += `<circle cx="${wx}" cy="${wy}" r="2.6" fill="#7a7f86"/>`;
        tall.push({ y: wy + R, svg: s });
        // Karussell
        const kx = cx + 28;
        const ky = cy + 14;
        let k = ellipse(kx + 1.5, ky + 6, 12, 5, 'rgba(40,35,25,0.2)') + rect(kx - 11, ky - 1, 22, 6, '#f3e6c8') + ellipse(kx, ky + 5, 11, 4.4, '#e8d6ad');
        for (let i = 0; i < 8; i++) {
          const a0 = (i / 8) * Math.PI * 2;
          const a1 = ((i + 1) / 8) * Math.PI * 2;
          k += `<path d="M${kx} ${ky - 4} L${f(kx + Math.cos(a0) * 12)} ${f(ky - 1 + Math.sin(a0) * 5)} L${f(kx + Math.cos(a1) * 12)} ${f(ky - 1 + Math.sin(a1) * 5)} Z" fill="${i % 2 ? '#fff' : '#d8383b'}"/>`;
        }
        tall.push({ y: ky + 5, svg: k });
        // Zelte und Buden
        for (let i = 0; i < 5; i++) {
          const tx = cx + rand(-40, 45);
          const ty = cy + rand(8, 34);
          if (!inShape([tx, ty], z.shape, 0) || Math.hypot(tx - wx, ty - wy) < 30 || Math.hypot(tx - kx, ty - ky) < 16) continue;
          const c = pick(['#d8383b', '#2e86c1', '#27ae60', '#f39c12']);
          tall.push({
            y: ty,
            svg: box(tx - 5, ty - 3, 10, 6, 3.5, { kind: 'flat', color: c, wall: '#f4efe2' }) +
              `<path d="M${f(tx - 5)} ${f(ty - 3)} h10" stroke="#fff" stroke-width="1.4" stroke-dasharray="1.6 1.6"/>`,
          });
        }
        break;
      }
      case 'hafen': {
        flat.push(shapeSvg('#c9c7bf', ' stroke="#a3a097" stroke-width="1"'));
        const cols = ['#c0392b', '#2e86c1', '#27ae60', '#d68910', '#7d3c98', '#839192', '#16a085'];
        for (let y = b.minY + 4; y < b.maxY - 6; y += 5.4) {
          for (let x = b.minX + 4; x < b.maxX - 30; x += 13) {
            if (rng() < 0.82) {
              const c = pick(cols);
              tall.push({ y, svg: box(x, y, 11, 3.4, 1.8, { kind: 'flat', color: c, wall: shade(c, 0.8) }) });
            }
          }
        }
        // Kaikante mit Kränen zum Meer
        for (let y = b.minY + 14; y < b.maxY; y += 34) {
          const x = b.maxX - 12;
          tall.push({
            y: y + 30,
            svg:
              `<g stroke="#b9861a" stroke-width="1.6" fill="none"><line x1="${x - 5}" y1="${y + 8}" x2="${x - 5}" y2="${y - 18}"/><line x1="${x + 5}" y1="${y + 8}" x2="${x + 5}" y2="${y - 18}"/>` +
              `<line x1="${x - 12}" y1="${y - 18}" x2="${x + 30}" y2="${y - 18}"/><line x1="${x - 5}" y1="${y - 10}" x2="${x + 5}" y2="${y - 10}"/></g>` +
              rect(x - 7, y - 22, 14, 5, '#f0bf3a', ' stroke="#b9861a" stroke-width="0.8"'),
          });
        }
        break;
      }
      case 'bahnhof': {
        flat.push(shapeSvg(COLORS.pavement));
        let s = box(b.minX + 4, b.minY + 18, b.maxX - b.minX - 8, b.maxY - b.minY - 22, 9, { kind: 'flat', color: '#c6d6e0', wall: '#c9b48f' });
        for (let x = b.minX + 9; x < b.maxX - 6; x += 6) {
          s += `<line x1="${x}" y1="${b.minY + 19}" x2="${x}" y2="${b.maxY - 5}" stroke="#9fb4c2" stroke-width="1.2"/>`;
        }
        s += box(b.minX + 2, b.minY + 6, b.maxX - b.minX - 4, 12, 13, { kind: 'pitched', color: '#7d8b97', wall: '#dcc9a3' });
        const mx = (b.minX + b.maxX) / 2;
        s += box(mx - 5, b.minY - 2, 10, 9, 22, { kind: 'flat', color: '#7d8b97', wall: '#dcc9a3' });
        s += `<circle cx="${mx}" cy="${b.minY + 14}" r="2.6" fill="#fff" stroke="#555" stroke-width="0.6"/>`;
        tall.push({ y: b.minY + 24, svg: s });
        break;
      }
      case 'markt': {
        flat.push(shapeSvg(COLORS.pavement, ' stroke="#c9c1ae" stroke-width="1"'));
        for (let x = b.minX + 4; x < b.maxX; x += 5) flat.push(`<line x1="${x}" y1="${b.minY}" x2="${x}" y2="${b.maxY}" stroke="#d6cfbf" stroke-width="0.5"/>`);
        // Dom
        const stone = '#dccfb5';
        const slate: Roof = { kind: 'pitched', color: '#6f8496', wall: stone };
        const dx = b.minX + 10;
        const dy = b.minY + 6;
        tall.push({
          y: dy + 14,
          svg:
            box(dx + 20, dy, 10, 26, 12, slate) +
            box(dx, dy + 8, 42, 11, 12, slate) +
            `<circle cx="${dx + 44}" cy="${dy + 13.5}" r="6.5" fill="#62778a" stroke="#4d5f70" stroke-width="0.8"/>` +
            box(dx - 6, dy + 7, 9, 9, 26, { kind: 'flat', color: '#62778a', wall: stone }) +
            `<path d="M${dx - 6} ${dy + 7} L${dx - 1.5} ${dy + 1} L${dx + 3} ${dy + 7} Z" fill="#53687a"/>`,
        });
        // Brunnen und Marktstände
        flat.push(`<circle cx="${b.maxX - 14}" cy="${b.maxY - 12}" r="5.5" fill="${COLORS.water}" stroke="#9b9585" stroke-width="1.4"/>`);
        for (let i = 0; i < 4; i++) {
          const sx = b.minX + 8 + i * 12;
          const sy = b.maxY - 14;
          tall.push({ y: sy, svg: box(sx, sy, 9, 6, 3, { kind: 'flat', color: i % 2 ? '#d8383b' : '#2e86c1', wall: '#f4efe2' }) + `<path d="M${sx} ${sy} h9" stroke="#fff" stroke-width="1.2" stroke-dasharray="1.5 1.5"/>` });
        }
        break;
      }
      case 'stadion': {
        if (z.shape.type !== 'ellipse') break;
        const { rx, ry } = z.shape;
        const H = 7;
        tall.push({
          y: cy,
          svg:
            ellipse(cx + 2, cy + H + 2, rx, ry, 'rgba(40,35,25,0.2)') +
            ellipse(cx, cy + H, rx, ry, '#9a9ea3') +
            rect(cx - rx, cy, rx * 2, H, '#9a9ea3') +
            ellipse(cx, cy, rx, ry, '#d9dcdf', ' stroke="#8d9297" stroke-width="0.8"') +
            ellipse(cx, cy, rx - 6, ry - 6, '#c65f45') +
            ellipse(cx, cy, rx - 11, ry - 11, '#5fb43a') +
            `<rect x="${f(cx - rx + 16)}" y="${f(cy - ry + 14)}" width="${f(2 * rx - 32)}" height="${f(2 * ry - 28)}" fill="none" stroke="#fff" stroke-width="0.8"/>` +
            `<line x1="${f(cx)}" y1="${f(cy - ry + 14)}" x2="${f(cx)}" y2="${f(cy + ry - 14)}" stroke="#fff" stroke-width="0.8"/>` +
            `<circle cx="${f(cx)}" cy="${f(cy)}" r="4" fill="none" stroke="#fff" stroke-width="0.8"/>`,
        });
        break;
      }
      case 'uni': {
        flat.push(shapeSvg('#a6d17d', ' stroke="#7fb05a" stroke-width="1"'));
        const roof: Roof = { kind: 'pitched', color: '#b8573c', wall: '#efe0c0' };
        const w = b.maxX - b.minX;
        let s = box(b.minX + 6, b.minY + 4, w - 12, 12, 11, roof);
        s += box(b.minX + 6, b.minY + 16, 12, 30, 10, roof);
        s += box(b.maxX - 18, b.minY + 16, 12, 30, 10, roof);
        const mx = (b.minX + b.maxX) / 2;
        s += ellipse(mx, b.minY + 4, 8, 5, '#6d8f8f', ' stroke="#4f6e6e" stroke-width="0.8"') + ellipse(mx - 2, b.minY + 2.5, 3.5, 2, '#8fb1b1');
        tall.push({ y: b.minY + 20, svg: s });
        tall.push({ y: b.minY + 40, svg: tree(mx - 10, b.minY + 34, 3.4) + tree(mx + 10, b.minY + 38, 3.6) + tree(mx, b.minY + 46, 3) });
        break;
      }
      case 'muehle': {
        flat.push(shapeSvg('#a3d27f'));
        for (let i = 0; i < 5; i++) flat.push(`<path d="M${f(b.minX + 6)} ${f(b.minY + 12 + i * 9)} h${f(b.maxX - b.minX - 12)}" stroke="#c6dc8f" stroke-width="3"/>`);
        let s = ellipse(cx + 2, cy + 6, 9, 4, 'rgba(40,35,25,0.2)') + rect(cx - 7, cy - 14, 14, 18, '#efe3c6') + ellipse(cx, cy + 4, 7, 3, '#e2d4b2') + ellipse(cx, cy - 14, 7, 3, '#7d6047');
        s += `<path d="M${cx - 7} ${cy - 14} L${cx} ${cy - 24} L${cx + 7} ${cy - 14} Z" fill="#8c6a4e"/>`;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.35;
          const ex = cx + Math.cos(a) * 22;
          const ey = cy - 18 + Math.sin(a) * 22;
          s += `<line x1="${cx}" y1="${cy - 18}" x2="${f(ex)}" y2="${f(ey)}" stroke="#6b5440" stroke-width="1.4"/>`;
          const px = -Math.sin(a) * 3.5;
          const py = Math.cos(a) * 3.5;
          s += polygon([[cx + Math.cos(a) * 7, cy - 18 + Math.sin(a) * 7], [ex, ey], [ex + px, ey + py], [cx + Math.cos(a) * 7 + px, cy - 18 + Math.sin(a) * 7 + py]], '#f6f1e4', ' stroke="#8b7a62" stroke-width="0.5"');
        }
        s += `<circle cx="${cx}" cy="${cy - 18}" r="2" fill="#5c4632"/>`;
        tall.push({ y: cy + 4, svg: s });
        break;
      }
      case 'moor': {
        flat.push(shapeSvg('#a3ad7c', ' stroke="#7f8a5a" stroke-width="1.4" stroke-linejoin="round"'));
        // Tümpel, Heidekraut und ein Bohlenweg
        for (let i = 0; i < 40; i++) {
          const p: Pt = [rand(b.minX + 8, b.maxX - 8), rand(b.minY + 8, b.maxY - 8)];
          if (!inShape(p, z.shape, -6)) continue;
          if (i % 3 === 0) flat.push(ellipse(p[0], p[1], rand(5, 11), rand(3, 5), '#6f8f8c', ' stroke="#58716b" stroke-width="0.6"'));
          else flat.push(ellipse(p[0], p[1], rand(4, 8), rand(2.5, 4), pick(['#b08aa6', '#8e9a62', '#c2a6b8'])));
        }
        flat.push(`<path d="M${f(b.minX + 10)} ${f(cy + 14)} Q${f(cx)} ${f(cy - 18)} ${f(b.maxX - 12)} ${f(cy + 6)}" fill="none" stroke="#8a6a46" stroke-width="3" stroke-dasharray="2 1.2"/>`);
        for (let i = 0; i < 70; i++) {
          const p: Pt = [rand(b.minX + 4, b.maxX - 4), rand(b.minY + 4, b.maxY - 4)];
          if (!inShape(p, z.shape, -3)) continue;
          tall.push({
            y: p[1],
            svg: [-1.6, 0, 1.6].map((o) => `<line x1="${f(p[0] + o)}" y1="${f(p[1])}" x2="${f(p[0] + o * 1.8)}" y2="${f(p[1] - 5)}" stroke="#5f6b34" stroke-width="0.8"/>`).join(''),
          });
        }
        break;
      }
      case 'ruine': {
        if (z.shape.type !== 'ellipse') break;
        const { rx, ry } = z.shape;
        flat.push(ellipse(cx + 3, cy + 5, rx, ry, 'rgba(40,60,20,0.25)'));
        flat.push(ellipse(cx, cy, rx, ry, '#8fc463', ' stroke="#6a9c45" stroke-width="1.4"'));
        flat.push(ellipse(cx - 4, cy - 4, rx * 0.72, ry * 0.7, '#9ccd6e'));
        // Mauerreste: Ring mit Lücken, ein halber Turm
        const stone = '#c9c0a8';
        let s = '';
        for (let i = 0; i < 8; i++) {
          if (i === 2 || i === 5) continue;
          const a0 = (i / 8) * Math.PI * 2;
          const a1 = ((i + 0.8) / 8) * Math.PI * 2;
          const p0: Pt = [cx + Math.cos(a0) * rx * 0.55, cy + Math.sin(a0) * ry * 0.55];
          const p1: Pt = [cx + Math.cos(a1) * rx * 0.55, cy + Math.sin(a1) * ry * 0.55];
          const h = rand(2, 5);
          s += polygon([p0, p1, [p1[0], p1[1] - h], [p0[0], p0[1] - h]], shade(stone, 0.85));
          s += `<line x1="${f(p0[0])}" y1="${f(p0[1] - h)}" x2="${f(p1[0])}" y2="${f(p1[1] - h)}" stroke="${stone}" stroke-width="2.4"/>`;
        }
        s += box(cx - 6, cy - 10, 12, 10, 14, { kind: 'flat', color: '#b3aa92', wall: stone });
        s += `<path d="M${f(cx - 6)} ${f(cy - 10)} l4 -3 l3 2 l5 -2 v3 z" fill="#ece6d4"/>`;
        for (let i = 0; i < 9; i++) {
          const a = rand(0, Math.PI * 2);
          const p: Pt = [cx + Math.cos(a) * rx * rand(0.7, 0.9), cy + Math.sin(a) * ry * rand(0.7, 0.9)];
          tall.push({ y: p[1], svg: i % 3 === 0 ? ellipse(p[0], p[1], 3, 2, '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.6, 3.6)) });
        }
        tall.push({ y: cy + 4, svg: s });
        break;
      }
      case 'leuchtturm': {
        flat.push(shapeSvg('#bdb6a4', ' stroke="#8f8a7a" stroke-width="1.2"'));
        flat.push(ellipse(cx - 6, cy + 6, 9, 5, '#cfc8b4'));
        tall.push({ y: cy + 12, svg: lighthouse(cx + 2, cy + 6) + box(cx - 18, cy + 2, 10, 7, 5, { kind: 'pitched', color: '#bd553a', wall: '#f4ead6' }) });
        break;
      }
      case 'fischerhafen': {
        flat.push(shapeSvg(COLORS.pavement, ' stroke="#bdb39c" stroke-width="1"'));
        for (let x = b.minX + 4; x < b.maxX; x += 6) flat.push(`<line x1="${x}" y1="${b.minY}" x2="${x}" y2="${b.maxY}" stroke="#d6cfbf" stroke-width="0.5"/>`);
        // Holzstege in die Bucht
        for (const x of [b.minX + 22, cx + 6, b.maxX - 24]) {
          flat.push(rect(x - 3, b.maxY - 2, 6, 30, '#9a7048', ' stroke="#6f4e30" stroke-width="0.6"'));
          for (let y = b.maxY + 2; y < b.maxY + 28; y += 3) flat.push(`<line x1="${x - 3}" y1="${y}" x2="${x + 3}" y2="${y}" stroke="#7d5a38" stroke-width="0.5"/>`);
        }
        // Fischerhütten, Kisten und Netze
        for (let i = 0; i < 4; i++) {
          const hx = b.minX + 8 + i * 34;
          tall.push({ y: b.minY + 10, svg: box(hx, b.minY + 3, 14, 9, 6, { kind: 'pitched', color: pick(['#2e6f9e', '#bd553a', '#3f8f5b']), wall: '#efe5cf' }) });
        }
        for (let i = 0; i < 6; i++) {
          const kx = rand(b.minX + 6, b.maxX - 10);
          tall.push({ y: b.maxY - 6, svg: box(kx, b.maxY - 10, 5, 4, 2.5, { kind: 'flat', color: '#b98a52', wall: '#9a7048' }) });
        }
        flat.push(`<path d="M${f(cx - 20)} ${f(cy + 4)} q8 6 16 0 q8 -6 16 0" fill="none" stroke="#6b7c86" stroke-width="1" stroke-dasharray="1 1.2"/>`);
        break;
      }
      case 'fels': {
        if (z.shape.type !== 'poly') break;
        const ps = z.shape.points;
        // Felswand: Schatten, Gestein, Abbruchkante mit Schraffur
        flat.push(polygon(ps.map(([x, y]) => [x + 3, y + 6] as Pt), 'rgba(50,40,25,0.25)'));
        flat.push(polygon(ps, '#b3a991', ' stroke="#7d7461" stroke-width="1.3" stroke-linejoin="round"'));
        const [a, c] = [ps[0], ps[1]];
        const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        for (let t = 0.02; t < 1; t += 3.6 / len) {
          const x = a[0] + (c[0] - a[0]) * t;
          const y = a[1] + (c[1] - a[1]) * t;
          flat.push(`<line x1="${f(x)}" y1="${f(y + 1)}" x2="${f(x + rand(-1, 1))}" y2="${f(y + rand(7, 13))}" stroke="#625a4b" stroke-width="1.2"/>`);
        }
        flat.push(`<path d="M${f(a[0])} ${f(a[1])} L${f(c[0])} ${f(c[1])}" stroke="#5f584a" stroke-width="2" stroke-linecap="round"/>`);
        for (let i = 0; i < 14; i++) {
          const p: Pt = [rand(b.minX - 10, b.maxX + 10), rand(b.minY - 12, b.maxY + 12)];
          if (inShape(p, z.shape, 1)) continue;
          tall.push({ y: p[1], svg: i % 2 ? ellipse(p[0], p[1], rand(2, 4), rand(1.5, 2.6), '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.4, 3.4)) });
        }
        break;
      }
      case 'kloster': {
        flat.push(shapeSvg('#cfe1ad', ' stroke="#a7c487" stroke-width="1"'));
        const stone = '#e6dcc4';
        const roof: Roof = { kind: 'pitched', color: '#8c5a3f', wall: stone };
        const x0 = b.minX + 10;
        const y0 = b.minY + 8;
        const w = b.maxX - b.minX - 20;
        const h = b.maxY - b.minY - 22;
        // Kreuzgang um einen Kräutergarten, Kirche mit Turm an der Nordseite
        flat.push(rect(x0 + 10, y0 + 12, w - 20, h - 16, '#9fcf74'));
        flat.push(`<path d="M${f(x0 + 10 + (w - 20) / 2)} ${f(y0 + 12)} v${f(h - 16)} M${f(x0 + 10)} ${f(y0 + 12 + (h - 16) / 2)} h${f(w - 20)}" stroke="${COLORS.path}" stroke-width="1.6"/>`);
        let s = box(x0, y0, w, 10, 10, roof);
        s += box(x0 + w - 12, y0 - 6, 10, 10, 26, { kind: 'flat', color: '#6f5643', wall: stone });
        s += `<path d="M${f(x0 + w - 12)} ${f(y0 - 6)} L${f(x0 + w - 7)} ${f(y0 - 14)} L${f(x0 + w - 2)} ${f(y0 - 6)} Z" fill="#5d4637"/>`;
        tall.push({ y: y0 + 6, svg: s });
        tall.push({ y: y0 + h, svg: box(x0, y0 + 10, 8, h - 4, 7, roof) + box(x0 + w - 8, y0 + 10, 8, h - 4, 7, roof) + box(x0, y0 + h + 2, w, 8, 7, roof) });
        break;
      }
      case 'strandbad': {
        flat.push(shapeSvg('#efdfae', ' stroke="#d6c088" stroke-width="1"'));
        // Steg in den See und Badehaus
        flat.push(rect(cx - 3, b.maxY - 4, 6, 34, '#9a7048', ' stroke="#6f4e30" stroke-width="0.6"'));
        tall.push({ y: b.minY + 10, svg: box(b.minX + 6, b.minY + 2, 26, 9, 6, { kind: 'flat', color: '#2e86c1', wall: '#f4f1ea' }) + `<path d="M${b.minX + 6} ${b.minY + 2} h26" stroke="#fff" stroke-width="1.4" stroke-dasharray="2 2"/>` });
        // Sonnenschirme und Handtücher
        for (let i = 0; i < 9; i++) {
          const p: Pt = [rand(b.minX + 38, b.maxX - 8), rand(b.minY + 8, b.maxY - 6)];
          const c = pick(['#d8383b', '#f1c40f', '#2e86c1', '#27ae60', '#e67e22']);
          if (i % 2) flat.push(rect(p[0] - 3, p[1] - 1.5, 6, 3, c));
          else {
            tall.push({
              y: p[1],
              svg:
                `<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(p[0])}" y2="${f(p[1] - 6)}" stroke="#6b5440" stroke-width="0.7"/>` +
                `<circle cx="${f(p[0])}" cy="${f(p[1] - 6)}" r="5" fill="${c}"/><circle cx="${f(p[0])}" cy="${f(p[1] - 6)}" r="5" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="2.6 2.6"/>`,
            });
          }
        }
        // Bademeister-Turm
        tall.push({ y: b.maxY, svg: `<path d="M${f(b.maxX - 16)} ${f(b.maxY - 2)} l3 -12 l3 12" fill="none" stroke="#8a5a33" stroke-width="1"/>` + rect(b.maxX - 17, b.maxY - 18, 8, 6, '#d8383b') });
        break;
      }
    }
  }

  // ---------- Ausgabe ----------
  const scenery = geo.id === 'nebelinsel' ? NEBELINSEL_SCENERY : geo.id === 'felsenburg' ? FELSENBURG_SCENERY : null;
  const sctx = { width, height, rng };
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    rect(0, 0, width, height, COLORS.ground),
    ...(scenery?.terrain(sctx) ?? []),
    ...lawns,
    ...(scenery?.relief?.(sctx) ?? []),
    ...flat,
  ];

  // Kanäle
  for (const c of geo.canals) {
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.quay}" stroke-width="13" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.water}" stroke-width="9.5" stroke-linejoin="round"/>`);
  }

  // Fluss und Meer (Nebelhafen) bzw. Landschaft der anderen Städte
  if (scenery) {
    const w = scenery.water(sctx);
    out.push(...w.under);
    tall.push(...w.tall);
  } else {
    const top: string[] = [];
    const bottom: string[] = [];
    for (let x = -20; x <= width + 20; x += 8) {
      top.push(`${x},${f(riverCenterY(x) - riverHalfWidth(x))}`);
      bottom.unshift(`${x},${f(riverCenterY(x) + riverHalfWidth(x))}`);
    }
    const river = [...top, ...bottom].join(' ');
    const sea: string[] = [];
    for (let y = -10; y <= height + 10; y += 6) sea.push(`${f(coastX(y))},${y}`);
    sea.push(`${width + 20},${height + 10}`, `${width + 20},-10`);
    out.push(`<polygon points="${river}" fill="${COLORS.water}" stroke="${COLORS.quay}" stroke-width="4"/>`);
    out.push(`<polygon points="${sea.join(' ')}" fill="${COLORS.water}" stroke="${COLORS.quay}" stroke-width="4"/>`);
    out.push(`<polygon points="${river}" fill="${COLORS.water}"/>`);
    const chan: string[] = [];
    const chanB: string[] = [];
    for (let x = -20; x <= width; x += 8) {
      chan.push(`${x},${f(riverCenterY(x) - 7)}`);
      chanB.unshift(`${x},${f(riverCenterY(x) + 7)}`);
    }
    out.push(`<polygon points="${[...chan, ...chanB].join(' ')}" fill="${COLORS.waterDeep}" opacity="0.45"/>`);
    for (let i = 0; i < 220; i++) {
      const x = rand(-10, width);
      const y = riverCenterY(x) + rand(-riverHalfWidth(x) + 4, riverHalfWidth(x) - 4);
      if (x > coastX(y) - 4) continue;
      out.push(`<path d="M${f(x)} ${f(y)} q3 -1.8 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1.1"/>`);
    }
    for (let i = 0; i < 140; i++) {
      const y = rand(0, height);
      const x = rand(coastX(y) + 8, width);
      out.push(`<path d="M${f(x)} ${f(y)} q3 -2 6 0 q3 2 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1.1"/>`);
    }
    // Mole mit Leuchtturm an der Flussmündung
    const my = riverCenterY(1400) - riverHalfWidth(1400) - 6;
    const mx0 = coastX(my) - 4;
    out.push(rect(mx0, my - 4, 62, 8, '#d4ccb8', ' stroke="#9d9584" stroke-width="1"'));
    const lx = mx0 + 58;
    const ly = my;
    tall.push({
      y: 9999,
      svg:
        `<circle cx="${f(lx)}" cy="${f(ly + 2)}" r="8" fill="#cfc8b4" stroke="#8f8a7a" stroke-width="1"/>` +
        rect(lx - 3.5, ly - 20, 7, 20, '#f4f1ea', ' stroke="#9a9a9a" stroke-width="0.6"') +
        rect(lx - 3.5, ly - 16, 7, 4, '#d23b2f') +
        rect(lx - 3.5, ly - 8, 7, 4, '#d23b2f') +
        `<circle cx="${f(lx)}" cy="${f(ly - 20)}" r="4.5" fill="#f7d35a" stroke="#8a6d1c" stroke-width="0.8"/>` +
        `<circle cx="${f(lx)}" cy="${f(ly - 20)}" r="13" fill="none" stroke="#f7d35a" stroke-width="1" stroke-dasharray="2 3"/>`,
    });
  }

  // Bahnstrecken mit Brücke
  for (const r of geo.railways) {
    const d = path(r);
    out.push(`<path d="${d}" fill="none" stroke="#cfcac0" stroke-width="15"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#b9b3a6" stroke-width="15" stroke-dasharray="1 5" opacity="0.6"/>`);
  }
  if (geo.railways.length) {
    const bx = 1014;
    const by = riverCenterY(bx);
    const bh = riverHalfWidth(bx) + 6;
    out.push(rect(bx - 11, by - bh, 22, 2 * bh + 5, '#5b544a'));
    out.push(rect(bx - 8, by - bh, 16, 2 * bh, '#b8ae98'));
    for (let y = by - bh + 3; y < by + bh; y += 6) out.push(`<line x1="${bx - 8}" y1="${f(y)}" x2="${bx + 8}" y2="${f(y)}" stroke="#8f8573" stroke-width="0.8"/>`);
  }
  for (const r of geo.railways) {
    const d = path(r);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="7" stroke-dasharray="1 2.6"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(-2.2 0)"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(2.2 0)"/>`);
  }

  // Alles mit Höhe – von hinten (oben) nach vorne (unten)
  // (Boden für die 3D-Ansicht: ohne Häuser und Bäume – die stehen dort als Körper)
  if (!opts.ground) tall.sort((a, b) => a.y - b.y).forEach((t) => out.push(t.svg));
  // Plätze der Modellstadt auch im Stadtplan – über den Bäumen, die dort in 3D weggeräumt sind
  // (nur 2D, ohne Zufall: Häuser und Bäume bleiben gleich)
  if (!opts.ground) planExtras(map, parts).sort((a, b) => a.y - b.y).forEach((t) => out.push(t.svg));

  // Boote
  const boat = (x: number, y: number, r: number, s = 1) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${r}) scale(${s})">` +
    `<path d="M-12 1 Q0 8 12 1 L9 -3 L-9 -3 Z" fill="#7a4a2a"/>` +
    `<path d="M0 -3 L0 -20 L10 -6 Z" fill="#fbf8ef" stroke="#9a8a6a" stroke-width="0.8"/>` +
    `<path d="M0 -3 L0 -15 L-7 -5 Z" fill="#e4553f"/></g>`;
  const barge = (x: number, y: number, r: number) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${r})"><rect x="-14" y="-4" width="28" height="8" rx="3.5" fill="#4b3a2c"/>` +
    `<rect x="-10" y="-2.6" width="13" height="5.2" fill="#d4a24c"/><rect x="5" y="-3" width="6" height="6" fill="#f1ece0"/></g>`;
  const ship = (x: number, y: number) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(-90)"><path d="M-30 -7 L22 -7 Q32 0 22 7 L-30 7 Z" fill="#c24a3b" stroke="#7d2a20" stroke-width="0.8"/>` +
    `<rect x="-26" y="-5" width="30" height="10" fill="#2e86c1"/><rect x="-22" y="-5" width="8" height="10" fill="#27ae60"/><rect x="6" y="-4.5" width="9" height="9" fill="#f4f1ea"/></g>`;
  // Im 3D-Bodenbild keine gezeichneten Boote: dort lägen sie als flache „Inseln“ im Wasser (3D hat eigene
  // Boote). Der Zufall (rng) läuft trotzdem gleich weiter.
  const boats: string[] = [];
  if (geo.id === 'nebelhafen') boats.push(boat(1440, 300, -20), boat(1465, 420, 10), boat(1440, 700, -5), boat(1470, 830, 15, 0.8), boat(1450, 120, 0, 0.9));
  if (scenery) boats.push(...scenery.over(sctx));
  if (geo.id === 'nebelhafen') boats.push(ship(1388, 900));
  for (const x of geo.id === 'nebelhafen' ? [180, 470, 760, 1180] : []) {
    const off = rng() < 0.5 ? -9 : 9;
    if (roadPolys.some((r) => r.bridge && r.pts.some((p) => Math.abs(p[0] - x) < 26))) continue;
    boats.push(barge(x, riverCenterY(x) + off, Math.atan(Math.cos(x / 190) * 42 / 190) * 57));
  }
  if (!opts.ground) out.push(...boats);

  out.push('</svg>');
  return out.join('');
}

/**
 * Dinge, die in der Modellstadt stehen und im Stadtplan genauso erscheinen sollen (Musikpavillon,
 * Springbrunnen, Spielplatz in den Parks). Ohne Zufall – die Lagen kommen aus parkSpots.ts, wie in 3D.
 */
function planExtras(map: GameMap, parts?: CityParts): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(1);
  const deg = (r: number) => f((-r * 180) / Math.PI);
  const out: { y: number; svg: string }[] = [];
  const octagon = (r: number) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `${f(Math.cos((k + 0.5) * 0.785) * r)},${f(Math.sin((k + 0.5) * 0.785) * r)}`).join(' ');
  for (const p of pavilions(map)) {
    out.push({
      y: p.y + 9,
      svg:
        `<g transform="translate(${f(p.x)} ${f(p.y)})">` +
        `<circle r="17.5" fill="${COLORS.park}"/>` +
        `<ellipse cx="2.2" cy="2.6" rx="12.5" ry="11.5" fill="rgba(40,35,25,0.18)"/>` +
        `<circle r="14" fill="none" stroke="${COLORS.path}" stroke-width="3"/>` +
        `<circle r="11" fill="#e2d8bf" stroke="#a99c7c" stroke-width="0.8"/>` +
        `<g transform="rotate(${deg(p.rot)})"><rect x="-3" y="9" width="6" height="5" fill="#d6cbae" stroke="#a99c7c" stroke-width="0.5"/></g>` +
        `<polygon points="${octagon(8.6)}" fill="#5f8f7a" stroke="#3d6555" stroke-width="0.8"/>` +
        `<path d="M0 0 L${f(Math.cos(3.53) * 8.6)} ${f(Math.sin(3.53) * 8.6)} L${f(Math.cos(4.32) * 8.6)} ${f(Math.sin(4.32) * 8.6)} Z M0 0 L${f(Math.cos(4.32) * 8.6)} ${f(Math.sin(4.32) * 8.6)} L${f(Math.cos(5.1) * 8.6)} ${f(Math.sin(5.1) * 8.6)} Z" fill="#7fb09a"/>` +
        `<circle r="1.6" fill="#d9b44a" stroke="#8a6d1c" stroke-width="0.5"/></g>`,
    });
  }
  // Werft (Nebelhafen, wie werft_helling in landmarks3d.ts): Betonplatte 52 × 20, Rumpf längs, Bug nach Osten,
  // gelber Portalkran quer darüber, Stahlstapel an beiden Enden
  if (geoOf(map).id === 'nebelhafen') {
    const hull = (k: number) => `-19,${f(-4.5 * 0.9 * k)} -14,${f(-4.5 * k)} 11,${f(-4.5 * k)} 15,${f(-4.5 * 0.88 * k)} 18,${f(-4.5 * 0.6 * k)} 20,${f(-4.5 * 0.32 * k)} 21.3,0 20,${f(4.5 * 0.32 * k)} 18,${f(4.5 * 0.6 * k)} 15,${f(4.5 * 0.88 * k)} 11,${f(4.5 * k)} -14,${f(4.5 * k)} -19,${f(4.5 * 0.9 * k)}`;
    out.push({
      y: 781,
      svg:
        `<g transform="translate(1222 770)">` +
        `<rect x="-27" y="-11" width="54" height="22" fill="${COLORS.ground}"/>` +
        `<rect x="-26" y="-10" width="52" height="20" fill="#c9c4b8" stroke="#9d978a" stroke-width="0.7"/>` +
        `<line x1="-25.5" y1="-7.2" x2="25.5" y2="-7.2" stroke="#7d776c" stroke-width="0.5"/><line x1="-25.5" y1="7.2" x2="25.5" y2="7.2" stroke="#7d776c" stroke-width="0.5"/>` +
        // Stahlplatten (rostig/grau) und Profilträger an den Enden
        `<rect x="-25" y="-6" width="2.6" height="3.2" fill="#9a5b3a"/><rect x="-25" y="-1.6" width="2.6" height="3.2" fill="#7c7f84"/><rect x="-25" y="2.8" width="2.6" height="3.2" fill="#9a5b3a"/>` +
        `<rect x="23" y="-7.5" width="2.2" height="3" fill="#7c7f84"/><rect x="23" y="4.5" width="2.2" height="3" fill="#9a5b3a"/>` +
        // Rumpf: Schatten, rote Unterseite (Südseite sichtbar), graue Bordwand, weißer Streifen, Deck
        `<polygon points="${hull(1)}" fill="rgba(40,35,25,0.22)" transform="translate(1.8 2.4)"/>` +
        `<polygon points="${hull(1)}" fill="#c2301f" transform="translate(0 1.4)"/>` +
        `<polygon points="${hull(1)}" fill="#3f5566" stroke="#2b3b47" stroke-width="0.5"/>` +
        `<polygon points="${hull(0.8)}" fill="none" stroke="#f1ece0" stroke-width="0.8"/>` +
        `<polygon points="${hull(0.62)}" fill="#8c969c"/>` +
        // Gerüste an beiden Seiten
        `<line x1="-17" y1="-5.6" x2="12" y2="-5.6" stroke="#b07a45" stroke-width="0.9" stroke-dasharray="1.6 0.8"/>` +
        `<line x1="-17" y1="5.6" x2="12" y2="5.6" stroke="#b07a45" stroke-width="0.9" stroke-dasharray="1.6 0.8"/>` +
        // Portalkran: Träger quer, Fahrwerke auf den Schienen, Laufkatze mit Rumpfsektion, Führerhaus
        `<rect x="2.2" y="-11.6" width="5.2" height="2.2" fill="#c98f0c"/><rect x="2.2" y="9.4" width="5.2" height="2.2" fill="#c98f0c"/>` +
        `<rect x="3.6" y="-11.6" width="2.4" height="23.2" fill="#f2b512" stroke="#a87a08" stroke-width="0.5"/>` +
        `<rect x="2.3" y="-3" width="5" height="6" fill="#a8483a" stroke="#6e2d24" stroke-width="0.5"/>` +
        `<rect x="6" y="7.4" width="2.2" height="2" fill="#3c4a55"/>` +
        `</g>`,
    });
  }
  for (const w of parkFountains(map)) {
    out.push({
      y: w.y + 6,
      svg:
        `<g transform="translate(${f(w.x)} ${f(w.y)})">` +
        `<circle r="12" fill="${COLORS.park}"/><circle r="9" fill="${COLORS.path}"/>` +
        `<circle r="6.4" fill="#cfc6ae" stroke="#9a9078" stroke-width="0.8"/>` +
        `<circle r="5" fill="${COLORS.water}"/>` +
        `<circle r="3.2" fill="none" stroke="#bfe3f5" stroke-width="0.8"/>` +
        `<circle r="1.4" fill="#e9f6fc"/></g>`,
    });
  }
  for (const s of parkPlaygrounds(map)) {
    out.push({
      y: s.y + 10,
      svg:
        `<g transform="translate(${f(s.x)} ${f(s.y)}) rotate(${deg(s.rot)})">` +
        `<rect x="-17" y="-13" width="34" height="26" rx="7" fill="${COLORS.park}"/>` +
        `<rect x="-13.5" y="-9.5" width="27" height="19" rx="2" fill="#ecdca8" stroke="#c9b37a" stroke-width="0.8"/>` +
        // Schaukelgerüst mit zwei Sitzen
        `<rect x="-11" y="-7" width="10" height="1.4" fill="#8a5a33"/>` +
        `<rect x="-11.5" y="-8" width="1.4" height="3.4" fill="#6f4628"/><rect x="-2.4" y="-8" width="1.4" height="3.4" fill="#6f4628"/>` +
        `<rect x="-8.6" y="-4.6" width="2" height="1.2" fill="#c0392b"/><rect x="-5.2" y="-4.6" width="2" height="1.2" fill="#2e86c1"/>` +
        // Rutsche mit Podest
        `<rect x="4" y="-7.5" width="4.5" height="4.5" fill="#b07a45" stroke="#6f4628" stroke-width="0.5"/>` +
        `<rect x="5.1" y="-3" width="2.3" height="8" fill="#e0b13a" stroke="#9a7520" stroke-width="0.4"/>` +
        // Wippe, Sandkiste, Bank zur Straße
        `<rect x="-10" y="2" width="9" height="1.3" fill="#2e8b57" transform="rotate(-8 -5.5 2.6)"/>` +
        `<rect x="2" y="1" width="6" height="5" fill="#f3e6bb" stroke="#a9895a" stroke-width="0.7"/>` +
        `<rect x="-4" y="7" width="8" height="1.6" fill="#7a5230"/></g>`,
    });
  }
  if (parts) out.push(...shoreExtras(map, parts), ...gardenExtras(map, parts));
  return out;
}

/**
 * Gemüsebeete und Gartenmöbel auf Gartenrasen – dieselben Plätze wie in der Modellstadt (gardenSpots.ts).
 * Ortskoordinaten wie im Modell: x längs (Hausrichtung), +y nach vorn.
 */
function gardenExtras(map: GameMap, parts: CityParts): { y: number; svg: string }[] {
  const lawns = parts.lawns ?? [];
  if (!lawns.length) return [];
  const f = (n: number) => n.toFixed(2);
  const hf = heightOf(map);
  const beds = vegetableBeds(map, lawns, parts.boxes, hf);
  const garden = gardenFurniture(map, lawns, parts.boxes, hf, beds.spots);
  const out: { y: number; svg: string }[] = [];
  const g = (x: number, y: number, rot: number, k: number, body: string) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${f((-rot * 180) / Math.PI)}) scale(${f(k)})">${body}</g>`;
  const shadow = (w: number, h: number) => `<rect x="${f(-w / 2 + 0.5)}" y="${f(-h / 2 + 0.6)}" width="${f(w)}" height="${f(h)}" fill="rgba(40,35,25,0.2)"/>`;
  for (const s of beds.spots) {
    // Holzrahmen 7 × 4,4 (Modellmaß) mit dunkler Erde und drei Reihen Gemüse
    const rows = [-1.2, 0, 1.2].map((v, i) => `<path d="M-2.8 ${v}H2.8" stroke="${i === 1 ? '#c9893a' : '#5f8f3e'}" stroke-width="0.75" stroke-dasharray="0.8 0.45"/>`).join('');
    out.push({ y: s.y, svg: g(s.x, s.y, s.rot, s.scale ?? 1, shadow(7, 4.4) + '<rect x="-3.5" y="-2.2" width="7" height="4.4" fill="#6b4f36" stroke="#9a7450" stroke-width="0.5"/>' + rows) });
  }
  for (const s of garden.spots) {
    let body: string;
    if (s.kind.startsWith('gartengarnitur')) {
      // Tisch mit zwei Bänken, darüber der Sonnenschirm (Achtel in zwei Tönen)
      const [a, b] = s.kind.endsWith('gruen') ? ['#3f7d4f', '#e8e2cf'] : ['#b8453a', '#e8e2cf'];
      const wedges = [0, 1, 2, 3, 4, 5, 6, 7]
        .map((k) => {
          const w0 = (k * Math.PI) / 4, w1 = ((k + 1) * Math.PI) / 4;
          return `<path d="M0 0L${f(Math.cos(w0) * 2.3)} ${f(Math.sin(w0) * 2.3)}L${f(Math.cos(w1) * 2.3)} ${f(Math.sin(w1) * 2.3)}Z" fill="${k % 2 ? a : b}"/>`;
        })
        .join('');
      body =
        shadow(4.6, 4.6) +
        '<rect x="-1.8" y="-2.2" width="3.6" height="0.7" fill="#8a6440"/><rect x="-1.8" y="1.5" width="3.6" height="0.7" fill="#8a6440"/>' +
        '<rect x="-1.8" y="-1.1" width="3.6" height="2.2" fill="#a7825a" stroke="#6e5234" stroke-width="0.25"/>' +
        `<g transform="translate(0.4 -0.3)">${wedges}<circle r="2.3" fill="none" stroke="rgba(60,45,30,0.5)" stroke-width="0.2"/></g>`;
    } else {
      // zwei Liegen mit Beistelltisch
      const c = s.kind.endsWith('blau') ? '#4a78a8' : '#d9b44a';
      const lounger = (x: number) => `<rect x="${x}" y="-2" width="1.3" height="4" fill="${c}" stroke="#efe9db" stroke-width="0.25"/><rect x="${x}" y="-2" width="1.3" height="1.1" fill="rgba(255,255,255,0.35)"/>`;
      body = shadow(4.4, 4.2) + lounger(-2.1) + lounger(0.8) + '<circle cx="0" cy="0.6" r="0.5" fill="#e8e2cf" stroke="#8a7f6c" stroke-width="0.2"/>';
    }
    out.push({ y: s.y, svg: g(s.x, s.y, s.rot, s.scale ?? 1, body) });
  }
  return out;
}

/**
 * Badestege und Bootshäuser am Klarsee, Fischerstege mit Ruderbooten und Bootshäuser an der Küste
 * der Nebelinsel – dieselben Plätze wie in der Modellstadt (shoreSpots.ts). Wie in city3d.ts zählen
 * Häuser und Bäume unter Wahrzeichen nicht, Parks sind dort gelichtet.
 */
/** Fahrwasser-Tonne wie in der Modellstadt: rot links, grün rechts, mit hellem Band und leichtem Wasserring */
function buoySvg(s: { kind: string; x: number; y: number }): { y: number; svg: string } {
  const c = s.kind === 'boje_rot' ? ['#b8453a', '#7a2a22'] : ['#3f7d4f', '#264f31'];
  return {
    y: s.y,
    svg:
      `<g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})">` +
      '<circle r="4.2" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="0.6"/>' +
      '<ellipse cx="1" cy="1.3" rx="2.3" ry="2" fill="rgba(20,40,60,0.3)"/>' +
      `<circle r="2.2" fill="${c[0]}" stroke="${c[1]}" stroke-width="0.5"/>` +
      '<circle r="1.25" fill="none" stroke="#efe9db" stroke-width="0.55"/>' +
      `<circle r="0.5" fill="${c[1]}"/></g>`,
  };
}

function shoreExtras(map: GameMap, parts: CityParts): { y: number; svg: string }[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg' && geo.id !== 'nebelinsel') return buoys(map).map(buoySvg);
  const f = (n: number) => n.toFixed(1);
  const deg = (r: number) => f((-r * 180) / Math.PI);
  const clears = placesFor(map).flatMap((p) => (p.clear ? [p.clear] : []));
  const free = (x: number, y: number) => !clears.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const parks = geo.zones.filter((z) => z.kind === 'park');
  const boxes = parts.boxes.filter((b) => free(b.cx, b.cy));
  const trees = parts.trees.filter((t) => {
    if (!free(t.x, t.y)) return false;
    if (!parks.some((z) => inShape([t.x, t.y], z.shape))) return true;
    const h = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453;
    return h - Math.floor(h) > 0.5;
  });
  const hf = heightOf(map);
  const jetties = lakeJetties(map, boxes, hf, trees);
  const boathouses = lakeBoathouses(map, boxes, hf, trees, jetties);
  const benches = lakeBenches(map, boxes, trees, [...jetties, ...boathouses]);
  const spots = [...jetties, ...boathouses, ...benches, ...coastJetties(map, boxes, hf, trees), ...streamFootbridges(map, boxes, hf, trees), ...buoys(map)];
  const out: { y: number; svg: string }[] = [];
  // Ortskoordinaten wie im Modell: +y zeigt vom Ufer ins Wasser, x quer dazu
  const g = (x: number, y: number, rot: number, body: string) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${deg(rot)})">${body}</g>`;
  const planks = (len: number, hw: number, fill: string, line: string) =>
    `<rect x="${f(-hw - 0.4)}" y="0" width="${f(hw * 2 + 0.8)}" height="${f(len + 0.6)}" fill="rgba(20,40,60,0.25)" transform="translate(0.8 1)"/>` +
    `<rect x="${f(-hw)}" y="0" width="${f(hw * 2)}" height="${f(len)}" fill="${fill}" stroke="${line}" stroke-width="0.4"/>` +
    `<path d="${Array.from({ length: Math.floor(len / 1.6) }, (_, k) => `M${f(-hw)} ${f(1.6 * (k + 1))}h${f(hw * 2)}`).join('')}" stroke="${line}" stroke-width="0.25"/>`;
  const BOATS: Record<string, string> = { ruderboot_kai_gruen: '#3f7a4f', ruderboot_kai_blau: '#3c6a94', ruderboot_kai_rot: '#a8483a' };
  for (const s of spots) {
    if (s.kind === 'badesteg') {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, planks(17, 1.4, '#b08d5e', '#6e5234') + '<rect x="1.4" y="16" width="0.9" height="0.5" fill="#c9ccd0"/>') });
    } else if (s.kind === 'fischersteg') {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, planks(15, 1.1, '#968d7f', '#5c5348') + '<circle cx="-1.2" cy="15" r="0.45" fill="#4e463c"/><circle cx="1.2" cy="15" r="0.45" fill="#4e463c"/>') });
    } else if (s.kind === 'bootshaus') {
      // Satteldach längs zum Wasser: zwei Dachhälften, weiße Giebelkante zum Wasser, Laufsteg rechts
      out.push({
        y: s.y + 4,
        svg: g(s.x, s.y, s.rot,
          '<rect x="-3" y="-1.4" width="7.4" height="10" fill="rgba(20,40,60,0.28)" transform="translate(1 1.2)"/>' +
          '<rect x="2.6" y="-0.6" width="1.2" height="8.4" fill="#a98657" stroke="#6e5234" stroke-width="0.3"/>' +
          '<rect x="-3" y="-1.4" width="3" height="9.8" fill="#6b645e"/><rect x="0" y="-1.4" width="3" height="9.8" fill="#57514c"/>' +
          '<line x1="0" y1="-1.4" x2="0" y2="8.4" stroke="#3f3a36" stroke-width="0.4"/>' +
          '<rect x="-3" y="8" width="6" height="0.7" fill="#b5503b" stroke="#ece6da" stroke-width="0.3"/>'),
      });
    } else if (s.kind === 'fussbruecke') {
      // Holzbrücke über den Wildbach: 32 lang längs x, Querbohlen, Geländer, Steinwiderlager an den Enden
      out.push({
        y: s.y + 2,
        svg: g(s.x, s.y, s.rot,
          '<rect x="-15.5" y="-0.6" width="32" height="2.8" fill="rgba(20,40,60,0.25)"/>' +
          '<rect x="-17" y="-1.6" width="2.4" height="3.2" fill="#9d978a" stroke="#6f6a60" stroke-width="0.3"/><rect x="14.6" y="-1.6" width="2.4" height="3.2" fill="#9d978a" stroke="#6f6a60" stroke-width="0.3"/>' +
          '<rect x="-15" y="-0.95" width="30" height="1.9" fill="#a98657"/>' +
          `<path d="${Array.from({ length: 18 }, (_, k) => `M${f(-15 + (k + 1) * 1.6)} -0.95v1.9`).join('')}" stroke="#6e5234" stroke-width="0.2"/>` +
          '<path d="M-15 -1.05H15M-15 1.05H15" stroke="#5e4630" stroke-width="0.45"/>'),
      });
    } else if (s.kind === 'bank') {
      // Uferbank mit Lehne zum Land, Blick aufs Wasser (+y)
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, '<rect x="-2.1" y="-0.6" width="4.6" height="1.7" fill="rgba(40,35,25,0.25)"/><rect x="-2.2" y="-0.9" width="4.4" height="0.45" fill="#6e5234"/><rect x="-2.2" y="-0.4" width="4.4" height="1.1" fill="#a7825a" stroke="#6e5234" stroke-width="0.25"/><rect x="-2.3" y="-0.95" width="0.4" height="1.7" fill="#3d3a36"/><rect x="1.9" y="-0.95" width="0.4" height="1.7" fill="#3d3a36"/>') });
    } else if (s.kind === 'boje_rot' || s.kind === 'boje_gruen') {
      out.push(buoySvg(s));
    } else if (BOATS[s.kind]) {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, `<path d="M-2.8 -0.9 L1.6 -0.92 Q3 -0.4 3 0 Q3 0.4 1.6 0.92 L-2.8 0.9 Z" fill="${BOATS[s.kind]}" stroke="#efe9db" stroke-width="0.35"/><rect x="-2" y="-0.6" width="3.4" height="1.2" fill="#b08a5c"/><rect x="-0.9" y="-0.7" width="0.5" height="1.4" fill="#8a6440"/>`) });
    }
  }
  return out;
}
