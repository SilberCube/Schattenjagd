/**
 * Trockenmauern an Bergstraßen (nur auf Karten mit Gelände, z. B. Felsenburg): wo der Hang quer zur
 * Straße steil abfällt, säumt eine niedrige Bruchsteinmauer die Talseite. Das Steinmuster (unregelmäßige
 * Lagen mit dunklen Fugen) rechnet der Shader aus den Weltkoordinaten. Straßen selbst bleiben unverändert.
 */
import * as THREE from 'three';
import { geoOf, inWaterOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox } from './cityGenerator';
import { at, roadCurves } from './transitGeometry';
import { isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';

/** wie roads3d: halbe Gesamtbreite mit Gehweg, Fahrbahnhöhe, Anhebung am Hang, Kreuzungsplätze */
const SIDE = 6.75;
const ROAD_Y = 0.3;
const LIFT = 0.6;
const PLAZA = 10;
/** ab diesem Quergefälle (Höhe je Einheit) bekommt die Talseite eine Mauer */
const STEEP = 0.26;
const SEG = 2.4;

const STONE_FRAG = `
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec3 dryStone(vec2 w, vec3 base) {
  // Lagen 0,36 hoch, Steine 0,55–1,05 lang, jede Lage versetzt (w.x = Lauflänge, w.y = Höhe)
  float row = floor(w.y / 0.36);
  float fy = fract(w.y / 0.36);
  float al = w.x + h1(row) * 7.0;
  float len = 0.55 + h1(row + 3.1) * 0.5;
  float cell = floor(al / len);
  float fx = fract(al / len);
  float joint = min(min(fy, 1.0 - fy) * 0.36, min(fx, 1.0 - fx) * len);
  float tone = 0.82 + h1(cell * 1.7 + row * 13.1) * 0.3;
  vec3 c = base * tone;
  // Fugen dunkel, Steinkanten leicht gerundet
  return mix(c * 0.45, c, smoothstep(0.015, 0.06, joint));
}`;

interface WallPt { x: number; z: number; y0: number; y1: number; nx: number; nz: number }

export function dryWalls(map: GameMap, hf: HeightFn, boxes: CityBox[]): THREE.Object3D[] {
  if (isFlat(hf)) return [];
  const geo = geoOf(map);
  const runs: WallPt[][] = [];
  const nearHouse = (x: number, y: number) =>
    boxes.some((b) => Math.abs(b.cx - x) < 24 && Math.abs(b.cy - y) < 24 && Math.hypot(b.cx - x, b.cy - y) < Math.max(b.w, b.d) / 2 + 6);
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.1;
    const n = Math.max(2, Math.ceil(len / SEG));
    let run: WallPt[] = [];
    let runSide = 0;
    const flush = () => {
      if (run.length >= 3) runs.push(run);
      run = [];
    };
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p = at(cv, t);
      const q = at(cv, Math.min(1, t + 0.01));
      const o = at(cv, Math.max(0, t - 0.01));
      const dl = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const nx = -(q.y - o.y) / dl;
      const ny = (q.x - o.x) / dl;
      const cross = (hf(p.x + nx * 10, p.y + ny * 10) - hf(p.x - nx * 10, p.y - ny * 10)) / 20;
      // Talseite: dort, wo es tiefer liegt
      const side = cross > 0 ? -1 : 1;
      const wx = p.x + nx * side * (SIDE + 0.45);
      const wy = p.y + ny * side * (SIDE + 0.45);
      const ok =
        Math.abs(cross) >= STEEP &&
        Math.hypot(p.x - cv.a.x, p.y - cv.a.y) > PLAZA + 3 && Math.hypot(p.x - cv.b.x, p.y - cv.b.y) > PLAZA + 3 &&
        !inWaterOf(geo, [wx, wy], 2) && !nearHouse(wx, wy);
      if (!ok || (run.length && side !== runSide)) flush();
      if (!ok) continue;
      runSide = side;
      const ex = p.x + nx * side * SIDE;
      const ey = p.y + ny * side * SIDE;
      run.push({
        x: wx, z: wy,
        // Oberkante gut 0,8 über dem Gehweg, Fuß unter dem tieferen Gelände
        y1: hf(ex, ey) + LIFT + ROAD_Y + 0.85,
        y0: Math.min(hf(wx, wy), hf(ex, ey)) - 0.4,
        nx: nx * side, nz: ny * side,
      });
    }
    flush();
  }
  if (!runs.length) return [];
  // Durchgehendes Band je Abschnitt: Außen- und Innenseite, Krone, Stirnseiten; aAlong = Lauflänge fürs Steinmuster
  const pos: number[] = [];
  const along: number[] = [];
  const T = 0.4;
  const quad = (a: number[], b: number[], c: number[], d: number[], la: number, lb: number) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    along.push(la, lb, lb, la, lb, la);
  };
  for (const run of runs) {
    let l = 0;
    for (let i = 0; i < run.length - 1; i++) {
      const p = run[i];
      const q = run[i + 1];
      const l2 = l + Math.hypot(q.x - p.x, q.z - p.z);
      const out = (w: WallPt, y: number, d: number) => [w.x + w.nx * d, y, w.z + w.nz * d];
      quad(out(p, p.y0, T), out(q, q.y0, T), out(q, q.y1, T), out(p, p.y1, T), l, l2);
      quad(out(q, q.y0, -T), out(p, p.y0, -T), out(p, p.y1, -T), out(q, q.y1, -T), l2, l);
      quad(out(p, p.y1, T), out(q, q.y1, T), out(q, q.y1, -T), out(p, p.y1, -T), l, l2);
      l = l2;
    }
    for (const [w, sgn] of [[run[0], 1], [run[run.length - 1], -1]] as const) {
      const o = (y: number, d: number) => [w.x + w.nx * d, y, w.z + w.nz * d];
      if (sgn > 0) quad(o(w.y0, -T), o(w.y0, T), o(w.y1, T), o(w.y1, -T), 0, 0.8);
      else quad(o(w.y0, T), o(w.y0, -T), o(w.y1, -T), o(w.y1, T), 0, 0.8);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ color: '#968d7c', side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlong;\nvarying vec2 vStone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = vec2(aAlong, position.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStone;\n' + STONE_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = dryStone(vStone, diffuseColor.rgb);');
  };
  mat.customProgramCacheKey = () => 'trockenmauer';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'trockenmauern';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return [mesh];
}
