/** Lagen für Tiere und Leute Kuhherden auf den Almen, Grüppchen und Tauben auf den Marktplätzen. */
import { geoOf, inShape, inWaterOf, shapeBounds, shapeCenter } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityTree } from './cityGenerator';
import { boxTouches, hash, type Rect } from './propSpots';

import { at, roadCurves } from './transitGeometry';
import { inVineyard } from './vineyards';
import { KLOSTER_LIFT, landmarkClears } from './landmarkPlaces';

/** Almen in Felsenburg: Ostalm, Westhang über dem Kloster, Hang unter dem Gipfel (Mitte, Radius) */
const ALMS: [number, number, number][] = [[1250, 130, 240], [230, 190, 170], [1080, 300, 120]];

/**
 * Kuhherden auf freien Wiesenflecken der Almen: weit genug weg von Bäumen, Häusern, Straßen, Wasser
 * und besonderen Zonen. Nur Felsenburg. Gibt Lage, Drehung und Fellfarbe je Tier zurück.
 */
export function grazing(map: GameMap, trees: CityTree[], boxes: CityBox[]): { x: number; y: number; rot: number; color: string }[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 4));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (x: number, y: number, list: [number, number][], r: number) => list.some(([a, b]) => Math.abs(a - x) < r && Math.abs(b - y) < r && Math.hypot(a - x, b - y) < r);
  // Felsen bleiben tabu; Bäume nur zählen (die Herde bekommt eine Lichtung, siehe grazingClears)
  const rockPts = trees.filter((t) => t.kind === 'rock').map((t) => [t.x, t.y] as [number, number]);
  const treePts = trees.filter((t) => t.kind !== 'rock').map((t) => [t.x, t.y] as [number, number]);
  const dense = (x: number, y: number) => treePts.filter(([a, b]) => Math.abs(a - x) < 22 && Math.abs(b - y) < 22).length;
  const free = (x: number, y: number) =>
    x > 20 && y > 20 && x < map.width - 20 && y < map.height - 20 &&
    !inWaterOf(geo, [x, y], 8) &&
    !geo.zones.some((z) => inShape([x, y], z.shape)) &&
    // keine Kuh zwischen den Rebzeilen (Fläche samt Rand von 10)
    ![[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]].some(([dx, dy]) => inVineyard(geo.id, [x + dx, y + dy])) &&
    !near(x, y, road, 15) &&
    !near(x, y, rockPts, 9.5) &&
    !boxes.some((b) => Math.abs(b.cx - x) < 30 && Math.abs(b.cy - y) < 30 && Math.hypot(b.cx - x, b.cy - y) < Math.max(b.w, b.d) / 2 + 9);
  // Almkühe (Braunvieh): graubraun bis rehbraun, ab und zu eine helle oder dunkle
  const COATS = ['#8b7763', '#9c8468', '#7a6552', '#a88d6c', '#8f7a66', '#c9b79c', '#5f4e42'];
  const out: { x: number; y: number; rot: number; color: string }[] = [];
  const herds: [number, number][] = [];
  for (let i = 0; i < 900 && herds.length < 9; i++) {
    const [ax, ay, ar] = ALMS[i % ALMS.length];
    const a = hash(i, 5, 51) * Math.PI * 2;
    const r = Math.sqrt(hash(i, 7, 53)) * ar;
    const x = ax + Math.cos(a) * r;
    const y = ay + Math.sin(a) * r;
    // Herde nicht mitten im dichten Wald (höchstens ein lichter Waldrand)
    if (herds.some(([hx, hy]) => Math.hypot(hx - x, hy - y) < 70) || !free(x, y) || dense(x, y) > 9) continue;
    herds.push([x, y]);
    const n = 3 + Math.floor(hash(x, y, 55) * 4);
    const mine: [number, number][] = [];
    for (let k = 0; k < n * 4 && mine.length < n; k++) {
      const b = hash(x, y, 57 + k) * Math.PI * 2;
      const d = 3 + hash(x, y, 59 + k) * 13;
      const cx = x + Math.cos(b) * d;
      const cy = y + Math.sin(b) * d;
      if (mine.some(([mx, my]) => Math.hypot(mx - cx, my - cy) < 7) || !free(cx, cy)) continue;
      mine.push([cx, cy]);
      out.push({ x: cx, y: cy, rot: hash(cx, cy, 61) * Math.PI * 2, color: COATS[Math.floor(hash(cx, cy, 63) * COATS.length)] });
    }
  }
  return out;
}

