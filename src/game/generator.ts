/**
 * Kartengenerator für die Städte (Nebelhafen, Nebelinsel, Felsenburg). Läuft NICHT im Spiel,
 * sondern einmalig per `npm run map` und schreibt das Ergebnis nach <stadt>.data.ts. So bleibt
 * jede Karte stabil (Spielstände, Feldnummern), auch wenn am Generator weitergebaut wird.
 *
 * Ablauf:
 *  1. Felder per Poisson-Disk-Verteilung (Dichte je Viertel), feste „Ankerfelder" an Wahrzeichen
 *  2. Straßennetz = Gabriel-Graph der Felder (wirkt wie gewachsene Stadt, kreuzungsfrei)
 *     ohne Wege durch Wasser/Flächen; nur wenige Brücken über den Fluss
 *  3. Tramlinien fahren auf Straßen; halten nicht überall → Rad ODER Tram wählbar, wo beides geht
 *  4. Metro und Seilbahn verbinden wenige Knotenpunkte, Fähre fährt übers Wasser
 *  5. Startfelder weit verteilt
 */
import { FELSENBURG_GEO } from './city/felsenburg.ts';
import { NEBELINSEL_GEO } from './city/nebelinsel.ts';
import { NEBELHAFEN_GEO, distToPolyline, inShape, riverCenterY, riverHalfWidth } from './geography.ts';
import type { CityGeo, DistrictStyle, Pt } from './geography.ts';
import { createRng } from './rng.ts';
import type { Edge, MapNode, TransitLine, Transport } from './types.ts';

/** Linie über benannte Ankerfelder */
export interface Route {
  name: string;
  via: string[];
}

/** Ablauf-Hilfen für eigene Fährlinien einer Stadt */
export interface FerryContext {
  pts: Pt[];
  n: number;
  idOf: number[];
}

/** Alles, was den Generator für eine Stadt steuert. */
export interface CitySpec {
  geo: CityGeo;
  nodeCount: number;
  /** Dichte-Faktor je Viertel-Stil (kleiner = Felder enger) */
  density: Record<DistrictStyle, number>;
  /** Feste Felder an markanten Orten – Endpunkte und Knoten der Linien */
  anchors: Record<string, Pt>;
  tramRoutes: Route[];
  metroRoutes: Route[];
  seilbahnRoutes?: Route[];
  /** Brücken über den Fluss: höchstens `max`, mit Abstand entlang der Achse des Flusses */
  bridges?: { max: number; spacing: number; axis: 'x' | 'y'; skip?: (mid: Pt) => boolean };
  /** Fährlinien (Feldnummern der Reihe nach) */
  ferries?: (ctx: FerryContext) => { name: string; stops: number[] }[];
  starts: { schatten: number; detectives: number; center: Pt };
  /** Startwert des Zufalls */
  seed: number;
}

// ---------- Nebelhafen ----------

/** Dichte-Faktor je Viertel (kleiner = Felder enger). */
const DENSITY: Record<DistrictStyle, number> = {
  altstadt: 0.84,
  blockrand: 0.95,
  wohn: 1,
  kanal: 0.95,
  neubau: 1.05,
  villen: 1.14,
  industrie: 1.18,
};

/** Feste Felder an markanten Orten – Endpunkte und Knoten der Linien. */
const ANCHORS: Record<string, Pt> = {
  westend: [95, 330],
  burg: [262, 205],
  uni: [425, 292],
  nordstadt: [520, 105],
  markt: [620, 395],
  park: [935, 250],
  bahnhof: [915, 405],
  rennbahn: [1210, 295],
  gartenstadt: [1330, 110],
  ostend: [1300, 420],
  kanal: [150, 680],
  suedstadt: [520, 700],
  friedhof: [520, 860],
  neustadt: [800, 650],
  kirmes: [690, 880],
  werft: [1170, 690],
  stadion: [1215, 900],
  muehle: [175, 930],
  vorstadt: [370, 960],
};

