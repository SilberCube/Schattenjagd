/**
 * Bäume, Büsche und Felsen der Modellstadt aus Blender (tools/blender/vegetation.py →
 * public/models/vegetation.glb). Die Plätze kommen weiter aus dem Stadtgenerator; hier wird nur
 * entschieden, welche Art dort steht, und das Modell gesetzt. Reine Kulisse.
 *
 * Jede Art gibt es fein (nahe der Kamera) und grob (weiter weg). Alle paar hundert Millisekunden
 * wird neu verteilt – je Art und Fassung ein Zeichenaufruf. Lädt die Datei nicht, bleibt es bei
 * den einfachen Formen aus city3d.ts.
 */
import * as THREE from 'three';
import { PARK_LAKE, geoOf, inShape, inWaterOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityLawn, CityTree } from './cityGenerator';
import { loadShapes } from './glbShapes';
import { moorWalk } from './propSpots';
import { PARK_JETTY, landmarkClears } from './landmarks3d';
import { CARD_KINDS, cardMaterials, cardTrees } from './treeCards';
import type { HeightFn } from './terrain3d';
import { at, roadCurves, tangentAt } from './transitGeometry';
import { ferryRoute, resample } from './waterway';

/** Bis zu dieser Entfernung von der Kamera zeigen Bäume ihre feine Fassung */
const NEAR = 210;
/** Nahbereich je Grafikstufe (0 = nur grobe Fassungen) */
const NEAR_BY_QUALITY = [0, 140, NEAR];
/** Neu verteilen, wenn die Kamera sich so weit bewegt hat */
const MOVE = 18;

type Pool = [string, number][];

/** Welche Arten wo wachsen (Gewichte). */
function pools(map: GameMap): { leafy: Pool; conifer: Pool; rock: Pool } {
  const id = geoOf(map).id;
  const rock: Pool = [['fels_a', 1], ['fels_b', 1], ['fels_c', 1]];
  if (id === 'nebelinsel') {
    return {
      leafy: [['eiche', 3], ['linde', 2], ['ahorn', 1], ['birke', 2], ['obstbaum', 1], ['windkiefer', 2]],
      conifer: [['kiefer', 2], ['windkiefer', 2], ['fichte', 1]],
      rock,
    };
  }
  if (id === 'felsenburg') {
    return {
      leafy: [['eiche', 2], ['linde', 2], ['ahorn', 3], ['birke', 2], ['obstbaum', 1]],
      conifer: [['fichte', 5], ['tanne', 4], ['kiefer', 2]],
      rock,
    };
  }
  return {
    leafy: [['eiche', 3], ['linde', 3], ['ahorn', 2], ['birke', 1], ['obstbaum', 1]],
    conifer: [['fichte', 3], ['tanne', 2], ['kiefer', 1]],
    rock,
  };
}

