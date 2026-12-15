/** Lagen an Straßen und Gleisen Metro-Abgänge, Fahrradständer, Laternen, Straßencafés, Tram-Wartehäuschen, Fahrleitung. */
import { geoOf, inWaterOf, shapeCenter } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityLawn } from './cityGenerator';
import { boxTouches, hash, type Rect, type Spot } from './propSpots';

import { ROAD_HALF, at, curveOf, roadCurves, tramTracks } from './transitGeometry';
import { isFlat } from './terrain3d';
import { landmarkClears } from './landmarkPlaces';
import type { HeightFn } from './terrain3d';

/**
 * Metro-Abgänge: an jeder Metro-Haltestelle ein Treppenschacht in der größten Lücke zwischen den
 * Straßen, die vom Feld abgehen (dort, wo sonst ein Haus an der Ecke stünde), Einstieg zum Feld hin.
 */
export function metroEntrances(map: GameMap): { spots: Spot[]; clears: Rect[] } {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const spots: Spot[] = [];
  const clears: Rect[] = [];
  const stations = new Set(map.edges.filter((e) => e.transport === 'metro').flatMap((e) => [e.a, e.b]));
  for (const id of stations) {
    const n = pos.get(id);
    if (!n) continue;
    // Richtungen, in die Straßen und Gleise das Feld verlassen
    const dirs = map.edges
      .filter((e) => (e.a === id || e.b === id) && (e.transport === 'rad' || e.transport === 'tram'))
      .map((e) => {
        const p = at(curveOf(e, pos, map), e.a === id ? 0.12 : 0.88);
        return Math.atan2(p.y - n.y, p.x - n.x);
      })
      .sort((a, b) => a - b);
    let ang = Math.PI / 4;
    if (dirs.length) {
      let best = -1;
      dirs.forEach((a, i) => {
        const b = i + 1 < dirs.length ? dirs[i + 1] : dirs[0] + 2 * Math.PI;
        if (b - a > best) {
          best = b - a;
          ang = (a + b) / 2;
        }
      });
    }
    const x = n.x + Math.cos(ang) * 14;
    const y = n.y + Math.sin(ang) * 14;
    if (x < 8 || y < 8 || x > map.width - 8 || y > map.height - 8) continue;
    // Einstieg (Vorderseite, lokal +z) zeigt zum Feld
    spots.push({ kind: 'metro_eingang', x, y, rot: Math.atan2(n.x - x, n.y - y) });
    clears.push([x - 8.5, y - 8.5, x + 8.5, y + 8.5]);
  }
  return { spots, clears };
}

/**
 * Fahrradständer neben den Metro-Abgängen: parallel zur Treppe, seitlich versetzt innerhalb der
 * geräumten Fläche, 1,7-fach wie die Passanten, auf der Seite mit mehr Abstand zur Straße; entfällt, wenn beide Seiten zu nah
 * an Straße oder Wasser liegen.
 */
export function bikeRacks(map: GameMap, entrances: Spot[]): Spot[] {
  const geo = geoOf(map);
  const road: number[] = [];
  for (const { cv } of roadCurves(map).values()) {
    const n = Math.max(4, Math.ceil(Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) / 2));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push(p.x, p.y);
    }
  }
  const roadDist = (x: number, y: number) => {
    let d = Infinity;
    for (let k = 0; k < road.length; k += 2) {
      const dx = road[k] - x;
      const dy = road[k + 1] - y;
      if (Math.abs(dx) < d && Math.abs(dy) < d) d = Math.min(d, Math.hypot(dx, dy));
    }
    return d;
  };
  const out: Spot[] = [];
  for (const e of entrances) {
    if (e.kind !== 'metro_eingang') continue;
    const fx = Math.sin(e.rot);
    const fy = Math.cos(e.rot);
    let best: { x: number; y: number; d: number } | null = null;
    for (const side of [1, -1]) {
      const x = e.x + fy * side * 5.4;
      const y = e.y - fx * side * 5.4;
      const pts: [number, number][] = [];
      for (const t of [-3.3, 0, 3.3]) for (const s of [-1.9, 1.9]) pts.push([x + fx * t + fy * s, y + fy * t - fx * s]);
      if (pts.some(([px, py]) => inWaterOf(geo, [px, py], 1))) continue;
      const d = Math.min(...pts.map(([px, py]) => roadDist(px, py)));
      if (d > 7.2 && (!best || d > best.d)) best = { x, y, d };
    }
    if (best) out.push({ kind: 'fahrradstaender', x: best.x, y: best.y, rot: e.rot, scale: 1.7 });
  }
  return out;
}

