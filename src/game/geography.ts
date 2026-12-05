/**
 * Geografie von Nebelhafen: Fluss, Küste, Kanal, Bahn, Viertel und besondere Flächen.
 * Wird vom Kartengenerator (Lage der Felder/Straßen) und von der Oberfläche (Stadtbild) genutzt.
 * Reine Daten + Geometrie-Helfer, keine Abhängigkeiten.
 */
import type { CityId } from './types.ts';

export type Pt = [number, number];

export const MAP_WIDTH = 1500;
export const MAP_HEIGHT = 1000;

/** Mittellinie des Flusses „Nebel" an Stelle x (mäandert von West nach Ost). */
export function riverCenterY(x: number): number {
  return 540 + Math.sin(x / 190) * 42 + Math.sin(x / 67 + 2) * 8;
}

/** Halbe Flussbreite; zur Mündung im Osten hin breiter. */
export function riverHalfWidth(x: number): number {
  return 23 + Math.sin(x / 110 + 1) * 4 + Math.max(0, x - 1180) * 0.06;
}

/** Küstenlinie im Osten (x in Abhängigkeit von y). */
export function coastX(y: number): number {
  return 1395 + Math.sin(y / 80) * 14 + Math.sin(y / 23) * 4;
}

export function inRiver([x, y]: Pt, pad = 0): boolean {
  return Math.abs(y - riverCenterY(x)) < riverHalfWidth(x) + pad;
}

export function inWater(p: Pt, pad = 0): boolean {
  return inRiver(p, pad) || p[0] > coastX(p[1]) - pad;
}

// ---------- Geometrie ----------

