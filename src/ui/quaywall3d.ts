/**
 * Kaimauern an den gemauerten Kanälen (Nebelhafen) und am Fluss, wo er durch Altstadt, Gründerzeit-,
 * Kanal- oder Industrieviertel fließt (sonst bleibt das Ufer natürlich mit Schilf): an beiden Ufern ein Band aus Granit-Kantensteinen,
 * das leicht über das Wasser vorkragt, mit einer dunklen, nassen Quadermauer zum Wasser hin. Wo eine
 * Straße den Kanal quert, bleibt das Band offen (die Fahrbahn liegt darüber). Nur Kulisse.
 */
import * as THREE from 'three';
import { geoOf, riverCenterY, riverHalfWidth } from '../game';
import type { GameMap } from '../game';
import { at, roadCurves } from './transitGeometry';
import type { HeightFn } from './terrain3d';

/** halbe Breite des Wasserbands (wie im Stadtplan: 9,5 breit) */
const WATER = 4.75;
/** Kantenstein: Innenkante etwas über dem Wasser, Außenkante, Oberkante */
const IN = 4.45;
const OUT = 5.7;
const TOP = 0.5;
/** Mauerfuß unter dem Wasserspiegel */
const FOOT = -0.6;
/** Straßen: bis hierher reicht das Band unter den Gehweg (roads3d SIDE 6,75, Seitenwange bis 0,6 tief) */
const ROAD_CLEAR = 5.6;
const STEP = 1.2;

const STONE_FRAG = `
float qh(float n) { return fract(sin(n * 78.233) * 43758.5453); }
vec3 quayStone(vec3 w, float along, vec3 base) {
  // Oberseite: Kantensteine 1,1–1,7 lang mit feinen Fugen; Mauer: Quader in Lagen zu 0,32
  float top = step(0.5, w.y);
  float row = top > 0.5 ? 0.0 : floor((w.y + 2.0) / 0.32);
  float fy = top > 0.5 ? 0.5 : fract((w.y + 2.0) / 0.32);
  float len = top > 0.5 ? 1.1 + qh(floor(along / 1.4)) * 0.6 : 0.7 + qh(row + 2.3) * 0.35;
  float al = along + qh(row) * 5.0;
  float fx = fract(al / len);
  float cell = floor(al / len);
  float joint = min(min(fy, 1.0 - fy) * 0.32, min(fx, 1.0 - fx) * len);
  float tone = 0.8 + qh(cell * 1.31 + row * 17.7) * 0.32;
  vec3 c = base * tone;
  // Mauer zum Wasser hin dunkel und nass, mit grünem Algensaum knapp über dem Wasser
  float wall = 1.0 - top;
  c = mix(c, c * vec3(0.55, 0.6, 0.55), wall);
  c = mix(c, vec3(0.16, 0.22, 0.13), wall * (1.0 - smoothstep(0.02, 0.2, w.y)) * 0.7);
  return mix(c * 0.42, c, smoothstep(0.03, 0.08, joint));
}`;

interface Pt { x: number; z: number; nx: number; nz: number; along: number }

