import { riverCenterY, riverHalfWidth } from '../game/map';
import { createRng } from '../game/rng';
import {
  AREAS,
  BAHNHOF,
  CANALS,
  CONTAINER_YARD,
  DISTRICTS,
  DOCK,
  LEUCHTTURM,
  MARKTPLATZ,
  PIERS,
  RAILWAY,
  SIDINGS,
  STADION,
  coastX,
} from './nebelhafenDecor';
import type { District, DistrictStyle, Pt } from './nebelhafenDecor';

/**
 * Erzeugt den illustrierten Stadtplan-Hintergrund als SVG-Text (deterministisch):
 * Gebäude in Schrägansicht (Dach + sichtbare Wände), Grünflächen, Bäume, Wasser,
 * Bahnstrecke und Wahrzeichen. Keine Schrift – die liegt als Vektor darüber.
 */

export const COLORS = {
  street: '#f3f2ed',
  water: '#4ea9de',
  waterDeep: '#3a96cf',
  waterEdge: '#2f7fb4',
  ripple: '#86c9ee',
  quay: '#a5a49c',
  grass: '#86c75c',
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
const MODERN_WALLS = ['#dfe3e6', '#d3d8dc', '#e7e9ea'];

type RoofKind = 'pitched' | 'flat' | 'saw';
interface Roof {
  kind: RoofKind;
  color: string;
  wall: string;
}

interface StyleDef {
  u: [number, number];
  v: [number, number];
  street: number;
}

const STYLES: Record<DistrictStyle, StyleDef> = {
  altstadt: { u: [17, 25], v: [14, 19], street: 3 },
  villen: { u: [22, 30], v: [18, 24], street: 3.6 },
  wohn: { u: [28, 38], v: [18, 24], street: 3.4 },
  blockrand: { u: [32, 42], v: [24, 32], street: 3.8 },
  industrie: { u: [40, 58], v: [28, 38], street: 4.8 },
  kanal: { u: [24, 32], v: [17, 22], street: 3.2 },
};

// ---------- Helfer ----------

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  const r = c((n >> 16) & 255);
  const g = c((n >> 8) & 255);
  const b = c(n & 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

function pointInPolygon([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToSegment([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToPolyline(p: Pt, line: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, distToSegment(p, line[i], line[i + 1]));
  return d;
}

const inRect = ([x, y]: Pt, r: { x: number; y: number; w: number; h: number }, pad = 0) =>
  x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;

const inWater = ([x, y]: Pt, pad = 0) =>
  Math.abs(y - riverCenterY(x)) < riverHalfWidth(x) + pad || x > coastX(y) - pad;

function isReserved(p: Pt): boolean {
  if (inWater(p, 2)) return true;
  if (AREAS.some((a) => pointInPolygon(p, a.points))) return true;
  if (inRect(p, MARKTPLATZ, 2) || inRect(p, BAHNHOF, 3) || inRect(p, DOCK, 4) || inRect(p, CONTAINER_YARD, 3)) return true;
  if (((p[0] - STADION.cx) / (STADION.rx + 5)) ** 2 + ((p[1] - STADION.cy) / (STADION.ry + 5)) ** 2 < 1) return true;
  if (distToPolyline(p, RAILWAY) < 8) return true;
  if (SIDINGS.some((s) => distToPolyline(p, s) < 6)) return true;
  if (CANALS.some((c) => distToPolyline(p, c) < 7)) return true;
  return false;
}

function districtAt([x, y]: Pt): District {
  const side = y < riverCenterY(x) ? 'N' : 'S';
  let best = DISTRICTS[0];
  let bestD = Infinity;
  for (const d of DISTRICTS) {
    if (d.side !== side) continue;
    const dist = Math.hypot(x - d.cx, y - d.cy);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

// ---------- Generator ----------

export function generateCitySvg(width: number, height: number, seed = 20261128): string {
  const rng = createRng(seed);
  const rand = (a: number, b: number) => a + rng() * (b - a);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const f = (n: number) => n.toFixed(1);
  const pts = (p: Pt[]) => p.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
    w > 0.3 && h > 0.3 ? `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${extra}/>` : '';
  const polygon = (p: Pt[], fill: string, extra = '') => `<polygon points="${pts(p)}" fill="${fill}"${extra}/>`;
  const path = (p: Pt[]) => 'M' + p.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L');

  /** Baumkrone mit Schatten und Glanzlicht. */
  const tree = (x: number, y: number, r: number) =>
    `<circle cx="${f(x + r * 0.35)}" cy="${f(y + r * 0.45)}" r="${f(r)}" fill="rgba(20,50,10,0.22)"/>` +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${COLORS.treeDark}"/>` +
    `<circle cx="${f(x - r * 0.28)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.6)}" fill="${COLORS.treeLight}"/>`;

  /**
   * Gebäude in Schrägansicht. (ox, oy) ist die Richtung „Welt-unten" im lokalen (gedrehten)
   * Koordinatensystem; die Wände ragen um H Einheiten in diese Richtung.
   */
  const box = (x: number, y: number, w: number, h: number, H: number, roof: Roof, ox: number, oy: number) => {
    const dx = H * ox;
    const dy = H * oy;
    const A: Pt = [x, y];
    const B: Pt = [x + w, y];
    const C: Pt = [x + w, y + h];
    const D: Pt = [x, y + h];
    const sh = ([px, py]: Pt, k = 1): Pt => [px + dx * k, py + dy * k];
    let s = rect(x + dx * 0.9 + 1.6, y + dy * 0.9 + 1.2, w, h, 'rgba(40,35,25,0.18)');
    if (dx > 0.25) s += polygon([B, C, sh(C), sh(B)], shade(roof.wall, 0.74));
    else if (dx < -0.25) s += polygon([A, D, sh(D), sh(A)], shade(roof.wall, 0.74));
    s += polygon([D, C, sh(C), sh(D)], roof.wall);
    if (w > 6 && H > 2.5) {
      const p = sh(D, 0.45);
      const q = sh(C, 0.45);
      s += `<line x1="${f(p[0] + 1.4)}" y1="${f(p[1])}" x2="${f(q[0] - 1.4)}" y2="${f(q[1])}" stroke="${shade(roof.wall, 0.55)}" stroke-width="1.2" stroke-dasharray="1.3 1.7"/>`;
    }
    if (roof.kind === 'pitched') {
      const light = shade(roof.color, 1.14);
      if (w >= h) {
        s += rect(x, y, w, h / 2, light) + rect(x, y + h / 2, w, h / 2, roof.color);
      } else {
        s += rect(x, y, w / 2, h, light) + rect(x + w / 2, y, w / 2, h, roof.color);
      }
      s += rect(x, y, w, h, 'none', ` stroke="${shade(roof.color, 0.7)}" stroke-width="0.6"`);
    } else {
      s += rect(x, y, w, h, roof.color, ` stroke="${shade(roof.color, 0.72)}" stroke-width="0.6"`);
      s += rect(x + 1.1, y + 1.1, w - 2.2, h - 2.2, shade(roof.color, 1.07));
      if (roof.kind === 'saw') {
        for (let lx = x + 3; lx < x + w - 1; lx += 3.4) {
          s += `<line x1="${f(lx)}" y1="${f(y + 1.2)}" x2="${f(lx)}" y2="${f(y + h - 1.2)}" stroke="${shade(roof.color, 0.8)}" stroke-width="0.9"/>`;
        }
      } else if (w > 8 && h > 8 && rng() < 0.45) {
        s += rect(x + rand(2, w - 6), y + rand(2, h - 6), 3.5, 3, shade(roof.color, 0.85));
      }
    }
    return s;
  };

  const redRoof = (): Roof => ({ kind: 'pitched', color: pick(RED_ROOFS), wall: pick(WALLS) });
  const greyRoof = (): Roof => ({ kind: 'flat', color: pick(GREY_ROOFS), wall: pick(MODERN_WALLS) });

  // ----- Block-Inhalte (lokale Koordinaten) -----
  type BlockFn = (x: number, y: number, w: number, h: number, ox: number, oy: number) => string;

  const perimeter = (
    x: number, y: number, w: number, h: number, ox: number, oy: number,
    seg: [number, number], depth: [number, number], H: [number, number],
    roof: () => Roof, yard: string, yardTrees: number,
  ) => {
    const d = rand(depth[0], depth[1]);
    if (w < 2 * d + 4 || h < 2 * d + 4) return box(x, y, w, h, rand(H[0], H[1]), roof(), ox, oy);
    let s = rect(x, y, w, h, yard);
    for (let i = 0; i < yardTrees; i++) {
      s += tree(x + d + rand(2, w - 2 * d - 2), y + d + rand(1, h - 2 * d - 3), rand(2.2, 3.4));
    }
    const row = (yy: number) => {
      let r = '';
      for (let cx = x; cx < x + w - 0.5; ) {
        const sw = Math.min(rand(seg[0], seg[1]), x + w - cx);
        r += box(cx, yy, sw, d, rand(H[0], H[1]), roof(), ox, oy);
        cx += sw;
      }
      return r;
    };
    const col = (xx: number) => {
      let r = '';
      for (let cy = y + d; cy < y + h - d - 0.5; ) {
        const sh = Math.min(rand(seg[0], seg[1]), y + h - d - cy);
        r += box(xx, cy, d, sh, rand(H[0], H[1]), roof(), ox, oy);
        cy += sh;
      }
      return r;
    };
    return s + row(y) + col(x) + col(x + w - d) + row(y + h - d);
  };

  const blocks: Record<DistrictStyle, BlockFn> = {
    altstadt: (x, y, w, h, ox, oy) =>
      perimeter(x, y, w, h, ox, oy, [4, 7], [5, 7], [4, 6.5],
        () => (rng() < 0.9 ? redRoof() : { ...greyRoof(), wall: pick(WALLS) }), '#d5cdbd', rng() < 0.4 ? 1 : 0),

    villen: (x, y, w, h, ox, oy) => {
      let s = rect(x, y, w, h, COLORS.grass);
      const trees = 2 + Math.floor(rng() * 3);
      const houses = w > 24 ? 2 : 1;
      for (let i = 0; i < trees; i++) s += tree(x + rand(3, w - 3), y + rand(3, h - 3), rand(2.6, 4.4));
      for (let i = 0; i < houses; i++) {
        const hw = rand(7, 10);
        const hh = rand(6, 8);
        const hx = x + (i + 0.5) * (w / houses) - hw / 2 + rand(-1.5, 1.5);
        const hy = y + rand(1.5, Math.max(2, h - hh - 5));
        s += box(hx, hy, hw, hh, rand(3, 4.5), { kind: 'pitched', color: pick([...RED_ROOFS, ...BROWN_ROOFS]), wall: pick(WALLS) }, ox, oy);
      }
      return s;
    },

    wohn: (x, y, w, h, ox, oy) => {
      let s = rect(x, y, w, h, '#a3d27f');
      const roof = rng() < 0.55 ? redRoof : greyRoof;
      const rows: number[] = [];
      for (let yy = y + 1.5; yy + 6 <= y + h - 4; yy += rand(9.5, 11.5)) rows.push(yy);
      for (const yy of rows) {
        if (rng() < 0.35) s += tree(x + w - 4, yy + 8, rand(2, 3));
      }
      for (const yy of rows) {
        const inset = rand(1, 3);
        const len = w - 2 * inset - (rng() < 0.35 ? rand(0, w * 0.35) : 0);
        s += box(x + inset, yy, len, rand(5.5, 6.5), rand(6, 9), roof(), ox, oy);
      }
      return s;
    },

    blockrand: (x, y, w, h, ox, oy) => {
      const red = rng() < 0.55;
      return perimeter(x, y, w, h, ox, oy, [8, 14], [6, 8], [7, 10.5],
        () => (red ? redRoof() : greyRoof()), COLORS.grass, 1 + Math.floor(rng() * 3));
    },

    industrie: (x, y, w, h, ox, oy) => {
      let s = rect(x, y, w, h, '#d0cfc8');
      const split = w > 40 && rng() < 0.6;
      const parts = split ? [[x + 2, w / 2 - 3], [x + w / 2 + 1, w / 2 - 3]] : [[x + 2, w - 4]];
      for (const [px, pw] of parts) {
        const roof: Roof = { kind: rng() < 0.6 ? 'saw' : 'flat', color: pick([...GREY_ROOFS, ...BLUE_ROOFS]), wall: pick(MODERN_WALLS) };
        s += box(px, y + 2, pw, h - rand(9, 13), rand(5, 8), roof, ox, oy);
      }
      if (rng() < 0.3) {
        const cx = x + w - 6;
        const cy = y + h - 7;
        s += `<ellipse cx="${f(cx)}" cy="${f(cy + 5)}" rx="4" ry="2" fill="#8d9499"/>` +
          rect(cx - 4, cy, 8, 5, '#aab1b6') + `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="4" ry="2" fill="#d3d8db"/>`;
      }
      return s;
    },

    kanal: (x, y, w, h, ox, oy) =>
      rng() < 0.6
        ? perimeter(x, y, w, h, ox, oy, [4.5, 8], [5, 6.5], [5, 7.5],
            () => ({ kind: 'pitched', color: pick([...RED_ROOFS, ...BROWN_ROOFS]), wall: pick(['#d9a98a', '#e3b99b', '#cf9b7c', ...WALLS]) }),
            '#cfc7b6', rng() < 0.5 ? 1 : 0)
        : blocks.wohn(x, y, w, h, ox, oy),
  };

  const plaza: BlockFn = (x, y, w, h) => {
    let s = rect(x, y, w, h, COLORS.pavement);
    s += `<circle cx="${f(x + w / 2)}" cy="${f(y + h / 2)}" r="3" fill="${COLORS.water}" stroke="#9b9585" stroke-width="1"/>`;
    s += tree(x + 3.5, y + 3.5, 3) + tree(x + w - 3.5, y + 3.5, 3) + tree(x + 3.5, y + h - 3.5, 3) + tree(x + w - 3.5, y + h - 3.5, 3);
    return s;
  };

  /** Alle Elemente mit Höhe, nach Welt-y sortiert (hinten zuerst). */
  const tall: { y: number; svg: string }[] = [];

  // ----- Häuserblocks je Viertel -----
  for (const d of DISTRICTS) {
    const st = STYLES[d.style];
    const a = (d.angle * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const ox = sin; // Welt-unten (0,1) im lokalen System
    const oy = cos;
    const toWorld = (u: number, v: number): Pt => [u * cos - v * sin, u * sin + v * cos];
    const corners: Pt[] = [[0, 0], [width, 0], [0, height], [width, height]];
    const us = corners.map(([x, y]) => x * cos + y * sin);
    const vs = corners.map(([x, y]) => -x * sin + y * cos);

    const breaks = (min: number, max: number, size: [number, number]) => {
      const cells: [number, number][] = [];
      let pos = min - 40;
      let i = 0;
      while (pos < max + 40) {
        const len = rand(size[0], size[1]);
        cells.push([pos, pos + len]);
        pos += len + (i % 4 === 3 ? st.street * 1.9 : st.street);
        i++;
      }
      return cells;
    };
    const cols = breaks(Math.min(...us), Math.max(...us), st.u);
    const rows = breaks(Math.min(...vs), Math.max(...vs), st.v);

    for (const [v0, v1] of rows) {
      for (const [u0, u1] of cols) {
        const center = toWorld((u0 + u1) / 2, (v0 + v1) / 2);
        if (center[0] < -30 || center[0] > width + 30 || center[1] < -30 || center[1] > height + 30) continue;
        if (districtAt(center) !== d) continue;
        const cornersW = [toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1), center];
        if (cornersW.some(isReserved)) continue;
        const fn = d.style !== 'industrie' && rng() < 0.035 ? plaza : blocks[d.style];
        tall.push({
          y: center[1],
          svg: `<g transform="rotate(${d.angle})">${fn(u0, v0, u1 - u0, v1 - v0, ox, oy)}</g>`,
        });
      }
    }
  }

  // ----- Wahrzeichen (Welt-Koordinaten, keine Drehung: ox=0, oy=1) -----
  {
    const m = MARKTPLATZ;
    let s = rect(m.x, m.y, m.w, m.h, COLORS.pavement, ' stroke="#c9c1ae" stroke-width="1"');
    for (let x = m.x + 4; x < m.x + m.w; x += 5) s += `<line x1="${x}" y1="${m.y}" x2="${x}" y2="${m.y + m.h}" stroke="#d6cfbf" stroke-width="0.5"/>`;
    for (let x = m.x + 4; x < m.x + m.w; x += 11) s += tree(x, m.y + 3.5, 3);
    s += `<circle cx="${m.x + m.w - 12}" cy="${m.y + m.h - 10}" r="5" fill="${COLORS.water}" stroke="#9b9585" stroke-width="1.4"/>`;
    tall.push({ y: m.y, svg: s });
    // Dom: Langhaus, Querhaus, Turm
    const stone = '#dccfb5';
    const slate: Roof = { kind: 'pitched', color: '#6f8496', wall: stone };
    const dx = m.x + 14;
    const dy = m.y + 12;
    tall.push({
      y: dy + 12,
      svg:
        box(dx + 18, dy, 9, 24, 11, slate, 0, 1) +
        box(dx, dy + 7, 36, 10, 11, slate, 0, 1) +
        `<circle cx="${dx + 38}" cy="${dy + 12}" r="6" fill="#62778a" stroke="#4d5f70" stroke-width="0.8"/>` +
        box(dx - 7, dy + 6, 8, 8, 24, { kind: 'flat', color: '#62778a', wall: stone }, 0, 1) +
        `<path d="M${dx - 7} ${dy + 6} L${dx - 3} ${dy + 1} L${dx + 1} ${dy + 6} Z" fill="#53687a"/>`,
    });
  }
  {
    const b = BAHNHOF;
    let s = rect(b.x, b.y, b.w, b.h, COLORS.pavement);
    s += box(b.x + 4, b.y + 14, b.w - 8, b.h - 22, 9, { kind: 'flat', color: '#c6d6e0', wall: '#c9b48f' }, 0, 1);
    for (let x = b.x + 9; x < b.x + b.w - 6; x += 5) {
      s += `<line x1="${x}" y1="${b.y + 15}" x2="${x}" y2="${b.y + b.h - 9}" stroke="#9fb4c2" stroke-width="1.2"/>`;
    }
    s += box(b.x + 2, b.y + 6, b.w - 4, 9, 13, { kind: 'pitched', color: '#7d8b97', wall: '#dcc9a3' }, 0, 1);
    s += box(b.x + b.w / 2 - 4, b.y - 2, 8, 8, 20, { kind: 'flat', color: '#7d8b97', wall: '#dcc9a3' }, 0, 1);
    s += `<circle cx="${b.x + b.w / 2}" cy="${b.y + 12}" r="2.4" fill="#fff" stroke="#555" stroke-width="0.6"/>`;
    tall.push({ y: b.y + 20, svg: s });
  }
  {
    const st = STADION;
    const H = 6;
    tall.push({
      y: st.cy,
      svg:
        `<ellipse cx="${st.cx + 2}" cy="${st.cy + H + 2}" rx="${st.rx}" ry="${st.ry}" fill="rgba(40,35,25,0.2)"/>` +
        `<ellipse cx="${st.cx}" cy="${st.cy + H}" rx="${st.rx}" ry="${st.ry}" fill="#9a9ea3"/>` +
        rect(st.cx - st.rx, st.cy, st.rx * 2, H, '#9a9ea3') +
        `<ellipse cx="${st.cx}" cy="${st.cy}" rx="${st.rx}" ry="${st.ry}" fill="#d9dcdf" stroke="#8d9297" stroke-width="0.8"/>` +
        `<ellipse cx="${st.cx}" cy="${st.cy}" rx="${st.rx - 4}" ry="${st.ry - 4}" fill="#c65f45"/>` +
        `<ellipse cx="${st.cx}" cy="${st.cy}" rx="${st.rx - 7.5}" ry="${st.ry - 9}" fill="#5fb43a"/>` +
        `<line x1="${st.cx - st.rx + 8}" y1="${st.cy}" x2="${st.cx + st.rx - 8}" y2="${st.cy}" stroke="#fff" stroke-width="0.8"/>` +
        `<circle cx="${st.cx}" cy="${st.cy}" r="3" fill="none" stroke="#fff" stroke-width="0.8"/>`,
    });
  }
  {
    const l = LEUCHTTURM;
    const H = 20;
    tall.push({
      y: l.y + 100,
      svg:
        `<circle cx="${l.x}" cy="${l.y + 2}" r="8" fill="#cfc8b4" stroke="#8f8a7a" stroke-width="1"/>` +
        rect(l.x - 3.5, l.y - H, 7, H, '#f4f1ea', ' stroke="#9a9a9a" stroke-width="0.6"') +
        rect(l.x - 3.5, l.y - H + 4, 7, 4, '#d23b2f') +
        rect(l.x - 3.5, l.y - H + 12, 7, 4, '#d23b2f') +
        `<circle cx="${l.x}" cy="${l.y - H}" r="4.5" fill="#f7d35a" stroke="#8a6d1c" stroke-width="0.8"/>` +
        `<circle cx="${l.x}" cy="${l.y - H}" r="13" fill="none" stroke="#f7d35a" stroke-width="1" stroke-dasharray="2 3"/>`,
    });
  }
  {
    const y = CONTAINER_YARD;
    let s = rect(y.x, y.y, y.w, y.h, '#c9c7bf');
    const cols = ['#c0392b', '#2e86c1', '#27ae60', '#d68910', '#7d3c98', '#839192', '#16a085'];
    for (let cy = y.y + 3; cy < y.y + y.h - 4; cy += 5.4) {
      for (let cx = y.x + 2; cx < y.x + y.w - 9; cx += 13) {
        if (rng() < 0.85) {
          const c = pick(cols);
          s += box(cx, cy, 11, 3.4, 1.8, { kind: 'flat', color: c, wall: shade(c, 0.8) }, 0, 1);
        }
      }
    }
    tall.push({ y: y.y + y.h / 2, svg: s });
  }

  // ----- Ausgabe: Boden, Grün, Wasser, Bahn, dann alles Hohe sortiert -----
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    rect(0, 0, width, height, COLORS.street),
  ];

  // Parks und Friedhof
  for (const area of AREAS) {
    const xs = area.points.map((p) => p[0]);
    const ys = area.points.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (area.kind === 'park') {
      out.push(polygon(area.points, COLORS.park, ` stroke="${COLORS.parkEdge}" stroke-width="1.6" stroke-linejoin="round"`));
      const c: Pt = [(minX + maxX) / 2 + rand(-6, 6), (minY + maxY) / 2 + rand(-12, 12)];
      const mid = (i: number, j: number): Pt => [
        (area.points[i][0] + area.points[j][0]) / 2,
        (area.points[i][1] + area.points[j][1]) / 2,
      ];
      for (const [p, q] of [[mid(0, 3), mid(1, 2)], [mid(0, 1), mid(2, 3)]] as [Pt, Pt][]) {
        out.push(`<path d="M${f(p[0])} ${f(p[1])} Q${f(c[0])} ${f(c[1])} ${f(q[0])} ${f(q[1])}" fill="none" stroke="${COLORS.path}" stroke-width="2"/>`);
      }
      if (area.pond) {
        const pd = area.pond;
        out.push(`<ellipse cx="${pd.cx}" cy="${pd.cy}" rx="${pd.rx}" ry="${pd.ry}" fill="${COLORS.water}" stroke="${COLORS.waterEdge}" stroke-width="1.2"/>`);
      }
      const count = Math.round(((maxX - minX) * (maxY - minY)) / 38);
      const treesHere: { y: number; s: string }[] = [];
      for (let i = 0; i < count; i++) {
        const p: Pt = [rand(minX + 2, maxX - 2), rand(minY + 2, maxY - 2)];
        if (!pointInPolygon(p, area.points)) continue;
        if (area.pond && ((p[0] - area.pond.cx) / (area.pond.rx + 4)) ** 2 + ((p[1] - area.pond.cy) / (area.pond.ry + 4)) ** 2 < 1) continue;
        if (distToSegment(p, c, [(minX + maxX) / 2, minY]) < 2.5) continue;
        treesHere.push({ y: p[1], s: tree(p[0], p[1], rand(2.6, 4.8)) });
      }
      treesHere.sort((a, b) => a.y - b.y).forEach((t) => out.push(t.s));
    } else {
      out.push(polygon(area.points, '#8fc06c', ' stroke="#5e9a42" stroke-width="1.4"'));
      for (let y = minY + 6; y < maxY - 4; y += 5) {
        for (let x = minX + 6; x < maxX - 4; x += 4) {
          if (pointInPolygon([x, y], area.points) && rng() < 0.8) out.push(rect(x, y, 1.6, 2.4, '#b9b7ad'));
        }
      }
      for (let i = 0; i < area.points.length; i++) {
        const [ax, ay] = area.points[i];
        const [bx, by] = area.points[(i + 1) % area.points.length];
        for (let t = 0.1; t < 1; t += 0.2) out.push(tree(ax + (bx - ax) * t, ay + (by - ay) * t, 2.8));
      }
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const chapel: Roof = { kind: 'pitched', color: '#6f8496', wall: '#dccfb5' };
      out.push(box(cx - 3, cy - 8, 6, 14, 6, chapel, 0, 1), box(cx - 7, cy - 3, 14, 5, 6, chapel, 0, 1));
    }
  }

  // Kanäle
  for (const c of CANALS) {
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.quay}" stroke-width="12" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.water}" stroke-width="8.5" stroke-linejoin="round"/>`);
  }

  // Fluss und Meer
  {
    const top: string[] = [];
    const bottom: string[] = [];
    for (let x = -20; x <= width + 20; x += 8) {
      const cy = riverCenterY(x);
      const hw = riverHalfWidth(x);
      top.push(`${x},${f(cy - hw)}`);
      bottom.unshift(`${x},${f(cy + hw)}`);
    }
    const river = [...top, ...bottom].join(' ');
    const sea: string[] = [];
    for (let y = -10; y <= height + 10; y += 6) sea.push(`${f(coastX(y))},${y}`);
    sea.push(`${width + 20},${height + 10}`, `${width + 20},-10`);

    out.push(`<polygon points="${river}" fill="${COLORS.water}" stroke="${COLORS.quay}" stroke-width="4"/>`);
    out.push(`<polygon points="${sea.join(' ')}" fill="${COLORS.water}" stroke="${COLORS.quay}" stroke-width="4"/>`);
    out.push(`<polygon points="${river}" fill="${COLORS.water}"/>`);
    out.push(rect(975, riverCenterY(995) - riverHalfWidth(995) + 1, 40, 2 * riverHalfWidth(995) - 2, COLORS.water));
    // tiefere Fahrrinne
    const chan: string[] = [];
    const chanB: string[] = [];
    for (let x = -20; x <= width; x += 8) {
      chan.push(`${x},${f(riverCenterY(x) - 7)}`);
      chanB.unshift(`${x},${f(riverCenterY(x) + 7)}`);
    }
    out.push(`<polygon points="${[...chan, ...chanB].join(' ')}" fill="${COLORS.waterDeep}" opacity="0.45"/>`);

    out.push(rect(DOCK.x, DOCK.y, DOCK.w, DOCK.h, COLORS.water, ` stroke="${COLORS.quay}" stroke-width="2.5"`));
    out.push(box(DOCK.x + 6, DOCK.y + 5, 24, 9, 4, { kind: 'flat', color: '#c24a3b', wall: '#4d565e' }, 0, 1));

    for (let i = 0; i < 160; i++) {
      const x = rand(-10, width);
      const cy = riverCenterY(x);
      const hw = riverHalfWidth(x);
      const y = cy + rand(-hw + 4, hw - 4);
      if (x > coastX(y) - 4) continue;
      out.push(`<path d="M${f(x)} ${f(y)} q3 -1.8 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1.1"/>`);
    }
    for (let i = 0; i < 90; i++) {
      const y = rand(0, height);
      const x = rand(coastX(y) + 8, width);
      out.push(`<path d="M${f(x)} ${f(y)} q3 -2 6 0 q3 2 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1.1"/>`);
    }
  }

  // Uferbäume entlang des Flusses
  for (const side of [-1, 1]) {
    for (let x = 6; x < 985; x += rand(9, 14)) {
      const y = riverCenterY(x) + side * (riverHalfWidth(x) + 6);
      const p: Pt = [x, y];
      if (distToPolyline(p, RAILWAY) < 12 || CANALS.some((c) => distToPolyline(p, c) < 10) || inRect(p, DOCK, 6)) continue;
      if (rng() < 0.75) out.push(tree(x, y, rand(2.6, 3.6)));
    }
  }

  // Molen
  for (const p of PIERS) out.push(box(p.x, p.y, p.w, p.h - 3, 3, { kind: 'flat', color: '#d4ccb8', wall: '#9d9584' }, 0, 1));

  // Bahnstrecke mit Brücke
  {
    const r = path(RAILWAY);
    out.push(`<path d="${r}" fill="none" stroke="#cfcac0" stroke-width="15"/>`);
    out.push(`<path d="${r}" fill="none" stroke="#b9b3a6" stroke-width="15" stroke-dasharray="1 5" opacity="0.6"/>`);
    for (const s of SIDINGS) {
      out.push(`<path d="${path(s)}" fill="none" stroke="#cfcac0" stroke-width="7"/>`);
      out.push(`<path d="${path(s)}" fill="none" stroke="#6b6660" stroke-width="1.6"/>`);
    }
    const by = riverCenterY(705);
    const bh = riverHalfWidth(705) + 6;
    out.push(rect(694, by - bh, 22, 2 * bh + 5, '#5b544a'));
    out.push(rect(697, by - bh, 16, 2 * bh, '#b8ae98'));
    for (let y = by - bh + 3; y < by + bh; y += 6) out.push(`<line x1="697" y1="${f(y)}" x2="713" y2="${f(y)}" stroke="#8f8573" stroke-width="0.8"/>`);
    out.push(`<path d="${r}" fill="none" stroke="#5f5a54" stroke-width="7" stroke-dasharray="1 2.6"/>`);
    out.push(`<path d="${r} " fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(-2.2 0)"/>`);
    out.push(`<path d="${r}" fill="none" stroke="#5f5a54" stroke-width="1.2" transform="translate(2.2 0)"/>`);
  }

  // Alles mit Höhe – von hinten (oben) nach vorne (unten)
  tall.sort((a, b) => a.y - b.y).forEach((t) => out.push(t.svg));

  // Kräne, Boote, Lastkähne
  const crane = (x: number, y: number, rot: number) =>
    `<g transform="translate(${x} ${y}) rotate(${rot})" stroke="#b9861a" stroke-width="1.6" fill="none">` +
    `<rect x="-4" y="-4" width="8" height="8" fill="#f0bf3a"/><line x1="0" y1="0" x2="0" y2="-22"/>` +
    `<line x1="-3" y1="-20" x2="3" y2="-20"/></g>`;
  out.push(crane(DOCK.x - 4, DOCK.y + 18, -10), crane(DOCK.x + DOCK.w + 4, DOCK.y + 16, 12), crane(985, 470, -80), crane(985, 500, -95));
  const boat = (x: number, y: number, r: number, s = 1) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">` +
    `<path d="M-12 1 Q0 8 12 1 L9 -3 L-9 -3 Z" fill="#7a4a2a"/>` +
    `<path d="M0 -3 L0 -20 L10 -6 Z" fill="#fbf8ef" stroke="#9a8a6a" stroke-width="0.8"/>` +
    `<path d="M0 -3 L0 -15 L-7 -5 Z" fill="#e4553f"/></g>`;
  const barge = (x: number, y: number, r: number) =>
    `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-14" y="-4" width="28" height="8" rx="3.5" fill="#4b3a2c"/>` +
    `<rect x="-10" y="-2.6" width="13" height="5.2" fill="#d4a24c"/><rect x="5" y="-3" width="6" height="6" fill="#f1ece0"/></g>`;
  out.push(boat(1040, 300, -20), boat(1068, 405, 10), boat(1030, 575, -5), boat(1075, 640, 15, 0.8), boat(1060, 40, 0, 0.9));
  out.push(barge(310, riverCenterY(310) + 6, 4), barge(800, riverCenterY(800) - 8, -6), barge(40, riverCenterY(40) - 4, 2), barge(560, riverCenterY(560) + 9, 3));

  out.push('</svg>');
  return out.join('');
}
