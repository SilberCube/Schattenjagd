/**
 * Straßenmöbel: Litfaßsäulen mit Plakaten – eines davon sucht den Schatten –, gelbe
 * Briefkästen, Telefonzellen und Handkarren am Markt und Fischerhafen. Sie stehen gleich hinter dem Gehweg,
 * nie an Feldern, in Häusern, im Wasser, auf besonderen Flächen oder neben Laternen und Bäumen.
 * Je Möbelart ein Zeichenaufruf. Reine Kulisse. Lagen in furnitureSpots.ts (der Stadtplan zeichnet sie auch).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../game';
import type { CityBox, CityTree } from './cityGenerator';
import { SIZE, placeFurniture, type Kind, type Piece } from './furnitureSpots';
import type { HeightFn } from './terrain3d';


function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex);
  const n = ng.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ng.deleteAttribute('uv');
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const cyl = (r0: number, r1: number, h: number, y: number, hex: string, seg = 16) => paint(new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0), hex);

/** Plakatbahn der Litfaßsäule: vier Plakate rundum, eins davon „Gesucht“ */
function posterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9cfb8';
  g.fillRect(0, 0, 1024, 256);
  const W = 256;
  const posters: ((x: number) => void)[] = [
    // Gesucht: der Schatten als Umriss mit Hut und Mantel
    (x) => {
      g.fillStyle = '#efe4c8';
      g.fillRect(x + 14, 10, W - 28, 236);
      g.fillStyle = '#8a1f1a';
      g.font = 'bold 42px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('GESUCHT', x + W / 2, 54);
      g.fillStyle = '#1b1714';
      const cx = x + W / 2;
      g.beginPath();
      g.ellipse(cx, 112, 24, 26, 0, 0, Math.PI * 2);
      g.fill();
      g.fillRect(cx - 46, 82, 92, 8); // Hutkrempe
      g.fillRect(cx - 26, 56, 52, 30); // Hut
      g.beginPath();
      g.moveTo(cx - 56, 208);
      g.lineTo(cx - 36, 140);
      g.lineTo(cx + 36, 140);
      g.lineTo(cx + 56, 208);
      g.fill();
      g.fillStyle = '#1b1714';
      g.font = 'bold 22px Georgia, serif';
      g.fillText('DER SCHATTEN', cx, 232);
    },
    (x) => {
      g.fillStyle = '#2f5d7c';
      g.fillRect(x + 14, 10, W - 28, 236);
      g.fillStyle = '#f2d27a';
      g.font = 'bold 40px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('THEATER', x + W / 2, 70);
      g.beginPath();
      g.arc(x + W / 2, 150, 46, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2f5d7c';
      g.fillRect(x + W / 2 - 30, 136, 18, 10);
      g.fillRect(x + W / 2 + 12, 136, 18, 10);
    },
    (x) => {
      g.fillStyle = '#c4572f';
      g.fillRect(x + 14, 10, W - 28, 236);
      g.fillStyle = '#fbf1dc';
      g.font = 'bold 46px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('ZIRKUS', x + W / 2, 76);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#fbf1dc' : '#e8b33c';
        g.beginPath();
        g.moveTo(x + 40 + i * 30, 220);
        g.lineTo(x + W / 2, 110);
        g.lineTo(x + 70 + i * 30, 220);
        g.fill();
      }
    },
    (x) => {
      g.fillStyle = '#e9dcb4';
      g.fillRect(x + 14, 10, W - 28, 236);
      g.fillStyle = '#4a3322';
      g.font = 'bold 36px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('KAFFEE', x + W / 2, 64);
      g.fillRect(x + W / 2 - 36, 110, 72, 70);
      g.fillRect(x + W / 2 + 36, 124, 22, 12);
      g.fillRect(x + W / 2 - 56, 186, 112, 10);
    },
  ];
  posters.forEach((p, i) => p(i * W));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function litfassFrame(): THREE.BufferGeometry {
  const G = '#3f5a48';
  return mergeGeometries([
    cyl(1.25, 1.3, 0.5, 0.25, G),
    cyl(1.05, 1.05, 0.3, 0.65, '#3a3530'),
    cyl(1.28, 1.2, 0.3, 4.75, G),
    cyl(0.35, 1.25, 0.7, 5.25, G),
    cyl(0.12, 0.12, 0.5, 5.8, G, 8),
    paint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 6.1, 0), '#b8963e'),
  ])!;
}

