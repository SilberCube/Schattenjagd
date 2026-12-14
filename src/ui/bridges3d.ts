/**
 * Steinbrücken mit Charakter: Unter den Straßen, die einen Fluss queren (roads3d zeichnet Fahrbahn
 * und Brüstung), kommen Strompfeiler mit spitzen Wellenbrechern, an den Außenseiten Bögen mit
 * hellem Bogenring und dunkler Öffnung, eine Abdeckplatte auf der Brüstung und Pfeileraufsätze
 * über jedem Pfeiler. Laternen stehen paarweise an beiden Brückenenden (city3d streetLamps).
 *
 * Reine Kulisse: Verlauf, Breite und Höhe der Fahrbahn bleiben wie in roads3d.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import { inkHex } from './inkStyle';
import { at, roadCurves, tangentAt } from './transitGeometry';
import { isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';

/** wie roads3d: halbe Gesamtbreite, Gehweghöhe, Brüstung (Höhe, halbe Dicke) */
const SIDE = 6.75;
const WALK_Y = 0.55;
const RAIL_H = 1.1;
const RAIL_W = 0.35;
/** gewünschter Abstand der Pfeiler */
const SPAN = 11;

const STONE = new THREE.Color(inkHex('#cbbfa6', 0.4));
const STONE_DARK = new THREE.Color(inkHex('#a99d86', 0.4));
const RING = new THREE.Color(inkHex('#e2d8c3', 0.4));
const COPING = new THREE.Color(inkHex('#ddd3bd', 0.4));
const OPENING = new THREE.Color('#2f3438');
const ALGAE = new THREE.Color(inkHex('#6f7556', 0.3));

export interface BridgeRun {
  /** Punkt, Fahrtrichtung (Einheitsvektor) und Querrichtung bei Bruchteil f ∈ [0, 1] der Brücke */
  frame(f: number): { x: number; y: number; tx: number; ty: number; nx: number; ny: number };
  /** Länge über Wasser */
  len: number;
}

/** Brückenstücke aller Straßen: zusammenhängende Abschnitte über dem Fluss (wie roads3d). */
export function bridgeRuns(map: GameMap): BridgeRun[] {
  const geo = geoOf(map);
  const out: BridgeRun[] = [];
  for (const { cv } of roadCurves(map).values()) {
    const N = 400;
    let start = -1;
    for (let i = 0; i <= N + 1; i++) {
      const inside = i <= N && geo.inRiver(((p) => [p.x, p.y] as [number, number])(at(cv, i / N)), 2);
      if (inside && start < 0) start = i;
      if (!inside && start >= 0) {
        const t0 = start / N;
        const t1 = (i - 1) / N;
        start = -1;
        if (t1 <= t0) continue;
        const frame = (f: number) => {
          const t = t0 + (t1 - t0) * f;
          const p = at(cv, t);
          const tg = tangentAt(cv, t);
          const l = Math.hypot(tg.x, tg.y) || 1;
          return { x: p.x, y: p.y, tx: tg.x / l, ty: tg.y / l, nx: -tg.y / l, ny: tg.x / l };
        };
        let len = 0;
        let prev = at(cv, t0);
        for (let k = 1; k <= 20; k++) {
          const p = at(cv, t0 + ((t1 - t0) * k) / 20);
          len += Math.hypot(p.x - prev.x, p.y - prev.y);
          prev = p;
        }
        if (len > 8) out.push({ frame, len });
      }
    }
  }
  return out;
}

/** Laternen an beiden Brückenenden, je eine auf jedem Gehweg; bei langen Brücken auch in der Mitte. */
export function bridgeLampXY(map: GameMap): [number, number][] {
  const out: [number, number][] = [];
  for (const r of bridgeRuns(map)) {
    const fs = [Math.min(0.2, 3 / r.len), 1 - Math.min(0.2, 3 / r.len)];
    if (r.len > 70) fs.push(0.5);
    for (const f of fs) {
      const q = r.frame(f);
      for (const s of [-1, 1]) out.push([q.x + q.nx * 5.9 * s, q.y + q.ny * 5.9 * s]);
    }
  }
  return out;
}

