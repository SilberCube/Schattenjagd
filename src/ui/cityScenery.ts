/**
 * Landschaft der Städte außer Nebelhafen (Wasser, Gelände, Boote) als SVG-Bausteine für das
 * Stadtbild (cityGenerator). Deterministisch über den übergebenen Zufall.
 */
import type { Pt } from '../game';
import { FELSENBURG_GEO, STREAM, STREAM_HALF, SUMMIT, lakeY } from '../game/city/felsenburg';
import { BAY, NEBELINSEL_GEO, islandCoast } from '../game/city/nebelinsel';

const WATER = '#4ea9de';
const WATER_DEEP = '#3a96cf';
const WATER_EDGE = '#2f7fb4';
const RIPPLE = '#86c9ee';
const SHALLOW = '#7cc3e9';
const SAND = '#ead9a5';
const SAND_EDGE = '#d6c088';
const GROUND = '#e9e4d5';

export interface SceneryCtx {
  width: number;
  height: number;
  rng: () => number;
}

export interface Tall {
  y: number;
  svg: string;
}

export interface Scenery {
  /** Ganz unten, direkt auf dem Boden (Meer unter der Insel) */
  terrain(ctx: SceneryCtx): string[];
  /** Über Wiesen und Gärten, unter Flächen und Häusern (Höhenlinien) */
  relief?(ctx: SceneryCtx): string[];
  /** Wasser über Wiesen und Flächen; `tall` wird mit den Häusern nach Tiefe sortiert */
  water(ctx: SceneryCtx): { under: string[]; tall: Tall[] };
  /** Ganz oben: Boote */
  over(ctx: SceneryCtx): string[];
}

const f = (n: number) => n.toFixed(1);
const pathOf = (p: Pt[], close = false) => 'M' + p.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L') + (close ? ' Z' : '');

/** Glatte, geschlossene Linie durch die Punkte (Catmull-Rom → Bézier). */
function smoothClosed(p: Pt[]): string {
  const n = p.length;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n];
    const p1 = p[i];
    const p2 = p[(i + 1) % n];
    const p3 = p[(i + 2) % n];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + ' Z';
}

const ripple = (x: number, y: number) => `<path d="M${f(x)} ${f(y)} q3 -2 6 0 q3 2 6 0" fill="none" stroke="${RIPPLE}" stroke-width="1.1"/>`;

/** Segelboot (wie in Nebelhafen), r = Drehung in Grad. */
export const sailboat = (x: number, y: number, r: number, s = 1, sail = '#e4553f') =>
  `<g transform="translate(${f(x)} ${f(y)}) rotate(${r}) scale(${s})">` +
  `<path d="M-12 1 Q0 8 12 1 L9 -3 L-9 -3 Z" fill="#7a4a2a"/>` +
  `<path d="M0 -3 L0 -20 L10 -6 Z" fill="#fbf8ef" stroke="#9a8a6a" stroke-width="0.8"/>` +
  `<path d="M0 -3 L0 -15 L-7 -5 Z" fill="${sail}"/></g>`;

/** Kleiner Fischkutter mit Netzausleger. */
const cutter = (x: number, y: number, r: number) =>
  `<g transform="translate(${f(x)} ${f(y)}) rotate(${r})">` +
  `<path d="M-13 -4 L9 -4 Q15 0 9 4 L-13 4 Z" fill="#2f5d7c" stroke="#1f3f55" stroke-width="0.7"/>` +
  `<rect x="-9" y="-2.6" width="8" height="5.2" fill="#f2eee2"/><rect x="-8" y="-1.6" width="2" height="1.6" fill="#7fb6d6"/>` +
  `<line x1="2" y1="0" x2="12" y2="-9" stroke="#6b5440" stroke-width="0.9"/>` +
  `<path d="M12 -9 l-3 8" stroke="#6b5440" stroke-width="0.5" stroke-dasharray="1 1"/></g>`;

/** Ausflugsdampfer mit Schaufelrad. */
const steamer = (x: number, y: number) =>
  `<g transform="translate(${f(x)} ${f(y)})">` +
  `<ellipse cx="2" cy="3" rx="26" ry="6" fill="rgba(20,50,80,0.25)"/>` +
  `<path d="M-26 -5 L20 -5 Q30 0 20 5 L-26 5 Z" fill="#f4f1ea" stroke="#7a7466" stroke-width="0.8"/>` +
  `<rect x="-18" y="-3.5" width="26" height="7" fill="#c9433a"/><rect x="-14" y="-2.4" width="18" height="4.8" fill="#f4f1ea"/>` +
  `<circle cx="-4" cy="6.5" r="3.4" fill="#8a5a33"/><rect x="10" y="-2" width="4" height="4" fill="#3c3c3c"/></g>`;

// ---------------------------------------------------------------- Nebelinsel

const COAST = islandCoast(0.025);