/** Weidelichtung: um jede Kuh entfallen Bäume und Büsche (nur Pflanzen) */
export function grazingClears(cows: { x: number; y: number }[]): [number, number, number, number][] {
  return cows.map((c): [number, number, number, number] => [c.x - 6.5, c.y - 6.5, c.x + 6.5, c.y + 6.5]);
}

/**
 * Leben auf den Marktplätzen: freie Pflasterstellen (nicht in Häusern, Wahrzeichen, Ständen, am
 * Brunnen oder an Feldmarken). Darauf stehen kleine Gruppen, die miteinander reden, und Tauben picken.
 */
export function plazaLife(map: GameMap, boxes: CityBox[], stallRects: Rect[], fountains: { x: number; y: number }[]) {
  const geo = geoOf(map);
  const blocked = [...landmarkClears(map), ...stallRects];
  const people: { x: number; y: number; yaw: number }[] = [];
  // on: Boden eines Wahrzeichen-Modells (Mitte x, y und Höhe des Belags darüber) statt des Geländes
  const birds: { x: number; y: number; yaw: number; ph: number; on?: [number, number, number] }[] = [];
  for (const z of geo.zones.filter((zz) => zz.kind === 'markt')) {
    const b = shapeBounds(z.shape);
    const free = (x: number, y: number, pad: number) =>
      inShape([x, y], z.shape) &&
      !blocked.some(([x0, y0, x1, y1]) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad) &&
      !boxes.some((bx) => Math.abs(bx.cx - x) < 25 && Math.abs(bx.cy - y) < 25 && boxTouches([[x - pad, y - pad, x + pad, y + pad]], bx)) &&
      !fountains.some((f) => Math.hypot(f.x - x, f.y - y) < 7 + pad) &&
      !map.nodes.some((n) => Math.abs(n.x - x) < 9 && Math.abs(n.y - y) < 9 && Math.hypot(n.x - x, n.y - y) < 7 + pad);
    // Gruppen: zwei bis vier Leute im lockeren Kreis, einander zugewandt
    const centers: [number, number][] = [];
    for (let i = 0; i < 60 && centers.length < 4; i++) {
      const cx = b.minX + hash(b.minX, i, 71) * (b.maxX - b.minX);
      const cy = b.minY + hash(b.minY, i, 73) * (b.maxY - b.minY);
      if (!free(cx, cy, 2.5) || centers.some(([x, y]) => Math.hypot(x - cx, y - cy) < 12)) continue;
      centers.push([cx, cy]);
      const n = 2 + Math.floor(hash(cx, cy, 75) * 3);
      const a0 = hash(cx, cy, 77) * Math.PI * 2;
      const r = n === 2 ? 1.4 : 1.7;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + (hash(cx, cy, 79 + k) - 0.5) * 0.5;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        // Blick zur Kreismitte (Figuren schauen in ihre lokale +x-Richtung)
        const look = Math.atan2(cy - y, cx - x);
        people.push({ x, y, yaw: -look + (hash(x, y, 81) - 0.5) * 0.5 });
      }
    }
    // Tauben: Schwärme von 6–12 Vögeln, picken verstreut
    const flocks: [number, number][] = [];
    for (let i = 0; i < 80 && flocks.length < 3; i++) {
      const fx = b.minX + hash(b.maxX, i, 83) * (b.maxX - b.minX);
      const fy = b.minY + hash(b.maxY, i, 85) * (b.maxY - b.minY);
      if (!free(fx, fy, 1.5) || flocks.some(([x, y]) => Math.hypot(x - fx, y - fy) < 14) || centers.some(([x, y]) => Math.hypot(x - fx, y - fy) < 5)) continue;
      flocks.push([fx, fy]);
      const n = 6 + Math.floor(hash(fx, fy, 87) * 7);
      for (let k = 0; k < n * 3 && birds.filter((bd) => Math.hypot(bd.x - fx, bd.y - fy) < 6).length < n; k++) {
        const a = hash(fx, fy, 89 + k) * Math.PI * 2;
        const d = Math.sqrt(hash(fx, fy, 91 + k)) * 4.5;
        const x = fx + Math.cos(a) * d;
        const y = fy + Math.sin(a) * d;
        if (!free(x, y, 0.3) || birds.some((bd) => Math.hypot(bd.x - x, bd.y - y) < 0.7)) continue;
        birds.push({ x, y, yaw: hash(x, y, 93) * Math.PI * 2, ph: hash(x, y, 95) * 100 });
      }
    }
  }
  // Tauben auch auf dem Kiesplatz vor dem Uni-Portikus (zwischen den Fahrradständern) und auf dem
  // Wegkreuz im Klostergarten (Modelle wahrzeichen2.py uni, wahrzeichen3.py kloster; Mitte = Zonenmitte)
  const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const z of geo.zones) {
    if (z.kind !== 'uni' && z.kind !== 'kloster') continue;
    const [cx, cy] = shapeCenter(z.shape);
    const spots: [number, number][] = [];
    for (let k = 0; k < 9; k++) {
      if (z.kind === 'uni') spots.push([cx - 9 + hash(cx, k, 101) * 18, cy - 8.5 + hash(cy, k, 103) * 6.5]);
      else {
        const [ax, ay] = ARMS[k % 4];
        const d = 4 + hash(cx, k, 105) * 9;
        const s = (hash(cy, k, 107) - 0.5) * 1.8;
        spots.push([cx + ax * d + ay * s, cy + ay * d + ax * s]);
      }
    }
    for (const [x, y] of spots) {
      if (birds.some((bd) => Math.hypot(bd.x - x, bd.y - y) < 0.7) || map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 8)) continue;
      birds.push({ x, y, yaw: hash(x, y, 93) * Math.PI * 2, ph: hash(x, y, 95) * 100, on: [cx, cy, z.kind === 'uni' ? 0.18 : KLOSTER_LIFT + 0.12] });
    }
  }
  return { people, birds };
}

