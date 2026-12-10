/**
 * Bäume, Büsche und Felsen der Modellstadt aus Blender (tools/blender/vegetation.py →
 * public/models/vegetation.glb). Die Plätze kommen weiter aus dem Stadtgenerator; hier wird nur
 * entschieden, welche Art dort steht, und das Modell gesetzt. Reine Kulisse.
 *
 * Jede Art gibt es fein (nahe der Kamera) und grob (weiter weg). Alle paar hundert Millisekunden
 * wird neu verteilt – je Art und Fassung ein Zeichenaufruf. Lädt die Datei nicht, bleibt es bei
 * den einfachen Formen aus city3d.ts.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { CityTree } from './cityGenerator';
import { inkHex } from './inkStyle';
import type { HeightFn } from './terrain3d';

/** Bis zu dieser Entfernung von der Kamera zeigen Bäume ihre feine Fassung */
const NEAR = 210;
/** Neu verteilen, wenn die Kamera sich so weit bewegt hat */
const MOVE = 18;

type Pool = [string, number][];

/** Welche Arten wo wachsen (Gewichte). */
function pools(map: GameMap): { leafy: Pool; conifer: Pool; rock: Pool } {
  const id = geoOf(map).id;
  const rock: Pool = [['fels_a', 1], ['fels_b', 1], ['fels_c', 1]];
  if (id === 'nebelinsel') {
    return {
      leafy: [['eiche', 3], ['linde', 2], ['ahorn', 1], ['birke', 2], ['obstbaum', 1], ['windkiefer', 2]],
      conifer: [['kiefer', 2], ['windkiefer', 2], ['fichte', 1]],
      rock,
    };
  }
  if (id === 'felsenburg') {
    return {
      leafy: [['eiche', 2], ['linde', 2], ['ahorn', 3], ['birke', 2], ['obstbaum', 1]],
      conifer: [['fichte', 5], ['tanne', 4], ['kiefer', 2]],
      rock,
    };
  }
  return {
    leafy: [['eiche', 3], ['linde', 3], ['ahorn', 2], ['birke', 1], ['obstbaum', 1]],
    conifer: [['fichte', 3], ['tanne', 2], ['kiefer', 1]],
    rock,
  };
}

/** Fester Zufall je Ort (gleiche Stadt bei jedem Laden) */
function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function pick(pool: Pool, u: number): string {
  const total = pool.reduce((a, [, w]) => a + w, 0);
  let t = u * total;
  for (const [name, w] of pool) {
    if ((t -= w) < 0) return name;
  }
  return pool[pool.length - 1][0];
}

const loader = new GLTFLoader();
let shapesP: Promise<Map<string, THREE.BufferGeometry>> | null = null;

/** Lädt alle Fassungen einmal; Eckfarben werden in den Tuschestil umgerechnet. */
function loadShapes(): Promise<Map<string, THREE.BufferGeometry>> {
  if (!shapesP) {
    shapesP = loader.loadAsync(`${import.meta.env.BASE_URL}models/vegetation.glb`).then((gltf) => {
      const out = new Map<string, THREE.BufferGeometry>();
      const ink = new Map<string, THREE.Color>();
      const c = new THREE.Color();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const geo = mesh.geometry.clone();
        mesh.updateWorldMatrix(true, false);
        geo.applyMatrix4(mesh.matrixWorld);
        const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (col) {
          // Eckfarben sind linear gespeichert – erst nach sRGB, dann Tusche, dann zurück
          const rgb = new Float32Array(col.count * 3);
          for (let i = 0; i < col.count; i++) {
            c.setRGB(col.getX(i), col.getY(i), col.getZ(i), THREE.LinearSRGBColorSpace);
            const hex = '#' + c.getHexString(THREE.SRGBColorSpace);
            let t = ink.get(hex);
            if (!t) {
              t = new THREE.Color(inkHex(hex, 0.4));
              ink.set(hex, t);
            }
            rgb[i * 3] = t.r;
            rgb[i * 3 + 1] = t.g;
            rgb[i * 3 + 2] = t.b;
          }
          geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        }
        out.set(mesh.name || o.name, geo);
        // Name steht am Knoten; das Netz kann „.001“ tragen
        out.set(o.name, geo);
      });
      return out;
    });
    shapesP.catch(() => (shapesP = null));
  }
  return shapesP;
}

