/**
 * Felsenburg – Bergstadt am Klarsee: oben die Burg, ein Wildbach teilt die Stadt, Felswände
 * zwingen zu Umwegen. Statt Metro fährt eine Seilbahn über die Hänge, auf dem See eine Fähre.
 * Reine Geografie (läuft auch unter Node für `npm run map`).
 */
import { distToPolyline, nearestDistrict } from '../geography.ts';
import type { CityGeo, District, Pt, Zone } from '../geography.ts';

const W = 1400;
const H = 1000;

/** Uferlinie des Klarsees (südlich davon Wasser). */
export function lakeY(x: number): number {
  return 905 - 150 * Math.exp(-(((x - 760) / 300) ** 2)) + 12 * Math.sin(x / 80);
}

/** Der Wildbach fließt von der Alm durch die Klamm in den See. */
export const STREAM: Pt[] = [
  [430, -20],
  [468, 110],
  [442, 250],
  [500, 390],
  [562, 520],
  [606, 640],
  [650, 800],
];
export const STREAM_HALF = 13;

/** Gipfel (für Höhenlinien im Stadtbild). */
export const SUMMIT: Pt = [900, 150];

const ZONES: Zone[] = [
  { id: 'burg', at: 'an der Burg', name: 'Burg Felsenstein', kind: 'burg', shape: { type: 'ellipse', cx: 900, cy: 165, rx: 80, ry: 58 } },
  {
    id: 'adlerwand',
    at: 'an der Adlerwand',
    name: 'Adlerwand',
    kind: 'fels',
    shape: { type: 'poly', points: [[640, 322], [770, 292], [778, 318], [648, 350]] },
  },
  {
    id: 'teufelsplatte',
    at: 'an der Teufelsplatte',
    name: 'Teufelsplatte',
    kind: 'fels',
    shape: { type: 'poly', points: [[1040, 438], [1230, 486], [1222, 512], [1032, 466]] },
  },
  {
    id: 'hohewand',
    at: 'an der Hohen Wand',
    name: 'Hohe Wand',
    kind: 'fels',
    shape: { type: 'poly', points: [[140, 478], [296, 438], [304, 464], [148, 506]] },
  },
  {
    id: 'kloster',
    at: 'am Bergkloster',
    name: 'Bergkloster',
    kind: 'kloster',
    shape: { type: 'poly', points: [[180, 170], [282, 170], [282, 238], [180, 238]] },
  },
  {
    id: 'markt',
    at: 'auf dem Marktplatz',
    name: 'Marktplatz',
    kind: 'markt',
    shape: { type: 'poly', points: [[700, 604], [782, 604], [782, 660], [700, 660]] },
  },
  {
    id: 'strandbad',
    at: 'im Strandbad',
    name: 'Strandbad',
    kind: 'strandbad',
    shape: { type: 'poly', points: [[1058, 818], [1180, 812], [1186, 862], [1062, 866]] },
  },
  {
    id: 'friedhof',
    at: 'am Bergfriedhof',
    name: 'Bergfriedhof',
    kind: 'friedhof',
    shape: { type: 'poly', points: [[1190, 232], [1272, 224], [1280, 284], [1196, 292]] },
  },
  {
    id: 'kurpark',
    at: 'im Kurpark',
    name: 'Kurpark',
    kind: 'park',
    shape: { type: 'poly', points: [[300, 640], [418, 628], [432, 716], [312, 728]] },
  },
];

const DISTRICTS: District[] = [
  { name: 'Altstadt', at: 'in der Altstadt', cx: 760, cy: 540, style: 'altstadt' },
  { name: 'Burgberg', at: 'am Burgberg', cx: 880, cy: 320, style: 'villen' },
  { name: 'Klosterdorf', at: 'im Klosterdorf', cx: 250, cy: 320, style: 'wohn' },
  { name: 'Klammviertel', at: 'im Klammviertel', cx: 440, cy: 470, style: 'kanal' },
  { name: 'Seepromenade', at: 'an der Seepromenade', cx: 560, cy: 740, style: 'villen' },
  { name: 'Sonnenhang', at: 'am Sonnenhang', cx: 1150, cy: 370, style: 'villen' },
  { name: 'Unterstadt', at: 'in der Unterstadt', cx: 990, cy: 680, style: 'blockrand' },
  { name: 'Weststadt', at: 'in der Weststadt', cx: 190, cy: 690, style: 'wohn' },
  { name: 'Oberdorf', at: 'im Oberdorf', cx: 640, cy: 140, style: 'villen' },
  { name: 'Ostalm', at: 'auf der Ostalm', cx: 1250, cy: 130, style: 'villen' },
];

export const FELSENBURG_GEO: CityGeo = {
  id: 'felsenburg',
  name: 'Felsenburg',
  width: W,
  height: H,
  inSea: ([x, y], pad = 0) => y > lakeY(x) - pad,
  inRiver: (p, pad = 0) => distToPolyline(p, STREAM) < STREAM_HALF + pad,
  zones: ZONES,
  districts: DISTRICTS,
  districtAt: (p) => nearestDistrict(DISTRICTS, p),
  railways: [],
  canals: [],
  waterLabels: [
    { text: 'Klarsee', x: 760, y: 900, size: 20 },
    { text: 'Wildbach', x: 470, y: 330, size: 11, rotate: 68 },
  ],
  streetNames: [
    'Burgsteige', 'Gamsweg', 'Klammgasse', 'Seestraße', 'Kirchsteig', 'Almweg', 'Felsengasse', 'Mühlbachweg', 'Enzianweg',
    'Edelweißgasse', 'Panoramaweg', 'Kapellenweg', 'Schlossberg', 'Uferpromenade', 'Bergstraße', 'Kaskadenweg',
    'Hirtengasse', 'Lärchenweg', 'Brunnengasse', 'Murmeltierweg', 'Klosterweg', 'Talstraße',
  ],
  title: { x: 1150, y: 958, rotate: 0, size: 24 },
  compass: { x: 80, y: 945 },
};