const TRAM_ROUTES: Route[] = [
  { name: 'T1', via: ['westend', 'uni', 'markt', 'bahnhof', 'ostend'] },
  { name: 'T2', via: ['kanal', 'suedstadt', 'neustadt', 'werft', 'stadion'] },
  { name: 'T3', via: ['nordstadt', 'markt', 'suedstadt', 'friedhof'] },
  { name: 'T4', via: ['gartenstadt', 'rennbahn', 'bahnhof', 'neustadt', 'kirmes'] },
  { name: 'T5', via: ['burg', 'nordstadt', 'park', 'rennbahn'] },
  { name: 'T6', via: ['muehle', 'kanal', 'westend'] },
  { name: 'T7', via: ['muehle', 'vorstadt', 'friedhof', 'kirmes', 'stadion'] },
  { name: 'T8', via: ['gartenstadt', 'ostend', 'werft'] },
];

const METRO_ROUTES: Route[] = [
  { name: 'M1', via: ['burg', 'markt', 'bahnhof', 'rennbahn'] },
  { name: 'M2', via: ['nordstadt', 'markt', 'suedstadt', 'kirmes'] },
  { name: 'M3', via: ['kanal', 'suedstadt', 'neustadt', 'werft', 'ostend'] },
];

type RawEdge = { a: number; b: number };

const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
const dist = (a: Pt, b: Pt) => Math.sqrt(d2(a, b));

/** Darf hier ein Feld liegen? */
function validSpot(geo: CityGeo, p: Pt): boolean {
  const [x, y] = p;
  if (x < 42 || y < 42 || y > geo.height - 42 || x > geo.width - 42 || geo.inSea(p, 42)) return false;
  if (geo.inRiver(p, 30)) return false;
  if (geo.zones.some((z) => inShape(p, z.shape, 22))) return false;
  if (geo.railways.some((r) => distToPolyline(p, r) < 22)) return false;
  if (geo.canals.some((c) => distToPolyline(p, c) < 20)) return false;
  return true;
}

/** Nächster gültiger Punkt (Spirale) – für Ankerfelder. */
function nudge(geo: CityGeo, p: Pt): Pt {
  if (validSpot(geo, p)) return p;
  for (let r = 4; r < 200; r += 4) {
    for (let a = 0; a < Math.PI * 2; a += 0.25) {
      const q: Pt = [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
      if (validSpot(geo, q)) return q;
    }
  }
  throw new Error(`Kein Platz für Anker bei ${p}`);
}

const densityOf = (spec: CitySpec) => (p: Pt) => spec.density[spec.geo.districtAt(p).style];

/** Poisson-Disk-Verteilung mit Mindestabstand r·Dichte. */
function poisson(spec: CitySpec, r: number, anchors: Pt[], seed: number): Pt[] {
  const { geo } = spec;
  const density = densityOf(spec);
  const rng = createRng(seed);
  const pts: Pt[] = [...anchors];
  const fs = pts.map(density);
  for (let i = 0; i < 60000; i++) {
    const p: Pt = [rng() * geo.width, rng() * geo.height];
    if (!validSpot(geo, p)) continue;
    const fp = density(p);
    let ok = true;
    for (let j = 0; j < pts.length; j++) {
      const min = (r * (fp + fs[j])) / 2;
      if (d2(p, pts[j]) < min * min) {
        ok = false;
        break;
      }
    }
    if (ok) {
      pts.push(p);
      fs.push(fp);
    }
  }
  return pts;
}

/** Strecke a→b ist als Straße erlaubt (nicht durch Fluss/Meer/Flächen). Brücken separat. */
function segmentClear(geo: CityGeo, a: Pt, b: Pt, allowRiver: boolean): boolean {
  const steps = Math.ceil(dist(a, b) / 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (!allowRiver && geo.inRiver(p, 6)) return false;
    if (geo.inSea(p, 10)) return false;
    if (geo.zones.some((z) => inShape(p, z.shape, 4))) return false;
  }
  return true;
}

function crossesRiver(geo: CityGeo, a: Pt, b: Pt): boolean {
  const steps = Math.ceil(dist(a, b) / 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (geo.inRiver([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 6)) return true;
  }
  return false;
}

/** Gabriel-Graph: a–b verbunden, wenn im Kreis über a–b kein anderer Punkt liegt. */
function gabriel(pts: Pt[], maxLen: number): RawEdge[] {
  const out: RawEdge[] = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const len2 = d2(pts[i], pts[j]);
      if (len2 > maxLen * maxLen) continue;
      const m: Pt = [(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2];
      const rr = len2 / 4;
      let empty = true;
      for (let k = 0; k < pts.length; k++) {
        if (k !== i && k !== j && d2(pts[k], m) < rr) {
          empty = false;
          break;
        }
      }
      if (empty) out.push({ a: i, b: j });
    }
  }
  return out;
}

function components(n: number, edges: RawEdge[]): number[] {
  const comp = new Array(n).fill(-1);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    adj[e.a].push(e.b);
    adj[e.b].push(e.a);
  }
  let c = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] !== -1) continue;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const cur = stack.pop()!;
      for (const nb of adj[cur]) {
        if (comp[nb] === -1) {
          comp[nb] = c;
          stack.push(nb);
        }
      }
    }
    c++;
  }
  return comp;
}

