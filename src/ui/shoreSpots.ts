/**
 * Plätze am Ufer (reine Daten, ohne three.js): Badestege und Bootshäuser am Klarsee (Felsenburg),
 * Fischerstege und Bootshäuser an der Küste der Nebelinsel. Die Modellstadt (props3d.ts) stellt dort
 * Modelle auf, der Stadtplan (cityGenerator.ts) zeichnet sie an derselben Stelle.
 */
import { geoOf, inShape, inWaterOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityTree } from './cityGenerator';
import { at, roadCurves } from './transitGeometry';
import { beachOf, ferryRoute, resample } from './waterway';
import { inVineyard } from './vineyards';
import { STREAM, STREAM_HALF, lakeY } from '../game/city/felsenburg';
import { floatingPlaces, landmarkClears } from './landmarkPlaces';
import type { HeightFn } from './terrain3d';

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export interface Spot {
  kind: string;
  x: number;
  y: number;
  /** Drehung um die Hochachse (0 = Vorderseite nach Süden, +Karten-y) */
  rot: number;
  /** Höhe über dem Boden */
  lift?: number;
}

/**
 * Badestege am Nordufer des Klarsees (Felsenburg): vom Sandufer 17 weit senkrecht ins Wasser, in
 * großem Abstand zueinander; nicht an Feldern, Straßen, Häusern, Bäumen, Fährweg, Booten und Strandbad.
 */
export function lakeJetties(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  const placed: number[] = [];
  for (let x = 90; x < geo.width - 90; x += 7) {
    if (placed.some((px) => Math.abs(px - x) < 160) || hash(x, 0, 71) > 0.5) continue;
    // Uferrichtung aus der Steigung der Uferlinie, Normale zeigt ins Wasser (+y)
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    const rx = x + nx * 2;
    const ry = y0 + ny * 2;
    let ok = !boxes.some((b) => Math.hypot(b.cx - rx, b.cy - ry) < Math.max(b.w, b.d) / 2 + 4);
    ok &&= !trees.some((t) => Math.hypot(t.x - rx, t.y - ry) < t.r + 3) && !inVineyard(geo.id, [rx, ry]);
    for (let k = 0; ok && k <= 18; k += 2) {
      const px = rx + nx * k;
      const py = ry + ny * k;
      if (near(nodes, px, py, 16) || near(road, px, py, 10) || near(ferry, px, py, 18) || near(boats, px, py, 12)) ok = false;
      else if (busy.some((z) => inShape([px, py], z.shape, 20))) ok = false;
    }
    if (!ok) continue;
    placed.push(x);
    // Modell: Steg läuft nach −Y (im Spiel +Karten-y); Drehung so, dass er der Normalen folgt.
    // Belag knapp über dem Wasser (Wasserspiegel 0), auch wenn das Ufer höher liegt
    out.push({ kind: 'badesteg', x: rx, y: ry, rot: Math.atan2(nx, ny), lift: Math.max(0, Math.min(hf(rx, ry), 1.2)) - hf(rx, ry) });
  }
  return out;
}

/**
 * Bootshäuser am Klarsee vor der Seepromenade (Felsenburg, Villenviertel am Wasser): auf Pfählen
 * 8 weit übers Wasser, weit auseinander; nicht an Badestegen, Feldern, Straßen, Häusern,
 * Bäumen, Fährweg, Booten, Strandbad und Bach.
 */