/**
 * Fahrradständer im Universitätsviertel (Nebelhafen): gleich hinter dem Gehweg, längs zur Straße,
 * die Räder zeigen zur Fahrbahn. Gehäuft um die Viertelmitte und nach außen weich auslaufend;
 * nicht an Feldern, in Häusern, im Wasser, an Wahrzeichen oder an anderem Kleinkram.
 */
export function studentBikeRacks(map: GameMap, boxes: CityBox[], taken: Spot[]): Spot[] {
  const geo = geoOf(map);
  const uni = geo.districts.find((d) => d.name === 'Universitätsviertel');
  if (!uni) return [];
  const marks = landmarkClears(map);
  const out: Spot[] = [];
  const inHouse = (x: number, y: number) =>
    boxes.some((b) => {
      if (Math.abs(b.cx - x) > 25 || Math.abs(b.cy - y) > 25) return false;
      const dx = x - b.cx;
      const dy = y - b.cy;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) < b.w / 2 + 0.8 && Math.abs(-dx * s + dy * c) < b.d / 2 + 0.8;
    });
  const curves = [...roadCurves(map).values()].map(({ cv }) => cv);
  const roadPts: { x: number; y: number }[] = [];
  for (const cv of curves) for (let i = 0; i <= 50; i++) roadPts.push(at(cv, i / 50));
  const tooCloseToRoad = (x: number, y: number) => roadPts.some((p) => Math.abs(p.x - x) < 9 && Math.abs(p.y - y) < 9 && Math.hypot(p.x - x, p.y - y) < ROAD_HALF + 0.4);
  curves.forEach((cv, ci) => {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y);
    const n = Math.max(1, Math.floor(len / 30));
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const p = at(cv, t);
      const q = at(cv, Math.min(1, t + 0.02));
      const tl = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const tx = (q.x - p.x) / tl;
      const ty = (q.y - p.y) / tl;
      const side = hash(ci, k, 401) < 0.5 ? 1 : -1;
      const d = Math.hypot(p.x - uni.cx, p.y - uni.cy);
      const w = 1 - Math.min(1, Math.max(0, (d - 60) / 80));
      if (hash(ci, k, 403) >= 0.75 * w) continue;
      // Mitte des Ständers knapp hinter der Gehwegkante; Räder ragen ~1,8 zur Straße
      const off = ROAD_HALF + 2.6;
      const x = p.x - ty * side * off;
      const y = p.y + tx * side * off;
      const pts: [number, number][] = [];
      for (const u of [-3.4, 0, 3.4]) for (const v of [-1.9, 1.9]) pts.push([x + tx * u - ty * side * v, y + ty * u + tx * side * v]);
      if (pts.some(([px, py]) => inHouse(px, py) || inWaterOf(geo, [px, py], 1))) continue;
      if (tooCloseToRoad(x + ty * side * 1.9, y - tx * side * 1.9)) continue;
      if (map.nodes.some((nd) => Math.hypot(nd.x - x, nd.y - y) < 14)) continue;
      if (marks.some(([x0, y0, x1, y1]) => x > x0 - 4 && x < x1 + 4 && y > y0 - 4 && y < y1 + 4)) continue;
      if ([...taken, ...out].some((sp) => Math.hypot(sp.x - x, sp.y - y) < 9)) continue;
      out.push({ kind: 'fahrradstaender', x, y, rot: Math.atan2(tx, ty), scale: 1.7 });
    }
  });
  return out;
}

