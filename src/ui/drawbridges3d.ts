/**
 * Klappbrücken der Modellstadt: Wo eine Fähre unter einer Brücke hindurchfährt (drawbridgeSpots.ts),
 * hat die Fahrbahn eine Lücke. Zwei stählerne Klappen auf gemauerten Klappenpfeilern schließen sie
 * und heben sich, wenn eine Fähre näher kommt; ein Brückenwärterhäuschen steht daneben.
 * Die Bahn quert den Fluss auf einer eigenen Stahlträgerbrücke mit Klappteil.
 * Reine Kulisse – Felder, Wege und Regeln bleiben, wie sie sind.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../game';
import { drawbridges, type Drawbridge } from './drawbridgeSpots';
import { inkHex } from './inkStyle';
import { isFlat, type HeightFn } from './terrain3d';

/** wie roads3d */
const LANE = 5;
const ROAD_Y = 0.3;
const WALK_Y = 0.55;
/** Klappe ganz offen (Bogenmaß) und Zeit bis dahin (ms) */
const OPEN = 1.25;
const OPEN_MS = 2600;
/** Ab diesem Abstand einer Fähre zur Lückenmitte öffnet die Brücke */
const NEAR = 58;

const c = (hex: string, k = 0.4) => new THREE.Color(inkHex(hex, k));
const STONE = c('#c9bda4');
const STONE_DARK = c('#a59a83');
const STEEL = c('#4f5b63');
const GIRDER = c('#6d3d2f');
const ASPHALT = c('#6a6761');
const WALK = c('#bdb5a5');
const RAILING = c('#2f4a3e');
const BALLAST = c('#8a8072');
const RAIL = c('#4a4a4e', 0.2);
const SLEEPER = c('#6b5442');
const HOUSE = c('#d9c7a6');
const ROOF = c('#a4452f');
const WINDOW = c('#3b4650', 0.2);

type Parts = THREE.BufferGeometry[];

/** Quader in Ortskoordinaten (Mitte x, y, z; Größe w längs, h hoch, d quer) mit Farbe */
function box(parts: Parts, x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const n = g.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  parts.push(g);
}

/** Pyramidendach (vier Seiten) über einem Quadrat */
function roofCap(parts: Parts, x: number, y: number, z: number, s: number, h: number, col: THREE.Color) {
  const g = new THREE.ConeGeometry(s * 0.75, h, 4, 1).toNonIndexed();
  g.rotateY(Math.PI / 4);
  g.translate(x, y + h / 2, z);
  const n = g.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  parts.push(g);
}

const strip = (parts: Parts) => parts.map((g) => (g.attributes.uv ? (g.deleteAttribute('uv'), g) : g));

/** Klappe in Ortskoordinaten: x vom Drehpunkt (0) zur Spitze (len), y = 0 ist die Fahrbahnunterkante (Gelände + Anhebung) */
function leafGeometry(kind: Drawbridge['kind'], len: number, side: number): THREE.BufferGeometry {
  const p: Parts = [];
  const L = len - 0.06;
  // Stahlträger unten, Deckplatte
  box(p, L / 2, ROAD_Y - 0.55, 0, L, 1.0, side * 2 - 0.3, STEEL);
  if (kind === 'strasse') {
    box(p, L / 2, ROAD_Y - 0.02, 0, L, 0.06, LANE * 2, ASPHALT);
    for (const s of [-1, 1]) box(p, L / 2, (ROAD_Y + WALK_Y) / 2, s * (LANE + (side - LANE) / 2), L, WALK_Y - ROAD_Y + 0.02, side - LANE, WALK);
  } else {
    box(p, L / 2, ROAD_Y + 0.02, 0, L, 0.14, side * 2 - 1.2, BALLAST);
    for (let x = 0.6; x < L - 0.3; x += 1.25) box(p, x, ROAD_Y + 0.13, 0, 0.5, 0.1, 6.2, SLEEPER);
    for (const s of [-1, 1]) box(p, L / 2, ROAD_Y + 0.27, s * 2.2, L, 0.18, 0.16, RAIL);
  }
  // Geländer: Handlauf und Pfosten
  const top = (kind === 'strasse' ? WALK_Y : ROAD_Y) + 1.05;
  for (const s of [-1, 1]) {
    const z = s * (side - 0.2);
    box(p, L / 2, top, z, L, 0.12, 0.12, RAILING);
    box(p, L / 2, top - 0.5, z, L, 0.08, 0.08, RAILING);
    for (let x = 0.3; x < L; x += 1.6) box(p, x, top - 0.55, z, 0.1, 1.1, 0.1, RAILING);
  }
  const g = mergeGeometries(strip(p))!;
  g.computeVertexNormals();
  return g;
}

interface Leaf {
  pivot: THREE.Object3D;
}
interface Bridge {
  x: number;
  z: number;
  leaves: Leaf[];
  open: number;
}

export class Drawbridges {
  readonly group = new THREE.Group();
  private bridges: Bridge[] = [];
  private last = 0;

