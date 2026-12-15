/**
 * Kleinkram der Modellstadt aus Blender (tools/blender/props.py → public/models/props.glb):
 * Grabsteine und Kreuze auf den Friedhöfen, Parkbänke am Rand der Parks, Marktstände auf den
 * Marktplätzen (sie ersetzen die einfachen Buden-Klötze des Stadtgenerators), Seecontainer, Moor-Steg
 * und Felswände an den Abbruchkanten. Je Form ein
 * Zeichenaufruf, fest aufgestellt. Reine Kulisse.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { geoOf, shapeBounds } from '../game';
import type { GameMap } from '../game';
import type { CityBox, CityLawn, CityTree } from './cityGenerator';
import { STALLS, benches, cliffs, containers, graves, hash, garages, marketCafes, moorWalk, quayside, stalls, type Spot } from './propSpots';
import { bikeRacks, catenary, metroEntrances, studentBikeRacks, studentCafes, tramShelters, uniBikeRacks } from './streetSpots';
import { grazing, grazingClears, plazaLife } from './lifeSpots';






import { loadShapes } from './glbShapes';
import { gardenFurniture, vegetableBeds } from './gardenSpots';
import { buoys, coastJetties, lakeBenches, lakeBoathouses, lakeJetties, streamFootbridges } from './shoreSpots';
import { isFlat } from './terrain3d';
import { landmarkClears, parkFountains, parkPlaygrounds } from './landmarks3d';
import { cascadeMeshes } from './cascades3d';
import { dryWalls } from './drywalls3d';
import { canalQuays } from './quaywall3d';
import { CLOTHES, figureMaterial, personGeometry } from './people3d';
import type { HeightFn } from './terrain3d';

export interface Props {
  objects: THREE.Object3D[];
  /** Rechtecke, in denen die Generator-Klötze entfallen (Marktbuden) */
  clears: [number, number, number, number][];
  /** Rechtecke, in denen auch die Bäume entfallen (Metro-Abgänge) */
  treeClears: [number, number, number, number][];
  /** Rechtecke, in denen nur Pflanzen entfallen, Häuser bleiben (Garagen) */
  plantClears: [number, number, number, number][];
  /** Generator-Klötze, die durch ein Modell ersetzt sind (Container) */
  replaced: Set<CityBox>;
  /** Stufe 0 ohne Kleinkram */
  setDetail(q: number): void;
  /** Bewegung je Bild (Bojen schaukeln in der Dünung) */
  tick(now: number): void;
}


