/**
 * Industrieviertel (nur 3D): Hallen bekommen auf der Hofseite eine Laderampe mit Rolltoren unter einem
 * Vordach; wo davor genug Platz ist, ein Ladegleis (Schotterbett, Schwellen, Schienen), manchmal mit
 * einem Güterwagen. Alles in einem Körper mit Eckfarben – ein Zeichenaufruf.
 */
import * as THREE from 'three';
import type { GameMap } from '../game';
import { geoOf } from '../game/cities';
import { inShape } from '../game/geography';
import { at, roadCurves } from './transitGeometry';
import type { CityBox } from './cityGenerator';
import type { HeightFn } from './terrain3d';

type Rect = [number, number, number, number];
/** Bodenfleck für die Kontaktschatten-Textur (contactShade.ts): Öl dunkel, Rost bräunlich */
export type Stain = { x: number; y: number; r: number; kind: 'oil' | 'rust' };

const RAMP_D = 2.6;
const RAMP_H = 1.1;
/** Gleismitte vor der Rampe, Spurweite, Breite des Schotterbetts */
const TRACK_V = RAMP_D + 2.7;
const GAUGE = 2.4;
const BED = 4.8;

const hash = (x: number, y: number, k: number) => {
  const h = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return h - Math.floor(h);
};