export function canalQuays(map: GameMap, hf: HeightFn): THREE.Object3D[] {
  const geo = geoOf(map);
  if (!geo.canals.length) return [];
  // Straßenpunkte, an denen das Band offen bleibt
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 2));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  const onRoad = (x: number, y: number) => road.some(([px, py]) => Math.abs(px - x) < ROAD_CLEAR && Math.abs(py - y) < ROAD_CLEAR && Math.hypot(px - x, py - y) < ROAD_CLEAR);
  // an der Mündung in Fluss oder Meer endet die Mauer
  const open = (x: number, y: number) => geo.inRiver?.([x, y], 1) || geo.inSea?.([x, y]);
  /** liegt der Punkt in einem anderen Kanal (Einmündung)? */
  const inOtherCanal = (x: number, y: number, self: number) =>
    geo.canals.some((c, i) => {
      if (i === self) return false;
      for (let k = 0; k < c.length - 1; k++) {
        const [ax, ay] = c[k];
        const [bx, by] = c[k + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < WATER + 0.3) return true;
      }
      return false;
    });

  const runs: Pt[][] = [];
  geo.canals.forEach((c, ci) => {
    // Mittellinie fein abtasten
    const mid: [number, number][] = [];
    for (let k = 0; k < c.length - 1; k++) {
      const [ax, ay] = c[k];
      const [bx, by] = c[k + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP));
      for (let j = 0; j < n; j++) mid.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
    }
    mid.push(c[c.length - 1]);
    // Knicke weich: Normale aus gemittelter Richtung über einige Punkte
    for (const side of [-1, 1]) {
      let run: Pt[] = [];
      let along = 0;
      const flush = () => {
        if (run.length >= 3) runs.push(run);
        run = [];
      };
      for (let i = 0; i < mid.length; i++) {
        const a = mid[Math.max(0, i - 3)];
        const b = mid[Math.min(mid.length - 1, i + 3)];
        const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (-(b[1] - a[1]) / dl) * side;
        const nz = ((b[0] - a[0]) / dl) * side;
        const [mx, my] = mid[i];
        const ex = mx + nx * WATER;
        const ey = my + nz * WATER;
        if (i > 0) along += Math.hypot(mx - mid[i - 1][0], my - mid[i - 1][1]);
        const inside = ex > 1 && ey > 1 && ex < map.width - 1 && ey < map.height - 1;
        const ok = inside && !onRoad(ex, ey) && !open(ex + nx * 1.2, ey + nz * 1.2) && !inOtherCanal(mx + nx * (OUT + 0.3), my + nz * (OUT + 0.3), ci);
        if (!ok) {
          flush();
          continue;
        }
        run.push({ x: mx, z: my, nx, nz, along });
      }
      flush();
    }
  });

  // Fluss (nur Nebelhafen): Ufer bei y = Mitte ± halbe Breite; gespeichert wird ein gedachter
  // Mittelpunkt WATER landeinwärts vor der Uferkante, damit dieselben Abstände gelten wie am Kanal
  if (geo.id === 'nebelhafen') {
    const URBAN = new Set(['altstadt', 'blockrand', 'kanal', 'industrie']);
    const urbanAt = (x: number, y: number) => {
      let n = 0;
      for (let k = 0; k < 5; k++) {
        const a = (k / 4) * Math.PI * 2;
        const r = k === 4 ? 0 : 26;
        if (URBAN.has(geo.districtAt([x + Math.cos(a) * r, y + Math.sin(a) * r]).style)) n++;
      }
      return n >= 3;
    };
    const inCanal = (x: number, y: number) => inOtherCanal(x, y, -1);
    for (const side of [-1, 1]) {
      const edge = (x: number) => riverCenterY(x) + side * riverHalfWidth(x);
      let run: Pt[] = [];
      let along = 0;
      const flush = () => {
        if (run.length >= 3) runs.push(run);
        run = [];
      };
      for (let x = 0; x <= map.width; x += STEP) {
        const ey = edge(x);
        const tx = 2 * STEP;
        const ty = edge(x + STEP) - edge(x - STEP);
        const tl = Math.hypot(tx, ty);
        // Normale vom Wasser weg
        let nx = -ty / tl;
        let nz = tx / tl;
        if (nz * side < 0) {
          nx = -nx;
          nz = -nz;
        }
        if (x > 0) along += Math.hypot(STEP, ey - edge(x - STEP));
        const lx = x + nx * 8;
        const ly = ey + nz * 8;
        const inside = x > 1 && ey > 1 && x < map.width - 1 && ey < map.height - 1;
        const ok = inside && !onRoad(x, ey) && !geo.inSea?.([x + nx * (OUT + 1), ey + nz * (OUT + 1)]) && !inCanal(x + nx * (OUT + 0.3), ey + nz * (OUT + 0.3)) && urbanAt(lx, ly);
        if (!ok) {
          flush();
          continue;
        }
        run.push({ x: x - nx * WATER, z: ey - nz * WATER, nx, nz, along });
      }
      flush();
    }
  }
  if (!runs.length) return [];

  const pos: number[] = [];
  const al: number[] = [];
  const tri = (p: number[][], l: number[]) => {
    for (const v of p) pos.push(...v);
    al.push(...l);
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], la: number, lb: number) =>
    tri([a, b, c, a, c, d], [la, lb, lb, la, lb, la]);
  for (const run of runs) {
    const P = (p: Pt, d: number, y: number) => [p.x + p.nx * d, hf(p.x + p.nx * d, p.z + p.nz * d) + y, p.z + p.nz * d];
    for (let i = 0; i < run.length - 1; i++) {
      const p = run[i];
      const q = run[i + 1];
      // Oberseite (Kantensteine), Mauer zum Wasser, Außenkante zum Pflaster
      quad(P(p, IN, TOP), P(p, OUT, TOP), P(q, OUT, TOP), P(q, IN, TOP), p.along, q.along);
      quad(P(p, IN, FOOT), P(p, IN, TOP), P(q, IN, TOP), P(q, IN, FOOT), p.along, q.along);
      quad(P(p, OUT, TOP), P(p, OUT, 0), P(q, OUT, 0), P(q, OUT, TOP), p.along, q.along);
    }
    // Stirnseiten an den Enden (z. B. unter der Straße)
    for (const [w, s] of [[run[0], 1], [run[run.length - 1], -1]] as const) {
      const a = P(w, IN, FOOT);
      const b = P(w, OUT, FOOT);
      const c = P(w, OUT, TOP);
      const d = P(w, IN, TOP);
      if (s > 0) quad(a, b, c, d, w.along, w.along + 1.2);
      else quad(b, a, d, c, w.along, w.along + 1.2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(al, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ color: '#a39d90', side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlong;\nvarying vec3 vQuay;\nvarying float vQuayAl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQuay = position;\nvQuayAl = aAlong;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vQuay;\nvarying float vQuayAl;\n' + STONE_FRAG)
      .replace(
        '#include <color_fragment>',
        // Oberseite: höher als 0,44 (Kante 0,5)
        '#include <color_fragment>\ndiffuseColor.rgb = quayStone(vec3(vQuay.x, vQuay.y > 0.44 ? 1.0 : vQuay.y, vQuay.z), vQuayAl, diffuseColor.rgb);',
      );
  };
  mat.customProgramCacheKey = () => 'kaimauer';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'kaimauern';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return [mesh];
}