/** Normalen über gleiche Eckpunkte mitteln (die Farben je Fläche bleiben). */
function smoothNormals(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = sum.get(key(i))!.clone().normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Fester Zufall je Ort (gleiche Stadt bei jedem Laden) */
function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function pick(pool: Pool, u: number): string {
  const total = pool.reduce((a, [, w]) => a + w, 0);
  let t = u * total;
  for (const [name, w] of pool) {
    if ((t -= w) < 0) return name;
  }
  return pool[pool.length - 1][0];
}

type AddPlant = (x: number, y: number, kind: string, scale: number, k: number, rot?: number) => void;

/** Heckenstück: Modell 2,2 lang und 0,9 hoch, so skaliert etwa mannshoch */
const HEDGE_SCALE = 3.4;

/**
 * Hecken rund um die Friedhöfe, etwas nach innen gerückt; an der Mitte der ersten Seite bleibt
 * ein Durchgang frei. Die Stücke überlappen leicht, damit keine Lücken entstehen.
 */
function addHedges(map: GameMap, add: AddPlant) {
  const geo = geoOf(map);
  for (const z of geo.zones) {
    if (z.kind !== 'friedhof' || z.shape.type !== 'poly') continue;
    const pts = z.shape.points;
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    // Ecken etwas zur Mitte ziehen
    const inset = pts.map(([x, y]) => {
      const d = Math.hypot(cx - x, cy - y);
      return [x + ((cx - x) / d) * 3, y + ((cy - y) / d) * 3] as const;
    });
    const step = 2.2 * HEDGE_SCALE * 0.85;
    inset.forEach((a, i) => {
      const b = inset[(i + 1) % inset.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const n = Math.max(1, Math.ceil(len / step));
      const rot = Math.atan2(-dy, dx);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        // Durchgang (Friedhofstor) in der Mitte der ersten Seite
        if (i === 0 && Math.abs(t - 0.5) < 0.6 / n + 0.02) continue;
        add(a[0] + dx * t, a[1] + dy * t, 'hecke', HEDGE_SCALE * (0.97 + hash(a[0] + k, a[1], 61) * 0.06), 13, rot);
      }
    });
  }
}

/** Höhe eines Getreidebüschels in Karteneinheiten (Modell ≈ 0,75 hoch) */
const WHEAT_SCALE = 2.6;

/**
 * Getreidefelder rund um die Windmühlen: Reihen quer wie die Streifen im Stadtplan. Um die Mühle
 * und auf einem Feldweg durch die Mitte bleibt es frei; jedes zweite Feld ist ein Stück gemäht
 * (niedriger), damit die Fläche nicht wie ein Teppich wirkt.
 */
function addFields(map: GameMap, roads: PointGrid, add: AddPlant) {
  const geo = geoOf(map);
  for (const z of geo.zones) {
    if (z.kind !== 'muehle' || z.shape.type !== 'ellipse') continue;
    const { cx, cy, rx, ry } = z.shape;
    const ROW = 1.6;
    const STEP = 1.35;
    for (let y = cy - ry; y <= cy + ry; y += ROW) {
      // Feldweg quer durch die Mitte
      if (Math.abs(y - cy - 6) < 2.6) continue;
      const strip = Math.floor((y - cy + ry) / 9);
      const low = strip % 2 === 1;
      for (let x = cx - rx; x <= cx + rx; x += STEP) {
        const px = x + (hash(x, y, 111) - 0.5) * 0.8;
        const py = y + (hash(x, y, 112) - 0.5) * 0.5;
        if (!inShape([px, py], z.shape, -3)) continue;
        if (Math.hypot(px - cx, py - cy) < 15 || inWaterOf(geo, [px, py], 2) || roads.near(px, py, ROAD_CLEAR - 2)) continue;
        add(px, py, 'korn', WHEAT_SCALE * (low ? 0.6 : 1) * (0.9 + hash(x, y, 113) * 0.2), 114);
      }
    }
  }
}

/** Höhe eines Schilfbüschels in Karteneinheiten (Modell ≈ 1,2 hoch) */
const REED_SCALE = 4;

/**
 * Schilf: in Mooren in losen Gruppen, am Parksee als lückiger Gürtel am Ufer.
 * Rein aus den Zonen der Karte abgeleitet – Felder und Straßen liegen dort ohnehin nicht.
 */
function addReeds(map: GameMap, add: AddPlant) {
  const geo = geoOf(map);
  for (const z of geo.zones) {
    if (z.kind === 'moor') {
      // auf dem Bohlensteg wächst kein Schilf
      const walk = moorWalk(z, 1.5);
      const pts = z.shape.type === 'poly' ? z.shape.points : [[z.shape.cx - z.shape.rx, z.shape.cy - z.shape.ry], [z.shape.cx + z.shape.rx, z.shape.cy + z.shape.ry]];
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const STEP = 3.5;
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += STEP) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += STEP) {
          // Gruppen: grobes Raster entscheidet, ob hier Schilf wächst, feines, wie dicht
          const group = hash(Math.floor(x / 26), Math.floor(y / 26), 41);
          if (group < 0.5 || hash(x, y, 42) > group * 0.9 - 0.1) continue;
          const px = x + (hash(x, y, 43) - 0.5) * STEP;
          const py = y + (hash(x, y, 44) - 0.5) * STEP;
          if (!inShape([px, py], z.shape, -4) || walk.some((w) => Math.hypot(w.x - px, w.y - py) < 3.2)) continue;
          add(px, py, 'schilf', REED_SCALE * (0.7 + hash(x, y, 45) * 0.6), 11);
        }
      }
    }
    if (z.id === 'stadtpark' && geo.id === 'nebelhafen') {
      const L = PARK_LAKE;
      const n = 260;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        // lückig: an manchen Uferstücken kein Schilf (Blick aufs Wasser, Bootssteg)
        if (hash(Math.floor(i / 16), 0, 51) < 0.35) continue;
        const d = -2.5 + hash(i, 1, 52) * 6;
        const px = L.cx + Math.cos(a) * (L.rx + d);
        const py = L.cy + Math.sin(a) * (L.ry + d);
        // am Bootssteg (3 breit, Kassenhäuschen östlich daneben) kein Schilf
        if (px > PARK_JETTY.x - 4 && px < PARK_JETTY.x + 8 && py < PARK_JETTY.y + 20) continue;
        add(px, py, 'schilf', REED_SCALE * (0.65 + hash(i, 2, 53) * 0.5), 12);
      }
    }
  }
}

