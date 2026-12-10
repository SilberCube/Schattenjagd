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
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { CityTree } from './cityGenerator';
import { loadShapes } from './glbShapes';
import { CARD_KINDS, cardMaterials, cardTrees } from './treeCards';
import type { HeightFn } from './terrain3d';

/** Bis zu dieser Entfernung von der Kamera zeigen Bäume ihre feine Fassung */
const NEAR = 210;
/** Nahbereich je Grafikstufe (0 = nur grobe Fassungen) */
const NEAR_BY_QUALITY = [0, 140, NEAR];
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

/** Normalen über gleiche Eckpunkte mitteln (die Farben je Fläche bleiben). */
function smoothNormals(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = sum.get(key(i))!.clone().normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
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
  /** Grafikstufe 0–2: wie weit die feinen Fassungen reichen */
  setDetail(q: number): void;
}

/** Baut die Vegetation – oder null, wenn die Modelle nicht laden (dann bleiben die alten Formen). */
export async function buildVegetation(map: GameMap, trees: CityTree[], hf: HeightFn): Promise<Vegetation | null> {
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    // Felsen aus Blender; Bäume und Büsche als Laubkarten (treeCards.ts)
    shapes = new Map(await loadShapes('vegetation'));
  } catch {
    return null;
  }
  for (const [k, g] of cardTrees()) shapes.set(k, g);
  // Felsen: glatte Normalen statt sichtbarer Dreiecksflächen
  for (const [k, g] of shapes) if (k.startsWith('fels')) shapes.set(k, smoothNormals(g));
  const cards = new Set(CARD_KINDS);
  const leafMat = cardMaterials();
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
    const isCard = cards.has(kind);
    const make = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, isCard ? leafMat.material : material, list.length);
      if (isCard) m.customDepthMaterial = leafMat.depth;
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
  let near2 = NEAR * NEAR;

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
    setDetail(q: number) {
      const n = NEAR_BY_QUALITY[q] ?? NEAR;
      if (n * n === near2) return;
      near2 = n * n;
      // beim nächsten Bild neu verteilen
      last.set(Infinity, 0, 0);
      lastAt = 0;
    },
  };
}
