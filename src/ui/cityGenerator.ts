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
 * Erzeugt den detaillierten Stadtplan-Hintergrund als SVG-Text (deterministisch).
 * Enthält: Häuserblocks mit einzelnen Gebäuden je Viertel-Stil, Parks, Friedhof,
 * Fluss, Kanäle, Hafen, Bahnstrecke und Wahrzeichen. Keine Schrift (die liegt als Vektor darüber).
 */

export const COLORS = {
  street: '#f7f2e6',
  water: '#a7cfe9',
  waterEdge: '#86b8dc',
  ripple: '#c6e2f4',
  park: '#c4dda6',
  parkEdge: '#99c07b',
  path: '#efe7d2',
  pavement: '#e9dfc8',
};

const TREE_FILLS = ['#a2c884', '#96bf77', '#acd08f', '#8fb870'];

interface StyleDef {
  u: [number, number];
  v: [number, number];
  street: number;
}

const STYLES: Record<DistrictStyle, StyleDef> = {
  altstadt: { u: [15, 23], v: [12, 17], street: 2.6 },
  villen: { u: [22, 30], v: [17, 23], street: 3.4 },
  wohn: { u: [26, 36], v: [16, 22], street: 3 },
  blockrand: { u: [30, 40], v: [22, 30], street: 3.6 },
  industrie: { u: [38, 58], v: [26, 38], street: 4.6 },
  kanal: { u: [22, 30], v: [15, 20], street: 3 },
};

const PALETTES: Record<DistrictStyle, string[]> = {
  altstadt: ['#c97a5a', '#b9684c', '#d4906f', '#a95c45', '#c78564', '#d9a184'],
  villen: ['#b8705a', '#9c8d79', '#c48a6a', '#a7786a'],
  wohn: ['#d2c4a6', '#c9bb9c', '#dbcdb2', '#c4b59a', '#d6c9ae'],
  blockrand: ['#cbbfa4', '#c2b59a', '#d4c8ae', '#bcae93', '#c9b8a0'],
  industrie: ['#a8b1b9', '#b6bbbf', '#9da6ad', '#c2b8a3', '#aeb4a8'],
  kanal: ['#c99b7f', '#d2ab8f', '#bf8f72', '#d8b79c', '#c7a184'],
};

const BASE: Record<DistrictStyle, string> = {
  altstadt: '#e2d6bc',
  villen: '#d5e3bd',
  wohn: '#e6dec9',
  blockrand: '#e4dcc6',
  industrie: '#dcd8cd',
  kanal: '#e6dcc8',
};