const isConnected = (n: number, edges: RawEdge[]) => components(n, edges).every((c) => c === 0);

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const o = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return o(p1, p2, p3) !== o(p1, p2, p4) && o(p3, p4, p1) !== o(p3, p4, p2);
}

/** Kürzeste Wege (Dijkstra) im Straßennetz. */
function shortestPath(n: number, pts: Pt[], edges: RawEdge[], from: number, to: number, cost: (e: RawEdge) => number): number[] {
  const adj: { to: number; w: number }[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    const w = cost(e);
    adj[e.a].push({ to: e.b, w });
    adj[e.b].push({ to: e.a, w });
  }
  const distTo = new Array(n).fill(Infinity);
  const prev = new Array(n).fill(-1);
  const done = new Array(n).fill(false);
  distTo[from] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u === -1 || distTo[i] < distTo[u])) u = i;
    if (u === -1 || distTo[u] === Infinity) break;
    if (u === to) break;
    done[u] = true;
    for (const { to: v, w } of adj[u]) {
      if (distTo[u] + w < distTo[v]) {
        distTo[v] = distTo[u] + w;
        prev[v] = u;
      }
    }
  }
  if (distTo[to] === Infinity) throw new Error(`Kein Weg ${from}→${to}`);
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  void pts;
  return path;
}

export interface GeneratedMap {
  nodes: MapNode[];
  edges: Edge[];
  lines: TransitLine[];
  anchors: Record<string, number>;
  schattenStarts: number[];
  detectiveStarts: number[];
}

export function generateNebelhafen(seed = 150): GeneratedMap {
  return generateCity({ ...NEBELHAFEN_SPEC, seed });
}