/** Kuh aus gerundeten Formen: Rumpf, Hals, Kopf mit hellem Maul, Ohren und Hörnern, Beine mit Hufen, Euter, Schwanz; Fellfarbe je Instanz. */
function cowMesh(cows: { x: number; y: number; rot: number; color: string }[], hf: HeightFn): THREE.InstancedMesh {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g0: THREE.BufferGeometry, color: string, place: (g: THREE.BufferGeometry) => void) => {
    const g = (g0.index ? g0.toNonIndexed() : g0);
    place(g);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  };
  // Rumpf: liegende Kapsel, höher als breit, Blick in +x; Widerrist und Hüfthöcker
  put(new THREE.CapsuleGeometry(1.15, 3.2, 4, 14), '#ffffff', (g) => g.rotateZ(Math.PI / 2).scale(1, 1.05, 0.78).translate(0, 3.3, 0));
  put(new THREE.SphereGeometry(0.9, 12, 8), '#ffffff', (g) => g.scale(1.3, 0.75, 0.75).translate(1.55, 3.95, 0));
  for (const side of [1, -1]) put(new THREE.SphereGeometry(0.42, 8, 6), '#ffffff', (g) => g.translate(-1.95, 4.1, side * 0.5));
  // schlanker Hals, schräg nach vorn unten (grasend)
  put(new THREE.CylinderGeometry(0.45, 0.82, 1.8, 10), '#f6f6f6', (g) => g.scale(1, 1, 0.8).rotateZ(-1.1).translate(2.8, 3.15, 0));
  // Kopf: verjüngter Keil vom Schädel zum Maul, dunkles feuchtes Flotzmaul
  const dir = [0.5, -0.87];
  const hx = 3.8, hy = 2.3;
  put(new THREE.CylinderGeometry(0.3, 0.48, 1.5, 10), '#f4f0ea', (g) => g.scale(1, 1, 0.78).rotateZ(-2.62).translate(hx, hy, 0));
  put(new THREE.SphereGeometry(0.34, 10, 6), '#4a3c36', (g) => g.scale(1.05, 0.8, 1.15).translate(hx + dir[0] * 0.78, hy + dir[1] * 0.78, 0));
  for (const side of [1, -1]) {
    // Ohren seitlich abstehend, kurze helle Hörner
    put(new THREE.BoxGeometry(0.14, 0.26, 0.55), '#e6e2dc', (g) => g.rotateX(side * 0.25).translate(hx - dir[0] * 0.55, hy - dir[1] * 0.55, side * 0.6));
    put(new THREE.ConeGeometry(0.08, 0.42, 6), '#efe6cf', (g) => g.rotateX(side * 1.1).rotateZ(-0.4).translate(hx - dir[0] * 0.75, hy - dir[1] * 0.75 + 0.12, side * 0.36));
  }
  // Beine: kräftiger Oberschenkel, schlanker Unterlauf, dunkle Hufe
  for (const [lx, lz] of [[1.8, 0.48], [1.8, -0.48], [-1.9, 0.5], [-1.9, -0.5]]) {
    put(new THREE.CylinderGeometry(0.32, 0.2, 1.4, 8), '#efefef', (g) => g.translate(lx, 1.8, lz));
    put(new THREE.CylinderGeometry(0.17, 0.15, 1.1, 7), '#e4e4e4', (g) => g.translate(lx, 0.68, lz));
    put(new THREE.CylinderGeometry(0.18, 0.21, 0.24, 8), '#2e2622', (g) => g.translate(lx, 0.12, lz));
  }
  // Euter und dünner Schwanz mit Quaste
  put(new THREE.SphereGeometry(0.5, 10, 6), '#e9c2b4', (g) => g.scale(1.15, 0.75, 1).translate(-1.15, 2.05, 0));
  put(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 5), '#dddddd', (g) => g.rotateZ(-0.08).translate(-2.95, 3.15, 0));
  put(new THREE.SphereGeometry(0.17, 6, 4), '#3a302a', (g) => g.scale(1, 1.7, 1).translate(-2.88, 1.95, 0));
  // etwas kleiner als bisher: passt neben Rebzeilen und Häuser
  const geo = mergeGeometries(parts).scale(0.85, 0.85, 0.85);
  // Normalen der gerundeten Formen bleiben erhalten (weich schattiert)
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), cows.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  cows.forEach((c, i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(c.x, hf(c.x, c.y) - 0.1, c.y), q.setFromAxisAngle(up, c.rot), one));
    mesh.setColorAt(i, col.set(c.color));
  });
  mesh.name = 'props-kuehe';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Marktbrunnen (Radius 5,5 wie im Stadtplan): Steinbecken mit Wasser, Säule mit zwei Schalen und
 * Knauf, aus den Schalen fällt Wasser als feiner Schleier. Drehkörper, je Teil eine Instanzgruppe.
 */
