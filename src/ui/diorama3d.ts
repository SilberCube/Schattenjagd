/**
 * Diorama-Schnittkante: Die Modellstadt ist am Kartenrand sauber abgeschnitten wie ein Stück
 * Landschaft auf dem Schreibtisch – man sieht im Querschnitt die Grasnarbe, Mutterboden, Lehm,
 * geschichteten Fels und, wo der Rand durchs Wasser geht, das Wasser selbst mit dem Grund darunter.
 * Ein Körper mit Eckfarben (ein Zeichenaufruf), einmal beim Aufbau berechnet.
 */
import * as THREE from 'three';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';

/** Unterkante des Schnitts (dort liegt die Modellplatte) */
export const DIORAMA_BOTTOM = -22;
/** Wassertiefe im Querschnitt */
const WATER_DEPTH = 5;
/** Abstand der Stützstellen entlang des Randes */
const STEP = 3;

function hash(x: number, k: number): number {
  const s = Math.sin(x * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Weiches 1D-Rauschen entlang des Randes (für wellige Schichtgrenzen). */
function wave(u: number, k: number): number {
  const i = Math.floor(u);
  const f = u - i;
  const t = f * f * (3 - 2 * f);
  return hash(i, k) * (1 - t) + hash(i + 1, k) * t;
}

const C = (hex: string) => new THREE.Color(hex);
const GRASS = C('#5b6b33');
const TOPSOIL = C('#3e2c1d');
const LOAM = C('#7a5a3a');
const CLAY = C('#9a7550');
const ROCK_A = C('#7d776d');
const ROCK_B = C('#9c968a');
const WATER_TOP = C('#3f6f74');
const WATER_DEEP = C('#1f3f48');
const MUD = C('#4a3b2c');

/**
 * Baut die vier Schnittflächen. `isWater(x, y)`: liegt dieser Randpunkt im Wasser?
 */
export function buildDiorama(map: GameMap, hf: HeightFn, isWater: (x: number, y: number) => boolean): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const W = map.width;
  const H = map.height;
  // Seiten: Startpunkt, Richtung, Länge, Normale (nach außen)
  const sides: { x0: number; y0: number; dx: number; dy: number; len: number; nx: number; nz: number }[] = [
    { x0: 0, y0: H, dx: 1, dy: 0, len: W, nx: 0, nz: 1 }, // Süden
    { x0: W, y0: H, dx: 0, dy: -1, len: H, nx: 1, nz: 0 }, // Osten
    { x0: W, y0: 0, dx: -1, dy: 0, len: W, nx: 0, nz: -1 }, // Norden
    { x0: 0, y0: 0, dx: 0, dy: 1, len: H, nx: -1, nz: 0 }, // Westen
  ];
  const c = new THREE.Color();
  for (const [si, s] of sides.entries()) {
    const n = Math.ceil(s.len / STEP);
    let prevRow: number[] | null = null;
    for (let i = 0; i <= n; i++) {
      const t = Math.min(s.len, i * STEP);
      const x = s.x0 + s.dx * t;
      const y = s.y0 + s.dy * t;
      // den Rand minimal nach innen abtasten (genau auf der Kante liegt manchmal Küste)
      const wet = isWater(x - s.nx * 1.5, y - s.nz * 1.5);
      const top = wet ? 0 : hf(x, y);
      const u = (si * 10000 + t) / 9;
      // Schichtgrenzen (Tiefe unter der Oberkante), leicht wellig
      const rows: { y: number; color: THREE.Color }[] = [];
      if (wet) {
        const bed = top - WATER_DEPTH + wave(u, 1) * 1.2;
        rows.push({ y: top, color: WATER_TOP }, { y: bed + 0.4, color: WATER_DEEP }, { y: bed, color: MUD }, { y: bed - 1.2, color: MUD }, { y: bed - 3, color: CLAY });
      } else {
        const soil = 0.6 + wave(u, 2) * 0.6;
        const loam = soil + 1.6 + wave(u, 3) * 2.2;
        const clay = loam + 2.5 + wave(u, 4) * 3.5;
        rows.push({ y: top, color: GRASS }, { y: top - 0.35, color: TOPSOIL }, { y: top - soil, color: TOPSOIL }, { y: top - loam, color: LOAM }, { y: top - clay, color: CLAY });
      }
      // darunter Fels in zehn Bänken bis zur Platte (gleiche Zahl je Spalte, damit die Bänke durchlaufen)
      const rockTop = rows[rows.length - 1].y - 1.2;
      // jede Bankgrenze doppelt (oben die Farbe der Bank darüber, darunter die neue): scharfe Fugen
      for (let r = 0; r < 10; r++) {
        const f = r / 10;
        const yy = rockTop + (DIORAMA_BOTTOM - rockTop) * f + (r ? (wave(u * 0.6 + r * 3.1, 5 + r) - 0.5) * 1.6 : 0);
        rows.push({ y: yy + 0.05, color: r === 0 ? CLAY : r % 2 ? ROCK_B : ROCK_A }, { y: yy, color: r % 2 ? ROCK_A : ROCK_B });
      }
      rows.push({ y: DIORAMA_BOTTOM, color: ROCK_A });
      const row: number[] = [];
      for (const [r, src] of rows.entries()) {
        const yy = Math.max(DIORAMA_BOTTOM, Math.min(top, src.y));
        c.copy(src.color);
        // Gesteinskörnung und nach unten etwas dunkler
        c.multiplyScalar(0.9 + wave(u * 2.3 + r * 7.7, 7) * 0.16);
        c.multiplyScalar(1 - 0.25 * Math.min(1, (top - yy) / 30));
        row.push(pos.length / 3);
        pos.push(x, yy, y);
        col.push(c.r, c.g, c.b);
        // senkrechte Schnittfläche: Normale waagrecht nach außen (berechnete Normalen kippen an den
        // doppelten Fugenreihen und machen Flecken)
        nrm.push(s.nx, 0, s.nz);
      }
      if (prevRow) {
        for (let r = 0; r < row.length - 1; r++) {
          const a = prevRow[r];
          const b = row[r];
          const a2 = prevRow[r + 1];
          const b2 = row[r + 1];
          idx.push(a, a2, b, b, a2, b2);
        }
      }
      prevRow = row;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'diorama';
  // keine Schatten empfangen: auf der senkrechten Fläche gäbe das streifige Schattenakne
  mesh.receiveShadow = false;
  return mesh;
}
