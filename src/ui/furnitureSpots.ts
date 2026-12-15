/**
 * Lagen der Straßenmöbel (Litfaßsäulen, Briefkästen, Telefonzellen, Handkarren) – ohne three.js, damit
 * Modellstadt (streetFurniture3d.ts) und Stadtplan (cityPlanExtras.ts) sie gleich setzen.
 */
import type { GameMap } from '../game';
import { geoOf } from '../game/cities';
import { inShape, type Shape } from '../game/geography';
import { at, roadCurves } from './transitGeometry';
import type { CityBox, CityTree } from './cityGenerator';

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Abstand von der Straßenmitte: gleich hinter dem Gehweg (endet bei 6,75) */
const OFFSET = 8.3;

export type Kind = 'litfass' | 'briefkasten' | 'telefon' | 'karren';
export interface Piece {
  kind: Kind;
  x: number;
  y: number;
  /** Drehung um die Hochachse; Vorderseite (lokal +z) zeigt zur Straße */
  rot: number;
}

/** Wahrscheinlichkeit je Straße und Viertelstil */
const CHANCE: Record<Kind, Partial<Record<string, number>>> = {
  litfass: { altstadt: 0.25, blockrand: 0.3, kanal: 0.2, neubau: 0.15 },
  briefkasten: { altstadt: 0.2, blockrand: 0.2, villen: 0.15, wohn: 0.2, neubau: 0.15 },
  telefon: { blockrand: 0.18, neubau: 0.2, altstadt: 0.12, kanal: 0.12 },
  karren: {},
};
/** Freiraum ringsum (Radius) */
export const SIZE: Record<Kind, number> = { litfass: 1.6, briefkasten: 0.8, telefon: 1.6, karren: 2.2 };

function shapeMid(s: Shape): [number, number] {
  if (s.type === 'poly') {
    const n = s.points.length;
    return [s.points.reduce((a, p) => a + p[0], 0) / n, s.points.reduce((a, p) => a + p[1], 0) / n];
  }
  return [s.cx, s.cy];
}

export function placeFurniture(map: GameMap, boxes: CityBox[], trees: CityTree[], avoid: [number, number, number, number][] = []): Piece[] {
  const geo = geoOf(map);
  const out: Piece[] = [];
  const inBox = (x: number, y: number, pad: number) =>
    boxes.some((b) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx) > b.w + b.d + pad || Math.abs(dy) > b.w + b.d + pad) return false;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) <= b.w / 2 + pad && Math.abs(-dx * s + dy * c) <= b.d / 2 + pad;
    });
  const curves = [...roadCurves(map).values()].map(({ cv }) => cv);
  const roadPts: { x: number; y: number }[] = [];
  for (const cv of curves) for (let i = 0; i <= 50; i++) roadPts.push(at(cv, i / 50));
  const free = (x: number, y: number, r: number, zonesOk = false) => {
    if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 18)) return false;
    if (geo.inRiver([x, y], 3) || geo.inSea([x, y], 3)) return false;
    if (!zonesOk && geo.zones.some((z) => inShape([x, y], z.shape, -2))) return false;
    if (avoid.some(([x0, y0, x1, y1]) => x >= x0 - r && x <= x1 + r && y >= y0 - r && y <= y1 + r)) return false;
    if (inBox(x, y, r + 0.3)) return false;
    if (trees.some((t) => Math.abs(t.x - x) < r + 3.5 && Math.hypot(t.x - x, t.y - y) < r + 3.5)) return false;
    if (roadPts.some((p) => Math.abs(p.x - x) < 9 && Math.hypot(p.x - x, p.y - y) < 6.75 + r - 0.2)) return false;
    return !out.some((o) => Math.hypot(o.x - x, o.y - y) < r + SIZE[o.kind] + 4);
  };

  curves.forEach((cv, ci) => {
    const pts = Array.from({ length: 41 }, (_, i) => at(cv, i / 40));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const len = cum[cum.length - 1];
    if (len < 50) return;
    const mid = at(cv, 0.5);
    const style = geo.districtAt([mid.x, mid.y]).style;
    const kinds: [Kind, number][] = [
      ['litfass', 24],
      ['telefon', len - 30],
      ['briefkasten', len / 2],
    ];
    kinds.forEach(([kind, s0], ki) => {
      const p = CHANCE[kind][style] ?? 0;
      if (hash(ci, ki, 701) >= p) return;
      // ein paar Versuche entlang der Straße und auf beiden Seiten
      for (let tr = 0; tr < 6; tr++) {
        const s = Math.min(len - 20, Math.max(20, s0 + (tr >> 1) * 7 * (ki === 1 ? -1 : 1)));
        // Laternen stehen bei 34, 106, 178 … (city3d streetLamps)
        const lamp = (((s - 34) % 72) + 72) % 72;
        if (lamp < 4 || lamp > 68) continue;
        let i = 1;
        while (i < cum.length - 1 && cum[i] < s) i++;
        const a = pts[i - 1];
        const b = pts[i];
        const f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l = Math.hypot(dx, dy) || 1;
        const side = (tr + Math.floor(hash(ci, ki, 703) * 2)) % 2 ? 1 : -1;
        const r = SIZE[kind];
        const off = OFFSET + r - 0.8;
        const x = a.x + dx * f + (-dy / l) * off * side;
        const y = a.y + dy * f + (dx / l) * off * side;
        if (!free(x, y, r)) continue;
        // Vorderseite (lokal +z) zur Straße: Richtung zur Straßenmitte
        const nx = (dy / l) * side;
        const ny = (-dx / l) * side;
        out.push({ kind, x, y, rot: Math.atan2(nx, ny) });
        break;
      }
    });
  });

  // Handkarren auf Markt und Fischerhafen (nicht am Containerhafen, die Container stehen nicht in boxes)
  for (const z of geo.zones.filter((zz) => zz.kind === 'markt' || zz.kind === 'fischerhafen')) {
    const [cx, cy] = shapeMid(z.shape);
    let n = 0;
    for (let i = 0; i < 60 && n < 3; i++) {
      const a = hash(i, cx, 711) * Math.PI * 2;
      const d = 14 + hash(i, cy, 713) * 30;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (!inShape([x, y], z.shape, -3)) continue;
      if (!free(x, y, SIZE.karren, true)) continue;
      out.push({ kind: 'karren', x, y, rot: hash(i, 3, 717) * Math.PI * 2 });
      n++;
    }
  }
  return out;
}