export function lakeBoathouses(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[], jetties: Spot[]): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  const placed: number[] = jetties.map((j) => j.x);
  for (let x = 330; x < 830; x += 6) {
    if (placed.some((px) => Math.abs(px - x) < 70) || hash(x, 0, 83) > 0.45) continue;
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    // Das Stadtbild zeichnet den Sand gut 8 über die Uferlinie: Rückwand dort, Haus über dem Wasser
    const rx = x + nx * 9;
    const ry = y0 + ny * 9;
    if (geo.inRiver([rx, ry], 25) || hf(rx - nx * 2, ry - ny * 2) > 1.6) continue;
    let ok = !boxes.some((b) => Math.hypot(b.cx - rx, b.cy - ry) < Math.max(b.w, b.d) / 2 + 6);
    ok &&= !trees.some((t) => Math.hypot(t.x - rx, t.y - ry) < t.r + 4);
    for (let k = -4; ok && k <= 8; k += 2) {
      const px = rx + nx * k;
      const py = ry + ny * k;
      if (near(nodes, px, py, 18) || near(road, px, py, 10) || near(ferry, px, py, 11) || near(boats, px, py, 14)) ok = false;
      else if (busy.some((z) => inShape([px, py], z.shape, 20))) ok = false;
    }
    if (!ok) continue;
    placed.push(x);
    out.push({ kind: 'bootshaus', x: rx, y: ry, rot: Math.atan2(nx, ny), lift: -hf(rx, ry) });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Verwitterte Fischerstege an der Küste der Nebelinsel: am natürlichen Ufer 15 weit senkrecht ins
 * Wasser (Richtung aus dem Mittel der nassen Punkte ringsum), weit auseinander; nicht an Häfen,
 * Strandbad, Leuchtturm, Feldern, Straßen, Häusern, Bäumen, Wahrzeichen, Fährwegen und Booten. An
 * manchen liegt längsseits ein Ruderboot.
 */
export function coastJetties(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'nebelinsel') return [];
  const wet = (x: number, y: number, pad: number) => inWaterOf(geo, [x, y], pad);
  const ferry: [number, number][] = [];
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferry.push([p.x, p.y]);
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const boats: [number, number][] = floatingPlaces(map).map((p) => [p.x, p.y]);
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const marks = landmarkClears(map);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen', 'leuchtturm', 'markt'].includes(z.kind));
  const out: Spot[] = [];
  const placed: [number, number][] = [];
  const STEP = 5;
  // Zweiter Durchgang: Bootshäuser auf Pfählen an Villenküsten (zusätzlich, Abstand zu den Stegen)
  const houses: [number, number][] = [];
  for (const mode of ['steg', 'haus'] as const)
  for (let gx = 30; gx < geo.width - 30; gx += STEP) {
    for (let gy = 30; gy < geo.height - 30; gy += STEP) {
      // Uferpunkt: an Land, höchstens 1,5 vom Wasser
      if (wet(gx, gy, 0) || !wet(gx, gy, 1.5)) continue;
      if (mode === 'steg' && (hash(gx, gy, 131) > 0.6 || near(placed, gx, gy, 130))) continue;
      if (mode === 'haus' && (hash(gx, gy, 138) > 0.5 || near(houses, gx, gy, 90) || near(placed, gx, gy, 45) || geo.districtAt([gx, gy]).style !== 'villen')) continue;
      let sx = 0;
      let sy = 0;
      let cnt = 0;
      for (let a = 0; a < 16; a++) {
        const c = Math.cos((a * Math.PI) / 8);
        const s = Math.sin((a * Math.PI) / 8);
        if (wet(gx + c * 10, gy + s * 10, 0)) {
          sx += c;
          sy += s;
          cnt++;
        }
      }
      // gerades Ufer: etwa die Hälfte ringsum nass (keine Landzungen, keine engen Buchten)
      if (cnt < 6 || cnt > 10) continue;
      const l = Math.hypot(sx, sy) || 1;
      const nx = sx / l;
      const ny = sy / l;
      const tx = -ny;
      const ty = nx;
      // Das Stadtbild zeichnet Sand 8 über die Uferlinie ins Wasser: Steg beginnt 3 vor dessen Kante
      // (auf dem Sand) und reicht 12 ins sichtbare Wasser – dort auch seitlich nass
      const beach = beachOf(map);
      const bx0 = gx + nx * (beach - 3);
      const by0 = gy + ny * (beach - 3);
      let ok = !boxes.some((b) => Math.hypot(b.cx - gx, b.cy - gy) < Math.max(b.w, b.d) / 2 + 5);
      ok &&= !trees.some((t) => Math.abs(t.x - gx) < 12 && Math.abs(t.y - gy) < 12 && Math.hypot(t.x - gx, t.y - gy) < t.r + 3);
      for (let k = 0; ok && k <= 18; k += 2) {
        const px = bx0 + nx * k;
        const py = by0 + ny * k;
        if (k >= 4 && !(wet(px, py, -beach - 1) && wet(px + tx * 3, py + ty * 3, -beach) && wet(px - tx * 3, py - ty * 3, -beach))) ok = false;
        else if (near(nodes, px, py, 16) || near(road, px, py, 10) || near(ferry, px, py, 18) || near(boats, px, py, 14)) ok = false;
        else if (busy.some((z) => inShape([px, py], z.shape, 25))) ok = false;
        else if (marks.some(([x0, y0, x1, y1]) => px > x0 - 10 && px < x1 + 10 && py > y0 - 10 && py < y1 + 10)) ok = false;
      }
      if (!ok) continue;
      if (mode === 'haus') {
        // Rückwand an der Sandkante, Haus über dem Wasser (wie am Klarsee)
        houses.push([gx, gy]);
        const hx = gx + nx * (beach + 1);
        const hy = gy + ny * (beach + 1);
        out.push({ kind: 'bootshaus', x: hx, y: hy, rot: Math.atan2(nx, ny), lift: -hf(hx, hy) });
        continue;
      }
      placed.push([gx, gy]);
      const rot = Math.atan2(nx, ny) + (hash(gx, gy, 132) - 0.5) * 0.12;
      out.push({ kind: 'fischersteg', x: bx0, y: by0, rot, lift: Math.max(0, Math.min(hf(bx0, by0), 1)) - hf(bx0, by0) });
      // Ruderboot längsseits am Stegende (Bug landeinwärts oder hinaus), Seite nach Zufall
      if (hash(gx, gy, 133) < 0.7) {
        const side = hash(gx, gy, 134) < 0.5 ? 1 : -1;
        const bx = bx0 + nx * 11 + tx * side * 2.7;
        const by = by0 + ny * 11 + ty * side * 2.7;
        if ([-3.2, 0, 3.2].every((s) => wet(bx + nx * s, by + ny * s, -beach - 0.9) && wet(bx + nx * s + tx * side * 1.2, by + ny * s + ty * side * 1.2, -beach - 0.5))) {
          const kinds = ['ruderboot_kai_gruen', 'ruderboot_kai_blau', 'ruderboot_kai_rot'];
          out.push({
            kind: kinds[Math.floor(hash(bx, by, 135) * kinds.length)],
            x: bx,
            y: by,
            rot: Math.atan2(-ny, nx) + (hash(bx, by, 136) - 0.5) * 0.1 + (hash(bx, by, 137) < 0.5 ? Math.PI : 0),
            lift: -hf(bx, by),
          });
        }
      }
    }
  }
  return out;
}

