/**
 * Nebelinsel – kleine Insel im Nebelmeer: Fischerhafen in der Bucht, Burgruine auf dem Hügel,
 * Hochmoor im Westen, Leuchtturm am Ostkap. Rund 80 Felder für schnelle Partien.
 * Reine Geografie (läuft auch unter Node für `npm run map`).
 */
import { nearestDistrict } from '../geography.ts';
import type { CityGeo, District, Pt, Zone } from '../geography.ts';

const W = 1200;
const H = 820;
const CX = 600;
const CY = 410;
const RX = 455;
const RY = 300;

/** Küstenform: Faktor auf die Grund-Ellipse je Winkel */
const coastFactor = (a: number) => 1 + 0.1 * Math.sin(3 * a + 0.7) + 0.06 * Math.sin(5 * a + 2.1) + 0.04 * Math.sin(8 * a + 0.3);

/** Hafenbucht im Süden */
export const BAY = { cx: 640, cy: 722, r: 92 };

/** Küstenlinie als Punktliste (für das Stadtbild). */
export function islandCoast(step = 0.02): Pt[] {
  const out: Pt[] = [];
  for (let a = 0; a < Math.PI * 2; a += step) {
    const f = coastFactor(a);
    out.push([CX + RX * f * Math.cos(a), CY + RY * f * Math.sin(a)]);
  }
  return out;
}

function inSea([x, y]: Pt, pad = 0): boolean {
  if (Math.hypot(x - BAY.cx, y - BAY.cy) < BAY.r + pad) return true;
  const nx = (x - CX) / RX;
  const ny = (y - CY) / RY;
  const a = Math.atan2(ny, nx);
  const f = coastFactor(a);
  const coast = Math.hypot(RX * f * Math.cos(a), RY * f * Math.sin(a));
  return Math.hypot(x - CX, y - CY) > coast - pad;
}

const ZONES: Zone[] = [
  {
    id: 'moor',
    at: 'im Hochmoor',
    name: 'Hochmoor',
    kind: 'moor',
    shape: { type: 'poly', points: [[262, 318], [362, 292], [438, 338], [432, 438], [338, 470], [256, 424]] },
  },
  { id: 'ruine', at: 'an der Burgruine', name: 'Burgruine', kind: 'ruine', shape: { type: 'ellipse', cx: 590, cy: 210, rx: 60, ry: 42 } },
  { id: 'leuchtturm', at: 'am Leuchtturm', name: 'Leuchtturm', kind: 'leuchtturm', shape: { type: 'ellipse', cx: 1050, cy: 398, rx: 26, ry: 24 } },
  {
    id: 'fischerhafen',
    at: 'am Fischerhafen',
    name: 'Fischerhafen',
    kind: 'fischerhafen',
    shape: { type: 'poly', points: [[566, 598], [716, 598], [716, 636], [566, 636]] },
  },
  {
    id: 'friedhof',
    at: 'am Inselfriedhof',
    name: 'Inselfriedhof',
    kind: 'friedhof',
    shape: { type: 'poly', points: [[812, 548], [880, 540], [886, 592], [818, 598]] },
  },
  { id: 'muehle', at: 'an der Windmühle', name: 'Windmühle', kind: 'muehle', shape: { type: 'ellipse', cx: 350, cy: 590, rx: 28, ry: 28 } },
  {
    id: 'vogelwiese',
    at: 'auf der Vogelwiese',
    name: 'Vogelwiese',
    kind: 'park',
    shape: { type: 'poly', points: [[835, 255], [905, 240], [930, 285], [880, 318], [828, 300]] },
  },
];

const DISTRICTS: District[] = [
  { name: 'Hafendorf', at: 'im Hafendorf', cx: 640, cy: 540, style: 'altstadt' },
  { name: 'Oberdorf', at: 'im Oberdorf', cx: 610, cy: 360, style: 'wohn' },
  { name: 'Moorrand', at: 'am Moorrand', cx: 330, cy: 530, style: 'villen' },
  { name: 'Westdünen', at: 'in den Westdünen', cx: 190, cy: 380, style: 'villen' },
  { name: 'Nordklippen', at: 'an den Nordklippen', cx: 420, cy: 170, style: 'villen' },
  { name: 'Kirchspiel', at: 'im Kirchspiel', cx: 830, cy: 450, style: 'altstadt' },
  { name: 'Ostkap', at: 'am Ostkap', cx: 990, cy: 330, style: 'villen' },
  { name: 'Südstrand', at: 'am Südstrand', cx: 440, cy: 650, style: 'villen' },
  { name: 'Möwenheide', at: 'in der Möwenheide', cx: 760, cy: 200, style: 'wohn' },
];

export const NEBELINSEL_GEO: CityGeo = {
  id: 'nebelinsel',
  name: 'Nebelinsel',
  width: W,
  height: H,
  inSea,
  inRiver: () => false,
  zones: ZONES,
  districts: DISTRICTS,
  districtAt: (p) => nearestDistrict(DISTRICTS, p),
  railways: [],
  canals: [],
  waterLabels: [
    { text: 'Nebelmeer', x: 120, y: 120, size: 17, rotate: -18 },
    { text: 'Nebelmeer', x: 1090, y: 720, size: 17, rotate: -12 },
    { text: 'Hafenbucht', x: BAY.cx, y: BAY.cy + 34, size: 12 },
  ],
  streetNames: [
    'Dünenweg', 'Krabbenstieg', 'Deichstraße', 'Kapweg', 'Moorpfad', 'Kirchgang', 'Fischerreihe', 'Netzgasse', 'Möwenweg',
    'Ruinenstieg', 'Heideweg', 'Strandweg', 'Leuchtfeuerweg', 'Salzwiese', 'Bootsgasse', 'Mühlenweg', 'Robbenweg',
    'Muschelweg', 'Nordklippe', 'Austernweg',
  ],
  title: { x: 190, y: 772, rotate: 0, size: 22 },
  compass: { x: 1140, y: 70 },
};