/** Kleines Raster für Abstandsprüfungen (Straßen, Häuser). */
class PointGrid {
  private cells = new Map<string, number[]>();
  constructor(private size: number) {}
  add(x: number, y: number, r = 0) {
    const k = `${Math.floor(x / this.size)},${Math.floor(y / this.size)}`;
    const list = this.cells.get(k);
    if (list) list.push(x, y, r);
    else this.cells.set(k, [x, y, r]);
  }
  /** Liegt ein Punkt (plus sein Radius) näher als `d`? */
  near(x: number, y: number, d: number): boolean {
    const cx = Math.floor(x / this.size);
    const cy = Math.floor(y / this.size);
    const reach = Math.ceil(d / this.size) + 1;
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const list = this.cells.get(`${cx + i},${cy + j}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k += 3) {
          if (Math.hypot(list[k] - x, list[k + 1] - y) < d + list[k + 2]) return true;
        }
      }
    }
    return false;
  }
}

/** Straßen als Punktfolge (alle 3 Einheiten), für „nicht auf die Straße pflanzen". */
function roadGrid(map: GameMap): PointGrid {
  const g = new PointGrid(12);
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(2, Math.ceil(len / 3));
    for (let i = 0; i <= n; i++) {
      const p = at(cv, i / n);
      g.add(p.x, p.y);
    }
  }
  return g;
}

/** Straßenmitte bis Gehwegkante (roads3d SIDE) plus etwas Luft */
const ROAD_CLEAR = 9;

/** Grasbüschel: kniehoch (Modell 0,6 hoch) */
const GRASS_SCALE = 1.9;
/** Blumenbüschel: Modell 0,55 hoch, 1 breit */
const FLOWER_SCALE = 2.2;
/** Gartenhecke: hüfthoch, kürzer als die Friedhofshecke */
const GARDEN_HEDGE_SCALE = 2.3;

/**
 * Gras am Fuß vieler Laubbäume und locker verstreut auf Parkwiesen. Wege kennt die Vegetation
 * nicht – deshalb nur in Abstand zu Straßen und nicht im Wasser.
 */
function addGrass(map: GameMap, trees: CityTree[], roads: PointGrid, add: AddPlant) {
  const geo = geoOf(map);
  for (const t of trees) {
    if (t.kind !== 'tree' || hash(t.x, t.y, 71) > 0.45) continue;
    const n = 1 + Math.floor(hash(t.x, t.y, 72) * 2);
    for (let i = 0; i < n; i++) {
      const a = hash(t.x, t.y, 73 + i) * Math.PI * 2;
      const d = t.r * (0.35 + hash(t.x, t.y, 75 + i) * 0.5);
      add(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 'gras', GRASS_SCALE * (0.8 + hash(t.x, t.y, 77 + i) * 0.5), 78 + i);
    }
  }
  for (const z of geo.zones) {
    if (z.kind !== 'park') continue;
    const pts = z.shape.type === 'poly' ? z.shape.points : [[z.shape.cx - z.shape.rx, z.shape.cy - z.shape.ry], [z.shape.cx + z.shape.rx, z.shape.cy + z.shape.ry]];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const STEP = 6;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += STEP) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += STEP) {
        // in Flecken: grobes Raster entscheidet, wo Wiese wild steht
        if (hash(Math.floor(x / 30), Math.floor(y / 30), 81) < 0.4 || hash(x, y, 82) < 0.55) continue;
        const px = x + (hash(x, y, 83) - 0.5) * STEP;
        const py = y + (hash(x, y, 84) - 0.5) * STEP;
        if (!inShape([px, py], z.shape, -3) || inWaterOf(geo, [px, py], 2) || roads.near(px, py, ROAD_CLEAR)) continue;
        if (geo.id === 'nebelhafen' && z.id === 'stadtpark' && inShape([px, py], { type: 'ellipse', cx: PARK_LAKE.cx, cy: PARK_LAKE.cy, rx: PARK_LAKE.rx, ry: PARK_LAKE.ry }, 3)) continue;
        add(px, py, 'gras', GRASS_SCALE * (0.8 + hash(x, y, 85) * 0.6), 86);
      }
    }
  }
}

/**
 * Gärten: auf einem Teil der Rasenflecken ein Blumenbeet (zwei bis vier Büschel in einer Reihe);
 * in Villen- und Wohnvierteln zusätzlich eine Hecke zur Straße hin. Häuser und Straßen bleiben frei.
 */
/**
 * Statt der Hecke ein Gartenzaun (props.glb): auf der Nebelinsel meist weiße Lattenzäune, in
 * Felsenburg Holzzäune, in Nebelhafen ab und zu ein Lattenzaun vor der Villa.
 */
function fenceFor(city: string, u: number): string | null {
  if (!city) return null;
  if (city === 'nebelinsel') return u < 0.7 ? 'zaun_weiss' : null;
  if (city === 'felsenburg') return u < 0.45 ? 'zaun_holz' : u < 0.55 ? 'zaun_weiss' : null;
  return u < 0.25 ? 'zaun_weiss' : null;
}

/** Nähe zum Klosterdorf (Felsenburg, Mitte 250/320) 0..1: dort Feldsteinmauern, über ein, zwei Blöcke auslaufend */
function klosterNear(city: string, x: number, y: number): number {
  if (city !== 'felsenburg') return 0;
  const d = Math.hypot(x - 250, y - 320);
  return 1 - Math.min(1, Math.max(0, (d - 50) / 90));
}

function addGardens(city: string, lawns: CityLawn[], boxes: CityBox[], roads: RoadIndex, add: AddPlant) {
  const houses = new PointGrid(20);
  for (const b of boxes) houses.add(b.cx, b.cy, Math.max(b.w, b.d) * 0.55);
  // schon gesetzte Gartenhecken: Nachbargärten an derselben Straße nicht doppelt bepflanzen
  const hedges = new PointGrid(12);
  for (const l of lawns) {
    const garden = l.style === 'villen' || l.style === 'wohn';
    const u = hash(l.x, l.y, 91);
    // Blumenbeet
    if (u < (garden ? 0.22 : l.style === 'blockrand' || l.style === 'neubau' ? 0.1 : 0.04)) {
      const a = hash(l.x, l.y, 92) * Math.PI;
      const n = 2 + Math.floor(hash(l.x, l.y, 93) * 3);
      for (let i = 0; i < n; i++) {
        const d = (i - (n - 1) / 2) * 1.7;
        const px = l.x + Math.cos(a) * d;
        const py = l.y + Math.sin(a) * d;
        if (houses.near(px, py, 1.5) || roads.grid.near(px, py, ROAD_CLEAR - 2)) continue;
        add(px, py, 'blumen', FLOWER_SCALE * (0.85 + hash(px, py, 94) * 0.3), 95);
      }
    }
    // Hecke zur Straße hin, parallel zu ihr
    const kl = klosterNear(city, l.x, l.y);
    if (garden && hash(l.x, l.y, 96) < (l.style === 'villen' ? 0.6 : 0.3 + 0.3 * kl)) {
      const road = roads.nearest(l.x, l.y, 30);
      if (!road) continue;
      const dx = road.tx;
      const dy = road.ty;
      // Richtung von der Straße zum Garten; Hecke kurz vor der Gehwegkante
      let nx = l.x - road.x;
      let ny = l.y - road.y;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const cx = road.x + nx * (ROAD_CLEAR + 0.5);
      const cy = road.y + ny * (ROAD_CLEAR + 0.5);
      const piece = 2.2 * GARDEN_HEDGE_SCALE * 0.88;
      const rot = Math.atan2(-dy, dx);
      const fence = hash(l.x, l.y, 100) < 0.85 * kl ? 'zaun_stein' : fenceFor(city, hash(l.x, l.y, 99));
      for (const k of [-1, 0, 1]) {
        const px = cx + dx * k * piece;
        const py = cy + dy * k * piece;
        if (houses.near(px, py, 1.5) || roads.grid.near(px, py, ROAD_CLEAR - 1) || hedges.near(px, py, piece * 0.7)) continue;
        hedges.add(px, py);
        if (fence) add(px, py, fence, 1, 98, rot);
        else add(px, py, 'hecke', GARDEN_HEDGE_SCALE * (0.97 + hash(px, py, 97) * 0.06), 98, rot);
      }
    }
  }
}

/** Straßenpunkte mit Richtung, um Gartenhecken parallel zur Straße zu stellen. */
interface RoadIndex {
  grid: PointGrid;
  nearest(x: number, y: number, max: number): { x: number; y: number; tx: number; ty: number } | null;
}

function roadIndex(map: GameMap): RoadIndex {
  const grid = roadGrid(map);
  const cells = new Map<string, number[]>();
  const SIZE = 20;
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(2, Math.ceil(len / 4));
    for (let i = 0; i <= n; i++) {
      const p = at(cv, i / n);
      const tg = tangentAt(cv, i / n);
      const tl = Math.hypot(tg.x, tg.y) || 1;
      const k = `${Math.floor(p.x / SIZE)},${Math.floor(p.y / SIZE)}`;
      const list = cells.get(k) ?? [];
      list.push(p.x, p.y, tg.x / tl, tg.y / tl);
      cells.set(k, list);
    }
  }
  return {
    grid,
    nearest(x, y, max) {
      let best: { x: number; y: number; tx: number; ty: number } | null = null;
      let bd = max;
      const cx = Math.floor(x / SIZE);
      const cy = Math.floor(y / SIZE);
      const reach = Math.ceil(max / SIZE);
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          const list = cells.get(`${cx + i},${cy + j}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k += 4) {
            const d = Math.hypot(list[k] - x, list[k + 1] - y);
            if (d < bd) {
              bd = d;
              best = { x: list[k], y: list[k + 1], tx: list[k + 2], ty: list[k + 3] };
            }
          }
        }
      }
      return best;
    },
  };
}