export function distToSegment([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distToPolyline(p: Pt, line: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, distToSegment(p, line[i], line[i + 1]));
  return d;
}

export function pointInPolygon([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------- Besondere Flächen ----------

export type Shape = { type: 'poly'; points: Pt[] } | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number };

export type ZoneKind =
  | 'park'
  | 'friedhof'
  | 'burg'
  | 'rennbahn'
  | 'kirmes'
  | 'hafen'
  | 'bahnhof'
  | 'markt'
  | 'stadion'
  | 'uni'
  | 'muehle'
  // Nebelinsel
  | 'moor'
  | 'ruine'
  | 'leuchtturm'
  | 'fischerhafen'
  // Felsenburg
  | 'fels'
  | 'kloster'
  | 'strandbad';

export interface Zone {
  id: string;
  name: string;
  kind: ZoneKind;
  shape: Shape;
  /** Ortsangabe mit Präposition für Meldungen („am Hauptbahnhof“) */
  at?: string;
}

const rectPoly = (x: number, y: number, w: number, h: number): Shape => ({
  type: 'poly',
  points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
});

/** Flächen, auf denen keine Felder liegen und durch die keine Straße führt. */
export const ZONES: Zone[] = [
  {
    id: 'stadtpark', at: 'im Stadtpark',
    name: 'Stadtpark',
    kind: 'park',
    shape: { type: 'poly', points: [[640, 95], [790, 72], [890, 105], [905, 210], [868, 312], [742, 332], [652, 290], [622, 190]] },
  },
  { id: 'burg', at: 'am Burgberg', name: 'Burgberg', kind: 'burg', shape: { type: 'ellipse', cx: 160, cy: 170, rx: 74, ry: 60 } },
  { id: 'rennbahn', at: 'an der Rennbahn', name: 'Rennbahn', kind: 'rennbahn', shape: { type: 'ellipse', cx: 1205, cy: 195, rx: 86, ry: 48 } },
  {
    id: 'friedhof', at: 'am Alten Friedhof',
    name: 'Alter Friedhof',
    kind: 'friedhof',
    shape: { type: 'poly', points: [[340, 792], [462, 780], [478, 868], [352, 884]] },
  },
  {
    id: 'kirmes', at: 'auf der Festwiese',
    name: 'Festwiese',
    kind: 'kirmes',
    shape: { type: 'poly', points: [[738, 826], [868, 812], [890, 912], [752, 926]] },
  },
  { id: 'hafen', at: 'im Containerhafen', name: 'Containerhafen', kind: 'hafen', shape: rectPoly(1262, 660, 105, 140) },
  { id: 'bahnhof', at: 'am Hauptbahnhof', name: 'Hauptbahnhof', kind: 'bahnhof', shape: rectPoly(958, 372, 118, 58) },
  { id: 'markt', at: 'auf dem Marktplatz', name: 'Marktplatz', kind: 'markt', shape: rectPoly(512, 360, 82, 58) },
  { id: 'stadion', at: 'am Stadion', name: 'Stadion', kind: 'stadion', shape: { type: 'ellipse', cx: 1105, cy: 880, rx: 48, ry: 34 } },
  { id: 'uni', at: 'an der Universität', name: 'Universität', kind: 'uni', shape: rectPoly(378, 190, 92, 62) },
  { id: 'muehle', at: 'an der Windmühle', name: 'Windmühle', kind: 'muehle', shape: { type: 'ellipse', cx: 92, cy: 905, rx: 32, ry: 32 } },
  {
    id: 'suedpark', at: 'im Südpark',
    name: 'Südpark',
    kind: 'park',
    shape: { type: 'poly', points: [[590, 640], [672, 628], [684, 712], [600, 722]] },
  },
];

/** Stellt fest, ob p (mit Abstand pad) in der Fläche liegt. */
export function inShape([x, y]: Pt, s: Shape, pad = 0): boolean {
  if (s.type === 'ellipse') return ((x - s.cx) / (s.rx + pad)) ** 2 + ((y - s.cy) / (s.ry + pad)) ** 2 < 1;
  if (pointInPolygon([x, y], s.points)) return true;
  if (pad <= 0) return false;
  for (let i = 0; i < s.points.length; i++) {
    if (distToSegment([x, y], s.points[i], s.points[(i + 1) % s.points.length]) < pad) return true;
  }
  return false;
}

export function shapeCenter(s: Shape): Pt {
  if (s.type === 'ellipse') return [s.cx, s.cy];
  const n = s.points.length;
  return [s.points.reduce((a, p) => a + p[0], 0) / n, s.points.reduce((a, p) => a + p[1], 0) / n];
}

export function shapeBounds(s: Shape): { minX: number; minY: number; maxX: number; maxY: number } {
  if (s.type === 'ellipse') return { minX: s.cx - s.rx, minY: s.cy - s.ry, maxX: s.cx + s.rx, maxY: s.cy + s.ry };
  const xs = s.points.map((p) => p[0]);
  const ys = s.points.map((p) => p[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** See im Stadtpark. */
export const PARK_LAKE = { cx: 770, cy: 190, rx: 58, ry: 30 };

// ---------- Linien in der Landschaft ----------

/** Bahnstrecken (nicht befahrbar, nur Optik + Freihaltezone). */
export const RAILWAYS: Pt[][] = [
  [[1018, 372], [1026, 300], [1044, 210], [1058, 110], [1066, -10]],
  [[1016, 430], [1014, 520], [1006, 620], [994, 760], [984, 1010]],
];

/** Kanal im Südwesten mit Seitenarm. */
export const CANALS: Pt[][] = [
  [[238, 560], [228, 640], [250, 720], [232, 820], [246, 1010]],
  [[-10, 772], [80, 766], [160, 752], [236, 740]],
];

// ---------- Viertel ----------

export type DistrictStyle = 'altstadt' | 'villen' | 'wohn' | 'blockrand' | 'industrie' | 'kanal' | 'neubau';

export interface District {
  name: string;
  cx: number;
  cy: number;
  /** Nebelhafen: Flussseite – Viertel gelten nur auf ihrer Seite */
  side?: 'N' | 'S';
  style: DistrictStyle;
  /** Ortsangabe mit Präposition („in der Altstadt“) */
  at?: string;
}

export const DISTRICTS: District[] = [
  { name: 'Westend', at: 'im Westend', cx: 120, cy: 360, side: 'N', style: 'villen' },
  { name: 'Burgviertel', at: 'im Burgviertel', cx: 300, cy: 120, side: 'N', style: 'altstadt' },
  { name: 'Universitätsviertel', at: 'im Universitätsviertel', cx: 400, cy: 330, side: 'N', style: 'wohn' },
  { name: 'Altstadt', at: 'in der Altstadt', cx: 600, cy: 420, side: 'N', style: 'altstadt' },
  { name: 'Nordstadt', at: 'in der Nordstadt', cx: 520, cy: 90, side: 'N', style: 'blockrand' },
  { name: 'Parkviertel', at: 'im Parkviertel', cx: 800, cy: 400, side: 'N', style: 'blockrand' },
  { name: 'Bahnhofsviertel', at: 'im Bahnhofsviertel', cx: 1000, cy: 260, side: 'N', style: 'blockrand' },
  { name: 'Gartenstadt', at: 'in der Gartenstadt', cx: 1300, cy: 90, side: 'N', style: 'villen' },
  { name: 'Ostend', at: 'im Ostend', cx: 1260, cy: 380, side: 'N', style: 'wohn' },
  { name: 'Kanalviertel', at: 'im Kanalviertel', cx: 140, cy: 700, side: 'S', style: 'kanal' },
  { name: 'Südstadt', at: 'in der Südstadt', cx: 480, cy: 690, side: 'S', style: 'blockrand' },
  { name: 'Neustadt', at: 'in der Neustadt', cx: 820, cy: 700, side: 'S', style: 'neubau' },
  { name: 'Werft', at: 'an der Werft', cx: 1220, cy: 740, side: 'S', style: 'industrie' },
  { name: 'Vorstadt', at: 'in der Vorstadt', cx: 300, cy: 920, side: 'S', style: 'villen' },
  { name: 'Hafenviertel', at: 'im Hafenviertel', cx: 1060, cy: 650, side: 'S', style: 'kanal' },
];

export function districtAt([x, y]: Pt): District {
  const side = y < riverCenterY(x) ? 'N' : 'S';
  let best = DISTRICTS[0];
  let bestD = Infinity;
  for (const d of DISTRICTS) {
    if (d.side && d.side !== side) continue;
    const dist = Math.hypot(x - d.cx, y - d.cy);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

// ---------- Stadtbeschreibung ----------

/** Beschriftung im Wasser (Fluss, Bucht, See). */
export interface WaterLabel {
  text: string;
  x: number;
  y: number;
  size: number;
  rotate?: number;
}

/**
 * Alles, was eine Stadt geografisch ausmacht – für den Kartengenerator (wo Felder und Straßen
 * liegen dürfen), das Stadtbild und die Ortsangaben in Meldungen.
 */
export interface CityGeo {
  id: CityId;
  name: string;
  width: number;
  height: number;
  /** Meer oder See: dort liegen keine Felder und keine Straßen */
  inSea(p: Pt, pad?: number): boolean;
  /** Fluss oder Bach: nur über Brücken zu queren (false, wenn es keinen gibt) */
  inRiver(p: Pt, pad?: number): boolean;
  zones: Zone[];
  districts: District[];
  districtAt(p: Pt): District;
  railways: Pt[][];
  canals: Pt[][];
  waterLabels: WaterLabel[];
  streetNames: string[];
  /** Stadtname groß auf der Karte */
  title: { x: number; y: number; rotate: number; size: number };
  compass: { x: number; y: number };
  /** Geländehöhe 0 (Ufer) bis 1 (Gipfel) – nur Bergstädte, nur fürs Stadtbild */
  elevation?(p: Pt): number;
}

export function inWaterOf(geo: CityGeo, p: Pt, pad = 0): boolean {
  return geo.inSea(p, pad) || geo.inRiver(p, pad);
}

/** Nächstgelegenes Viertel (ohne Flussseiten). */
export function nearestDistrict(districts: District[], [x, y]: Pt): District {
  let best = districts[0];
  let bestD = Infinity;
  for (const d of districts) {
    const dist = Math.hypot(x - d.cx, y - d.cy);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

const riverAngle = (x: number) => (Math.atan((riverCenterY(x + 5) - riverCenterY(x - 5)) / 10) * 180) / Math.PI;
const NEBELHAFEN_SEA_X = coastX(120) + (MAP_WIDTH - coastX(120)) / 2;

export const NEBELHAFEN_GEO: CityGeo = {
  id: 'nebelhafen',
  name: 'Nebelhafen',
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  inSea: ([x, y], pad = 0) => x > coastX(y) - pad,
  inRiver: (p, pad = 0) => inRiver(p, pad),
  zones: ZONES,
  districts: DISTRICTS,
  districtAt,
  railways: RAILWAYS,
  canals: CANALS,
  waterLabels: [
    ...[260, 720, 1180].map((x) => ({ text: 'Nebel', x, y: riverCenterY(x) + 1, size: 15, rotate: riverAngle(x) })),
    { text: 'Nebelbucht', x: coastX(330) + 55, y: 330, size: 15, rotate: 90 },
  ],
  streetNames: [
    'Lindenallee', 'Rosenweg', 'Schmiedgasse', 'Am Deich', 'Kanalstraße', 'Brückenstraße', 'Werftstraße', 'Hafenstraße',
    'Mühlenweg', 'Südring', 'Nordring', 'Gartenweg', 'Parkallee', 'Burgstraße', 'Domgasse', 'Fischmarkt', 'Uferweg',
    'Kastanienallee', 'Glockengasse', 'Laternenweg', 'Schifferstraße', 'Ankerplatz', 'Turmstraße', 'Bahnhofstraße',
    'Rennbahnweg', 'Seilergasse', 'Nebelweg', 'Leuchtturmweg', 'Weberstraße', 'Hopfengasse', 'Ulmenweg', 'Salzstraße',
    'Kirschweg', 'Hafentor', 'Krähenweg', 'Möwenstraße', 'Brunnenstraße', 'Ostwall', 'Westwall', 'Unigasse',
  ],
  title: { x: NEBELHAFEN_SEA_X + 6, y: MAP_HEIGHT - 230, rotate: -90, size: 24 },
  compass: { x: NEBELHAFEN_SEA_X, y: 120 },
};
