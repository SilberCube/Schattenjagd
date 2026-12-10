/**
 * Kleinkram der Modellstadt aus Blender (tools/blender/props.py → public/models/props.glb):
 * Grabsteine und Kreuze auf den Friedhöfen, Parkbänke am Rand der Parks, Marktstände auf den
 * Marktplätzen (sie ersetzen die einfachen Buden-Klötze des Stadtgenerators). Je Form ein
 * Zeichenaufruf, fest aufgestellt. Reine Kulisse.
 */
import * as THREE from 'three';
import { geoOf, inShape, shapeBounds, shapeCenter } from '../game';
import type { GameMap, Zone } from '../game';
import type { CityTree } from './cityGenerator';
import { loadShapes } from './glbShapes';
import type { HeightFn } from './terrain3d';

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

interface Spot {
  kind: string;
  x: number;
  y: number;
  /** Drehung um die Hochachse (0 = Vorderseite nach Süden, +Karten-y) */
  rot: number;
  scale?: number;
}

export interface Props {
  objects: THREE.Object3D[];
  /** Rechtecke, in denen die Generator-Klötze entfallen (Marktbuden) */
  clears: [number, number, number, number][];
  /** Stufe 0 ohne Kleinkram */
  setDetail(q: number): void;
}

const GRAVES = ['grabstein_grau', 'grabstein_hell', 'grabstein_sand', 'grabkreuz', 'grabplatte'];
const STALLS = ['marktstand_rot', 'marktstand_blau', 'marktstand_gruen'];

/** Wie im Stadtplan: Grabreihen im Raster 4 × 5, um die Kapelle frei */
function graves(z: Zone): Spot[] {
  const out: Spot[] = [];
  const b = shapeBounds(z.shape);
  const [cx, cy] = shapeCenter(z.shape);
  for (let y = b.minY + 7; y < b.maxY - 5; y += 5) {
    for (let x = b.minX + 7; x < b.maxX - 5; x += 4) {
      if (!inShape([x, y], z.shape, -3) || Math.hypot(x - cx, y - cy) < 16) continue;
      const h = hash(x, y, 3);
      if (h < 0.2) continue;
      out.push({ kind: GRAVES[Math.floor(hash(x, y, 4) * GRAVES.length)], x: x + 0.8, y: y + 1.2, rot: (hash(x, y, 5) - 0.5) * 0.12, scale: 0.9 + hash(x, y, 6) * 0.25 });
    }
  }
  return out;
}

/** Bänke ein paar Schritte innerhalb des Parkrands, Blick in den Park */
function benches(z: Zone, trees: CityTree[]): Spot[] {
  const out: Spot[] = [];
  const [cx, cy] = shapeCenter(z.shape);
  const pts: [number, number][] =
    z.shape.type === 'poly'
      ? z.shape.points
      : Array.from({ length: 16 }, (_, i) => {
          const s = z.shape as { cx: number; cy: number; rx: number; ry: number };
          return [s.cx + Math.cos((i / 16) * Math.PI * 2) * s.rx, s.cy + Math.sin((i / 16) * Math.PI * 2) * s.ry] as [number, number];
        });
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    for (let t = 18; t < len - 10; t += 34) {
      const px = ax + ((bx - ax) * t) / len;
      const py = ay + ((by - ay) * t) / len;
      // nach innen rücken
      const dx = cx - px;
      const dy = cy - py;
      const d = Math.hypot(dx, dy) || 1;
      const x = px + (dx / d) * 7;
      const y = py + (dy / d) * 7;
      if (!inShape([x, y], z.shape, -2)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - x, tr.y - y) < tr.r + 2)) continue;
      // Vorderseite (+Karten-y bei rot 0) zur Parkmitte drehen
      out.push({ kind: 'bank', x, y, rot: Math.atan2(dx, dy) });
    }
  }
  return out;
}

/** Marktstände an der Stelle der Buden im Stadtplan (Tresen zum Platz, also nach Norden) */
function stalls(z: Zone): { spots: Spot[]; clears: Props['clears'] } {
  const b = shapeBounds(z.shape);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  for (let i = 0; i < 4; i++) {
    const x = b.minX + 8 + i * 12 + 4.5;
    const y = b.maxY - 14 + 3;
    spots.push({ kind: STALLS[i % STALLS.length], x, y, rot: 0 });
    clears.push([x - 5, y - 3.5, x + 5, y + 3.5]);
  }
  return { spots, clears };
}

export async function buildProps(map: GameMap, trees: CityTree[], hf: HeightFn): Promise<Props | null> {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  for (const z of geo.zones) {
    if (z.kind === 'friedhof') spots.push(...graves(z));
    else if (z.kind === 'park') spots.push(...benches(z, trees));
    else if (z.kind === 'markt') {
      const s = stalls(z);
      spots.push(...s.spots);
      clears.push(...s.clears);
    }
  }
  if (!spots.length) return null;
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    shapes = await loadShapes('props', 0.35);
  } catch {
    return null;
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const byKind = new Map<string, Spot[]>();
  for (const s of spots) {
    if (!shapes.has(s.kind)) continue;
    const list = byKind.get(s.kind) ?? [];
    list.push(s);
    byKind.set(s.kind, list);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const objects: THREE.InstancedMesh[] = [];
  for (const [kind, list] of byKind) {
    const mesh = new THREE.InstancedMesh(shapes.get(kind)!, material, list.length);
    mesh.name = `props-${kind}`;
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      pos.set(s.x, hf(s.x, s.y), s.y);
      scl.setScalar(s.scale ?? 1);
      mesh.setMatrixAt(i, m.compose(pos, q, scl));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    objects.push(mesh);
  }
  // Marktstände nur, wenn sie auch geladen sind – sonst bleiben die Buden stehen
  const stallsLoaded = STALLS.some((k) => byKind.has(k));
  return {
    objects,
    clears: stallsLoaded ? clears : [],
    setDetail(level: number) {
      for (const o of objects) o.visible = level > 0;
    },
  };
}