/**
 * Schilf an natürlichen Ufern (Felsenburg: Seeufer und Bach, Nebelinsel: Buchten). Nur im flachen
 * Wasser dicht am Ufer, in Gruppen, und nicht an Häfen, Strandbad, Häusern oder Straßen.
 */
function addShoreReeds(map: GameMap, boxes: CityBox[], roads: PointGrid, add: AddPlant) {
  const geo = geoOf(map);
  if (geo.id === 'nebelhafen') return;
  const houses = new PointGrid(20);
  for (const b of boxes) houses.add(b.cx, b.cy, Math.max(b.w, b.d) * 0.55);
  const busy = geo.zones.filter((z) => ['hafen', 'fischerhafen', 'strandbad', 'leuchtturm'].includes(z.kind));
  const STEP = 3.2;
  for (let x = 0; x < geo.width; x += STEP) {
    for (let y = 0; y < geo.height; y += STEP) {
      const px = x + (hash(x, y, 101) - 0.5) * STEP;
      const py = y + (hash(x, y, 102) - 0.5) * STEP;
      // im Wasser, aber höchstens 4 Einheiten vom Ufer
      if (!inWaterOf(geo, [px, py], 0) || inWaterOf(geo, [px, py], -4)) continue;
      if (hash(Math.floor(px / 34), Math.floor(py / 34), 103) < 0.45 || hash(x, y, 104) < 0.3) continue;
      if (busy.some((z) => inShape([px, py], z.shape, 25))) continue;
      if (houses.near(px, py, 14) || roads.near(px, py, ROAD_CLEAR + 4)) continue;
      add(px, py, 'schilf', REED_SCALE * (0.6 + hash(x, y, 105) * 0.5), 106);
    }
  }
}