/**
 * Holzbrücken für Fußgänger über den Wildbach in der Klamm (Felsenburg): quer zum Bach, weit weg von
 * Straßenbrücken, Feldern, Häusern und Bäumen an den Enden, höchstens zwei, mindestens 120 auseinander.
 * Deck an den Enden auf der höheren Uferhöhe.
 */
export function streamFootbridges(map: GameMap, boxes: CityBox[], hf: HeightFn, trees: CityTree[] = []): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const half = STREAM_HALF + 3;
  const out: Spot[] = [];
  for (let i = 0; i < STREAM.length - 1 && out.length < 2; i++) {
    const [ax, ay] = STREAM[i];
    const [bx, by] = STREAM[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const dx = (bx - ax) / len;
    const dy = (by - ay) / len;
    const cxs = -dy;
    const cys = dx;
    for (let t = 20; t < len - 20 && out.length < 2; t += 6) {
      const x = ax + dx * t;
      const y = ay + dy * t;
      if (y < 280 || y > 720 || hash(x, y, 97) > 0.5) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 120)) continue;
      if (near(road, x, y, 45) || near(nodes, x, y, 30)) continue;
      const ends: [number, number][] = [
        [x + cxs * half, y + cys * half],
        [x - cxs * half, y - cys * half],
      ];
      let ok = true;
      for (const [ex, ey] of ends) {
        if (geo.inRiver([ex, ey], 0) || near(road, ex, ey, 12) || near(nodes, ex, ey, 18)) ok = false;
        if (boxes.some((b) => Math.hypot(b.cx - ex, b.cy - ey) < Math.max(b.w, b.d) / 2 + 4)) ok = false;
      }
      // keine Baumkrone über der Brücke
      for (let k = -half; ok && k <= half; k += 4)
        if (trees.some((tr) => Math.hypot(tr.x - (x + cxs * k), tr.y - (y + cys * k)) < tr.r + 3)) ok = false;
      if (!ok) continue;
      const hb = Math.max(hf(ends[0][0], ends[0][1]), hf(ends[1][0], ends[1][1]));
      out.push({ kind: 'fussbruecke', x, y, rot: Math.atan2(-cys, cxs), lift: hb + 0.15 - hf(x, y) });
    }
  }
  return out;
}