/** Grundriss-Lage der Straßenlaternen (alle 72 am Straßenrand, Seite im Wechsel; city3d streetLamps). */
export function streetLampXY(map: GameMap): [number, number][] {
  const geo = geoOf(map);
  const spots: [number, number][] = [];
  let side = 1;
  for (const { cv } of roadCurves(map).values()) {
    let len = 0;
    let prev = at(cv, 0);
    const samples = Array.from({ length: 21 }, (_, i) => at(cv, i / 20));
    const cum = samples.map((p) => {
      len += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
      return len;
    });
    for (let s = 34; s < len - 20; s += 72) {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const a = samples[i - 1];
      const b = samples[i];
      const f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      side = -side;
      const x = a.x + dx * f + (-dy / l) * 8 * side;
      const y = a.y + dy * f + (dx / l) * 8 * side;
      if (geo.inRiver([x, y], 4) || geo.inSea([x, y], 2)) continue;
      spots.push([x, y]);
    }
  }
  return spots;
}

/**
 * Straßencafés im Universitätsviertel (Nebelhafen): drei, vier Bistrotische in einer Reihe auf dem
 * Gehweg vor einer Hausfront (Schirme ragen über den Gehweg, nicht über die Fahrbahn). Höchstens zwei
 * Cafés, nahe der Viertelmitte, nicht an Feldern, in Häusern, im Wasser, an Wahrzeichen oder Kleinkram.
 */
export function studentCafes(map: GameMap, boxes: CityBox[], taken: Spot[], lawns: CityLawn[] = []): Spot[] {
  const geo = geoOf(map);
  const uni = geo.districts.find((d) => d.name === 'Universitätsviertel');
  if (!uni) return [];
  const marks = landmarkClears(map);
  const R = 3.5; // Schirmradius 3,4 + etwas Luft
  const lamps = streetLampXY(map);
  const inHouse = (x: number, y: number, pad: number) =>
    boxes.some((b) => {
      if (Math.abs(b.cx - x) > 25 || Math.abs(b.cy - y) > 25) return false;
      const dx = x - b.cx;
      const dy = y - b.cy;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) < b.w / 2 + pad && Math.abs(-dx * s + dy * c) < b.d / 2 + pad;
    });
  const curves = [...roadCurves(map).values()].map(({ cv }) => cv);
  const roadPts: { x: number; y: number }[] = [];
  for (const cv of curves) for (let i = 0; i <= 60; i++) roadPts.push(at(cv, i / 60));
  const roadDist = (x: number, y: number) => {
    let best = Infinity;
    for (const p of roadPts) if (Math.abs(p.x - x) < 14 && Math.abs(p.y - y) < 14) best = Math.min(best, Math.hypot(p.x - x, p.y - y));
    return best;
  };
  // Kandidaten: Tischmitte so weit hinter der Fahrbahnkante, dass der Schirm gerade am Bordstein endet
  type Cand = { x: number; y: number; ci: number; side: number; t: number; w: number };
  const cand: Cand[] = [];
  curves.forEach((cv, ci) => {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y);
    const n = Math.max(2, Math.floor(len / 4));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const p = at(cv, t);
      const d = Math.hypot(p.x - uni.cx, p.y - uni.cy);
      if (d > 110) continue;
      const q = at(cv, Math.min(1, t + 0.02));
      const tl = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const tx = (q.x - p.x) / tl;
      const ty = (q.y - p.y) / tl;
      for (const side of [1, -1]) {
        const off = ROAD_HALF + R + 0.3;
        const x = p.x - ty * side * off;
        const y = p.y + tx * side * off;
        const ring: [number, number][] = [[x, y]];
        for (let a = 0; a < 8; a++) ring.push([x + Math.cos((a * Math.PI) / 4) * R, y + Math.sin((a * Math.PI) / 4) * R]);
        if (ring.some(([px, py]) => inHouse(px, py, 0.6) || inWaterOf(geo, [px, py], 1))) continue;
        if (roadDist(x, y) < ROAD_HALF + R - 0.2) continue;
        // eine Hausfront dicht dahinter (das Lokal)
        const bx = x - ty * side * (R + 3.5);
        const by = y + tx * side * (R + 3.5);
        if (!inHouse(bx, by, 0.5)) continue;
        if (map.nodes.some((nd) => Math.hypot(nd.x - x, nd.y - y) < 14 + R)) continue;
        if (marks.some(([x0, y0, x1, y1]) => x > x0 - R && x < x1 + R && y > y0 - R && y < y1 + R)) continue;
        if (taken.some((sp) => Math.hypot(sp.x - x, sp.y - y) < 6 + R)) continue;
        if (lamps.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < R + 1)) continue;
        // auf Pflaster, nicht im Vorgarten
        if (lawns.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 1)) continue;
        cand.push({ x, y, ci, side, t, w: d + hash(ci, k * side, 421) * 40 });
      }
    }
  });
  cand.sort((a, b) => a.w - b.w);
  const out: Spot[] = [];
  const cafes: { x: number; y: number }[] = [];
  for (const c of cand) {
    if (cafes.length >= 2) break;
    if (cafes.some((f) => Math.hypot(f.x - c.x, f.y - c.y) < 60)) continue;
    // Reihe entlang derselben Straßenseite, Abstand ≥ 7,5
    const row = [c];
    for (const o of cand) {
      if (row.length >= 4) break;
      if (o.ci !== c.ci || o.side !== c.side) continue;
      if (Math.hypot(o.x - c.x, o.y - c.y) > 26) continue;
      if (row.some((r) => Math.hypot(r.x - o.x, r.y - o.y) < 7.5)) continue;
      row.push(o);
    }
    if (row.length < 3) continue;
    const kind = hash(c.x, c.y, 423) < 0.5 ? 'cafetisch_rot' : 'cafetisch_gruen';
    for (const r of row) out.push({ kind, x: r.x, y: r.y, rot: hash(r.x, r.y, 425) * Math.PI * 2 });
    cafes.push(c);
  }
  return out;
}