/** Erzeugt die Karte einer Stadt aus ihrer Vorgabe. */
export function generateCity(spec: CitySpec): GeneratedMap {
  const { geo, seed } = spec;
  const NODE_COUNT = spec.nodeCount;
  const density = densityOf(spec);
  const rng = createRng(seed * 7919);
  const anchorNames = Object.keys(spec.anchors);
  const anchorPts = anchorNames.map((k) => nudge(geo, spec.anchors[k]));

  // 1. Felder: Radius so wählen, dass mindestens NODE_COUNT Platz finden, dann ausdünnen.
  let lo = 40;
  let hi = 110;
  let pts: Pt[] = [];
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2;
    const cand = poisson(spec, mid, anchorPts, seed);
    if (cand.length >= NODE_COUNT) {
      lo = mid;
      pts = cand;
    } else hi = mid;
  }
  while (pts.length > NODE_COUNT) {
    // Feld mit dem engsten Nachbarn entfernen (Anker bleiben)
    let worst = -1;
    let worstD = Infinity;
    for (let i = anchorPts.length; i < pts.length; i++) {
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        const dd = d2(pts[i], pts[j]) / density(pts[i]) ** 2;
        if (dd < worstD) {
          worstD = dd;
          worst = i;
        }
      }
    }
    pts.splice(worst, 1);
  }
  const R = lo;
  const n = pts.length;

  // 2. Straßennetz
  const all = gabriel(pts, R * 2.3);
  const bridgesCand = all.filter((e) => crossesRiver(geo, pts[e.a], pts[e.b]) && segmentClear(geo, pts[e.a], pts[e.b], true));
  let edges = all.filter((e) => !crossesRiver(geo, pts[e.a], pts[e.b]) && segmentClear(geo, pts[e.a], pts[e.b], false));

  // Brücken: kurze Querungen, mit Abstand zueinander
  const bridges: RawEdge[] = [];
  const bspec = spec.bridges ?? { max: 0, spacing: 0, axis: 'x' as const };
  const ax = bspec.axis === 'x' ? 0 : 1;
  const mid = (e: RawEdge): Pt => [(pts[e.a][0] + pts[e.b][0]) / 2, (pts[e.a][1] + pts[e.b][1]) / 2];
  for (const e of [...bridgesCand].sort((x, y) => d2(pts[x.a], pts[x.b]) - d2(pts[y.a], pts[y.b]))) {
    if (bridges.length >= bspec.max) break;
    if (bridges.some((b) => Math.abs(mid(b)[ax] - mid(e)[ax]) < bspec.spacing)) continue;
    if (bspec.skip?.(mid(e))) continue;
    bridges.push(e);
  }
  edges.push(...bridges);

  // Spitze Winkel ausdünnen (sieht unnatürlich aus und verwirrt)
  const angleOf = (from: number, to: number) => Math.atan2(pts[to][1] - pts[from][1], pts[to][0] - pts[from][0]);
  const degree = (i: number) => edges.filter((e) => e.a === i || e.b === i).length;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const inc = edges.filter((e) => e.a === i || e.b === i);
      for (let x = 0; x < inc.length; x++) {
        for (let y = x + 1; y < inc.length; y++) {
          const ox = inc[x].a === i ? inc[x].b : inc[x].a;
          const oy = inc[y].a === i ? inc[y].b : inc[y].a;
          let diff = Math.abs(angleOf(i, ox) - angleOf(i, oy));
          if (diff > Math.PI) diff = 2 * Math.PI - diff;
          if (diff > (32 * Math.PI) / 180) continue;
          const longer = d2(pts[i], pts[ox]) > d2(pts[i], pts[oy]) ? inc[x] : inc[y];
          if (bridges.includes(longer)) continue;
          const rest = edges.filter((e) => e !== longer);
          if (degree(longer.a) > 2 && degree(longer.b) > 2 && isConnected(n, rest)) edges = rest;
        }
      }
    }
  }

  // Zu viele sehr lange Straßen entfernen, wo Ersatz existiert
  for (const e of [...edges].sort((x, y) => d2(pts[y.a], pts[y.b]) - d2(pts[x.a], pts[x.b]))) {
    if (dist(pts[e.a], pts[e.b]) < R * 1.9 || bridges.includes(e)) continue;
    const rest = edges.filter((x) => x !== e);
    if (degree(e.a) > 3 && degree(e.b) > 3 && isConnected(n, rest)) edges = rest;
  }

  // Sackgassen anbinden (mind. 2 Straßen je Feld)
  for (let i = 0; i < n; i++) {
    if (degree(i) >= 2) continue;
    const cands = pts
      .map((p, j) => ({ j, d: d2(p, pts[i]) }))
      .filter(({ j }) => j !== i && !edges.some((e) => (e.a === i && e.b === j) || (e.b === i && e.a === j)))
      .sort((a, b) => a.d - b.d);
    for (const { j } of cands) {
      if (!segmentClear(geo, pts[i], pts[j], false) || crossesRiver(geo, pts[i], pts[j])) continue;
      if (edges.some((e) => e.a !== i && e.b !== i && e.a !== j && e.b !== j && segmentsCross(pts[i], pts[j], pts[e.a], pts[e.b]))) continue;
      edges.push({ a: i, b: j });
      break;
    }
  }
  if (!isConnected(n, edges)) throw new Error('Straßennetz zerfällt');

  // Nummerierung: zeilenweise von links oben (wie man liest)
  const band = 64;
  const order = pts
    .map((p, i) => ({ i, p }))
    .sort((a, b) => Math.floor(a.p[1] / band) - Math.floor(b.p[1] / band) || a.p[0] - b.p[0]);
  const idOf = new Array(n);
  order.forEach(({ i }, k) => (idOf[i] = k + 1));

  const nodes: MapNode[] = order.map(({ i, p }) => ({ id: idOf[i], x: Math.round(p[0]), y: Math.round(p[1]) }));
  const anchors: Record<string, number> = {};
  anchorNames.forEach((k, i) => (anchors[k] = idOf[i]));
  const anchorIdx = (k: string) => anchorNames.indexOf(k);

  const out: Edge[] = [];
  const seen = new Set<string>();
  const key = (a: number, b: number, t: Transport) => (a < b ? `${a}-${b}:${t}` : `${b}-${a}:${t}`);
  const add = (a: number, b: number, transport: Transport, via?: number[]) => {
    const k = key(a, b, transport);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(via && via.length ? { a, b, transport, via } : { a, b, transport });
  };
  for (const e of edges) add(idOf[e.a], idOf[e.b], 'rad');

  // 3. Tram auf Straßen
  const usedByTram = new Map<string, number>();
  const ek = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const tramPaths = spec.tramRoutes.map((route) => {
    const path: number[] = [anchorIdx(route.via[0])];
    for (let w = 1; w < route.via.length; w++) {
      const seg = shortestPath(n, pts, edges, path[path.length - 1], anchorIdx(route.via[w]), (e) => {
        const base = dist(pts[e.a], pts[e.b]);
        return base * (usedByTram.has(ek(e.a, e.b)) ? 1.6 : 1) * (path.includes(e.a) || path.includes(e.b) ? 3 : 1);
      });
      path.push(...seg.slice(1));
    }
    for (let i = 0; i < path.length - 1; i++) usedByTram.set(ek(path[i], path[i + 1]), 1);
    return { name: route.name, path, waypoints: new Set(route.via.map(anchorIdx)) };
  });

  // Umsteigepunkte zu Metro und Seilbahn: dort hält jede Tram
  const metroStops = new Set([...spec.metroRoutes, ...(spec.seilbahnRoutes ?? [])].flatMap((r) => r.via.map(anchorIdx)));

  // Haltestellen für alle Linien gemeinsam festlegen: Ein Feld ist entweder für jede Linie ein Halt
  // oder für keine – sonst führe eine Tram an einem Tramhalt vorbei (verwirrend).
  const linesAt = new Map<number, string>();
  for (const t of tramPaths) for (const p of new Set(t.path)) linesAt.set(p, [linesAt.get(p), t.name].filter(Boolean).join(','));
  const stopSet = new Set<number>();
  for (const t of tramPaths) {
    t.path.forEach((p, i) => {
      const prev = t.path[i - 1];
      const next = t.path[i + 1];
      // Endpunkte, Knoten der Linie, Umstieg zur Metro und Stellen, an denen sich Linien treffen oder trennen
      const junction = [prev, next].some((q) => q === undefined || linesAt.get(q) !== linesAt.get(p));
      if (t.waypoints.has(p) || metroStops.has(p) || (junction && linesAt.get(p)!.includes(','))) stopSet.add(p);
      if (i === 0 || i === t.path.length - 1) stopSet.add(p);
    });
  }
  // Dazwischen nur alle 3–4 Felder ein Halt: so fährt die Tram spürbar weiter als das Rad
  for (const t of tramPaths) {
    let since = 0;
    let gap = rng() < 0.6 ? 3 : 4;
    for (let i = 1; i < t.path.length; i++) {
      since++;
      const p = t.path[i];
      const rest = t.path.slice(i + 1).findIndex((q) => stopSet.has(q)) + 1; // Felder bis zum nächsten festen Halt
      if (stopSet.has(p)) {
        since = 0;
        gap = rng() < 0.6 ? 3 : 4;
      } else if (since >= gap && rest >= 2) {
        stopSet.add(p);
        since = 0;
        gap = rng() < 0.6 ? 3 : 4;
      }
    }
  }

  const lines: TransitLine[] = [];
  for (const t of tramPaths) {
    const stops: number[] = [t.path[0]];
    const via: number[][] = [[]];
    for (let i = 1; i < t.path.length; i++) {
      const p = t.path[i];
      if (stopSet.has(p)) {
        stops.push(p);
        via.push([]);
      } else via[via.length - 1].push(p);
    }
    via.pop();
    for (let i = 0; i < stops.length - 1; i++) add(idOf[stops[i]], idOf[stops[i + 1]], 'tram', via[i].map((v) => idOf[v]));
    lines.push({ name: t.name, transport: 'tram', stops: stops.map((s) => idOf[s]) });
  }

  // 4. Metro (direkt, unterirdisch)
  for (const [routes, transport] of [[spec.metroRoutes, 'metro'], [spec.seilbahnRoutes ?? [], 'seilbahn']] as const) {
    for (const m of routes) {
      const stops = m.via.map((k) => idOf[anchorIdx(k)]);
      for (let i = 0; i < stops.length - 1; i++) add(stops[i], stops[i + 1], transport);
      lines.push({ name: m.name, transport, stops });
    }
  }

  // Fähren (nur mit Schattenticket)
  const ferryLines = spec.ferries?.({ pts, n, idOf }) ?? [];
  for (const f of ferryLines) {
    for (let i = 0; i < f.stops.length - 1; i++) add(f.stops[i], f.stops[i + 1], 'faehre');
    lines.push({ name: f.name, transport: 'faehre', stops: f.stops });
  }
  const ferry = ferryLines.flatMap((f) => f.stops);

  // 5. Startfelder: weit verteilt, nicht auf Metro-Knoten, Detektive nicht neben dem Schatten
  const nodeById = new Map(nodes.map((nd) => [nd.id, nd]));
  const radNeighbors = (id: number) => out.filter((e) => e.transport === 'rad' && (e.a === id || e.b === id)).map((e) => (e.a === id ? e.b : e.a));
  const metroIds = new Set([...metroStops].map((i) => idOf[i]));
  const spread = (count: number, pool: number[], start: number) => {
    const chosen = [start];
    while (chosen.length < count) {
      let best = -1;
      let bestD = -1;
      for (const c of pool) {
        if (chosen.includes(c)) continue;
        const p = nodeById.get(c)!;
        const dd = Math.min(...chosen.map((s) => Math.hypot(p.x - nodeById.get(s)!.x, p.y - nodeById.get(s)!.y)));
        if (dd > bestD) {
          bestD = dd;
          best = c;
        }
      }
      chosen.push(best);
    }
    return chosen.sort((a, b) => a - b);
  };
  const [cx, cy] = spec.starts.center;
  const pool = nodes.map((nd) => nd.id).filter((id) => !metroIds.has(id) && !ferry.includes(id));
  const center = [...pool].sort(
    (a, b) =>
      Math.hypot(nodeById.get(a)!.x - cx, nodeById.get(a)!.y - cy) - Math.hypot(nodeById.get(b)!.x - cx, nodeById.get(b)!.y - cy),
  )[0];
  const schattenStarts = spread(spec.starts.schatten, pool, center);
  const blocked = new Set(schattenStarts.flatMap((s) => [s, ...radNeighbors(s)]));
  const detPool = pool.filter((id) => !blocked.has(id));
  const detectiveStarts = spread(spec.starts.detectives, detPool, detPool[0]);

  return { nodes, edges: out, lines, anchors, schattenStarts, detectiveStarts };
}