/**
 * Ufersteine: an natürlichen Ufern liegen hier und da Gruppen von Findlingen im Flachwasser
 * (bis ~5 vom Ufer, halb eingetaucht), dazu einzelne am Rand des Ufers. Nicht an Häfen, Stränden,
 * Häusern, Brücken, Fährwegen, Bootssteg und Kanalvierteln.
 */
function addShoreStones(map: GameMap, boxes: CityBox[], roads: PointGrid, rocks: Pool, add: AddPlant) {
  const geo = geoOf(map);
  const houses = new PointGrid(20);
  for (const b of boxes) houses.add(b.cx, b.cy, Math.max(b.w, b.d) * 0.55);
  const marks = landmarkClears(map);
  const busy = geo.zones.filter((z) => ['hafen', 'fischerhafen', 'strandbad', 'leuchtturm', 'markt'].includes(z.kind));
  const ferries = new PointGrid(20);
  for (const e of map.edges) if (e.transport === 'faehre') for (const p of resample(ferryRoute(map, e).water, 4)) ferries.add(p.x, p.y);
  const STEP = 4;
  for (let x = 12; x < geo.width - 12; x += STEP) {
    for (let y = 12; y < geo.height - 12; y += STEP) {
      // nur in einzelnen Uferabschnitten (Zellen von 46), dort locker gestreut
      if (hash(Math.floor(x / 46), Math.floor(y / 46), 121) > 0.3 || hash(x, y, 122) > 0.22) continue;
      const px = x + (hash(x, y, 123) - 0.5) * STEP;
      const py = y + (hash(x, y, 124) - 0.5) * STEP;
      // im Wasser höchstens 5 vom Ufer, oder an Land höchstens 1,5 vom Wasser
      if (!inWaterOf(geo, [px, py], 1.5) || inWaterOf(geo, [px, py], -5)) continue;
      if (busy.some((z) => inShape([px, py], z.shape, 30))) continue;
      if (geo.id === 'nebelhafen' && ['kanal', 'industrie'].includes(geo.districtAt([px, py]).style)) continue;
      if (marks.some(([x0, y0, x1, y1]) => px > x0 - 15 && px < x1 + 15 && py > y0 - 15 && py < y1 + 15)) continue;
      if (Math.hypot(px - PARK_JETTY.x, py - PARK_JETTY.y - 10) < 26) continue;
      if (houses.near(px, py, 12) || roads.near(px, py, ROAD_CLEAR + 5) || ferries.near(px, py, 12)) continue;
      if (map.nodes.some((n) => Math.abs(n.x - px) < 12 && Math.abs(n.y - py) < 12)) continue;
      add(px, py, pick(rocks, hash(px, py, 125)), 1.1 + hash(px, py, 126) * 1.5, 127);
    }
  }
}