/**
 * Fahrradständer im Ehrenhof der Universität: links und rechts der Portikus-Treppe, parallel zum
 * Hauptflügel (Modell wahrzeichen2.py uni: Hauptflügel y −27…−15, Portikus bis −9,5, Hof nach Süden offen).
 * Entfällt ein Platz, weil dort ein Feld liegt, bleibt der andere.
 */
export function uniBikeRacks(map: GameMap): Spot[] {
  const out: Spot[] = [];
  for (const z of geoOf(map).zones) {
    if (z.kind !== 'uni') continue;
    const [cx, cy] = shapeCenter(z.shape);
    for (const side of [1, -1]) {
      const x = cx + side * 16;
      const y = cy - 5;
      if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 12)) continue;
      out.push({ kind: 'fahrradstaender', x, y, rot: Math.PI / 2, scale: 1.7 });
    }
  }
  return out;
}

/**
 * Wartehäuschen an den Tram-Haltestellen: neben dem Gleis kurz hinter dem Kreuzungsplatz, auf der
 * Seite, wo keine andere Straße abgeht; offen zum Gleis. `taken`: schon belegte Plätze (Metro-Abgänge).
 */
export function tramShelters(map: GameMap, taken: Spot[] = [], boxes: CityBox[] = []): { spots: Spot[]; clears: Rect[] } {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const spots: Spot[] = [];
  const clears: Rect[] = [];
  const stops = new Set((map.lines ?? []).filter((l) => l.transport === 'tram').flatMap((l) => l.stops));
  const wrap = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  for (const id of stops) {
    const n = pos.get(id);
    if (!n) continue;
    const leave = (e: GameMap['edges'][number]) => {
      const p = at(curveOf(e, pos, map), e.a === id ? 0.12 : 0.88);
      return Math.atan2(p.y - n.y, p.x - n.x);
    };
    const mine = map.edges.filter((e) => e.a === id || e.b === id);
    const all = mine.filter((e) => e.transport === 'rad' || e.transport === 'tram').map(leave);
    let best: { x: number; y: number; rot: number; score: number } | null = null;
    for (const d of mine.filter((e) => e.transport === 'tram').map(leave)) {
      for (const side of [1, -1]) {
        const nx = -Math.sin(d) * side;
        const ny = Math.cos(d) * side;
        const x = n.x + Math.cos(d) * 15 + nx * 9.5;
        const y = n.y + Math.sin(d) * 15 + ny * 9.5;
        const a = Math.atan2(y - n.y, x - n.x);
        const score = Math.min(...all.map((b) => wrap(a - b)));
        if (score < 0.3 || taken.some((t) => Math.hypot(t.x - x, t.y - y) < 14)) continue;
        // kein Haus abreißen: Plätze, an denen ein Haus steht, entfallen
        const rect: [number, number, number, number] = [x - 4, y - 4, x + 4, y + 4];
        if (boxes.some((b) => Math.hypot(b.cx - x, b.cy - y) < 40 && boxTouches([rect], b))) continue;
        if (!best || score > best.score) best = { x, y, rot: Math.atan2(-nx, -ny), score };
      }
    }
    if (!best) continue;
    spots.push({ kind: 'wartehaeuschen', x: best.x, y: best.y, rot: best.rot });
    clears.push([best.x - 4, best.y - 4, best.x + 4, best.y + 4]);
  }
  return { spots, clears };
}

