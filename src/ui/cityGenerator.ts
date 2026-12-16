import {
  coastX,
  distToPolyline,
  geoOf,
  inShape,
  inWaterOf,
  pointInPolygon,
  riverCenterY,
  riverHalfWidth,
} from '../game';
import type { DistrictStyle, GameMap, Pt } from '../game';
import { createRng } from '../game/rng';
import { FELSENBURG_SCENERY, NEBELINSEL_SCENERY } from './cityScenery';
import { ROAD_HALF, at, roadCurves, tangentAt } from './transitGeometry';
import { inVineyard, vineRows } from './vineyards';
import type { Curve } from './transitGeometry';
import { drawZone, type ZoneCtx } from './cityZones';
import { COLORS, shade, type CityBox, type CityParts, type Roof } from './cityTypes';
import { boxTouches } from './propSpots';
import { planExtras } from './cityPlanExtras';

export { COLORS, shade };
export type { CityBox, CityLawn, CityParts, CityTree, Roof, RoofKind } from './cityTypes';

/**
 * Illustrierter Stadtplan als SVG-Text (deterministisch): Häuser in Schrägansicht stehen
 * entlang der echten Straßen, dahinter Höfe und Gärten; Parks, Wasser, Bahn und Wahrzeichen.
 * Keine Schrift und keine Straßen – die liegen als Vektor darüber.
 */


const RED_ROOFS = ['#bd553a', '#c8653f', '#ab4a34', '#d27048', '#a34431', '#c45e44'];
const BROWN_ROOFS = ['#9b5b3f', '#a8694a', '#8e533c'];
const GREY_ROOFS = ['#c4c9cd', '#b3b9be', '#d1d4d6', '#a9b0b6', '#bcc2c2'];
const BLUE_ROOFS = ['#8fa3b5', '#9aaebf', '#7f95a8'];
const WALLS = ['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0'];
const BRICK_WALLS = ['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72'];
const MODERN_WALLS = ['#dfe3e6', '#d3d8dc', '#e7e9ea'];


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
  const tall: { y: number; svg: string; at?: CityBox }[] = [];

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
    const svg = `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${deg.toFixed(1)})">${box(-w / 2, -d / 2, w, d, H, roof, Math.sin(ang), Math.cos(ang))}</g>`;
    tall.push({ at: parts?.boxes[parts.boxes.length - 1], y: cy, svg });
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
  const zctx: ZoneCtx = { geo, rng, rand, pick, f, rect, polygon, ellipse, lighthouse, tree, box, tall, flat, plan: !opts.ground };
  for (const z of geo.zones) drawZone(zctx, z);


  // ---------- Ausgabe ----------
  const scenery = geo.id === 'nebelinsel' ? NEBELINSEL_SCENERY : geo.id === 'felsenburg' ? FELSENBURG_SCENERY : null;
  const sctx = { width, height, rng, plan: !opts.ground };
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

  // Bahnstrecken mit Brücke. Im 3D-Boden nur an Land: über dem Fluss steht dort eine echte Klappbrücke (drawbridges3d)
  const railways: Pt[][] = !opts.ground
    ? geo.railways
    : geo.railways.flatMap((r) => {
        const runs: Pt[][] = [];
        let cur: Pt[] = [];
        for (let k = 0; k < r.length - 1; k++) {
          const n = Math.ceil(Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1]) / 2);
          for (let s = 0; s <= n; s++) {
            const p: Pt = [r[k][0] + ((r[k + 1][0] - r[k][0]) * s) / n, r[k][1] + ((r[k + 1][1] - r[k][1]) * s) / n];
            if (geo.inRiver(p, 2)) {
              if (cur.length > 1) runs.push(cur);
              cur = [];
            } else cur.push(p);
          }
        }
        if (cur.length > 1) runs.push(cur);
        return runs;
      });
  for (const r of railways) {
    const d = path(r);
    out.push(`<path d="${d}" fill="none" stroke="#cfcac0" stroke-width="15"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#b9b3a6" stroke-width="15" stroke-dasharray="1 5" opacity="0.6"/>`);
  }
  if (geo.railways.length && !opts.ground) {
    const bx = 1014;
    const by = riverCenterY(bx);
    const bh = riverHalfWidth(bx) + 6;
    out.push(rect(bx - 11, by - bh, 22, 2 * bh + 5, '#5b544a'));
    out.push(rect(bx - 8, by - bh, 16, 2 * bh, '#b8ae98'));
    for (let y = by - bh + 3; y < by + bh; y += 6) out.push(`<line x1="${bx - 8}" y1="${f(y)}" x2="${bx + 8}" y2="${f(y)}" stroke="#8f8573" stroke-width="0.8"/>`);
  }
  for (const r of railways) {
    const d = path(r);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="7" stroke-dasharray="1 2.6"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(-2.2 0)"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(2.2 0)"/>`);
  }

  // Alles mit Höhe – von hinten (oben) nach vorne (unten)
  // (Boden für die 3D-Ansicht: ohne Häuser und Bäume – die stehen dort als Körper)
  // Plätze der Modellstadt auch im Stadtplan – über den Bäumen, die dort in 3D weggeräumt sind
  // (nur 2D, ohne Zufall: Häuser und Bäume bleiben gleich). Häuser, die die Modellstadt für
  // Metro-Abgänge, Marktstände oder Cafés wegräumt, fehlen auch hier (nur das Bild, parts bleibt).
  const extras = opts.ground ? null : planExtras(map, parts);
  const hidden = (t: { at?: CityBox }) =>
    !!t.at && !opts.parts && !!extras && (extras.hide.some(([x0, y0, x1, y1]) => t.at!.cx >= x0 && t.at!.cx <= x1 && t.at!.cy >= y0 && t.at!.cy <= y1) || boxTouches(extras.hideTouch, t.at));
  // Häuser mit Viertelcharakter der Modellstadt: Überzeichnung in derselben Hausgruppe (cityPlanHouses.ts)
  const styled = (t: { at?: CityBox; svg: string }) => {
    const extra = t.at && !opts.parts ? extras?.restyle.get(t.at) : undefined;
    return extra ? t.svg.slice(0, -4) + extra + '</g>' : t.svg;
  };
  if (!opts.ground) tall.sort((a, b) => a.y - b.y).forEach((t) => hidden(t) || out.push(styled(t)));
  extras?.items.sort((a, b) => a.y - b.y).forEach((t) => out.push(t.svg));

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