interface Plant {
  pos: THREE.Vector3;
  scale: number;
  rot: number;
  tint: number;
  kind: string;
}

export interface Vegetation {
  objects: THREE.Object3D[];
  /** In jedem Bild: bei Kamerabewegung fein/grob neu verteilen */
  update(camera: THREE.Vector3, now: number): void;
  /** Grafikstufe 0–2: wie weit die feinen Fassungen reichen */
  setDetail(q: number): void;
}

/** Baut die Vegetation – oder null, wenn die Modelle nicht laden (dann bleiben die alten Formen). */
/** Was die Vegetation außer den Bäumen noch kennt (für Gärten und Ufer) */
export interface VegetationExtras {
  lawns: CityLawn[];
  boxes: CityBox[];
  /** Rebstöcke der Weinberge (aus dem Stadtplan-Generator) */
  vines?: { x: number; y: number; ang: number }[];
  /** Rechtecke [x0, y0, x1, y1], in denen nichts wächst (z. B. Metro-Abgänge) */
  avoid?: [number, number, number, number][];
}

/** Rebstock: niedriges Heckenstück (Laubkarte), etwa 1,3 hoch, Zeilen überlappen leicht */
const VINE_SCALE = 1.3;

/** Weinberge: an jedem Stock ein Stück Laubwand entlang der Zeile. */
function addVines(vines: { x: number; y: number; ang: number }[], add: AddPlant) {
  for (const v of vines) add(v.x, v.y, 'rebe', VINE_SCALE * (0.9 + hash(v.x, v.y, 71) * 0.2), 72, -v.ang + (hash(v.x, v.y, 73) - 0.5) * 0.08);
}