function fountainMeshes(spots: { x: number; y: number }[], hf: HeightFn): THREE.InstancedMesh[] {
  const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const stone = new THREE.MeshLambertMaterial({ color: '#b8ad98' });
  const water = new THREE.MeshLambertMaterial({ color: '#6f97a2' });
  const veil = new THREE.MeshLambertMaterial({ color: '#e8f1f4', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  // Becken: Wand mit Deckplatte (außen gerundet), innen tiefer
  const basin = lathe([[5.0, 0.2], [5.95, 0], [6.05, 0.95], [5.9, 1.2], [5.3, 1.2], [5.15, 1.0], [5.15, 0.3]]);
  const pool = new THREE.CircleGeometry(5.16, 28).rotateX(-Math.PI / 2).translate(0, 0.85, 0);
  // Säule mit großer und kleiner Schale, oben ein Knauf
  const column = lathe([
    [0.001, 0.8], [0.95, 0.8], [0.7, 1.2], [0.55, 2.5], [1.95, 2.75], [2.05, 3.0], [1.8, 3.05],
    [0.5, 3.1], [0.42, 4.25], [1.0, 4.45], [1.05, 4.6], [0.35, 4.7], [0.3, 4.95], [0.001, 5.4],
  ], 20);
  const bowl = new THREE.CircleGeometry(1.82, 20).rotateX(-Math.PI / 2).translate(0, 2.98, 0);
  // Wasserschleier von der großen Schale ins Becken und von der kleinen in die große
  const fall = new THREE.CylinderGeometry(2.0, 2.6, 2.1, 24, 1, true).translate(0, 1.95, 0);
  const fall2 = new THREE.CylinderGeometry(1.0, 1.4, 1.5, 18, 1, true).translate(0, 3.75, 0);
  const parts: [THREE.BufferGeometry, THREE.Material, boolean][] = [
    [basin, stone, true], [pool, water, false], [column, stone, true], [bowl, water, false], [fall, veil, false], [fall2, veil, false],
  ];
  const m = new THREE.Matrix4();
  return parts.map(([g, mat, shadow]) => {
    const mesh = new THREE.InstancedMesh(g, mat, spots.length);
    spots.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, hf(p.x, p.y), p.y)));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.name = 'props-brunnen';
    mesh.computeBoundingSphere();
    return mesh;
  });
}

/** Straßentaube: gedrungener Rumpf, runder Kopf mit Schnabel, Schwanz, rötliche Beinchen; Farbe je Instanz. */
function pigeonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g0: THREE.BufferGeometry, color: string) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  };
  // Maße in Spieleinheiten (Figur ~5 hoch = 1,75 m → Taube gut 0,9 lang)
  put(new THREE.SphereGeometry(0.3, 8, 6).scale(1.45, 0.95, 0.9).rotateZ(0.15).translate(0, 0.42, 0), '#ffffff');
  put(new THREE.SphereGeometry(0.15, 7, 5).translate(0.4, 0.66, 0), '#d8d8e0');
  put(new THREE.ConeGeometry(0.045, 0.14, 4).rotateZ(-Math.PI / 2).translate(0.58, 0.64, 0), '#3a3432');
  put(new THREE.BoxGeometry(0.42, 0.05, 0.22).rotateZ(0.3).translate(-0.48, 0.42, 0), '#9a9aa2');
  for (const side of [1, -1]) put(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 4).translate(0.02, 0.11, side * 0.08), '#b4564a');
  return mergeGeometries(parts);
}