function briefkasten(): THREE.BufferGeometry {
  const Y = '#e5b62c';
  return mergeGeometries([
    box(0.18, 1.6, 0.18, 0, 0.8, 0, '#3a3a38'),
    box(0.9, 1.0, 0.55, 0, 1.9, 0.12, Y),
    paint(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 2.4, 0.12), Y),
    box(0.55, 0.06, 0.04, 0, 2.15, 0.41, '#2b2a27'),
    box(0.3, 0.22, 0.03, 0, 1.7, 0.41, '#1f3b6b'),
  ])!;
}

function telefonzelle(): THREE.BufferGeometry {
  const Y = '#e2b437';
  const GL = '#2f3a40';
  const parts = [
    box(1.6, 0.18, 1.6, 0, 0.09, 0, '#7d7a72'),
    box(1.5, 0.35, 1.5, 0, 4.0, 0, Y),
    box(1.6, 0.12, 1.6, 0, 4.24, 0, '#4a4a46'),
    box(1.0, 0.28, 0.04, 0, 3.98, 0.77, '#f4f0e2'),
  ];
  // Eckpfosten und Glasflächen, unten ein gelbes Brüstungsband
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) parts.push(box(0.14, 3.7, 0.14, sx * 0.68, 2.0, sz * 0.68, Y));
  for (const [x, z, w, d] of [[0, 0.7, 1.22, 0.05], [0, -0.7, 1.22, 0.05], [0.7, 0, 0.05, 1.22], [-0.7, 0, 0.05, 1.22]] as const) {
    parts.push(box(w, 0.7, d, x, 0.55, z, Y));
    parts.push(box(w * 0.98, 2.8, d * 0.98, x, 2.3, z, GL));
  }
  return mergeGeometries(parts)!;
}

function handkarren(): THREE.BufferGeometry {
  const W = '#8c6a45';
  const D = '#5b4430';
  const parts = [
    box(2.2, 0.15, 1.4, 0, 1.0, 0, W),
    box(2.2, 0.4, 0.08, 0, 1.25, 0.68, D),
    box(2.2, 0.4, 0.08, 0, 1.25, -0.68, D),
    box(0.08, 0.4, 1.4, -1.08, 1.25, 0, D),
    // Deichsel
    box(1.6, 0.08, 0.08, 1.85, 0.95, 0.45, D),
    box(1.6, 0.08, 0.08, 1.85, 0.95, -0.45, D),
    box(0.08, 0.08, 1.0, 2.62, 0.95, 0, D),
    box(0.12, 0.9, 0.12, -0.95, 0.5, 0, D),
    // Ladung: Kisten, Säcke, Äpfel
    box(0.7, 0.5, 0.6, -0.5, 1.33, 0.25, '#b08a5a'),
    box(0.6, 0.6, 0.55, 0.3, 1.38, -0.25, '#a07b4c'),
    paint(new THREE.SphereGeometry(0.42, 8, 6).scale(1, 0.75, 1).translate(0.55, 1.35, 0.3), '#cdbb8f'),
    paint(new THREE.SphereGeometry(0.3, 8, 6).scale(1, 0.5, 1).translate(-0.5, 1.62, 0.25), '#b5452f'),
  ];
  for (const s of [-1, 1]) parts.push(paint(new THREE.CylinderGeometry(0.72, 0.72, 0.1, 14).rotateX(Math.PI / 2).translate(0.2, 0.72, s * 0.78), D));
  return mergeGeometries(parts)!;
}

export function streetFurniture(map: GameMap, boxes: CityBox[], trees: CityTree[], hf: HeightFn, avoid: [number, number, number, number][] = []): { group: THREE.Group; clears: [number, number, number, number][] } {
  const pieces = placeFurniture(map, boxes, trees, avoid);
  const group = new THREE.Group();
  group.name = 'strassenmoebel';
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const posterMat = new THREE.MeshLambertMaterial({ map: posterTexture() });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const place = (geo: THREE.BufferGeometry, material: THREE.Material, list: Piece[]) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      m.compose(new THREE.Vector3(p.x, hf(p.x, p.y), p.y), q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const of = (k: Kind) => pieces.filter((p) => p.kind === k);
  place(litfassFrame(), mat, of('litfass'));
  // Plakatbahn: offener Zylinder, die vier Plakate einmal rundum
  place(new THREE.CylinderGeometry(1.08, 1.08, 3.8, 24, 1, true).translate(0, 2.7, 0), posterMat, of('litfass'));
  place(briefkasten(), mat, of('briefkasten'));
  place(telefonzelle(), mat, of('telefon'));
  place(handkarren(), mat, of('karren'));
  const clears = pieces.map((p): [number, number, number, number] => {
    const r = SIZE[p.kind];
    return [p.x - r, p.y - r, p.x + r, p.y + r];
  });
  return { group, clears };
}