/** Nebelhafen: Fähre über den Fluss, Uferfelder abwechselnd Nord/Süd, von West nach Ost. */
function nebelhafenFerry({ pts, n, idOf }: FerryContext) {
  const ferry: number[] = [];
  const targets = [110, 330, 540, 760, 900, 1140, 1330];
  targets.forEach((tx, k) => {
    const north = k % 2 === 0;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const bank = riverCenterY(x) + (north ? -1 : 1) * riverHalfWidth(x);
      if ((north && y > riverCenterY(x)) || (!north && y < riverCenterY(x))) continue;
      const toBank = Math.abs(y - bank);
      if (toBank > 62) continue;
      const dd = Math.abs(x - tx) + toBank;
      if (dd < bestD && !ferry.includes(idOf[i])) {
        bestD = dd;
        best = i;
      }
    }
    if (best >= 0) ferry.push(idOf[best]);
  });
  return [{ name: 'F', stops: ferry }];
}

/**
 * Fährlinie über Zielpunkte: an jedem Ziel das nächste freie Feld (höchstens `maxDist` entfernt).
 * Für die Inseln und Seen der anderen Städte.
 */
export function ferryByTargets(name: string, targets: Pt[], maxDist = 90) {
  return ({ pts, n, idOf }: FerryContext) => {
    const stops: number[] = [];
    for (const t of targets) {
      let best = -1;
      let bestD = maxDist;
      for (let i = 0; i < n; i++) {
        const dd = Math.hypot(pts[i][0] - t[0], pts[i][1] - t[1]);
        if (dd < bestD && !stops.includes(idOf[i])) {
          bestD = dd;
          best = i;
        }
      }
      if (best < 0) throw new Error(`${name}: kein Feld nahe ${t}`);
      stops.push(idOf[best]);
    }
    return [{ name, stops }];
  };
}

