/**
 * Wahrzeichen der Modellstadt aus Blender (tools/blender/wahrzeichen.py → public/models/*.glb):
 * Dom und Rathaus am Marktplatz, Speicher und Kräne am Containerhafen, Dampfer und Kutter auf See;
 * dazu (tools/blender/wahrzeichen2.py) Hauptbahnhof, Universität, Stadion, Festwiese mit Riesenrad und
 * Karussell, Windmühlen und Friedhofskapellen; (wahrzeichen3.py) Burgen, Burgruine, Kloster, Strandbad
 * und Fischerhafen – auf allen Karten, wo es diese Orte gibt.
 * Reine Kulisse – Felder, Straßen und Regeln bleiben unberührt. Wo ein Wahrzeichen steht, fallen
 * die einfachen Klötze des Stadtgenerators weg; lädt ein Modell nicht, bleiben sie stehen.
 */
import * as THREE from 'three';
import { loadGlb } from './modelFetch';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../game';
import { inkHex } from './inkStyle';
import { GONDOLAS, WHEEL_R, placesFor } from './landmarkPlaces';
export { KLOSTER_LIFT, PARK_JETTY, floatingPlaces, lakeBoats, landmarkClears, parkFountains, parkPlaygrounds, pavilionLamps, pavilions } from './landmarkPlaces';
import { flagMeshes } from './flags3d';
import type { FlagSpot } from './flags3d';
import type { HeightFn } from './terrain3d';


const cache = new Map<string, Promise<THREE.Object3D>>();

/** Lädt ein Modell einmal und stellt die Materialien auf den Tuschestil der Stadt um. */
function loadModel(name: string): Promise<THREE.Object3D> {
  let p = cache.get(name);
  if (!p) {
    p = loadGlb(name).then((gltf) => {
      const done = new Map<THREE.Material, THREE.MeshLambertMaterial>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as THREE.MeshStandardMaterial;
        let m = done.get(src);
        if (!m) {
          m = new THREE.MeshLambertMaterial({
            color: inkHex('#' + src.color.getHexString(), 0.45),
            // Fenster sind einzelne Flächen – beide Seiten zeichnen, dann stimmt es von überall
            side: THREE.DoubleSide,
          });
          m.name = src.name;
          // Glasdach der Bahnhofshalle: durchscheinend, damit Bahnsteige und Züge sichtbar bleiben
          if (src.name.startsWith('glasdach')) {
            m.transparent = true;
            m.opacity = 0.62;
            m.depthWrite = false;
          }
          done.set(src, m);
          src.dispose();
        }
        mesh.material = m;
        mesh.castShadow = !m.transparent;
        mesh.receiveShadow = true;
      });
      return mergeByMaterial(gltf.scene);
    });
    // Fehlschlag nicht merken – beim nächsten Mal neu versuchen
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p;
}

/** Gemeinsames Material der zusammengefassten Teile – die Farbe steckt in den Eckfarben */
const BAKED = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
BAKED.name = 'gebacken';

/**
 * Fasst die Teile eines Modells (Farbe als Eckfarbe) zu möglichst einem Mesh zusammen (weniger
 * Zeichenaufrufe). Bewegte Teile sind eigene Modelle (Rad, Flügel, Gondeln) und bleiben getrennt.
 */
function mergeByMaterial(scene: THREE.Object3D): THREE.Object3D {
  scene.updateMatrixWorld(true);
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const src = mesh.material as THREE.MeshLambertMaterial;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    // Leuchtende, ausblendbare (Fahne) und durchscheinende Teile behalten ihr Material,
    // alle übrigen bekommen ihre Farbe als Eckfarbe und teilen sich ein Material
    const own = src.transparent || src.name.startsWith('glow') || src.name === 'fahne';
    const mat = own ? src : BAKED;
    if (!own) {
      const rgb = new Float32Array(g.getAttribute('position').count * 3);
      for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = src.color.r;
        rgb[i + 1] = src.color.g;
        rgb[i + 2] = src.color.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      src.dispose();
    }
    const list = parts.get(mat) ?? [];
    list.push(g);
    parts.set(mat, list);
  });
  const out = new THREE.Group();
  out.name = scene.name;
  for (const [mat, geos] of parts) {
    // nur gemeinsame Attribute behalten (Lambert ohne Textur braucht keine UVs)
    const names = Object.keys(geos[0].attributes).filter((n) => n !== 'uv' && geos.every((g) => g.getAttribute(n)));
    const anyPlain = geos.some((g) => !g.index);
    const ready = geos.map((g) => {
      const h = anyPlain && g.index ? g.toNonIndexed() : g;
      for (const n of Object.keys(h.attributes)) if (!names.includes(n)) h.deleteAttribute(n);
      h.morphAttributes = {};
      return h;
    });
    const merged = ready.length === 1 ? ready[0] : mergeGeometries(ready, false);
    // Falls das Zusammenfassen scheitert, bleiben die Teile einzeln
    for (const g of merged ? [merged] : ready) {
      const m = new THREE.Mesh(g, mat);
      m.name = mat.name;
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      out.add(m);
    }
  }
  return out;
}

