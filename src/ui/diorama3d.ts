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
/** Gesteinsbänke von oben nach unten: Sandstein, Kalk, Mergel, Schiefer … (je Bank eine Farbe, laufen um die Platte) */
const STRATA = ['#a38f72', '#b3a88f', '#8c8273', '#9e8a6c', '#7a7268', '#aaa08a', '#6f675e'].map(C);
/** Fuge zwischen zwei Bänken (dunkel, schmal) */
const SEAM = C('#5e564b');
const GRASS_LIP = C('#6d7d3c');
/** Sockelleiste aus dunklem Holz unten am Schnitt */
const MOLDING = C('#6e5136');
const MOLDING_TOP = C('#a88660');
/** Leiste: Überstand nach außen und Höhe */
const MOLD_OUT = 1.4;
const MOLD_H = 2.2;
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
      // o: Versatz nach außen (überhängende Grasnarbe)
      const rows: { y: number; color: THREE.Color; o?: number }[] = [];
      if (wet) {
        const bed = top - WATER_DEPTH + wave(u, 1) * 1.2;
        rows.push({ y: top, color: WATER_TOP }, { y: bed + 0.4, color: WATER_DEEP }, { y: bed, color: MUD }, { y: bed - 1.2, color: MUD }, { y: bed - 3, color: CLAY });
      } else {
        const soil = 0.6 + wave(u, 2) * 0.6;
        const loam = soil + 1.6 + wave(u, 3) * 2.2;
        const clay = loam + 2.5 + wave(u, 4) * 3.5;
        // Grasnarbe: hängt etwas über die Kante, darunter Wurzelfilz
        const lip = 0.35 + wave(u * 1.7, 8) * 0.45;
        rows.push(
          { y: top + 0.1, color: GRASS_LIP, o: lip },
          { y: top - 0.45, color: GRASS, o: lip * 0.8 },
          { y: top - 0.75, color: TOPSOIL, o: 0 },
          { y: top - soil - 0.4, color: TOPSOIL },
          { y: top - loam, color: LOAM },
          { y: top - clay, color: CLAY },
        );
      }
      // darunter Fels in sieben Bänken bis zur Leiste (gleiche Zahl je Spalte, damit die Bänke durchlaufen);
      // die Dicke jeder Bank schwankt langsam entlang des Randes, so keilen Bänke aus und schwellen an
      const rockTop = rows[rows.length - 1].y - 1.2;
      const floor = DIORAMA_BOTTOM + MOLD_H;
      const wts = STRATA.map((_, r) => 0.35 + wave(u * 0.12 + r * 5.3, 20 + r) * 1.3);
      const sum = wts.reduce((a, b) => a + b, 0);
      let acc = 0;
      for (let r = 0; r < STRATA.length; r++) {
        const yy = rockTop + (floor - rockTop) * (acc / sum) + (r ? (wave(u * 0.8 + r * 3.1, 5 + r) - 0.5) * 0.9 : 0);
        acc += wts[r];
        // Fuge: oben die Bank darüber, ein schmaler dunkler Strich, dann die neue Bank
        const above = r === 0 ? CLAY : STRATA[r - 1];
        rows.push({ y: yy + 0.22, color: above }, { y: yy + 0.12, color: SEAM }, { y: yy, color: STRATA[r] });
      }
      rows.push({ y: floor, color: STRATA[STRATA.length - 1] });
      const row: number[] = [];
      for (const [r, src] of rows.entries()) {
        const yy = Math.max(DIORAMA_BOTTOM, Math.min(top, src.y));
        c.copy(src.color);
        // Gesteinskörnung und nach unten etwas dunkler
        c.multiplyScalar(0.9 + wave(u * 2.3 + r * 7.7, 7) * 0.16);
        c.multiplyScalar(1 - 0.12 * Math.min(1, (top - yy) / 30));
        row.push(pos.length / 3);
        const o = src.o ?? 0;
        pos.push(x + s.nx * o, yy, y + s.nz * o);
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
    // Sockelleiste: senkrechte Holzfläche, oben eine Fase zurück zur Schnittfläche; an den Ecken
    // um den Überstand verlängert, damit sie sich treffen
    const ox = s.nx * MOLD_OUT;
    const oz = s.nz * MOLD_OUT;
    const ax = s.x0 - s.dx * MOLD_OUT + ox;
    const az = s.y0 - s.dy * MOLD_OUT + oz;
    const bx = s.x0 + s.dx * (s.len + MOLD_OUT) + ox;
    const bz = s.y0 + s.dy * (s.len + MOLD_OUT) + oz;
    const quad = (p: number[][], color: THREE.Color, n: number[]) => {
      const i0 = pos.length / 3;
      for (const v of p) {
        pos.push(v[0], v[1], v[2]);
        col.push(color.r, color.g, color.b);
        nrm.push(n[0], n[1], n[2]);
      }
      idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    };
    const lo = DIORAMA_BOTTOM;
    const hi = DIORAMA_BOTTOM + MOLD_H - 0.6;
    // Fläche nach außen (Reihenfolge wie die Schnittflächen: oben/unten, entlang)
    quad([[ax, hi, az], [ax, lo, az], [bx, lo, bz], [bx, hi, bz]], MOLDING, [s.nx, 0, s.nz]);
    // Fase: von der Oberkante der Leiste schräg zurück an die Wand
    const ix = s.x0 - s.dx * MOLD_OUT;
    const iz = s.y0 - s.dy * MOLD_OUT;
    const jx = s.x0 + s.dx * (s.len + MOLD_OUT);
    const jz = s.y0 + s.dy * (s.len + MOLD_OUT);
    const k = Math.SQRT1_2;
    quad([[ix, DIORAMA_BOTTOM + MOLD_H, iz], [ax, hi, az], [bx, hi, bz], [jx, DIORAMA_BOTTOM + MOLD_H, jz]], MOLDING_TOP, [s.nx * k, k, s.nz * k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // etwas Eigenhelligkeit: die sonnenabgewandten Seiten sollen nicht schwarz absaufen (Raumlicht am Schreibtisch)
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.3;',
    );
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'diorama';
  // keine Schatten empfangen: auf der senkrechten Fläche gäbe das streifige Schattenakne
  mesh.receiveShadow = false;
  return mesh;
}