  constructor(map: GameMap, hf: HeightFn) {
    this.group.name = 'klappbruecken';
    const list = drawbridges(map);
    if (!list.length) return;
    const lift = isFlat(hf) ? 0 : 0.6;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const fixed: Parts = [];
    for (const d of list) {
      const yaw = Math.atan2(-d.ty, d.tx);
      const hinge = (s: -1 | 1) => ({ x: d.x + d.tx * d.half * s, y: d.y + d.ty * d.half * s });
      // Höhe der Fahrbahnunterkante: Straße wie roads3d (Gelände + Anhebung), Bahn auf eigener Brücke
      const railDeck = d.span ? Math.max(hf(d.span[0].x, d.span[0].y), hf(d.span[1].x, d.span[1].y)) + 0.1 : 0;
      const baseAt = (q: { x: number; y: number }) => (d.kind === 'bahn' ? railDeck : hf(q.x, q.y) + lift);
      // fester Teil in Weltkoordinaten: Ortssystem längs/quer am Punkt q
      const local = (parts: Parts, q: { x: number; y: number }, rot = yaw) => {
        const g = mergeGeometries(strip(parts))!;
        g.rotateY(rot);
        g.translate(q.x, 0, q.y);
        fixed.push(g);
      };

      const bridge: Bridge = { x: d.x, z: d.y, leaves: [], open: 0 };
      for (const s of [-1, 1] as const) {
        const h = hinge(s);
        const base = baseAt(h);
        // Klappenpfeiler unter dem Drehpunkt (zur festen Seite hin), bis ins Flussbett
        const ground = Math.min(hf(h.x, h.y), base) - 2.5;
        const pp: Parts = [];
        const pierTop = base + ROAD_Y - 1.1;
        box(pp, s * 1.5, (pierTop + ground) / 2, 0, 3.2, pierTop - ground, d.side * 2 + 1.4, STONE);
        box(pp, s * 1.5, pierTop + 0.08, 0, 3.4, 0.16, d.side * 2 + 1.6, STONE_DARK);
        // Brückenwärterhäuschen auf einer Seite, außen neben dem Geländer
        const hz = (s > 0 ? 1 : -1) * (d.side + 2.1);
        box(pp, s * 1.5, (pierTop + ground) / 2, hz - Math.sign(hz) * 0.2, 3.2, pierTop - ground, 3.4, STONE);
        box(pp, s * 1.5, base + WALK_Y + 1.6, hz, 2.6, 3.2, 2.6, HOUSE);
        box(pp, s * 1.5 - 1.31, base + WALK_Y + 2.1, hz, 0.04, 0.9, 0.8, WINDOW);
        box(pp, s * 1.5 + 1.31, base + WALK_Y + 2.1, hz, 0.04, 0.9, 0.8, WINDOW);
        roofCap(pp, s * 1.5, base + WALK_Y + 3.2, hz, 3.2, 1.6, ROOF);
        local(pp, h);
        // Klappe: Drehpunkt am Pfeiler, Spitze zeigt zur Mitte
        const outer = new THREE.Object3D();
        outer.position.set(h.x, base, h.y);
        outer.rotation.y = s < 0 ? yaw : yaw + Math.PI;
        const pivot = new THREE.Mesh(leafGeometry(d.kind, d.half, d.side), mat);
        pivot.castShadow = true;
        pivot.receiveShadow = true;
        outer.add(pivot);
        this.group.add(outer);
        bridge.leaves.push({ pivot });
      }
      // Bahn: feste Stahlträgerbrücke von Ufer zu Ufer bis an die Klappenpfeiler
      if (d.kind === 'bahn' && d.span) {
        for (const [from, s] of [[d.span[0], -1], [d.span[1], 1]] as const) {
          const h = hinge(s);
          const len = Math.hypot(from.x - h.x, from.y - h.y);
          const mid = { x: (from.x + h.x) / 2, y: (from.y + h.y) / 2 };
          const fp: Parts = [];
          const yb = railDeck;
          box(fp, 0, yb + ROAD_Y - 0.55, 0, len, 1.0, d.side * 2 - 0.3, STEEL);
          box(fp, 0, yb + ROAD_Y + 0.02, 0, len, 0.14, d.side * 2 - 1.2, BALLAST);
          for (let x = -len / 2 + 0.6; x < len / 2 - 0.3; x += 1.25) box(fp, x, yb + ROAD_Y + 0.13, 0, 0.5, 0.1, 6.2, SLEEPER);
          for (const q of [-1, 1]) box(fp, 0, yb + ROAD_Y + 0.27, q * 2.2, len, 0.18, 0.16, RAIL);
          // Blechträger an beiden Seiten
          for (const q of [-1, 1]) box(fp, 0, yb + ROAD_Y + 0.4, q * (d.side - 0.15), len, 1.6, 0.3, GIRDER);
          // Strompfeiler etwa alle 14
          const n = Math.max(1, Math.round(len / 14));
          for (let k = 1; k < n; k++) {
            const x = -len / 2 + (len * k) / n;
            const g0 = hf(mid.x + d.tx * x, mid.y + d.ty * x) - 2.5;
            box(fp, x, (yb - 0.5 + g0) / 2, 0, 2.2, yb - 0.5 - g0, d.side * 2 + 0.6, STONE);
          }
          // Richtung: vom Ufer zur Lücke = s * Fahrtrichtung, Ortssystem ist ohnehin symmetrisch
          local(fp, mid);
        }
      }
      this.bridges.push(bridge);
    }
    if (fixed.length) {
      const g = mergeGeometries(fixed)!;
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.name = 'klappbruecken-pfeiler';
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  /** Klappen heben, solange eine Fähre in der Nähe ist (ferries: Weltpositionen aller Fähren) */
  tick(now: number, ferries: THREE.Vector3[]) {
    const dt = this.last ? Math.min(100, now - this.last) : 0;
    this.last = now;
    for (const b of this.bridges) {
      const want = ferries.some((f) => Math.hypot(f.x - b.x, f.z - b.z) < NEAR) ? 1 : 0;
      const step = dt / OPEN_MS;
      b.open = want > b.open ? Math.min(1, b.open + step) : Math.max(0, b.open - step);
      const k = b.open * b.open * (3 - 2 * b.open);
      for (const l of b.leaves) l.pivot.rotation.z = OPEN * k;
    }
  }

  /** Für Tests und Prüfungen: Öffnung je Brücke (0 zu, 1 offen) */
  get state(): number[] {
    return this.bridges.map((b) => b.open);
  }
}