/** Kantenlänge der Kacheln, in denen ruhende Wahrzeichen zusammengefasst werden */
const TILE = 350;

/**
 * Fasst die Teile ruhender Wahrzeichen (nicht schwimmend, nicht drehend) je Kachel und Material zu
 * einem Mesh zusammen: aus ~70 Aufrufen werden ~25, die Kacheln bleiben einzeln aussortierbar.
 */
function mergeStatic(group: THREE.Group, moving: Set<THREE.Object3D | null>) {
  group.updateMatrixWorld(true);
  const toGroup = group.matrixWorld.clone().invert();
  const bins = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  for (const obj of [...group.children]) {
    if (moving.has(obj)) continue;
    const key = `${Math.floor(obj.position.x / TILE)},${Math.floor(obj.position.z / TILE)}`;
    for (const child of [...obj.children]) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible || Array.isArray(mesh.material) || mesh.children.length) continue;
      const mat = mesh.material as THREE.MeshLambertMaterial;
      if (mat !== BAKED && !(mat.name.startsWith('glow') && !mat.transparent)) continue;
      const g = mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toGroup, mesh.matrixWorld));
      const bin = bins.get(key + mat.uuid) ?? { mat, geos: [] };
      bin.geos.push(g);
      bins.set(key + mat.uuid, bin);
      obj.remove(mesh);
    }
    if (!obj.children.length) group.remove(obj);
  }
  for (const { mat, geos } of bins.values()) {
    const keepUv = !!(mat as THREE.MeshLambertMaterial).map;
    const names = Object.keys(geos[0].attributes).filter((n) => (keepUv || n !== 'uv') && geos.every((g) => g.getAttribute(n)));
    const anyPlain = geos.some((g) => !g.index);
    const ready = geos.map((g) => {
      const h = anyPlain && g.index ? g.toNonIndexed() : g;
      for (const n of Object.keys(h.attributes)) if (!names.includes(n)) h.deleteAttribute(n);
      h.morphAttributes = {};
      return h;
    });
    const merged = ready.length === 1 ? ready[0] : mergeGeometries(ready, false);
    for (const g of merged ? [merged] : ready) {
      const m = new THREE.Mesh(g, mat);
      m.name = mat.name;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  }
}

export interface Landmarks {
  group: THREE.Group;
  /** Rechtecke, in denen die Generator-Klötze entfallen */
  clears: [number, number, number, number][];
  /** Namen der Modelle, die geladen und aufgestellt wurden */
  models: Set<string>;
  /** Rauchquellen in Weltkoordinaten (Dampferschornstein) */
  smoke: THREE.Vector3[];
  setLight(k: number): void;
  tick(now: number): void;
}

const WARM = new THREE.Color('#ffcf7a');
const CLOCK_GLOW = new THREE.Color('#fff2cc');