/** Pfeiler, Bögen, Abdeckplatten und Pfeileraufsätze aller Brücken als ein Körper. */
export function buildBridges(map: GameMap, hf: HeightFn): THREE.Object3D | null {
  const runs = bridgeRuns(map);
  if (!runs.length) return null;
  const lift = isFlat(hf) ? 0 : 0.6;
  const pos: number[] = [];
  const col: number[] = [];
  const tmp = new THREE.Color();
  /** Farbe je Ecke: unten am Wasser algengrün und dunkler */
  const shade = (c: THREE.Color, y: number, base: number) => {
    const k = Math.min(1, Math.max(0, (y - base) / 0.9));
    return tmp.copy(ALGAE).lerp(c, 0.35 + 0.65 * k);
  };
  const tri = (a: number[], b: number[], c: number[], color: THREE.Color, base = -1e9) => {
    for (const v of [a, b, c]) {
      pos.push(v[0], v[1], v[2]);
      const k = base > -1e8 ? shade(color, v[1], base) : color;
      col.push(k.r, k.g, k.b);
    }
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], color: THREE.Color, base?: number) => {
    tri(a, b, c, color, base);
    tri(a, c, d, color, base);
  };
  /** Prisma aus einem Grundriss (gegen den Uhrzeigersinn von oben), unten y0, oben je Ecke y1[i] */
  const prism = (foot: number[][], y0: number, y1: number[], color: THREE.Color, base?: number) => {
    const n = foot.length;
    for (let i = 0; i < n; i++) {
      const a = foot[i];
      const b = foot[(i + 1) % n];
      quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1[(i + 1) % n], b[1]], [a[0], y1[i], a[1]], color, base);
    }
    for (let i = 1; i < n - 1; i++)
      tri([foot[0][0], y1[0], foot[0][1]], [foot[i + 1][0], y1[i + 1], foot[i + 1][1]], [foot[i][0], y1[i], foot[i][1]], color);
  };

  for (const r of runs) {
    const nArch = Math.max(2, Math.round(r.len / SPAN));
    // Wasser- bzw. Bodenhöhe unter der Brücke (Fluss am Berg liegt höher)
    const ground = (x: number, z: number) => hf(x, z);
    const deckY = (q: { x: number; y: number }) => hf(q.x, q.y) + lift;

    for (const s of [-1, 1]) {
      // Stirnseite: Steinwand außen vor Seitenwange und Brüstung, mit Bögen zwischen den Pfeilern
      const off = SIDE + RAIL_W + 0.03;
      const offRing = off + 0.04;
      const offOpen = off + 0.08;
      const M = Math.max(8, Math.ceil(r.len / 2));
      for (let i = 0; i < M; i++) {
        const a = r.frame(i / M);
        const b = r.frame((i + 1) / M);
        const ax = a.x + a.nx * off * s, az = a.y + a.ny * off * s;
        const bx = b.x + b.nx * off * s, bz = b.y + b.ny * off * s;
        const ya = deckY(a) + WALK_Y + RAIL_H, yb = deckY(b) + WALK_Y + RAIL_H;
        const ga = ground(ax, az) - 0.4, gb = ground(bx, bz) - 0.4;
        const p = s > 0 ? [[ax, ga, az], [bx, gb, bz], [bx, yb, bz], [ax, ya, az]] : [[bx, gb, bz], [ax, ga, az], [ax, ya, az], [bx, yb, bz]];
        quad(p[0], p[1], p[2], p[3], STONE, Math.min(ga, gb) + 0.4);
        // Abdeckplatte: etwas breiter als die Brüstung, oben heller
        const ci = SIDE - RAIL_W - 0.12, co = off + 0.12;
        const top = (q: typeof a, o: number, y: number) => [q.x + q.nx * o * s, y, q.y + q.ny * o * s];
        const yA = ya + 0.16, yB = yb + 0.16;
        const tA = [top(a, ci, yA), top(a, co, yA)], tB = [top(b, ci, yB), top(b, co, yB)];
        if (s > 0) quad(tA[0], tB[0], tB[1], tA[1], COPING);
        else quad(tA[1], tB[1], tB[0], tA[0], COPING);
        const outer = (q: typeof a, o: number, y: number) => [q.x + q.nx * o * s, y, q.y + q.ny * o * s];
        if (s > 0) quad(outer(a, co, ya - 0.02), outer(b, co, yb - 0.02), outer(b, co, yB), outer(a, co, yA), COPING);
        else quad(outer(b, co, yb - 0.02), outer(a, co, ya - 0.02), outer(a, co, yA), outer(b, co, yB), COPING);
      }
      // Bögen: flacher Korbbogen je Feld zwischen zwei Pfeilern
      for (let k = 0; k < nArch; k++) {
        const f0 = k / nArch, f1 = (k + 1) / nArch;
        const half = (r.len * (f1 - f0)) / 2 - 1.2;
        if (half < 2) continue;
        const mid = r.frame((f0 + f1) / 2);
        const mx = mid.x, mz = mid.y;
        const base = ground(mx + mid.nx * off * s, mz + mid.ny * off * s);
        const crown = deckY(mid) + WALK_Y + 0.35 - base;
        const pt = (u: number, h: number, o: number) => [mx + mid.tx * u + mid.nx * o * s, base + h, mz + mid.ty * u + mid.ny * o * s];
        const SEG = 14;
        for (const [o, w, hh, c] of [[offRing, half + 0.55, crown + 0.45, RING], [offOpen, half, crown, OPENING]] as const) {
          const centre = pt(0, 0, o);
          for (let j = 0; j < SEG; j++) {
            const a0 = (j / SEG) * Math.PI, a1 = ((j + 1) / SEG) * Math.PI;
            const p0 = pt(Math.cos(a0) * w, Math.sin(a0) ** 0.7 * hh, o);
            const p1 = pt(Math.cos(a1) * w, Math.sin(a1) ** 0.7 * hh, o);
            if (s > 0) tri(centre, p1, p0, c);
            else tri(centre, p0, p1, c);
          }
        }
      }
      // Pfeiler mit Wellenbrecher (innen) und Pfeileraufsatz auf der Brüstung (innen wie an den Enden)
      for (let k = 0; k <= nArch; k++) {
        const q = r.frame(k / nArch);
        const P = (u: number, o: number) => [q.x + q.tx * u + q.nx * o * s, q.y + q.ty * u + q.ny * o * s];
        const dY = deckY(q);
        if (k > 0 && k < nArch) {
          const g = ground(q.x + q.nx * (SIDE + 1.5) * s, q.y + q.ny * (SIDE + 1.5) * s) - 0.4;
          const w = 1.2;
          const foot = [P(-w, SIDE - 1), P(w, SIDE - 1), P(w, off + 0.6), P(0, off + 2.8), P(-w, off + 0.6)];
          const ord = s > 0 ? foot : [...foot].reverse();
          const yTop = dY + WALK_Y + 0.15;
          const hs = s > 0 ? [yTop, yTop, yTop - 0.25, yTop - 0.75, yTop - 0.25] : [yTop - 0.25, yTop - 0.75, yTop - 0.25, yTop, yTop];
          prism(ord, g, hs, STONE_DARK, g + 0.4);
        }
        // Aufsatz: etwas breiter und höher als die Brüstung, mit Deckplatte
        const u0 = k === 0 ? 0.2 : -0.9, u1 = k === nArch ? -0.2 : 0.9;
        const b0 = SIDE - RAIL_W - 0.25, b1 = off + 0.18;
        const foot = [P(u0, b0), P(u1, b0), P(u1, b1), P(u0, b1)];
        const ord = s > 0 ? foot : [...foot].reverse();
        const y0 = dY + WALK_Y;
        const y1 = y0 + RAIL_H + 0.55;
        prism(ord, y0, [y1, y1, y1, y1], STONE);
        const capFoot = [P(u0 - 0.15, b0 - 0.15), P(u1 + 0.15, b0 - 0.15), P(u1 + 0.15, b1 + 0.15), P(u0 - 0.15, b1 + 0.15)];
        prism(s > 0 ? capFoot : [...capFoot].reverse(), y1, [y1 + 0.18, y1 + 0.18, y1 + 0.18, y1 + 0.18], COPING);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.name = 'bridges';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