export function industryYards(map: GameMap, boxes: CityBox[], hf: HeightFn, avoid: Rect[] = []): { mesh: THREE.Mesh | null; clears: Rect[]; stains: Stain[] } {
  const geo = geoOf(map);
  // Straßen als Punkte im Raster (Abstand zur Straßenmitte)
  const CELL = 24;
  const grid = new Map<number, { x: number; y: number }[]>();
  const key = (cx: number, cy: number) => cx * 4096 + cy;
  for (const { cv } of roadCurves(map).values())
    for (let i = 0; i <= 60; i++) {
      const p = at(cv, i / 60);
      const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL));
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push({ x: p.x, y: p.y });
    }
  const roadDist = (x: number, y: number) => {
    let d = Infinity;
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of grid.get(key(cx + i, cy + j)) ?? []) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
    return d;
  };
  const inOtherBox = (x: number, y: number, self: CityBox) =>
    boxes.some((b) => {
      if (b === self) return false;
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx) > b.w + b.d || Math.abs(dy) > b.w + b.d) return false;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) <= b.w / 2 + 0.8 && Math.abs(-dx * s + dy * c) <= b.d / 2 + 0.8;
    });
  /** Ist der Streifen (lokal u0…u1, v0…v1 vor einer Längswand) frei? */
  const stripFree = (b: CityBox, side: number, u0: number, u1: number, v0: number, v1: number) => {
    const c = Math.cos(b.ang);
    const s = Math.sin(b.ang);
    for (let u = u0; u <= u1 + 1e-6; u += 2.5)
      for (let v = v0; v <= v1 + 1e-6; v += 1.5) {
        const x = b.cx + side * u * c - side * v * s;
        const y = b.cy + side * u * s + side * v * c;
        if (inOtherBox(x, y, b) || roadDist(x, y) < 8.2) return false;
        if (geo.inRiver([x, y], 2) || geo.inSea([x, y], 2)) return false;
        if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 13)) return false;
        if (geo.zones.some((z) => inShape([x, y], z.shape))) return false;
        if (avoid.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return false;
      }
    return true;
  };

  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const clears: Rect[] = [];
  const stains: Stain[] = [];
  const tmp = new THREE.Color();
  const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const up = unit.getAttribute('position');
  /** Quader in Hallenkoordinaten (u längs, v von der Wand weg, y absolut); die Gegenseite ist um 180° gedreht, nicht gespiegelt (Flächen bleiben richtig herum) */
  const box = (b: CityBox, side: number, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, hex: string, shade = 1) => {
    const c = Math.cos(b.ang);
    const s = Math.sin(b.ang);
    tmp.set(hex).multiplyScalar(shade);
    const base = pos.length / 3;
    for (let i = 0; i < up.count; i++) {
      const u = u0 + (up.getX(i) + 0.5) * (u1 - u0);
      const v = v0 + (up.getZ(i) + 0.5) * (v1 - v0);
      const y = y0 + (up.getY(i) + 0.5) * (y1 - y0);
      pos.push(b.cx + side * u * c - side * v * s, y, b.cy + side * u * s + side * v * c);
      // Flächen nach Richtung leicht abgetönt (oben hell, Seiten etwas dunkler) – Licht macht den Rest
      col.push(tmp.r, tmp.g, tmp.b);
      idx.push(base + i);
    }
  };

  for (const b of boxes) {
    if (b.roof.kind !== 'saw' && b.roof.kind !== 'flat') continue;
    if (b.w < 18 || geo.districtAt([b.cx, b.cy]).style !== 'industrie') continue;
    const c = Math.cos(b.ang);
    const s = Math.sin(b.ang);
    // Hofseite: die Längswand, deren Vorfeld weiter von der Straße weg liegt
    const sides = [1, -1].sort((p, q) => {
      const d = (side: number) => roadDist(b.cx - side * (b.d / 2 + 4) * s, b.cy + side * (b.d / 2 + 4) * c);
      return d(q) - d(p);
    });
    const half = b.w / 2;
    const L = Math.min(b.w - 4, Math.max(10, b.w * 0.7));
    let done = false;
    for (const side of sides) {
      if (done) break;
      const wall = b.d / 2;
      if (!stripFree(b, side, -L / 2, L / 2, wall + 0.6, wall + RAMP_D + 1)) continue;
      done = true;
      const track = stripFree(b, side, -half - 5, half + 5, wall + RAMP_D + 0.6, wall + TRACK_V + BED / 2 + 0.6);
      // Höhe: Rampe auf der höchsten Bodenstelle davor (die Halle selbst steht auf ihrem Sockel)
      let g = -Infinity;
      for (const u of [-L / 2, 0, L / 2])
        for (const v of [wall, wall + RAMP_D]) g = Math.max(g, hf(b.cx + side * u * c - side * v * s, b.cy + side * u * s + side * v * c));
      const top = g + RAMP_H;
      // Rampe aus Beton mit dunklerer Kante (Stoßkante aus Stahl)
      box(b, side, -L / 2, L / 2, wall - 0.2, wall + RAMP_D, g - 1.5, top, '#a9a59c');
      box(b, side, -L / 2, L / 2, wall + RAMP_D - 0.05, wall + RAMP_D + 0.08, top - 0.5, top - 0.05, '#3b3d40');
      // Treppe am Rampenende
      box(b, side, L / 2, L / 2 + 1.4, wall - 0.2, wall + 1.6, g - 1, g + RAMP_H / 2, '#a9a59c', 0.96);
      // Rolltore über der Rampe, darüber ein Vordach
      const doors = Math.max(1, Math.min(4, Math.floor(L / 7)));
      for (let k = 0; k < doors; k++) {
        const u = -L / 2 + ((k + 0.5) / doors) * L;
        box(b, side, u - 1.8, u + 1.8, wall - 0.05, wall + 0.12, top, top + 3.3, '#3e4750');
        box(b, side, u - 2.0, u + 2.0, wall - 0.05, wall + 0.16, top + 3.3, top + 3.55, '#5a5f64');
        // Rippen des Rolltors
        for (let r = 0.6; r < 3.2; r += 0.55) box(b, side, u - 1.75, u + 1.75, wall + 0.1, wall + 0.16, top + r, top + r + 0.08, '#56606a');
      }
      box(b, side, -L / 2 - 0.5, L / 2 + 0.5, wall - 0.1, wall + RAMP_D + 0.4, top + 4.1, top + 4.3, '#6d7177');
      for (const u of [-L / 2, L / 2]) box(b, side, u - 0.12, u + 0.12, wall + RAMP_D + 0.1, wall + RAMP_D + 0.34, top, top + 4.1, '#4a4e53');
      const corners: [number, number][] = [];
      const reach = track ? wall + TRACK_V + BED / 2 : wall + RAMP_D + 0.5;
      const ur = track ? half + 5 : L / 2 + 1.5;
      for (const [u, v] of [[-ur, wall], [ur, wall], [ur, reach], [-ur, reach]]) corners.push([b.cx + side * u * c - side * v * s, b.cy + side * u * s + side * v * c]);
      clears.push([Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1]))]);
      // Ölflecken vor den Rolltoren (dort halten Lastwagen), Rost neben der Rampe
      const toWorld = (u: number, v: number): [number, number] => [b.cx + side * u * c - side * v * s, b.cy + side * u * s + side * v * c];
      for (let k = 0; k < doors; k++) {
        const u = -L / 2 + ((k + 0.5) / doors) * L;
        if (hash(u, b.cx, 11) < 0.25) continue;
        const [x, y] = toWorld(u + (hash(u, b.cy, 12) - 0.5) * 3, wall + RAMP_D + 1.2 + hash(u, b.cx, 13) * (track ? 0.6 : 2.5));
        stains.push({ x, y, r: 1.2 + hash(u, b.cy, 14) * 1.4, kind: 'oil' });
      }
      {
        const [x, y] = toWorld(-L / 2 - 1.2, wall + 0.8);
        stains.push({ x, y, r: 1.4 + hash(b.cx, b.cy, 15), kind: 'rust' });
      }
      if (!track) continue;
      // Ladegleis: Schotterbett, Schwellen, zwei Schienen; folgt grob dem Gelände (Stücke je Schwelle)
      const tv = wall + TRACK_V;
      const ground = (u: number) => hf(b.cx + side * u * c - side * tv * s, b.cy + side * u * s + side * tv * c);
      for (let u = -half - 5; u < half + 5; u += 1.5) {
        const h = Math.max(ground(u), ground(u + 1.5));
        box(b, side, u, u + 1.5, tv - BED / 2, tv + BED / 2, h - 0.6, h + 0.18, '#8c8478', 0.94 + hash(u, b.cx, 1) * 0.1);
        box(b, side, u + 0.35, u + 1.0, tv - GAUGE / 2 - 0.7, tv + GAUGE / 2 + 0.7, h + 0.18, h + 0.36, '#5b4636', 0.9 + hash(u, b.cy, 2) * 0.2);
        for (const r of [-1, 1]) box(b, side, u, u + 1.5, tv + r * (GAUGE / 2) - 0.1, tv + r * (GAUGE / 2) + 0.1, h + 0.36, h + 0.62, '#6b6e72');
      }
      // Prellbock am einen Ende
      const pe = half + 4.4;
      // Rost am Prellbock und neben dem Gleis (Bremsstaub, alte Schienenteile)
      for (const [u, v, r] of [[pe, tv, 2.6], [-half - 3, tv + BED / 2 + 0.6, 1.8], [hash(b.cx, b.cy, 16) * half, tv + BED / 2 + 0.5, 1.6]] as const) {
        const [x, y] = toWorld(u, v);
        stains.push({ x, y, r, kind: 'rust' });
      }
      box(b, side, pe, pe + 0.6, tv - GAUGE / 2 - 0.4, tv + GAUGE / 2 + 0.4, ground(pe) + 0.2, ground(pe) + 1.5, '#7a2f26');
      // Güterwagen (bei gut der Hälfte der Gleise) vor der Rampe
      if (hash(b.cx, b.cy, 5) < 0.6) {
        const wl = Math.min(14, b.w - 2);
        const u0 = -wl / 2 + (hash(b.cx, b.cy, 6) - 0.5) * 4;
        const h = Math.max(ground(u0), ground(u0 + wl)) + 0.62;
        const paint = ['#a5523b', '#8a7258', '#55788f', '#8f8a57'][Math.floor(hash(b.cx, b.cy, 7) * 4)];
        box(b, side, u0 + 1.2, u0 + wl - 1.2, tv - 1.3, tv + 1.3, h + 0.4, h + 1.2, '#2c2d2f');
        for (const a of [u0 + 2.4, u0 + wl - 2.4])
          for (const r of [-1, 1]) box(b, side, a - 0.5, a + 0.5, tv + r * (GAUGE / 2) - 0.12, tv + r * (GAUGE / 2) + 0.12, h, h + 1.0, '#2a2a2a');
        box(b, side, u0, u0 + wl, tv - 2.0, tv + 2.0, h + 1.2, h + 4.6, paint);
        box(b, side, u0 - 0.1, u0 + wl + 0.1, tv - 2.15, tv + 2.15, h + 4.6, h + 4.8, '#a3a5a6');
        box(b, side, u0 + 0.3, u0 + wl - 0.3, tv - 1.7, tv + 1.7, h + 4.8, h + 5.05, '#a3a5a6', 0.95);
        // Rippen an den Längsseiten
        for (let k = u0 + 0.8; k < u0 + wl - 0.5; k += 1.6) for (const r of [-1, 1]) box(b, side, k - 0.09, k + 0.09, tv + r * 2.0 - 0.08, tv + r * 2.0 + 0.08, h + 1.2, h + 4.6, paint, 0.75);
        // Schiebetür zur Rampe hin mit Rahmen
        box(b, side, u0 + wl / 2 - 2, u0 + wl / 2 + 2, tv - 2.08, tv - 1.95, h + 1.4, h + 4.4, paint, 0.82);
      }
    }
  }
  unit.dispose();
  // Ölflecken auf den Straßen des Industrieviertels (Fahrspur, nicht auf der Mitte)
  for (const { cv } of roadCurves(map).values())
    for (let i = 1; i < 60; i += 3) {
      const p = at(cv, i / 60);
      if (hash(p.x, p.y, 21) > 0.22 || geo.districtAt([p.x, p.y]).style !== 'industrie') continue;
      const q = at(cv, (i + 1) / 60);
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const off = (hash(p.x, p.y, 22) < 0.5 ? -1 : 1) * (1.2 + hash(p.x, p.y, 23) * 1.2);
      stains.push({ x: p.x - ((q.y - p.y) / len) * off, y: p.y + ((q.x - p.x) / len) * off, r: 0.8 + hash(p.x, p.y, 24) * 1.0, kind: 'oil' });
    }
  if (!pos.length) return { mesh: null, clears, stains };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'industrie-hoefe';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, clears, stains };
}