export async function buildVegetation(map: GameMap, trees: CityTree[], hf: HeightFn, extras?: VegetationExtras): Promise<Vegetation | null> {
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    // Felsen aus Blender; Bäume und Büsche als Laubkarten (treeCards.ts)
    shapes = new Map(await loadShapes('vegetation'));
  } catch {
    return null;
  }
  for (const [k, g] of cardTrees()) shapes.set(k, g);
  // Gartenzäune liegen beim Kleinkram; fehlen sie, bleibt es bei Hecken (addGardens ohne Stadt)
  try {
    for (const [k, g] of await loadShapes('props', 0.35)) if (k.startsWith('zaun_')) shapes.set(k, g);
  } catch {
    /* ohne Zäune */
  }
  // Felsen: glatte Normalen statt sichtbarer Dreiecksflächen
  for (const [k, g] of shapes) if (k.startsWith('fels')) shapes.set(k, smoothNormals(g));
  const cards = new Set(CARD_KINDS);
  const leafMat = cardMaterials();
  const pool = pools(map);
  const plants: Plant[] = [];
  const avoid = extras?.avoid ?? [];
  const add: AddPlant = (x, y, kind, scale, k, rot) => {
    if (avoid.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return;
    plants.push({
      pos: new THREE.Vector3(x, hf(x, y), y),
      scale,
      rot: rot ?? hash(x, y, k + 1) * Math.PI * 2,
      tint: 0.86 + hash(x, y, k + 2) * 0.26,
      kind,
    });
  };
  for (const t of trees) {
    const u = hash(t.x, t.y);
    if (t.kind === 'rock') {
      add(t.x, t.y, pick(pool.rock, u), t.r * 1.05, 3);
      continue;
    }
    const kind = pick(t.kind === 'conifer' ? pool.conifer : pool.leafy, u);
    // Nadelbäume im Modell 4,3 hoch, Laubbäume ~3,5 – wie die alten Formen
    add(t.x, t.y, kind, t.r * (1.0 + hash(t.x, t.y, 5) * 0.24), 0);
    // Unterholz: an manchen Laubbäumen ein Busch dicht am Stamm
    if (t.kind === 'tree' && hash(t.x, t.y, 7) < 0.3) {
      const a = hash(t.x, t.y, 8) * Math.PI * 2;
      const d = t.r * 0.9;
      add(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, hash(t.x, t.y, 9) < 0.5 ? 'busch' : 'busch2', t.r * 0.5, 4);
    }
  }

  addReeds(map, add);
  addHedges(map, add);
  const roads = roadIndex(map);
  addFields(map, roads.grid, add);
  addGrass(map, trees, roads.grid, add);
  if (extras) {
    addGardens(shapes.has('zaun_weiss_hi') ? geoOf(map).id : '', extras.lawns, extras.boxes, roads, add);
    addShoreReeds(map, extras.boxes, roads.grid, add);
    addShoreStones(map, extras.boxes, roads.grid, pool.rock, add);
    if (extras.vines) addVines(extras.vines, add);
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const byKind = new Map<string, Plant[]>();
  for (const p of plants) {
    if (!shapes.has(`${p.kind}_hi`) || !shapes.has(`${p.kind}_lo`)) continue;
    let list = byKind.get(p.kind);
    if (!list) byKind.set(p.kind, (list = []));
    list.push(p);
  }

  interface Group {
    list: Plant[];
    hi: THREE.InstancedMesh;
    lo: THREE.InstancedMesh;
  }
  const groups: Group[] = [];
  const objects: THREE.Object3D[] = [];
  for (const [kind, list] of byKind) {
    const isCard = cards.has(kind);
    const make = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, isCard ? leafMat.material : material, list.length);
      if (isCard) m.customDepthMaterial = leafMat.depth;
      m.castShadow = true;
      m.receiveShadow = true;
      m.count = 0;
      m.name = `vegetation-${kind}`;
      // Grenzen selbst setzen: die Instanzen liegen über die ganze Karte verteilt
      m.frustumCulled = false;
      return m;
    };
    const g = { list, hi: make(shapes.get(`${kind}_hi`)!), lo: make(shapes.get(`${kind}_lo`)!) };
    groups.push(g);
    objects.push(g.hi, g.lo);
  }

  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3();
  const color = new THREE.Color();
  const last = new THREE.Vector3(Infinity, 0, 0);
  let near2 = NEAR * NEAR;

  const place = (m: THREE.InstancedMesh, i: number, p: Plant) => {
    q.setFromAxisAngle(up, p.rot);
    mat.compose(p.pos, q, s.setScalar(p.scale));
    m.setMatrixAt(i, mat);
    m.setColorAt(i, color.setScalar(p.tint));
  };

  const distribute = (cam: THREE.Vector3) => {
    for (const g of groups) {
      let h = 0;
      let l = 0;
      for (const p of g.list) {
        const dx = p.pos.x - cam.x;
        const dy = p.pos.y - cam.y;
        const dz = p.pos.z - cam.z;
        if (dx * dx + dy * dy + dz * dz < near2) place(g.hi, h++, p);
        else place(g.lo, l++, p);
      }
      for (const [m, n] of [[g.hi, h], [g.lo, l]] as const) {
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
  };
  distribute(new THREE.Vector3(map.width / 2, 2000, map.height / 2));

  let lastAt = 0;
  return {
    objects,
    update(camera: THREE.Vector3, now: number) {
      if (now - lastAt < 250 || camera.distanceToSquared(last) < MOVE * MOVE) return;
      lastAt = now;
      last.copy(camera);
      distribute(camera);
    },
    setDetail(q: number) {
      const n = NEAR_BY_QUALITY[q] ?? NEAR;
      if (n * n === near2) return;
      near2 = n * n;
      // beim nächsten Bild neu verteilen
      last.set(Infinity, 0, 0);
      lastAt = 0;
    },
  };
}