export const NEBELHAFEN_SPEC: CitySpec = {
  geo: NEBELHAFEN_GEO,
  nodeCount: 150,
  density: DENSITY,
  anchors: ANCHORS,
  tramRoutes: TRAM_ROUTES,
  metroRoutes: METRO_ROUTES,
  // Nicht direkt neben der Bahnbrücke
  bridges: { max: 7, spacing: 165, axis: 'x', skip: ([x]) => Math.abs(x - 1010) < 40 },
  ferries: nebelhafenFerry,
  starts: { schatten: 12, detectives: 15, center: [700, 500] },
  seed: 150,
};

// ---------- Nebelinsel ----------

const DENSITY_FLAT: Record<DistrictStyle, number> = {
  altstadt: 0.86,
  blockrand: 0.95,
  wohn: 1,
  kanal: 0.95,
  neubau: 1,
  villen: 1.12,
  industrie: 1.1,
};

/** Kleine Insel: Inselbahn (Tram), Grubenbahn (Metro) durch den alten Stollen, Küstenfähre. */
export const NEBELINSEL_SPEC: CitySpec = {
  geo: NEBELINSEL_GEO,
  nodeCount: 80,
  density: DENSITY_FLAT,
  anchors: {
    hafen: [640, 560],
    oberdorf: [610, 380],
    ruine: [590, 290],
    leuchtturm: [990, 400],
    ostkap: [950, 290],
    kirche: [830, 480],
    moewenheide: [760, 190],
    nordklippen: [430, 170],
    westduenen: [190, 390],
    moor: [345, 515],
    suedstrand: [450, 640],
  },
  tramRoutes: [
    { name: 'I1', via: ['westduenen', 'oberdorf', 'kirche', 'leuchtturm'] },
    { name: 'I2', via: ['nordklippen', 'ruine', 'oberdorf', 'hafen', 'suedstrand'] },
    { name: 'I3', via: ['suedstrand', 'moor', 'westduenen'] },
    { name: 'I4', via: ['hafen', 'kirche', 'ostkap', 'moewenheide'] },
  ],
  metroRoutes: [
    { name: 'G1', via: ['moor', 'oberdorf', 'ostkap'] },
    { name: 'G2', via: ['nordklippen', 'hafen'] },
  ],
  ferries: ferryByTargets('F', [
    [170, 470],
    [400, 150],
    [800, 150],
    [1040, 300],
    [720, 590],
    [400, 680],
  ], 120),
  starts: { schatten: 8, detectives: 10, center: [600, 420] },
  seed: 11,
};