/**
 * Fahrwasser-Tonnen entlang der Fährwege: etwa alle 70 Einheiten links rot, rechts grün
 * (in Fahrtrichtung vom kleineren Feld aus), nur wo rundum genug Wasser ist.
 */
export function buoys(map: GameMap): Spot[] {
  const geo = geoOf(map);
  const out: Spot[] = [];
  // nicht auf oder dicht neben Brücken: Straßen fein abgetastet
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const nearRoad = (x: number, y: number) => road.some(([rx, ry]) => Math.abs(rx - x) < 12 && Math.abs(ry - y) < 12 && Math.hypot(rx - x, ry - y) < 12);
  for (const e of map.edges.filter((x) => x.transport === 'faehre')) {
    const pts = resample(ferryRoute(map, e).water, 5);
    let cum = 0;
    let next = 35;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      cum += Math.hypot(b.x - a.x, b.y - a.y);
      if (cum < next) continue;
      next += 70;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      for (const side of [1, -1]) {
        const x = b.x - (dy / l) * 11 * side;
        const y = b.y + (dx / l) * 11 * side;
        if (!inWaterOf(geo, [x, y], -6) || nearRoad(x, y)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 20)) continue;
        out.push({ kind: side > 0 ? 'boje_rot' : 'boje_gruen', x, y, rot: hash(x, y, 9) * 6.28 });
      }
    }
  }
  return out;
}

/**
 * Uferbänke am Klarsee (Felsenburg): auf dem Sandstreifen, Blick aufs Wasser, in lockerer Reihe
 * (mind. 70 auseinander, nicht vor Weinbergen); nicht an Stegen, Bootshäusern, Feldern, Straßen, Häusern, Bäumen, Bach und
 * belebten Zonen.
 */
export function lakeBenches(map: GameMap, boxes: CityBox[], trees: CityTree[], avoid: Spot[]): Spot[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15) / 3));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const near = (pts: [number, number][], x: number, y: number, r: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
  const nodes: [number, number][] = map.nodes.map((n) => [n.x, n.y]);
  const others: [number, number][] = avoid.map((o) => [o.x, o.y]);
  const busy = geo.zones.filter((z) => ['strandbad', 'fischerhafen', 'hafen'].includes(z.kind));
  const out: Spot[] = [];
  for (let x = 280; x < 1180; x += 5) {
    if (out.some((o) => Math.abs(o.x - x) < 70) || hash(x, 1, 59) > 0.55) continue;
    const y0 = lakeY(x);
    const s = (lakeY(x + 2) - lakeY(x - 2)) / 4;
    const l = Math.hypot(s, 1);
    const nx = -s / l;
    const ny = 1 / l;
    const bx = x + nx;
    const by = y0 + ny;
    if (inVineyard(geo.id, [bx - nx * 8, by - ny * 8]) || inVineyard(geo.id, [bx, by])) continue;
    if (geo.inRiver([bx, by], 20) || near(others, bx, by, 22) || near(nodes, bx, by, 22) || near(road, bx, by, 9)) continue;
    if (busy.some((z) => inShape([bx, by], z.shape, 15))) continue;
    if (boxes.some((b) => Math.hypot(b.cx - bx, b.cy - by) < Math.max(b.w, b.d) / 2 + 3)) continue;
    if (trees.some((t) => Math.hypot(t.x - bx, t.y - by) < t.r + 2)) continue;
    out.push({ kind: 'bank', x: bx, y: by, rot: Math.atan2(nx, ny) });
  }
  return out;
}
