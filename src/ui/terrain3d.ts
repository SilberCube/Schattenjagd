/**
 * Geländehöhen der Modellstadt (Karteneinheiten über dem Wasserspiegel).
 * Nebelhafen ist flach; die Nebelinsel hat sanfte Hügel mit Burgruine, die Felsenburg einen
 * richtigen Berg (Höhen aus derselben Funktion wie die Höhenlinien im Stadtbild).
 * Wasser liegt immer auf Höhe 0.
 */
import { felsenHeight } from '../game/city/felsenburg';
import { geoOf, shapeBounds } from '../game';
import type { GameMap } from '../game';
import { ROAD_HALF, at, roadCurves } from './transitGeometry';

export type HeightFn = (x: number, y: number) => number;

const flat: HeightFn = () => 0;

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));

/** Höhe des Berges der Felsenburg (Gipfel ≈ 230). */
const FELSEN_SCALE = 230;

/** Nebelinsel: steigt von der Küste an, Kuppe mit der Burgruine, flacher Rücken zum Ostkap. */
function nebelinselHeight(x: number, y: number): number {
  // Abstand zur Küste über die Grund-Ellipse der Insel (0 = Mitte, 1 = Küste)
  const nx = (x - 600) / 455;
  const ny = (y - 410) / 300;
  const a = Math.atan2(ny, nx);
  const f = 1 + 0.1 * Math.sin(3 * a + 0.7) + 0.06 * Math.sin(5 * a + 2.1) + 0.04 * Math.sin(8 * a + 0.3);
  const r = Math.hypot(nx, ny) / f;
  const inland = smooth((1 - r) / 0.22);
  let h = 10 * inland;
  h += 46 * bump(x, y, 590, 215, 150, 110); // Burgruine
  h += 20 * bump(x, y, 330, 380, 160, 120); // Hochmoor
  h += 18 * bump(x, y, 900, 300, 190, 120); // Rücken zum Ostkap
  h += 3 * Math.sin(x / 70 + y / 90);
  return Math.max(0, 1.6 * h * inland);
}

/** Geländehöhe in der Fischerhafen-Zone der Nebelinsel und Breite des Übergangs ringsum */
const HARBOR_LEVEL = 1.2;
const HARBOR_RAMP = 55;

/** Höhenfunktion der Karte; Wasser (Meer, See, Fluss) bleibt auf 0. */
export function heightOf(map: GameMap): HeightFn {
  const geo = geoOf(map);
  if (geo.id === 'nebelinsel') {
    // Der Fischerhafen liegt am Wasser: Gelände dort auf Kaihöhe absenken, nach außen sanft auslaufen
    // (sonst stand das ganze Hafenmodell samt Stegen ~15 über dem Wasser an einer Steilkante)
    const harbor = geo.zones.find((z) => z.kind === 'fischerhafen');
    const hb = harbor ? shapeBounds(harbor.shape) : null;
    return (x, y) => {
      if (geo.inSea([x, y])) return 0;
      const h = nebelinselHeight(x, y);
      if (!hb) return h;
      const d = Math.hypot(Math.max(hb.minX - x, 0, x - hb.maxX), Math.max(hb.minY - y, 0, y - hb.maxY));
      const w = 1 - smooth(d / HARBOR_RAMP);
      return w > 0 ? h + (Math.min(h, HARBOR_LEVEL) - h) * w : h;
    };
  }
  if (geo.id === 'felsenburg') {
    const base = felsenHeight([760, 905]) * FELSEN_SCALE;
    const raw: HeightFn = (x, y) => (geo.inSea([x, y]) ? 0 : Math.max(0, felsenHeight([x, y]) * FELSEN_SCALE - base + 2));
    return withRamps(raw, steepRamps(map, raw));
  }
  return flat;
}

/** Steigung, ab der eine Straße eine Rampe ins Gelände bekommt, und Steigung der Rampe */
const STEEP = 0.75;
const RAMP_GRADE = 0.4;
/** seitlicher Auslauf der Rampe ins Gelände (ab Straßenrand) */
const RAMP_SIDE = 16;

interface Ramp {
  pts: { x: number; y: number; h: number }[];
  minX: number; minY: number; maxX: number; maxY: number;
}

/**
 * Straßen, die eine Geländestufe (Felswand) fast senkrecht queren: Dort läuft die Fahrbahn als
 * gleichmäßige Rampe hinauf, das Gelände daneben wird angeglichen (nur 3D, die Kartenhöhen bleiben).
 */
function steepRamps(map: GameMap, hf: HeightFn): Ramp[] {
  const out: Ramp[] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(8, Math.ceil(Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15));
    const p = Array.from({ length: n + 1 }, (_, i) => at(cv, i / n));
    const h = p.map((q) => hf(q.x, q.y));
    const s = [0];
    for (let i = 1; i <= n; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
    let i = 0;
    while (i < n) {
      if (Math.abs(h[i + 1] - h[i]) / (s[i + 1] - s[i] || 1) < STEEP) { i++; continue; }
      // steiles Stück [a, b], dann nach beiden Seiten verlängern, bis die Rampe flach genug ist
      let a = i;
      let b = i + 1;
      while (b < n && Math.abs(h[b + 1] - h[b]) / (s[b + 1] - s[b] || 1) >= STEEP) b++;
      while ((a > 0 || b < n) && Math.abs(h[b] - h[a]) / (s[b] - s[a]) > RAMP_GRADE) {
        if (a > 0) a--;
        if (b < n) b++;
      }
      const pts = [];
      for (let k = a; k <= b; k++) pts.push({ x: p[k].x, y: p[k].y, h: h[a] + ((h[b] - h[a]) * (s[k] - s[a])) / (s[b] - s[a]) });
      const pad = ROAD_HALF + RAMP_SIDE;
      out.push({
        pts,
        minX: Math.min(...pts.map((q) => q.x)) - pad, maxX: Math.max(...pts.map((q) => q.x)) + pad,
        minY: Math.min(...pts.map((q) => q.y)) - pad, maxY: Math.max(...pts.map((q) => q.y)) + pad,
      });
      i = b;
    }
  }
  return out;
}

/** Gelände an den Rampen angleichen: auf der Fahrbahn ganz, zum Rand hin weich auslaufend */
function withRamps(hf: HeightFn, ramps: Ramp[]): HeightFn {
  if (!ramps.length) return hf;
  return (x, y) => {
    const h = hf(x, y);
    for (const r of ramps) {
      if (x < r.minX || x > r.maxX || y < r.minY || y > r.maxY) continue;
      let best = Infinity;
      let rh = h;
      let endFade = 1;
      for (let k = 0; k < r.pts.length - 1; k++) {
        const a = r.pts[k];
        const b = r.pts[k + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l2));
        const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
        if (d < best) {
          best = d;
          rh = a.h + (b.h - a.h) * t;
          // an den Rampenenden weich ins ursprüngliche Gelände übergehen
          const along = (k + t) / (r.pts.length - 1);
          endFade = smooth(Math.min(along, 1 - along) * (r.pts.length - 1) / 4);
        }
      }
      const w = endFade * (1 - smooth((best - ROAD_HALF - 1) / RAMP_SIDE));
      if (w > 0) return h + (rh - h) * w;
    }
    return h;
  };
}

/** Ist die Karte flach? (Dann sparen wir uns das Unterteilen des Bodens.) */
export function isFlat(h: HeightFn): boolean {
  return h === flat;
}