interface Plant {
  pos: THREE.Vector3;
  scale: number;
  rot: number;
  tint: number;
  kind: string;
}

export interface Vegetation {
  objects: THREE.Object3D[];
  /** In jedem Bild: bei Kamerabewegung fein/grob neu verteilen */
  update(camera: THREE.Vector3, now: number): void;
}

/** Baut die Vegetation – oder null, wenn die Modelle nicht laden (dann bleiben die alten Formen). */
export async function buildVegetation(map: GameMap, trees: CityTree[], hf: HeightFn): Promise<Vegetation | null> {
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    shapes = await loadShapes();
  } catch {
    return null;
  }
  const pool = pools(map);
  const plants: Plant[] = [];
  const add = (x: number, y: number, kind: string, scale: number, k: number) => {
    plants.push({
      pos: new THREE.Vector3(x, hf(x, y), y),
      scale,
      rot: hash(x, y, k + 1) * Math.PI * 2,
      tint: 0.86 + hash(x, y, k + 2) * 0.26,
      kind,
    });
  };
  for (const t of trees) {
    const u = hash(t.x, t.y);
    if (t.kind === 'rock') {
      add(t.x, t.y, pick(pool.rock, u), t.r * 1.05, 3);
      continue;
    }
    const kind = pick(t.kind === 'conifer' ? pool.conifer : pool.leafy, u);
    // Nadelbäume im Modell 4,3 hoch, Laubbäume ~3,5 – wie die alten Formen
    add(t.x, t.y, kind, t.r * (1.0 + hash(t.x, t.y, 5) * 0.24), 0);
    // Unterholz: an manchen Laubbäumen ein Busch dicht am Stamm
    if (t.kind === 'tree' && hash(t.x, t.y, 7) < 0.3) {
      const a = hash(t.x, t.y, 8) * Math.PI * 2;
      const d = t.r * 0.9;
      add(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, hash(t.x, t.y, 9) < 0.5 ? 'busch' : 'busch2', t.r * 0.5, 4);
    }
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const byKind = new Map<string, Plant[]>();
  for (const p of plants) {
    if (!shapes.has(`${p.kind}_hi`) || !shapes.has(`${p.kind}_lo`)) continue;
    let list = byKind.get(p.kind);
    if (!list) byKind.set(p.kind, (list = []));
    list.push(p);
  }

  interface Group {
    list: Plant[];
    hi: THREE.InstancedMesh;
    lo: THREE.InstancedMesh;
  }
  const groups: Group[] = [];
  const objects: THREE.Object3D[] = [];
  for (const [kind, list] of byKind) {
    const make = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, material, list.length);
      m.castShadow = true;
      m.receiveShadow = true;
      m.count = 0;
      m.name = `vegetation-${kind}`;
      // Grenzen selbst setzen: die Instanzen liegen über die ganze Karte verteilt
      m.frustumCulled = false;
      return m;
    };
    const g = { list, hi: make(shapes.get(`${kind}_hi`)!), lo: make(shapes.get(`${kind}_lo`)!) };
    groups.push(g);
    objects.push(g.hi, g.lo);
  }

  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3();
  const color = new THREE.Color();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const near2 = NEAR * NEAR;

  const place = (m: THREE.InstancedMesh, i: number, p: Plant) => {
    q.setFromAxisAngle(up, p.rot);
    mat.compose(p.pos, q, s.setScalar(p.scale));
    m.setMatrixAt(i, mat);
    m.setColorAt(i, color.setScalar(p.tint));
  };

  const distribute = (cam: THREE.Vector3) => {
    for (const g of groups) {
      let h = 0;
      let l = 0;
      for (const p of g.list) {
        const dx = p.pos.x - cam.x;
        const dy = p.pos.y - cam.y;
        const dz = p.pos.z - cam.z;
        if (dx * dx + dy * dy + dz * dz < near2) place(g.hi, h++, p);
        else place(g.lo, l++, p);
      }
      for (const [m, n] of [[g.hi, h], [g.lo, l]] as const) {
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
  };
  distribute(new THREE.Vector3(map.width / 2, 2000, map.height / 2));

  let lastAt = 0;
  return {
    objects,
    update(camera: THREE.Vector3, now: number) {
      if (now - lastAt < 250 || camera.distanceToSquared(last) < MOVE * MOVE) return;
      lastAt = now;
      last.copy(camera);
      distribute(camera);
    },
  };
}
