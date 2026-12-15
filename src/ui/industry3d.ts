/**
 * Industrieviertel (Modellstadt; Lagen in industrySpots.ts, auch im Stadtplan): Hallen bekommen auf der Hofseite eine Laderampe mit Rolltoren unter einem
 * Vordach; wo davor genug Platz ist, ein Ladegleis (Schotterbett, Schwellen, Schienen), manchmal mit
 * einem Güterwagen. Alles in einem Körper mit Eckfarben – ein Zeichenaufruf.
 */
import * as THREE from 'three';
import type { GameMap } from '../game';
import type { CityBox } from './cityGenerator';
import type { HeightFn } from './terrain3d';
import { yardPlan, type Rect, type Stain } from './industrySpots';

export type { Stain };

export function industryYards(map: GameMap, boxes: CityBox[], hf: HeightFn, avoid: Rect[] = []): { mesh: THREE.Mesh | null; clears: Rect[]; stains: Stain[] } {
  const { quads, clears, stains } = yardPlan(map, boxes, hf, avoid);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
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

  for (const q of quads) box(q.b, q.side, q.u0, q.u1, q.v0, q.v1, q.y0, q.y1, q.hex, q.shade);
  unit.dispose();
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
