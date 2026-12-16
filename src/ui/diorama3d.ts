/**
 * Diorama-Schnittkante: Die Modellstadt steht wie ein Sammlerstück auf einem Holzsockel. Am Kartenrand
 * sieht man oben einen schmalen Querschnitt (Grasnarbe, Mutterboden, Lehm bzw. Wasser mit Grund), darunter
 * einen gemaserten Nussbaum-Sockel mit Deckleiste und Fußprofil; vorne ein Messingschild mit dem Kartennamen.
 * Schnitt und Sockel sind ein Körper mit Eckfarben (ein Zeichenaufruf), das Schild ein kleiner Zusatz.
 */
import * as THREE from 'three';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';

/** Unterkante des Sockels (dort liegt die Modellplatte) */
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
const LOAM = C('#6e5034');
const CLAY = C('#86653f');
const GRASS_LIP = C('#6d7d3c');
const WATER_TOP = C('#3f6f74');
const WATER_DEEP = C('#1f3f48');
const MUD = C('#4a3b2c');
/** Nussbaum: Grundton, dunkle Maserlinien, helle Kanten */
const WOOD = C('#6b4528');
const WOOD_DARK = C('#3b2414');
const WOOD_EDGE = C('#8a5f3a');
/** Abstand der Sockel-Hauptfläche nach außen (dort sitzt das Schild) */
const PLINTH_FACE = 1.1;