export const NEBELINSEL_SCENERY: Scenery = {
  terrain: () => {
    const coast = smoothClosed(COAST);
    return [
      `<defs><clipPath id="insel-land"><path d="${coast}"/></clipPath></defs>`,
      `<rect x="-20" y="-20" width="2000" height="2000" fill="${WATER}"/>`,
      // Flachwasser um die Insel, Strand, dann das Land
      `<path d="${coast}" fill="none" stroke="${SHALLOW}" stroke-width="46" stroke-linejoin="round" opacity="0.55"/>`,
      `<path d="${coast}" fill="none" stroke="${SHALLOW}" stroke-width="26" stroke-linejoin="round"/>`,
      `<path d="${coast}" fill="${GROUND}" stroke="${SAND}" stroke-width="16" stroke-linejoin="round"/>`,
      `<path d="${coast}" fill="none" stroke="${SAND_EDGE}" stroke-width="1.2" opacity="0.6"/>`,
      // Hafenbucht mit Strand innen
      `<circle cx="${BAY.cx}" cy="${BAY.cy}" r="${BAY.r + 8}" fill="none" stroke="${SAND}" stroke-width="16" clip-path="url(#insel-land)"/>`,
      `<circle cx="${BAY.cx}" cy="${BAY.cy}" r="${BAY.r + 2}" fill="${SHALLOW}" clip-path="url(#insel-land)"/>`,
      `<circle cx="${BAY.cx}" cy="${BAY.cy}" r="${BAY.r - 10}" fill="${WATER}" clip-path="url(#insel-land)"/>`,
    ];
  },
  water: ({ width, height, rng }) => {
    const under: string[] = [];
    const tall: Tall[] = [];
    // Wellen auf dem offenen Meer
    for (let i = 0; i < 900 && under.length < 130; i++) {
      const p: Pt = [rng() * width, rng() * height];
      if (NEBELINSEL_GEO.inSea(p, -26) && Math.hypot(p[0] - BAY.cx, p[1] - BAY.cy) > BAY.r + 20) under.push(ripple(p[0], p[1]));
    }
    for (let i = 0; i < 12; i++) under.push(ripple(BAY.cx - 50 + rng() * 100, BAY.cy - 10 + rng() * 60));
    // Klippen und Felsbrocken an der Nordküste
    COAST.forEach(([x, y], i) => {
      if (y > 300 || i % 2) return;
      const s = 3 + rng() * 4;
      tall.push({
        y,
        svg:
          `<ellipse cx="${f(x + 1.5)}" cy="${f(y + 2.5)}" rx="${f(s * 1.3)}" ry="${f(s * 0.8)}" fill="rgba(20,40,60,0.25)"/>` +
          `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * 1.3)}" ry="${f(s * 0.8)}" fill="#a8a294" stroke="#7d786c" stroke-width="0.7"/>` +
          `<ellipse cx="${f(x - s * 0.3)}" cy="${f(y - s * 0.25)}" rx="${f(s * 0.6)}" ry="${f(s * 0.35)}" fill="#c4bfb2"/>`,
      });
    });
    // Brandung an der Westküste (weiße Schaumlinien)
    COAST.forEach(([x, y], i) => {
      if (x > 330 || i % 3) return;
      under.push(`<path d="M${f(x - 18)} ${f(y - 6)} q4 6 0 12" fill="none" stroke="#f4fbff" stroke-width="1.2" opacity="0.8"/>`);
    });
    return { under, tall };
  },
  over: () => [
    cutter(BAY.cx - 34, BAY.cy - 18, 12),
    cutter(BAY.cx + 30, BAY.cy - 8, -20),
    sailboat(BAY.cx + 4, BAY.cy + 30, 5, 0.8, '#2e86c1'),
    sailboat(90, 260, -15),
    sailboat(1120, 200, 10, 0.9),
    cutter(300, 760, -8),
    cutter(1010, 690, 25),
    sailboat(880, 770, -5, 0.85, '#27ae60'),
  ],
};

// ---------------------------------------------------------------- Felsenburg

/** Höhenlinie um einen Gipfel: unregelmäßiger Ring. */
function contour(c: Pt, r: number, k: number, squash: number): Pt[] {
  const out: Pt[] = [];
  for (let a = 0; a < Math.PI * 2; a += 0.12) {
    const rr = r * (1 + 0.13 * Math.sin(3 * a + k * 0.9) + 0.07 * Math.sin(5 * a + k * 1.7) + 0.04 * Math.sin(9 * a + k));
    out.push([c[0] + Math.cos(a) * rr * squash, c[1] + Math.sin(a) * rr]);
  }
  return out;
}