/** Wartende an den Tram-Häuschen: ein bis drei Leute auf dem Gehweg davor, meist zum Gleis gewandt (Modellstadt und Stadtplan) */
export function shelterWaiting(shelters: { x: number; y: number; rot: number }[]): { x: number; y: number; yaw: number }[] {
  const people: { x: number; y: number; yaw: number }[] = [];
  for (const sp of shelters) {
    const fx = Math.sin(sp.rot);
    const fy = Math.cos(sp.rot);
    const n = 1 + Math.floor(hash(sp.x, sp.y, 31) * 3);
    for (let k = 0; k < n; k++) {
      const along = (hash(sp.x, sp.y, 33 + k) - 0.5) * 7;
      const out = 3.2 + hash(sp.x, sp.y, 37 + k) * 0.9;
      const x = sp.x + fx * out + fy * along;
      const y = sp.y + fy * out - fx * along;
      if (people.some((p) => Math.hypot(p.x - x, p.y - y) < 1.6)) continue;
      // Blick zum Gleis, etwas gedreht; manche schauen die Straße entlang (kommt die Tram?)
      const look = hash(sp.x, sp.y, 41 + k) < 0.3 ? Math.atan2(fx, fy) + (along > 0 ? 1 : -1) * Math.PI / 2 : Math.atan2(fx, fy);
      const dx = Math.sin(look);
      const dy = Math.cos(look);
      people.push({ x, y, yaw: Math.atan2(-dy, dx) + (hash(sp.x, sp.y, 43 + k) - 0.5) * 0.7 });
    }
  }
  return people;
}