// ---------- Geometrie-Helfer ----------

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
  if (inWater(p, 3)) return true;
  if (AREAS.some((a) => pointInPolygon(p, a.points))) return true;
  if (inRect(p, MARKTPLATZ, 2) || inRect(p, BAHNHOF, 4) || inRect(p, DOCK, 4) || inRect(p, CONTAINER_YARD, 3)) return true;
  if (((p[0] - STADION.cx) / (STADION.rx + 6)) ** 2 + ((p[1] - STADION.cy) / (STADION.ry + 6)) ** 2 < 1) return true;
  if (distToPolyline(p, RAILWAY) < 10) return true;
  if (CANALS.some((c) => distToPolyline(p, c) < 9)) return true;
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
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
    w > 0.3 && h > 0.3 ? `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${extra}/>` : '';
  const tree = (x: number, y: number, r: number) =>
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${pick(TREE_FILLS)}" stroke="#7fa862" stroke-width="0.6"/>`;
  const poly = (pts: Pt[]) => pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ');
  const path = (pts: Pt[]) => 'M' + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join(' L');

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    rect(0, 0, width, height, COLORS.street),
  );

  // ----- Gebäude-Zeichner (lokale, gedrehte Koordinaten) -----
  const perimeter = (
    x: number, y: number, w: number, h: number,
    seg: [number, number], depth: [number, number], pal: string[], yard: string, yardTree: boolean,
  ) => {
    const d = rand(depth[0], depth[1]);
    if (w < 2 * d + 4 || h < 2 * d + 4) return rect(x, y, w, h, pick(pal));
    let s = rect(x, y, w, h, yard);
    for (const yy of [y, y + h - d]) {
      for (let cx = x; cx < x + w - 0.5; ) {
        const sw = Math.min(rand(seg[0], seg[1]), x + w - cx);
        s += rect(cx, yy, sw, d, pick(pal));
        cx += sw;
      }
    }
    for (const xx of [x, x + w - d]) {
      for (let cy = y + d; cy < y + h - d - 0.5; ) {
        const sh = Math.min(rand(seg[0], seg[1]), y + h - d - cy);
        s += rect(xx, cy, d, sh, pick(pal));
        cy += sh;
      }
    }
    if (yardTree && w > 2 * d + 8 && h > 2 * d + 8) s += tree(x + w / 2 + rand(-3, 3), y + h / 2, rand(2.5, 3.5));
    return s;
  };

  const slabs = (x: number, y: number, w: number, h: number, pal: string[], base: string) => {
    let s = rect(x, y, w, h, base);
    for (let yy = y + 1.8; yy + 5 <= y + h - 1.5; yy += rand(8, 10)) {
      const inset = rand(1.2, 3.5);
      const len = w - 2 * inset - (rng() < 0.4 ? rand(0, w * 0.35) : 0);
      s += rect(x + inset, yy, len, rand(4.8, 6), pick(pal));
    }
    if (rng() < 0.35) s += tree(x + w - 4, y + h / 2, rand(2, 3));
    return s;
  };

  const villas = (x: number, y: number, w: number, h: number, pal: string[]) => {
    let s = rect(x, y, w, h, BASE.villen);
    const n = w > 24 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const hw = rand(6, 9);
      const hh = rand(5, 7.5);
      const hx = x + (i + 0.5) * (w / n) - hw / 2 + rand(-2, 2);
      const hy = y + rand(2, Math.max(2.5, h - hh - 2));
      s += rect(hx, hy, hw, hh, pick(pal), ' rx="0.8"');
    }
    const trees = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < trees; i++) s += tree(x + rand(3, w - 3), y + rand(3, h - 3), rand(2.4, 4));
    return s;
  };

  const halls = (x: number, y: number, w: number, h: number, pal: string[]) => {
    let s = rect(x, y, w, h, BASE.industrie);
    const split = w > 40 && rng() < 0.6;
    const parts = split ? [[x + 2, w / 2 - 3], [x + w / 2 + 1, w / 2 - 3]] : [[x + 2, w - 4]];
    for (const [px, pw] of parts) {
      const ph = h - rand(4, 9);
      const py = y + 2;
      s += rect(px, py, pw, ph, pick(pal));
      // Sheddach-Streifen
      for (let lx = px + 3; lx < px + pw - 1; lx += 3.5) {
        s += `<line x1="${f(lx)}" y1="${f(py + 0.8)}" x2="${f(lx)}" y2="${f(py + ph - 0.8)}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="0.8"/>`;
      }
    }
    return s;
  };

  const plaza = (x: number, y: number, w: number, h: number) => {
    let s = rect(x, y, w, h, COLORS.pavement);
    s += tree(x + 3, y + 3, 2.6) + tree(x + w - 3, y + 3, 2.6) + tree(x + 3, y + h - 3, 2.6) + tree(x + w - 3, y + h - 3, 2.6);
    s += `<circle cx="${f(x + w / 2)}" cy="${f(y + h / 2)}" r="2.6" fill="${COLORS.water}" stroke="#9b8f78" stroke-width="0.8"/>`;
    return s;
  };

  const drawBlock = (style: DistrictStyle, x: number, y: number, w: number, h: number) => {
    const pal = PALETTES[style];
    if (style !== 'industrie' && rng() < 0.035) return plaza(x, y, w, h);
    switch (style) {
      case 'altstadt':
        return perimeter(x, y, w, h, [3.5, 6.5], [4.5, 6.5], pal, BASE.altstadt, false);
      case 'blockrand':
        return perimeter(x, y, w, h, [7, 13], [5.5, 7.5], pal, '#d6e2bd', true);
      case 'villen':
        return villas(x, y, w, h, pal);
      case 'industrie':
        return halls(x, y, w, h, pal);
      case 'kanal':
        return rng() < 0.4
          ? perimeter(x, y, w, h, [4, 8], [4.5, 6], pal, BASE.kanal, false)
          : slabs(x, y, w, h, pal, BASE.kanal);
      default:
        return slabs(x, y, w, h, pal, BASE.wohn);
    }
  };

  // ----- Häuserblocks je Viertel -----
  for (const d of DISTRICTS) {
    const st = STYLES[d.style];
    const a = (d.angle * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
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

    out.push(`<g transform="rotate(${d.angle})" stroke="rgba(80,62,40,0.28)" stroke-width="0.45">`);
    for (const [v0, v1] of rows) {
      for (const [u0, u1] of cols) {
        const center = toWorld((u0 + u1) / 2, (v0 + v1) / 2);
        if (center[0] < -30 || center[0] > width + 30 || center[1] < -30 || center[1] > height + 30) continue;
        if (districtAt(center) !== d) continue;
        if (isReserved(center)) continue;
        out.push(drawBlock(d.style, u0, v0, u1 - u0, v1 - v0));
      }
    }
    out.push('</g>');
  }

  // ----- Parks und Friedhof -----
  for (const area of AREAS) {
    const xs = area.points.map((p) => p[0]);
    const ys = area.points.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (area.kind === 'park') {
      out.push(`<polygon points="${poly(area.points)}" fill="${COLORS.park}" stroke="${COLORS.parkEdge}" stroke-width="1.4"/>`);
      // geschwungener Weg
      const p0: Pt = [(area.points[0][0] + area.points[3][0]) / 2, (area.points[0][1] + area.points[3][1]) / 2];
      const p1: Pt = [(area.points[1][0] + area.points[2][0]) / 2, (area.points[1][1] + area.points[2][1]) / 2];
      const c: Pt = [(minX + maxX) / 2 + rand(-8, 8), (minY + maxY) / 2 + rand(-16, 16)];
      out.push(`<path d="M${f(p0[0])} ${f(p0[1])} Q${f(c[0])} ${f(c[1])} ${f(p1[0])} ${f(p1[1])}" fill="none" stroke="${COLORS.path}" stroke-width="2.2"/>`);
      out.push(`<path d="M${f((minX + maxX) / 2)} ${f(minY)} Q${f(c[0] + 10)} ${f(c[1])} ${f((minX + maxX) / 2 - 4)} ${f(maxY)}" fill="none" stroke="${COLORS.path}" stroke-width="1.6"/>`);
      if (area.pond) {
        const pd = area.pond;
        out.push(`<ellipse cx="${pd.cx}" cy="${pd.cy}" rx="${pd.rx}" ry="${pd.ry}" fill="${COLORS.water}" stroke="${COLORS.waterEdge}" stroke-width="1.2"/>`);
      }
      const count = Math.round(((maxX - minX) * (maxY - minY)) / 55);
      for (let i = 0; i < count; i++) {
        const p: Pt = [rand(minX, maxX), rand(minY, maxY)];
        if (!pointInPolygon(p, area.points)) continue;
        if (area.pond && ((p[0] - area.pond.cx) / (area.pond.rx + 3)) ** 2 + ((p[1] - area.pond.cy) / (area.pond.ry + 3)) ** 2 < 1) continue;
        out.push(tree(p[0], p[1], rand(2.2, 4.6)));
      }
    } else {
      out.push(`<polygon points="${poly(area.points)}" fill="#b8d1a4" stroke="#8fb27a" stroke-width="1.4"/>`);
      for (let y = minY + 6; y < maxY - 4; y += 5) {
        for (let x = minX + 6; x < maxX - 4; x += 4) {
          if (pointInPolygon([x, y], area.points) && rng() < 0.8) out.push(rect(x, y, 1.6, 2.6, '#9a9a8e'));
        }
      }
      for (let i = 0; i < area.points.length; i++) {
        const [ax, ay] = area.points[i];
        const [bx, by] = area.points[(i + 1) % area.points.length];
        for (let t = 0.1; t < 1; t += 0.22) out.push(tree(ax + (bx - ax) * t, ay + (by - ay) * t, 2.6));
      }
      // Kapelle
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      out.push(rect(cx - 3, cy - 7, 6, 14, '#b9a58c', ' stroke="#8a7760" stroke-width="0.6"'));
      out.push(rect(cx - 6, cy - 3, 12, 5, '#b9a58c', ' stroke="#8a7760" stroke-width="0.6"'));
    }
  }

  // ----- Marktplatz mit Dom -----
  {
    const m = MARKTPLATZ;
    out.push(rect(m.x, m.y, m.w, m.h, COLORS.pavement, ' stroke="#cbbd9e" stroke-width="1"'));
    for (let x = m.x + 4; x < m.x + m.w; x += 6) out.push(`<line x1="${x}" y1="${m.y}" x2="${x}" y2="${m.y + m.h}" stroke="#ddd0b4" stroke-width="0.5"/>`);
    // Dom (kreuzförmig) mit Turm
    const dx = m.x + 12;
    const dy = m.y + 14;
    out.push(`<g fill="#a98f74" stroke="#7d664f" stroke-width="0.8">`);
    out.push(rect(dx, dy + 6, 34, 11, '#a98f74'));
    out.push(rect(dx + 20, dy, 8, 23, '#a98f74'));
    out.push(`<circle cx="${dx + 37}" cy="${dy + 11.5}" r="6.5"/>`);
    out.push(rect(dx - 5, dy + 7.5, 6, 8, '#9a7f63'));
    out.push('</g>');
    out.push(`<path d="M${dx + 2} ${dy + 11.5} H${dx + 33}" stroke="#8c735a" stroke-width="0.8"/>`);
    // Brunnen und Bäume
    out.push(`<circle cx="${m.x + m.w - 12}" cy="${m.y + m.h - 11}" r="5" fill="${COLORS.water}" stroke="#9b8f78" stroke-width="1.2"/>`);
    for (let x = m.x + 4; x < m.x + m.w; x += 11) out.push(tree(x, m.y + 4, 2.6));
  }

  // ----- Hauptbahnhof -----
  {
    const b = BAHNHOF;
    out.push(rect(b.x, b.y, b.w, 9, COLORS.pavement));
    out.push(rect(b.x + 4, b.y + 9, b.w - 8, b.h - 9, '#b4a58c', ' stroke="#7f705a" stroke-width="1"'));
    for (let x = b.x + 9; x < b.x + b.w - 6; x += 6) {
      out.push(`<line x1="${x}" y1="${b.y + 12}" x2="${x}" y2="${b.y + b.h - 2}" stroke="#d7e1e8" stroke-width="2.6"/>`);
    }
    out.push(rect(b.x + 2, b.y + 9, b.w - 4, 7, '#9c8b70', ' stroke="#7f705a" stroke-width="0.8"'));
  }

  // ----- Stadion -----
  {
    const s = STADION;
    out.push(`<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="#bfb8ac" stroke="#8f887c" stroke-width="1"/>`);
    out.push(`<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx - 4}" ry="${s.ry - 4}" fill="#c97b5c"/>`);
    out.push(`<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx - 8}" ry="${s.ry - 9}" fill="#8cc36c"/>`);
    out.push(`<line x1="${s.cx - s.rx + 8}" y1="${s.cy}" x2="${s.cx + s.rx - 8}" y2="${s.cy}" stroke="#fff" stroke-width="0.8"/>`);
    out.push(`<circle cx="${s.cx}" cy="${s.cy}" r="3" fill="none" stroke="#fff" stroke-width="0.8"/>`);
  }

  // ----- Kanäle -----
  for (const c of CANALS) {
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.waterEdge}" stroke-width="11" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(c)}" fill="none" stroke="${COLORS.water}" stroke-width="8" stroke-linejoin="round"/>`);
  }

  // ----- Fluss und Meer -----
  {
    const top: string[] = [];
    const bottom: string[] = [];
    for (let x = -20; x <= width + 20; x += 8) {
      const cy = riverCenterY(x);
      const hw = riverHalfWidth(x);
      top.push(`${x},${f(cy - hw)}`);
      bottom.unshift(`${x},${f(cy + hw)}`);
    }
    const sea: string[] = [];
    for (let y = -10; y <= height + 10; y += 6) sea.push(`${f(coastX(y))},${y}`);
    sea.push(`${width + 20},${height + 10}`, `${width + 20},-10`);

    // Kaimauern (dunkler Rand) – erst breiter Rand, dann Wasser
    out.push(`<polygon points="${[...top, ...bottom].join(' ')}" fill="${COLORS.water}" stroke="#9c9179" stroke-width="3"/>`);
    out.push(`<polygon points="${sea.join(' ')}" fill="${COLORS.water}" stroke="#9c9179" stroke-width="3"/>`);
    out.push(`<polygon points="${[...top, ...bottom].join(' ')}" fill="${COLORS.water}" stroke="${COLORS.waterEdge}" stroke-width="1"/>`);
    const my = riverCenterY(995);
    out.push(rect(975, my - riverHalfWidth(995) + 1, 40, 2 * riverHalfWidth(995) - 2, COLORS.water));

    // Trockendock
    out.push(rect(DOCK.x, DOCK.y, DOCK.w, DOCK.h, COLORS.water, ' stroke="#9c9179" stroke-width="2"'));
    out.push(`<path d="M${DOCK.x + 6} ${DOCK.y + 4} h24 l-3 14 h-18 z" fill="#5f6a73"/>`);

    // Wellen im Fluss
    for (let i = 0; i < 140; i++) {
      const x = rand(-10, width);
      const cy = riverCenterY(x);
      const hw = riverHalfWidth(x);
      const y = cy + rand(-hw + 5, hw - 5);
      if (x > coastX(y) - 4) continue;
      out.push(`<path d="M${f(x)} ${f(y)} q3 -1.6 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1"/>`);
    }
    // Wellen im Meer
    for (let i = 0; i < 70; i++) {
      const y = rand(0, height);
      const x = rand(coastX(y) + 8, width);
      out.push(`<path d="M${f(x)} ${f(y)} q3 -2 6 0 q3 2 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1"/>`);
    }
  }

  // ----- Molen, Kräne, Container, Leuchtturm, Boote -----
  for (const p of PIERS) out.push(rect(p.x, p.y, p.w, p.h, '#cfc2a3', ' stroke="#9c9179" stroke-width="1" rx="1.5"'));
  {
    const y = CONTAINER_YARD;
    out.push(rect(y.x, y.y, y.w, y.h, '#d4d0c6'));
    const cols = ['#c0392b', '#2e86c1', '#27ae60', '#d68910', '#7d3c98', '#839192', '#16a085'];
    for (let cy = y.y + 3; cy < y.y + y.h - 3; cy += 4.6) {
      for (let cx = y.x + 2; cx < y.x + y.w - 9; cx += 13) {
        if (rng() < 0.85) out.push(rect(cx, cy, 11, 3.6, pick(cols), ' stroke="rgba(0,0,0,0.25)" stroke-width="0.4"'));
      }
    }
  }
  const crane = (x: number, y: number, rot: number) =>
    `<g transform="translate(${x} ${y}) rotate(${rot})" stroke="#c8961e" stroke-width="1.6" fill="none">` +
    `<rect x="-4" y="-4" width="8" height="8" fill="#e5b437"/><line x1="0" y1="0" x2="0" y2="-20"/>` +
    `<line x1="-3" y1="-18" x2="3" y2="-18"/></g>`;
  out.push(crane(DOCK.x - 4, DOCK.y + 18, -10), crane(DOCK.x + DOCK.w + 4, DOCK.y + 16, 12), crane(985, 470, -80), crane(985, 500, -95));
  {
    const l = LEUCHTTURM;
    out.push(`<circle cx="${l.x}" cy="${l.y}" r="7" fill="#e9e2cf" stroke="#9c9179" stroke-width="1"/>`);
    out.push(`<circle cx="${l.x}" cy="${l.y}" r="4.5" fill="#d23b2f"/>`);
    out.push(`<circle cx="${l.x}" cy="${l.y}" r="2.4" fill="#fff"/>`);
    out.push(`<circle cx="${l.x}" cy="${l.y}" r="14" fill="none" stroke="#f5d76e" stroke-width="1" stroke-dasharray="2 3"/>`);
  }
  const boat = (x: number, y: number, r: number, s = 1) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">` +
    `<path d="M-12 0 Q0 7 12 0 L9 -4 L-9 -4 Z" fill="#7a5a3a"/>` +
    `<path d="M0 -4 L0 -20 L9 -7 Z" fill="#f6f1e4" stroke="#9a8a6a" stroke-width="0.8"/></g>`;
  const barge = (x: number, y: number, r: number) =>
    `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-13" y="-3.5" width="26" height="7" rx="3" fill="#5d4c3a"/>` +
    `<rect x="-9" y="-2.2" width="12" height="4.4" fill="#c9a66b"/><rect x="5" y="-2.5" width="5" height="5" fill="#e8e1d0"/></g>`;
  out.push(boat(1040, 300, -20), boat(1068, 405, 10), boat(1030, 575, -5), boat(1075, 640, 15, 0.8), boat(1060, 40, 0, 0.9));
  out.push(barge(310, riverCenterY(310) + 6, 4), barge(800, riverCenterY(800) - 8, -6), barge(40, riverCenterY(40) - 4, 2));

  // ----- Bahnstrecke mit Brücke -----
  {
    const r = path(RAILWAY);
    out.push(`<path d="${r}" fill="none" stroke="#e1dbcf" stroke-width="15"/>`);
    for (const s of SIDINGS) {
      out.push(`<path d="${path(s)}" fill="none" stroke="#e1dbcf" stroke-width="7"/>`);
      out.push(`<path d="${path(s)}" fill="none" stroke="#7d7a74" stroke-width="1.6"/>`);
    }
    // Eisenbahnbrücke
    const by = riverCenterY(705);
    const bh = riverHalfWidth(705) + 6;
    out.push(rect(696, by - bh, 19, 2 * bh, '#6f6553'));
    out.push(rect(699, by - bh, 13, 2 * bh, '#a39880'));
    out.push(`<path d="${r}" fill="none" stroke="#6d6a64" stroke-width="3.4"/>`);
    out.push(`<path d="${r}" fill="none" stroke="#6d6a64" stroke-width="7" stroke-dasharray="0.9 3.4"/>`);
    out.push(`<path d="${r}" fill="none" stroke="#f2ede1" stroke-width="1.3" stroke-dasharray="6 6"/>`);
  }

  out.push('</svg>');
  return out.join('');
}