/** Ufer des Wildbachs als geschlossene Fläche. */
function streamPolygon(half: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const pts: Pt[] = [];
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [a, b] = [STREAM[i], STREAM[i + 1]];
    for (let t = 0; t < 1; t += 0.1) pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  pts.push(STREAM[STREAM.length - 1], [STREAM[STREAM.length - 1][0] + 20, STREAM[STREAM.length - 1][1] + 60]);
  pts.forEach((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)];
    const o = pts[Math.max(i - 1, 0)];
    const dx = q[0] - o[0];
    const dy = q[1] - o[1];
    const l = Math.hypot(dx, dy) || 1;
    const w = half * (0.85 + 0.15 * Math.sin(i * 1.3));
    left.push([p[0] - (dy / l) * w, p[1] + (dx / l) * w]);
    right.unshift([p[0] + (dy / l) * w, p[1] - (dx / l) * w]);
  });
  return [...left, ...right];
}

export const FELSENBURG_SCENERY: Scenery = {
  terrain: () => [],
  relief: () => {
    const out: string[] = [];
    // Gelände steigt zum Gipfel: Höhenschichten werden nach oben heller und grüner
    const hills: [Pt, number, number, number][] = [
      [SUMMIT, 11, 78, 1.35],
      [[230, 205], 4, 62, 1.2],
      [[1250, 120], 4, 58, 1.25],
    ];
    for (const [c, rings, step, squash] of hills) {
      for (let k = rings; k >= 1; k--) {
        const ring = contour(c, k * step, k + c[0] / 100, squash);
        const d = smoothClosed(ring);
        out.push(`<path d="${d}" fill="rgba(236,226,190,${(0.07 + (rings - k) * 0.01).toFixed(3)})"/>`);
        out.push(`<path d="${d}" fill="none" stroke="#8f774a" stroke-width="${k % 3 === 0 ? 1.8 : 1.1}" opacity="${k % 3 === 0 ? 0.75 : 0.55}"/>`);
      }
    }
    return out;
  },
  water: ({ width, height, rng }) => {
    const under: string[] = [];
    const tall: Tall[] = [];
    // Wildbach mit Steinufer und Stromschnellen
    const stream = pathOf(streamPolygon(STREAM_HALF), true);
    under.push(`<path d="${stream}" fill="${WATER}" stroke="#9c9684" stroke-width="5" stroke-linejoin="round"/>`);
    under.push(`<path d="${stream}" fill="${WATER}"/>`);
    under.push(`<path d="${pathOf(STREAM)}" fill="none" stroke="${WATER_DEEP}" stroke-width="5" opacity="0.5"/>`);
    for (let i = 0; i < STREAM.length - 1; i++) {
      const [a, b] = [STREAM[i], STREAM[i + 1]];
      for (let t = 0.15; t < 1; t += 0.22) {
        const x = a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * 8;
        const y = a[1] + (b[1] - a[1]) * t;
        under.push(`<path d="M${f(x - 4)} ${f(y)} q2 -2 4 0 q2 2 4 0" fill="none" stroke="#f4fbff" stroke-width="1.1" opacity="0.9"/>`);
      }
    }
    // Klarsee mit Sandufer
    const shore: Pt[] = [];
    for (let x = -20; x <= width + 20; x += 10) shore.push([x, lakeY(x)]);
    const lake = pathOf([...shore, [width + 20, height + 20], [-20, height + 20]], true);
    under.push(`<path d="${lake}" fill="${SHALLOW}" stroke="${SAND}" stroke-width="14" stroke-linejoin="round"/>`);
    const deep = pathOf([...shore.map(([x, y]): Pt => [x, y + 14]), [width + 20, height + 20], [-20, height + 20]], true);
    under.push(`<path d="${deep}" fill="${WATER}"/>`);
    under.push(`<path d="${pathOf(shore.map(([x, y]): Pt => [x, y + 70]))}" fill="none" stroke="${WATER_DEEP}" stroke-width="40" opacity="0.35"/>`);
    for (let i = 0; i < 400 && under.length < 110; i++) {
      const p: Pt = [rng() * width, rng() * height];
      if (FELSENBURG_GEO.inSea(p, -22)) under.push(ripple(p[0], p[1]));
    }
    // Schilf am Ufer
    for (let x = 30; x < width; x += 22 + rng() * 30) {
      const y = lakeY(x) + 4;
      if (rng() < 0.5) continue;
      tall.push({
        y,
        svg: [-3, 0, 3]
          .map((o) => `<line x1="${f(x + o)}" y1="${f(y)}" x2="${f(x + o * 1.6)}" y2="${f(y - 7 - rng() * 3)}" stroke="#5e8f3a" stroke-width="1"/>`)
          .join(''),
      });
    }
    void WATER_EDGE;
    return { under, tall };
  },
  over: () => [steamer(900, 900), sailboat(420, 900, -8), sailboat(1260, 935, 12, 0.85, '#2e86c1'), sailboat(640, 955, 4, 0.75, '#f1c40f')],
};