/** Höhe der Schienenoberkante über dem Boden (wie das Tramband in city3d.transitMeshes) */
export function railHeight(hf: HeightFn): number {
  return 1.1 + (isFlat(hf) ? 0 : 1.2);
}

/**
 * Tram-Fahrleitung: Masten am Gehweg etwa alle 34 Einheiten (nicht auf den Kreuzungsplätzen),
 * Ausleger über die Gleismitte, dazu der Fahrdraht als feine Linie über dem ganzen Gleis.
 */
export function catenary(map: GameMap, hf: HeightFn): { spots: Spot[]; wire: number[] } {
  const spots: Spot[] = [];
  const wire: number[] = [];
  const wireY = railHeight(hf) + 9.4;
  const nodes = map.nodes;
  const nearNode = (x: number, y: number, r: number) => nodes.some((n) => Math.abs(n.x - x) < r && Math.abs(n.y - y) < r && Math.hypot(n.x - x, n.y - y) < r);
  for (const { pts } of tramTracks(map)) {
    if (pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const len = cum[cum.length - 1];
    const sample = (d: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])));
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      return { x: a.x + dx * t, y: a.y + dy * t, tx: dx / l, ty: dy / l };
    };
    // Fahrdraht in kurzen Stücken (folgt Kurven und Gelände)
    const n = Math.max(2, Math.ceil(len / 6));
    for (let i = 0; i < n; i++) {
      const p = sample((i / n) * len);
      const q = sample(((i + 1) / n) * len);
      wire.push(p.x, hf(p.x, p.y) + wireY, p.y, q.x, hf(q.x, q.y) + wireY, q.y);
    }
    // Masten auf einer Seite des Gleises
    for (let d = 17; d < len - 8; d += 34) {
      const p = sample(d);
      const mx = p.x - p.ty * 6.6;
      const my = p.y + p.tx * 6.6;
      if (nearNode(p.x, p.y, 16)) continue;
      // Ausleger (lokal +x) zeigt zur Gleismitte
      spots.push({ kind: 'fahrleitungsmast', x: mx, y: my, rot: Math.atan2(-(p.y - my), p.x - mx) });
    }
  }
  return { spots, wire };
}
