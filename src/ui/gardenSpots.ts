/**
 * Gemüsebeete und Gartenmöbel auf Gartenrasen – Lagen ohne three.js, damit Modellstadt (props3d.ts)
 * und Stadtplan (cityGenerator.ts) dieselben Plätze nutzen.
 */
import { geoOf, inWaterOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityLawn } from './cityGenerator';
import { landmarkClears } from './landmarkPlaces';
import { ROAD_HALF, at, roadCurves } from './transitGeometry';
import type { HeightFn } from './terrain3d';

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export interface GardenSpot {
  kind: string;
  x: number;
  y: number;
  /** Drehung um die Hochachse (0 = Vorderseite nach Süden, +Karten-y) */
  rot: number;
  scale?: number;
  /** Höhe über dem Boden */
  lift?: number;
}

type Rect = [number, number, number, number];

/**
 * Gemüsebeete auf Gartenrasen: gehäuft im Klosterdorf (Felsenburg) und von dort über ein, zwei Blöcke
 * auslaufend, sonst vereinzelt in Wohn- und Villengärten (auf dem Land öfter). Längs zum nächsten
 * Haus ausgerichtet, nicht in Häusern, auf Straßen, an Feldern oder im Wasser; am Hang als Hangbeet.
 */
export function vegetableBeds(map: GameMap, lawns: CityLawn[], boxes: CityBox[], hf: HeightFn): { spots: GardenSpot[]; clears: Rect[] } {
  const geo = geoOf(map);
  const spots: GardenSpot[] = [];
  const clears: Rect[] = [];
  const marks = landmarkClears(map);
  const kloster = geo.districts.find((d) => d.name === 'Klosterdorf');
  const road: { x: number; y: number }[] = [];
  for (const { cv } of roadCurves(map).values()) for (let i = 0; i <= 40; i++) road.push(at(cv, i / 40));
  const roadNear = (x: number, y: number, d: number) => road.some((p) => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d);
  const base = geo.id === 'nebelhafen' ? 0.012 : 0.02;
  // Modell 7 × 4,4 auf 0,75 verkleinert (knapp 2 m lang), dazu etwas Rand
  const SCALE = 0.75;
  const W = 3.5 * SCALE + 0.3;
  const D = 2.2 * SCALE + 0.3;
  for (const l of lawns) {
    if (l.style !== 'wohn' && l.style !== 'villen') continue;
    const k = kloster ? Math.hypot(l.x - kloster.cx, l.y - kloster.cy) : Infinity;
    const p = base + 0.5 * (1 - Math.min(1, Math.max(0, (k - 50) / 90)));
    if (hash(l.x, l.y, 301) >= p) continue;
    // längs zum nächsten Haus
    let best: CityBox | null = null;
    let bd = 30;
    for (const b of boxes) {
      const d = Math.hypot(b.cx - l.x, b.cy - l.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    const ang = best ? best.ang : hash(l.x, l.y, 303) * Math.PI;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const corners = [[-W, -D], [W, -D], [W, D], [-W, D], [0, 0]].map(([u, v]) => [l.x + u * c - v * s, l.y + u * s + v * c] as [number, number]);
    const xs = corners.map((q) => q[0]);
    const ys = corners.map((q) => q[1]);
    const rect: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    // genau prüfen: keine Ecke (und nicht die Mitte) im gedrehten Haus samt 0,6 Rand
    const inHouse = (b: CityBox, x: number, y: number) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      const bc = Math.cos(b.ang);
      const bs = Math.sin(b.ang);
      return Math.abs(dx * bc + dy * bs) < b.w / 2 + 0.6 && Math.abs(-dx * bs + dy * bc) < b.d / 2 + 0.6;
    };
    if (boxes.some((b) => Math.abs(b.cx - l.x) < 25 && Math.abs(b.cy - l.y) < 25 && corners.some(([x, y]) => inHouse(b, x, y)))) continue;
    if (corners.some(([x, y]) => roadNear(x, y, ROAD_HALF + 0.5) || inWaterOf(geo, [x, y], 1))) continue;
    if (map.nodes.some((n) => Math.hypot(n.x - l.x, n.y - l.y) < 12)) continue;
    if (marks.some(([x0, y0, x1, y1]) => l.x > x0 - 6 && l.x < x1 + 6 && l.y > y0 - 6 && l.y < y1 + 6)) continue;
    if (spots.some((sp) => Math.hypot(sp.x - l.x, sp.y - l.y) < 10)) continue;
    const hs = corners.map(([x, y]) => hf(x, y));
    if (Math.max(...hs) - Math.min(...hs) > 2.4) continue;
    // Drehung: Modell-x (Beetlänge) entlang der Hausrichtung
    // am Hang knapp unter der oberen Ecke (bergseitig etwas eingegraben, talseitig Stützbretter; Modell reicht 4 × 0,75 = 3 tief)
    spots.push({ kind: 'gemuesebeet', x: l.x, y: l.y, rot: -ang, scale: SCALE, lift: Math.max(...hs) * 0.75 + Math.min(...hs) * 0.25 - hf(l.x, l.y) });
    clears.push(rect);
  }
  return { spots, clears };
}

const GARDEN_SETS = ['gartengarnitur_gruen', 'gartengarnitur_rot', 'liegestuehle_blau', 'liegestuehle_gelb'];

/**
 * Gartenmöbel auf Gartenrasen in Villen- und Wohnvierteln: Holztisch mit Bänken und Sonnenschirm
 * oder zwei Liegen mit Beistelltisch, längs zum nächsten Haus. Villengärten öfter als Wohngärten.
 * Nicht auf Rasenflecken mit Blumenbeet (vegetation3d addGardens) oder Gemüsebeet, nicht in Häusern
 * (samt Schirm), an Straßen, Feldern, Wahrzeichen, im Wasser oder am Hang.
 */
export function gardenFurniture(map: GameMap, lawns: CityLawn[], boxes: CityBox[], hf: HeightFn, taken: GardenSpot[]): { spots: GardenSpot[]; clears: Rect[] } {
  const geo = geoOf(map);
  const spots: GardenSpot[] = [];
  const clears: Rect[] = [];
  const marks = landmarkClears(map);
  const road: { x: number; y: number }[] = [];
  for (const { cv } of roadCurves(map).values()) for (let i = 0; i <= 40; i++) road.push(at(cv, i / 40));
  const roadNear = (x: number, y: number, d: number) => road.some((p) => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d);
  const R = 3.4;
  for (const l of lawns) {
    if (l.style !== 'wohn' && l.style !== 'villen') continue;
    if (hash(l.x, l.y, 331) >= (l.style === 'villen' ? 0.16 : 0.07)) continue;
    // nicht an der Tischkante (Schnittkante des Modells)
    if (l.x < R + 4 || l.y < R + 4 || l.x > geo.width - R - 4 || l.y > geo.height - R - 4) continue;
    // dort wächst schon ein Blumenbeet (gleiche Regel wie addGardens)
    if (hash(l.x, l.y, 91) < 0.22) continue;
    if (taken.some((t) => Math.hypot(t.x - l.x, t.y - l.y) < 9) || spots.some((t) => Math.hypot(t.x - l.x, t.y - l.y) < 14)) continue;
    let best: CityBox | null = null;
    let bd = 30;
    for (const b of boxes) {
      const d = Math.hypot(b.cx - l.x, b.cy - l.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    const ang = best ? best.ang : hash(l.x, l.y, 333) * Math.PI;
    const corners = [[-R, -R], [R, -R], [R, R], [-R, R], [0, -R], [0, R], [-R, 0], [R, 0], [0, 0]].map(([u, v]) => [l.x + u, l.y + v] as [number, number]);
    const inHouse = (b: CityBox, x: number, y: number) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      const bc = Math.cos(b.ang);
      const bs = Math.sin(b.ang);
      return Math.abs(dx * bc + dy * bs) < b.w / 2 + 0.8 && Math.abs(-dx * bs + dy * bc) < b.d / 2 + 0.8;
    };
    if (boxes.some((b) => Math.abs(b.cx - l.x) < 25 && Math.abs(b.cy - l.y) < 25 && corners.some(([x, y]) => inHouse(b, x, y)))) continue;
    if (corners.some(([x, y]) => roadNear(x, y, ROAD_HALF + 1.5) || inWaterOf(geo, [x, y], 1))) continue;
    if (map.nodes.some((n) => Math.hypot(n.x - l.x, n.y - l.y) < 12)) continue;
    if (marks.some(([x0, y0, x1, y1]) => l.x > x0 - 6 && l.x < x1 + 6 && l.y > y0 - 6 && l.y < y1 + 6)) continue;
    const hs = corners.map(([x, y]) => hf(x, y));
    if (Math.max(...hs) - Math.min(...hs) > 1.2) continue;
    const u = hash(l.x, l.y, 335);
    const kind = GARDEN_SETS[Math.min(3, Math.floor(u * 4))];
    spots.push({ kind, x: l.x, y: l.y, rot: -ang + (hash(l.x, l.y, 337) < 0.5 ? 0 : Math.PI), scale: 0.85 });
    clears.push([l.x - R, l.y - R, l.x + R, l.y + R]);
  }
  return { spots, clears };
}