// ---------- Felsenburg ----------

/** Bergstadt: Wildbach mit wenigen Brücken, Felswände, Seilbahn statt Metro, Fähre über den Klarsee. */
export const FELSENBURG_SPEC: CitySpec = {
  geo: FELSENBURG_GEO,
  nodeCount: 120,
  density: DENSITY,
  anchors: {
    burg: [900, 255],
    kloster: [230, 280],
    oberdorf: [640, 140],
    ostalm: [1250, 130],
    sonnenhang: [1150, 370],
    altstadt: [760, 540],
    talstation: [690, 705],
    klamm: [430, 480],
    weststadt: [190, 690],
    unterstadt: [990, 680],
    strandbad: [1120, 770],
    seepromenade: [520, 760],
  },
  tramRoutes: [
    { name: 'T1', via: ['weststadt', 'klamm', 'altstadt', 'unterstadt', 'strandbad'] },
    { name: 'T2', via: ['kloster', 'oberdorf', 'burg', 'sonnenhang', 'ostalm'] },
    { name: 'T3', via: ['seepromenade', 'talstation', 'altstadt', 'burg'] },
    { name: 'T4', via: ['weststadt', 'seepromenade'] },
    { name: 'T5', via: ['klamm', 'kloster'] },
    { name: 'T6', via: ['sonnenhang', 'unterstadt', 'talstation'] },
  ],
  metroRoutes: [],
  seilbahnRoutes: [
    { name: 'S1', via: ['talstation', 'burg', 'ostalm'] },
    { name: 'S2', via: ['weststadt', 'kloster', 'oberdorf'] },
    { name: 'S3', via: ['unterstadt', 'sonnenhang'] },
  ],
  bridges: { max: 4, spacing: 140, axis: 'y' },
  ferries: ferryByTargets('F', [
    [250, 830],
    [520, 775],
    [760, 690],
    [1000, 770],
    [1250, 840],
  ]),
  starts: { schatten: 10, detectives: 13, center: [700, 450] },
  seed: 12,
};

export const CITY_SPECS = { nebelhafen: NEBELHAFEN_SPEC, nebelinsel: NEBELINSEL_SPEC, felsenburg: FELSENBURG_SPEC };