/** Baut die Wahrzeichen der Karte (leer, wenn es für die Karte keine gibt oder nichts lädt). */
export async function buildLandmarks(map: GameMap, hf: HeightFn): Promise<Landmarks> {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const clears: Landmarks['clears'] = [];
  const models = new Set<string>();
  const smoke: THREE.Vector3[] = [];
  const floats: { obj: THREE.Object3D; y: number; phase: number }[] = [];
  const spins: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number; phase: number; gondolas: THREE.Object3D[] }[] = [];
  const gondolaModels = ['gondel_rot', 'gondel_gelb', 'gondel_blau', 'gondel_gruen'];
  const glow = new Set<THREE.MeshLambertMaterial>();
  const flagSpots: FlagSpot[] = [];

  const places = placesFor(map);
  const loaded = await Promise.all(places.map((p) => loadModel(p.model).catch(() => null)));
  const spinParts = await Promise.all(places.map((p) => (p.spin?.model ? loadModel(p.spin.model).catch(() => null) : null)));
  const gondolaSrc = places.some((p) => p.spin?.gondolas)
    ? await Promise.all(gondolaModels.map((g) => loadModel(g).catch(() => null)))
    : [];
  places.forEach((p, i) => {
    const src = loaded[i];
    if (!src) return;
    const obj = src.clone();
    const y = p.float ? 0 : hf(p.x, p.y) + (p.lift ?? 0);
    obj.position.set(p.x, y, p.y);
    obj.rotation.y = p.rot;
    if (p.scale) obj.scale.setScalar(p.scale);
    models.add(p.model);
    obj.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
      if (m?.name.startsWith('glow')) glow.add(m);
      if (p.hide && m?.name === p.hide) o.visible = false;
    });
    group.add(obj);
    if (p.clear) clears.push(p.clear);
    if (p.float) floats.push({ obj, y, phase: i * 1.7 });
    if (p.spin) {
      // Ohne eigenes Teil dreht sich das ganze Modell (Karussell)
      const part = p.spin.model ? spinParts[i]?.clone() : obj;
      if (part) {
        if (part !== obj) {
          part.position.set(...p.spin.at);
          obj.add(part);
        }
        const gondolas: THREE.Object3D[] = [];
        if (p.spin.gondolas) {
          for (let k = 0; k < GONDOLAS; k++) {
            const g = gondolaSrc[k % gondolaSrc.length]?.clone();
            if (!g) continue;
            obj.add(g);
            gondolas.push(g);
          }
        }
        spins.push({ obj: part, axis: p.spin.axis, speed: p.spin.speed, phase: i * 0.9, gondolas });
      }
    }
    if (p.flags) {
      obj.updateMatrixWorld(true);
      for (const fl of p.flags) {
        // pole true: Mast steht auf dem Gelände (Höhe über Grund); Zahl: kurzer Mast dieser Länge auf dem Modell
        const pos = obj.localToWorld(new THREE.Vector3(...fl.at));
        if (fl.pole === true) pos.y = hf(pos.x, pos.z) + fl.at[1];
        const k = p.scale ?? 1;
        flagSpots.push({ pos, size: fl.size * k, color: fl.color, pole: fl.pole === true ? fl.at[1] : fl.pole ? fl.pole * k : undefined });
      }
    }
    if (p.smoke) {
      obj.updateMatrixWorld(true);
      smoke.push(obj.localToWorld(new THREE.Vector3(...p.smoke)));
    }
  });
  mergeStatic(group, new Set([...floats.map((f) => f.obj), ...spins.map((s) => s.obj), ...spins.map((s) => s.obj.parent)]));
  for (const o of flagMeshes(flagSpots)) group.add(o);

  return {
    group,
    clears,
    models,
    smoke,
    setLight(k: number) {
      for (const m of glow) {
        // Zifferblätter leuchten hell, Fenster warm
        m.emissive.copy(m.name === 'glow_uhr' ? CLOCK_GLOW : WARM).multiplyScalar(m.name === 'glow_uhr' ? k * 0.85 : k * 0.75);
      }
    },
    tick(now: number) {
      const t = now / 1000;
      for (const s of spins) {
        const a = t * s.speed + s.phase;
        s.obj.rotation[s.axis] = s.axis === 'y' ? a : -a;
        // Gondeln hängen immer senkrecht am Kranz
        s.gondolas.forEach((g, k) => {
          const ga = -a + (k / s.gondolas.length) * Math.PI * 2;
          g.position.set(s.obj.position.x + Math.cos(ga) * WHEEL_R, s.obj.position.y + Math.sin(ga) * WHEEL_R, s.obj.position.z);
        });
      }
      for (const f of floats) {
        // sanftes Schaukeln in der Dünung
        f.obj.position.y = f.y + Math.sin(t * 0.9 + f.phase) * 0.25;
        f.obj.rotation.z = Math.sin(t * 0.7 + f.phase) * 0.025;
        f.obj.rotation.x = Math.sin(t * 0.55 + f.phase * 2) * 0.015;
      }
    },
  };
}

/** Liegt (x, y) in einem der Rechtecke? */
export function cleared(clears: Landmarks['clears'], x: number, y: number): boolean {
  return clears.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
}