export async function buildProps(map: GameMap, trees: CityTree[], hf: HeightFn, boxes: CityBox[] = [], lawns: CityLawn[] = []): Promise<Props | null> {
  const geo = geoOf(map);
  const spots: Spot[] = [];
  const clears: Props['clears'] = [];
  const cont = containers(map, boxes);
  spots.push(...cont.spots);
  const metro = metroEntrances(map);
  spots.push(...metro.spots);
  spots.push(...bikeRacks(map, metro.spots));
  const uniRacks = uniBikeRacks(map);
  spots.push(...uniRacks);
  const studentRacks = studentBikeRacks(map, boxes, spots);
  spots.push(...studentRacks);
  const shelters = tramShelters(map, metro.spots, boxes);
  spots.push(...shelters.spots);
  const cat = catenary(map, hf);
  spots.push(...cat.spots);
  spots.push(...buoys(map));
  spots.push(...quayside(map, boxes, hf, trees));
  const jetties = lakeJetties(map, boxes, hf, trees);
  spots.push(...jetties);
  const boathouses = lakeBoathouses(map, boxes, hf, trees, jetties);
  spots.push(...boathouses);
  spots.push(...lakeBenches(map, boxes, trees, [...jetties, ...boathouses]));
  spots.push(...streamFootbridges(map, boxes, hf, trees));
  spots.push(...coastJetties(map, boxes, hf, trees));
  const uniCafes = studentCafes(map, boxes, spots, lawns);
  spots.push(...uniCafes);
  for (const z of geo.zones) {
    if (z.kind === 'friedhof') spots.push(...graves(z));
    else if (z.kind === 'moor') for (const w of moorWalk(z)) spots.push({ kind: 'steg', x: w.x, y: w.y, rot: -w.ang });
    else if (z.kind === 'fels') spots.push(...cliffs(z, hf, map));
    else if (z.kind === 'park') spots.push(...benches(z, trees));
    else if (z.kind === 'markt') {
      const s = stalls(z);
      spots.push(...s.spots);
      clears.push(...s.clears);
    }
  }
  // Garagen erst jetzt: Häuser, die Marktständen, Metro-Abgängen oder Wartehäuschen weichen, bekommen keine
  const gone = [...clears, ...metro.clears, ...shelters.clears];
  const garage = garages(map, boxes.filter((b) => !gone.some(([x0, y0, x1, y1]) => b.cx >= x0 && b.cx <= x1 && b.cy >= y0 && b.cy <= y1)), hf, trees);
  spots.push(...garage.spots);
  const beds = vegetableBeds(map, lawns, boxes, hf);
  spots.push(...beds.spots);
  const garden = gardenFurniture(map, lawns, boxes, hf, beds.spots);
  spots.push(...garden.spots);
  // Marktbrunnen: dort, wo der Stadtplan ihn als Wasserkreis zeichnet (cityGenerator, Fall 'markt')
  const fountains = geo.zones.filter((z) => z.kind === 'markt').map((z) => {
    const b = shapeBounds(z.shape);
    return { x: b.maxX - 14, y: b.maxY - 12 };
  });
  // Marktcafés vor einer Hausfront am Platzrand (vor dem Platzleben, damit Gruppen und Tauben ausweichen)
  const cafeBlocked = [...landmarkClears(map), ...clears];
  for (const z of geo.zones) {
    if (z.kind !== 'markt') continue;
    const cafe = marketCafes(map, z, boxes, cafeBlocked, fountains);
    spots.push(...cafe.spots);
    clears.push(...cafe.clears);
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
  // Bojen: Lage merken, damit sie je Bild schaukeln können
  const floating: { mesh: THREE.InstancedMesh; i: number; pos: THREE.Vector3; rot: number; ph: number; amp: number }[] = [];
  for (const [kind, list] of byKind) {
    const mesh = new THREE.InstancedMesh(shapes.get(kind)!, material, list.length);
    mesh.name = `props-${kind}`;
    const col = new THREE.Color();
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      pos.set(s.x, hf(s.x, s.y) + (s.lift ?? 0), s.y);
      if (s.size) scl.set(...s.size);
      else scl.setScalar(s.scale ?? 1);
      mesh.setMatrixAt(i, m.compose(pos, q, scl));
      if (s.color) mesh.setColorAt(i, col.set(s.color));
      // Bojen schaukeln kräftig, vertäute Boote im Stadtwasser nur sacht
      if (kind.startsWith('boje') || kind.startsWith('ruderboot')) floating.push({ mesh, i, pos: pos.clone(), rot: s.rot, ph: hash(s.x, s.y, 17) * 6.28, amp: kind.startsWith('boje') ? 1 : 0.4 });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    objects.push(mesh);
  }
  // Kaskaden des Wildbachs in der Klamm (Felsenburg)
  if (geo.id === 'felsenburg') objects.push(...(cascadeMeshes(hf) as THREE.InstancedMesh[]));
  // Trockenmauern an steilen Bergstraßen (nur Karten mit Gelände)
  objects.push(...(dryWalls(map, hf, boxes) as THREE.InstancedMesh[]));
  objects.push(...(canalQuays(map, hf) as THREE.InstancedMesh[]));
  // Weidetiere auf den Almwiesen (Felsenburg)
  const herd = grazing(map, trees, boxes);
  if (herd.length) objects.push(cowMesh(herd, hf));
  // dazu Springbrunnen in den Parks (Bäume dort entfallen, siehe treeClears)
  const wells = parkFountains(map);
  if (fountains.length || wells.length) objects.push(...fountainMeshes([...fountains, ...wells], hf));
  // Marktplatz-Leben: plaudernde Gruppen und pickende Tauben
  const plaza = plazaLife(map, boxes, clears, fountains);
  const pecking: { i: number; pos: THREE.Vector3; yaw: number; ph: number }[] = [];
  let pigeons: THREE.InstancedMesh | null = null;
  if (plaza.people.length) {
    const g = personGeometry();
    g.setAttribute('aWalk', new THREE.InstancedBufferAttribute(new Float32Array(plaza.people.length * 2), 2));
    const mesh = new THREE.InstancedMesh(g, figureMaterial(new THREE.Vector2(0, 2.6), 4.5), plaza.people.length);
    mesh.name = 'props-plaudernde';
    const col = new THREE.Color();
    plaza.people.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      pos.set(p.x, hf(p.x, p.y) + 0.05, p.y);
      mesh.setMatrixAt(i, m.compose(pos, q, scl.setScalar(1)));
      mesh.setColorAt(i, col.set(CLOTHES[Math.floor(hash(p.x, p.y, 97) * CLOTHES.length)]));
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    objects.push(mesh);
  }
  if (plaza.birds.length) {
    // Taubengrau, ab und zu eine dunkle, eine braune oder eine helle
    const FEATHERS = ['#6f727c', '#777a84', '#656872', '#7b7d87', '#45464d', '#8a7262', '#bdbab4', '#72747e'];
    pigeons = new THREE.InstancedMesh(pigeonGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), plaza.birds.length);
    pigeons.name = 'props-tauben';
    const col = new THREE.Color();
    plaza.birds.forEach((b, i) => {
      const p = new THREE.Vector3(b.x, (b.on ? hf(b.on[0], b.on[1]) + b.on[2] : hf(b.x, b.y)) + 0.03, b.y);
      q.setFromAxisAngle(up, b.yaw);
      pigeons!.setMatrixAt(i, m.compose(p, q, scl.setScalar(1.25)));
      pigeons!.setColorAt(i, col.set(FEATHERS[Math.floor(hash(b.x, b.y, 99) * FEATHERS.length)]));
      pecking.push({ i, pos: p, yaw: b.yaw, ph: b.ph });
    });
    pigeons.castShadow = true;
    pigeons.computeBoundingSphere();
    objects.push(pigeons);
  }
  // Wartende an den Tram-Häuschen: ein bis drei Leute auf dem Gehweg davor, meist zum Gleis gewandt
  if (byKind.has('wartehaeuschen')) {
    const people: { x: number; y: number; yaw: number }[] = [];
    for (const sp of shelters.spots) {
      const fx = Math.sin(sp.rot);
      const fy = Math.cos(sp.rot);
      const n = 1 + Math.floor(hash(sp.x, sp.y, 31) * 3);
      for (let k = 0; k < n; k++) {
        const along = (hash(sp.x, sp.y, 33 + k) - 0.5) * 7;
        const out = 3.2 + hash(sp.x, sp.y, 37 + k) * 0.9;
        const x = sp.x + fx * out + fy * along;
        const y = sp.y + fy * out - fx * along;
        if (people.some((p) => Math.hypot(p.x - x, p.y - y) < 1.6)) continue;
        // Blick zum Gleis, etwas gedreht; manche schauen die Straße entlang (kommt die Tram?)
        const look = hash(sp.x, sp.y, 41 + k) < 0.3 ? Math.atan2(fx, fy) + (along > 0 ? 1 : -1) * Math.PI / 2 : Math.atan2(fx, fy);
        const dx = Math.sin(look);
        const dy = Math.cos(look);
        people.push({ x, y, yaw: Math.atan2(-dy, dx) + (hash(sp.x, sp.y, 43 + k) - 0.5) * 0.7 });
      }
    }
    if (people.length) {
      const geo = personGeometry();
      geo.setAttribute('aWalk', new THREE.InstancedBufferAttribute(new Float32Array(people.length * 2), 2));
      const mesh = new THREE.InstancedMesh(geo, figureMaterial(new THREE.Vector2(0, 2.6), 4.5), people.length);
      mesh.name = 'props-wartende';
      // auf dem Gehweg (roads3d: 0,55 hoch, am Hang 0,6 mehr)
      const walk = 0.55 + (isFlat(hf) ? 0 : 0.6);
      const col = new THREE.Color();
      people.forEach((p, i) => {
        q.setFromAxisAngle(up, p.yaw);
        pos.set(p.x, hf(p.x, p.y) + walk, p.y);
        mesh.setMatrixAt(i, m.compose(pos, q, scl.setScalar(1)));
        mesh.setColorAt(i, col.set(CLOTHES[Math.floor(hash(p.x, p.y, 47) * CLOTHES.length)]));
      });
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      objects.push(mesh);
    }
  }
  // Fahrdraht als feine dunkle Linie (nur wenn die Masten geladen sind)
  if (byKind.has('fahrleitungsmast') && cat.wire.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(cat.wire, 3));
    const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2b2724' }));
    line.name = 'props-fahrdraht';
    objects.push(line as unknown as THREE.InstancedMesh);
  }
  // Marktstände nur, wenn sie auch geladen sind – sonst bleiben die Buden stehen
  const stallsLoaded = STALLS.some((k) => byKind.has(k));
  const free = [...(byKind.has('metro_eingang') ? metro.clears : []), ...(byKind.has('wartehaeuschen') ? shelters.clears : []), ...wells.map((w): [number, number, number, number] => [w.x - 9, w.y - 9, w.x + 9, w.y + 9])];
  return {
    objects,
    clears: [...(stallsLoaded ? clears : []), ...free],
    treeClears: free,
    // Garagen räumen nur Pflanzen (ihr Hüllrechteck kann Ecken von Nachbarhäusern streifen)
    plantClears: [
      ...grazingClears(herd),
      ...(byKind.has('garage_hell') ? garage.clears : []),
      ...(byKind.has('gemuesebeet') ? beds.clears : []),
      ...(byKind.has('gartengarnitur_gruen') ? garden.clears : []),
      ...uniRacks.map((r): [number, number, number, number] => [r.x - 7, r.y - 4, r.x + 7, r.y + 4]),
      ...studentRacks.map((r): [number, number, number, number] => [r.x - 4.5, r.y - 4.5, r.x + 4.5, r.y + 4.5]),
      ...uniCafes.map((c): [number, number, number, number] => [c.x - 6.5, c.y - 6.5, c.x + 6.5, c.y + 6.5]),
      // Spielplätze: keine Bäume, Büsche oder Grasbüschel im Sand (Kronen ragen weit herein)
      ...parkPlaygrounds(map).map((p): [number, number, number, number] => [p.x - 19, p.y - 19, p.x + 19, p.y + 19]),
    ],
    replaced: byKind.has('container') ? cont.replaced : new Set(),
    tick(now: number) {
      const t = now / 1000;
      const e = new THREE.Euler();
      if (pigeons && pigeons.visible) {
        // Picken: kurz nach vorn kippen, dazwischen Kopf hoch; ab und zu ein kleiner Schwenk
        for (const b of pecking) {
          const c = (t * 0.9 + b.ph) % 3;
          const dip = c < 0.5 ? Math.sin((c / 0.5) * Math.PI) * 0.55 : c > 1.6 && c < 1.9 ? Math.sin(((c - 1.6) / 0.3) * Math.PI) * 0.4 : 0;
          const turn = Math.sin(t * 0.3 + b.ph) * 0.4;
          e.set(0, b.yaw + turn, -dip, 'YXZ');
          q.setFromEuler(e);
          pigeons.setMatrixAt(b.i, m.compose(b.pos, q, scl.setScalar(1.25)));
        }
        pigeons.instanceMatrix.needsUpdate = true;
      }
      if (!floating.length) return;
      for (const b of floating) {
        // langsames Kippen in zwei Richtungen und leichtes Auf und Ab
        e.set(Math.sin(t * 1.1 + b.ph) * 0.13 * b.amp, b.rot, Math.sin(t * 0.83 + b.ph * 1.3) * 0.11 * b.amp, 'YXZ');
        q.setFromEuler(e);
        pos.copy(b.pos);
        pos.y += (Math.sin(t * 1.4 + b.ph * 0.7) * 0.18 - 0.05) * b.amp;
        b.mesh.setMatrixAt(b.i, m.compose(pos, q, scl.setScalar(1)));
        b.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    setDetail(level: number) {
      // Container ersetzen Klötze und bleiben daher auch in Stufe 0 stehen
      for (const o of objects) o.visible = level > 0 || o.name === 'props-container' || o.name === 'props-metro_eingang' || o.name === 'props-wartehaeuschen';
    },
  };
}