/** Sockelprofil (Abstand nach außen, Höhe) von oben nach unten */
function plinthProfile(wt: number): { o: number; y: number }[] {
  const ft = DIORAMA_BOTTOM + 2.2;
  return [
    { o: 0, y: wt },
    { o: 0.9, y: wt }, // Deckleiste oben
    { o: 1.3, y: wt - 0.4 }, // Fase
    { o: 1.3, y: wt - 0.9 },
    { o: PLINTH_FACE, y: wt - 1.1 }, // Schattenfuge unter der Deckleiste
    { o: PLINTH_FACE, y: ft + 0.6 }, // Hauptfläche
    { o: 1.5, y: ft + 0.2 }, // Fußprofil
    { o: 1.8, y: ft },
    { o: 1.8, y: DIORAMA_BOTTOM },
  ];
}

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
  // Randhöhen vorab: die Oberkante des Holzsockels ist eine waagrechte Linie unter dem tiefsten Randpunkt
  const tops = sides.map((s) => {
    const n = Math.ceil(s.len / STEP);
    const arr: { top: number; wet: boolean }[] = [];
    for (let i = 0; i <= n; i++) {
      const t = Math.min(s.len, i * STEP);
      const x = s.x0 + s.dx * t;
      const y = s.y0 + s.dy * t;
      // den Rand minimal nach innen abtasten (genau auf der Kante liegt manchmal Küste)
      const wet = isWater(x - s.nx * 1.5, y - s.nz * 1.5);
      arr.push({ top: wet ? 0 : hf(x, y), wet });
    }
    return arr;
  });
  let low = 0;
  for (const a of tops) for (const p of a) if (!p.wet) low = Math.min(low, p.top);
  const woodTop = Math.max(DIORAMA_BOTTOM + 8, Math.min(-WATER_DEPTH - 2.6, low - 3.2));

  const c = new THREE.Color();
  for (const [si, s] of sides.entries()) {
    const n = Math.ceil(s.len / STEP);
    let prevRow: number[] | null = null;
    for (let i = 0; i <= n; i++) {
      const t = Math.min(s.len, i * STEP);
      const x = s.x0 + s.dx * t;
      const y = s.y0 + s.dy * t;
      const { top, wet } = tops[si][i];
      const u = (si * 10000 + t) / 9;
      // Schichtgrenzen (Tiefe unter der Oberkante), leicht wellig; o: Versatz nach außen (überhängende Grasnarbe)
      const rows: { y: number; color: THREE.Color; o?: number }[] = [];
      if (wet) {
        const bed = top - WATER_DEPTH + wave(u, 1) * 1.2;
        rows.push({ y: top, color: WATER_TOP }, { y: bed + 0.4, color: WATER_DEEP }, { y: bed, color: MUD }, { y: bed - 1.2, color: MUD });
      } else {
        const soil = 0.6 + wave(u, 2) * 0.6;
        const loam = soil + 1.2 + wave(u, 3) * 1.2;
        const lip = 0.35 + wave(u * 1.7, 8) * 0.45;
        rows.push(
          { y: top + 0.1, color: GRASS_LIP, o: lip },
          { y: top - 0.45, color: GRASS, o: lip * 0.8 },
          { y: top - 0.75, color: TOPSOIL, o: 0 },
          { y: top - soil - 0.4, color: TOPSOIL },
          { y: top - loam, color: LOAM },
          { y: top - loam - 0.4, color: CLAY },
        );
      }
      // bis zur Sockelkante auffüllen (gleiche Reihenzahl je Spalte, sonst passen die Bänder nicht)
      if (wet) rows.push({ y: woodTop + 1, color: MUD }, { y: woodTop + 0.5, color: CLAY });
      rows.push({ y: woodTop, color: CLAY });
      const row: number[] = [];
      for (const [r, src] of rows.entries()) {
        const yy = Math.max(woodTop, Math.min(top + 0.1, src.y));
        c.copy(src.color);
        c.multiplyScalar(0.9 + wave(u * 2.3 + r * 7.7, 7) * 0.16);
        row.push(pos.length / 3);
        const o = src.o ?? 0;
        pos.push(x + s.nx * o, yy, y + s.nz * o);
        col.push(c.r, c.g, c.b);
        // senkrechte Schnittfläche: Normale waagrecht nach außen
        nrm.push(s.nx, 0, s.nz);
      }
      if (prevRow && prevRow.length === row.length) {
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

    // Holzsockel: Profilbänder entlang der Seite, an den Ecken um den eigenen Überstand verlängert
    // (Gehrung); senkrechte Flächen in feine Reihen geteilt, damit die Maserung als Eckfarben läuft
    const prof = plinthProfile(woodTop);
    for (let p = 0; p < prof.length - 1; p++) {
      const A = prof[p];
      const B = prof[p + 1];
      const dO = B.o - A.o;
      const dY = B.y - A.y;
      const l = Math.hypot(dO, dY) || 1;
      const no = -dY / l;
      const ny = dO / l;
      const sub = Math.max(1, Math.round(Math.abs(dY) / 0.6));
      const cols = Math.ceil((s.len + 4) / (STEP * 2));
      const base = pos.length / 3;
      for (let j = 0; j <= cols; j++) {
        const f = j / cols;
        for (let k = 0; k <= sub; k++) {
          const q = k / sub;
          const o = A.o + dO * q;
          const yy = A.y + dY * q;
          const tt = -o + (s.len + 2 * o) * f;
          pos.push(s.x0 + s.dx * tt + s.nx * o, yy, s.y0 + s.dy * tt + s.nz * o);
          nrm.push(s.nx * no, ny, s.nz * no);
          // Maserung: Linien laufen längs und wandern langsam auf und ab
          const g = yy * 2.1 + (wave(tt / 14 + si * 31, 40) - 0.5) * 2.4 + (wave(tt / 4 + si * 17, 41) - 0.5) * 0.5;
          const line = Math.pow(Math.abs(Math.sin(g)), 6);
          c.copy(WOOD).lerp(WOOD_DARK, line * 0.85 + wave(g * 0.7, 42) * 0.2);
          if (ny > 0.2) c.lerp(WOOD_EDGE, 0.65);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < cols; j++) {
        for (let k = 0; k < sub; k++) {
          const a = base + j * (sub + 1) + k;
          const b = a + sub + 1;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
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
  const plaque = buildPlaque(map.name, W, woodTop);
  if (plaque) {
    plaque.position.x = W / 2;
    plaque.position.z = H + PLINTH_FACE + 0.09;
    mesh.add(plaque);
  }
  return mesh;
}

/** Messingschild mit eingraviertem Kartennamen, mittig auf der Südseite des Sockels */
function buildPlaque(name: string, W: number, woodTop: number): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  const yTop = woodTop - 1.9;
  const yBot = DIORAMA_BOTTOM + 3.4;
  const h = Math.min(9, (yTop - yBot) * 0.92);
  if (h < 2) return null;
  const w = Math.min(W * 0.4, h * 6);
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = Math.round((1024 * h) / w);
  const x = cv.getContext('2d');
  if (!x) return null;
  const gr = x.createLinearGradient(0, 0, cv.width, cv.height);
  gr.addColorStop(0, '#e7c77a');
  gr.addColorStop(0.45, '#b98d3e');
  gr.addColorStop(0.55, '#d7b066');
  gr.addColorStop(1, '#8f6a2a');
  x.fillStyle = gr;
  x.fillRect(0, 0, cv.width, cv.height);
  // gebürstete Linien (fest verteilt, damit das Schild auf allen Geräten gleich aussieht)
  x.lineWidth = 1;
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = `rgba(${i % 2 ? '255,240,200' : '80,55,20'},0.06)`;
    const yy = hash(i, 50) * cv.height;
    x.beginPath();
    x.moveTo(0, yy);
    x.lineTo(cv.width, yy + (hash(i, 51) - 0.5) * 4);
    x.stroke();
  }
  // Rahmenlinie und Schrauben
  const m = cv.height * 0.12;
  x.strokeStyle = 'rgba(70,45,15,0.75)';
  x.lineWidth = cv.height * 0.025;
  x.strokeRect(m, m, cv.width - 2 * m, cv.height - 2 * m);
  for (const sx of [m * 0.5, cv.width - m * 0.5]) {
    x.fillStyle = '#6e5020';
    x.beginPath();
    x.arc(sx, cv.height / 2, cv.height * 0.05, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = '#f0d89a';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(sx - cv.height * 0.035, cv.height / 2);
    x.lineTo(sx + cv.height * 0.035, cv.height / 2);
    x.stroke();
  }
  // Gravur: dunkle Schrift mit heller Unterkante
  const label = name.toUpperCase();
  let fs = cv.height * 0.56;
  x.font = `${fs}px "Abril Fatface", Georgia, serif`;
  const maxW = cv.width - 4 * m;
  const tw = x.measureText(label).width;
  if (tw > maxW) {
    fs *= maxW / tw;
    x.font = `${fs}px "Abril Fatface", Georgia, serif`;
  }
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = 'rgba(255,236,180,0.7)';
  x.fillText(label, cv.width / 2, cv.height / 2 + 3);
  x.fillStyle = '#3a2508';
  x.fillText(label, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const edge = new THREE.MeshStandardMaterial({ color: '#a77d36', metalness: 0.8, roughness: 0.4 });
  const face = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.38 });
  // BoxGeometry-Reihenfolge: +x, -x, +y, -y, +z (vorn, Süden), -z
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), [edge, edge, edge, edge, face, edge]);
  plaque.position.y = (yTop + yBot) / 2;
  plaque.name = 'diorama-schild';
  return plaque;
}
