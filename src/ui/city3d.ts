/**
 * Die Modellstadt als 3D-Körper: Boden (das Stadtbild ohne Häuser, mit Straßen und Linien),
 * Häuser als ein zusammengefasster Körper, Bäume als Instanzen, dazu der Kartensockel.
 * Häuser und Bäume kommen aus demselben Generator wie der 2D-Stadtplan – beide Ansichten
 * zeigen also dieselbe Stadt.
 */
import * as THREE from 'three';
import { geoOf, inShape } from '../game';
import type { GameMap } from '../game';
import { COLORS } from './cityGenerator';
import type { CityParts, CityTree } from './cityGenerator';
import { inkHex } from './inkStyle';
import { TRANSPORT_HEX } from './theme';
import { at, curveOf, tramTracks } from './transitGeometry';
import type { P } from './transitGeometry';
import { buildLandmarks, cleared } from './landmarks3d';
import { buildProps } from './props3d';
import { boxTouches } from './propSpots';
import { buildVegetation } from './vegetation3d';
import { avenueTrees } from './avenues3d';
import { industryYards } from './industry3d';
import { streetFurniture } from './streetFurniture3d';
import { cardWind } from './treeCards';
import { laundryMesh } from './laundry3d';
import { windAt } from './life3d';
import { buildHouseKit } from './houseKit3d';
import { buildRoads } from './roads3d';
import { buildBridges } from './bridges3d';
import { contactShadeTexture, noShade } from './contactShade';
import { buildDiorama, DIORAMA_BOTTOM } from './diorama3d';
import { ferryRoute, resample } from './waterway';
import { heightOf, isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';
import { groundCanvas, groundDetail, groundRefl, type GroundUniforms } from './ground3d';
import { HOUSE_SCALE, footing, hash, storeys } from './houseBase3d';
import { BRICK_WALLS, EAVE, PLASTER_WALLS, buildingsMesh, houseNight, houseRoof, houseWall, isOld, roofRise } from './buildings3d';
import { lateness, rowUnits, wallWindows, windowsMesh } from './windows3d';
import { castle, lighthouseFor } from './cityMarks3d';
import { streetLamps } from './lamps3d';


/** Bäume, Nadelbäume und Felsen als Instanzen (je Art ein Zeichenaufruf). */
function treeMeshes(trees: CityTree[], hf: HeightFn): THREE.Object3D[] {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const color = new THREE.Color();
  const make = (geo: THREE.BufferGeometry, base: string, list: CityTree[], place: (t: CityTree, i: number) => [number, number, number, number]) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((t, i) => {
      const [y, sx, sy, rot] = place(t, i);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      m.compose(p.set(t.x, y + hf(t.x, t.y), t.y), q, s.set(sx, sy, sx));
      mesh.setMatrixAt(i, m);
      color.set(base).multiplyScalar(0.85 + ((i * 7919) % 100) / 400);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const leafy = trees.filter((t) => t.kind === 'tree');
  const conifers = trees.filter((t) => t.kind === 'conifer');
  const rocks = trees.filter((t) => t.kind === 'rock');
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.16, 0.22, 1, 6);
  trunk.translate(0, 0.5, 0);
  const cone = new THREE.ConeGeometry(1, 1, 7);
  cone.translate(0, 0.5, 0);
  const stone = new THREE.DodecahedronGeometry(1, 0);
  return [
    make(trunk, '#6b4a2e', leafy, (t) => [0, t.r, t.r * 1.6, 0]),
    make(crown, inkHex(COLORS.treeDark, 0.55), leafy, (t, i) => [t.r * 2.3, t.r * 1.25, t.r * 1.15, i]),
    make(cone, inkHex('#2b5f35', 0.55), conifers, (t, i) => [0, t.r * 1.1, t.r * 4.2, i]),
    make(stone, '#a59d8a', rocks, (t, i) => [t.r * 0.2, t.r * 1.2, t.r * 0.7, i]),
  ];
}

/**
 * Flaches Band entlang einer Punktfolge (Kartenkoordinaten), `y` über dem Boden.
 * `dash`: [Strich, Lücke] in Karteneinheiten für gestrichelte Linien.
 */
function ribbon(lines: P[][], width: number, y: number, dash?: [number, number], hf: HeightFn = () => 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a0: P, b0: P) => {
    // am Hang in kurze Stücke teilen, damit das Band dem Gelände folgt
    const steps = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.y - a0.y) / 8));
    for (let k = 0; k < steps; k++) {
      const a = { x: a0.x + ((b0.x - a0.x) * k) / steps, y: a0.y + ((b0.y - a0.y) * k) / steps };
      const b = { x: a0.x + ((b0.x - a0.x) * (k + 1)) / steps, y: a0.y + ((b0.y - a0.y) * (k + 1)) / steps };
      piece(a, b);
    }
  };
  const piece = (a: P, b: P) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (width / 2);
    const ny = (dx / len) * (width / 2);
    // nach oben zeigende Dreiecke (gegen den Uhrzeigersinn von oben gesehen)
    const ya = y + hf(a.x, a.y);
    const yb = y + hf(b.x, b.y);
    pos.push(a.x - nx, ya, a.y - ny, b.x + nx, yb, b.y + ny, b.x - nx, yb, b.y - ny);
    pos.push(a.x - nx, ya, a.y - ny, a.x + nx, ya, a.y + ny, b.x + nx, yb, b.y + ny);
  };
  for (const pts of lines) {
    if (!dash) {
      for (let i = 0; i < pts.length - 1; i++) quad(pts[i], pts[i + 1]);
      // runde Gelenke sparen wir uns: kleine Überlappung an jedem Punkt
      continue;
    }
    // gestrichelt: entlang der Bogenlänge Stücke ausschneiden
    const [on, off] = dash;
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let t = 0;
      while (t < len) {
        const phase = s % (on + off);
        const step = Math.min(len - t, phase < on ? on - phase : on + off - phase);
        if (phase < on) {
          const p = (u: number): P => ({ x: a.x + ((b.x - a.x) * u) / len, y: a.y + ((b.y - a.y) * u) / len });
          quad(p(t), p(t + step));
        }
        t += step;
        s += step;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Tram, Metro und Fähre als farbige Bänder über dem Boden – im Stadtbild allein gehen die
 * dünnen Linien von der Seite gesehen unter. Die Metro fährt unter der Stadt: sie scheint
 * durch die Häuser hindurch (halb durchsichtig, immer sichtbar).
 */
/** Linienzug seitlich versetzt (positiv = links in Laufrichtung). */
function offsetLine(pts: P[], d: number): P[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    return { x: p.x - (dy / l) * d, y: p.y + (dx / l) * d };
  });
}

function transitMeshes(map: GameMap, hf: HeightFn): THREE.Object3D[] {
  // am Hang etwas höher, sonst taucht das Band zwischen den Stützpunkten ins Gelände
  const lift = isFlat(hf) ? 0 : 1.2;
  const rb = (lines: P[][], width: number, y: number, dash?: [number, number]) => ribbon(lines, width, y + lift, dash, hf);
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const sample = (t: 'metro' | 'faehre' | 'seilbahn') =>
    map.edges
      .filter((e) => e.transport === t)
      .map((e) => {
        const cv = curveOf(e, pos, map);
        return Array.from({ length: 33 }, (_, i) => at(cv, i / 32));
      });
  const edge = '#f8f0db';
  const out: THREE.Object3D[] = [];
  const add = (g: THREE.BufferGeometry, color: string, opts: THREE.MeshBasicMaterialParameters = {}, order = 0) => {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...opts }));
    m.renderOrder = order;
    out.push(m);
  };
  const tram = tramTracks(map).map((t) => t.pts);
  if (tram.length) {
    add(rb(tram, 6.2, 0.9), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(rb(tram, 3.8, 1.1), TRANSPORT_HEX.tram, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    // Schienen im Band (Spur wie die Räder der Blender-Tram): blanker Kopf, daneben die dunkle Rille
    const rails = tram.flatMap((line) => [offsetLine(line, 1.9), offsetLine(line, -1.9)]);
    add(rb(rails, 0.62, 1.1), '#4a4440', { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    add(rb(rails, 0.26, 1.1), '#b9b4aa', { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  }
  const metro = sample('metro');
  if (metro.length) {
    const xray = { transparent: true, depthTest: false, depthWrite: false };
    add(rb(metro, 9, 1.2), edge, { ...xray, opacity: 0.35 }, 3);
    add(rb(metro, 5.5, 1.3), TRANSPORT_HEX.metro, { ...xray, opacity: 0.7 }, 4);
    add(rb(metro, 1.6, 1.4, [6, 7]), '#e6d6ff', { ...xray, opacity: 0.9 }, 5);
  }
  // Fähre nur übers Wasser; vom Feld zum Anleger ein feiner Fußweg
  const routes = map.edges.filter((e) => e.transport === 'faehre').map((e) => ferryRoute(map, e));
  const ferry = routes.map((r) => resample(r.water, 8));
  if (ferry.length) {
    add(rb(ferry, 5.6, 1.0, [9, 7]), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(rb(ferry, 3.6, 1.2, [9, 7]), TRANSPORT_HEX.faehre, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const paths = routes.flatMap((r) => [resample(r.landA, 4), resample(r.landB, 4)]);
    add(rb(paths, 1.5, 1.2, [2, 4]), TRANSPORT_HEX.faehre, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, transparent: true, opacity: 0.8 });
  }
  const cable = sample('seilbahn');
  if (cable.length) add(rb(cable, 3.2, 1.2), TRANSPORT_HEX.seilbahn);
  return out;
}



export interface City3D {
  group: THREE.Group;
  /** Geländehöhe an einer Kartenstelle */
  height: HeightFn;
  /** Schornsteine (Dachspitzen einiger Häuser) für den Rauch */
  chimneys: THREE.Vector3[];
  /** 0 = heller Tag … 1 = tiefe Nacht (Fenster, Laternen, Leuchtturm); hour: Spieluhr (Fenster gehen spät nach und nach aus) */
  setLight(k: number, wet?: number, hour?: number): void;
  /** In jedem Bild: Lichter, die an- und ausgehen, kreisender Leuchtturm; Kameraort für die Baumfassungen */
  tick(now: number, camera?: THREE.Vector3): void;
  /** Grafikstufe 0–2: Nahbereich für feine Bäume und den Häuser-Baukasten */
  setDetail(q: number): void;
  dispose(): void;
}

/**
 * Baut die Modellstadt. `maxTexture`: größte Texturkante des Geräts (Tablets oft 4096).
 * Dauert je nach Gerät ein bis drei Sekunden (das Umfärben des Bodens).
 */
export async function buildCity3D(map: GameMap, maxTexture: number, anisotropy: number): Promise<City3D> {
  const parts: CityParts = { boxes: [], trees: [], lawns: [], vines: [] };
  // Wahrzeichen laden, während das Stadtbild entsteht
  const marksP = buildLandmarks(map, heightOf(map));
  const scale = Math.min(3, maxTexture / Math.max(map.width, map.height));
  const { canvas, mask } = await groundCanvas(map, scale, parts);
  const maskTex = new THREE.CanvasTexture(mask);
  maskTex.colorSpace = THREE.NoColorSpace;
  const groundU: GroundUniforms = {
    uTime: { value: 0 },
    uDay: { value: 1 },
    uGroundMask: { value: maskTex },
    uTexel: { value: new THREE.Vector2(1 / canvas.width, 1 / canvas.height) },
    uAo: { value: noShade() },
    uWorld: { value: new THREE.Vector2(map.width, map.height) },
    uRefl: groundRefl,
  };
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const group = new THREE.Group();
  const hf = heightOf(map);
  const flat = isFlat(hf);
  // Boden: flach eine Fläche, sonst ein Netz alle ~7 Einheiten, das dem Gelände folgt
  const sx = flat ? 1 : Math.ceil(map.width / 7);
  const sz = flat ? 1 : Math.ceil(map.height / 7);
  const groundGeo = new THREE.PlaneGeometry(map.width, map.height, sx, sz);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(map.width / 2, 0, map.height / 2);
  if (!flat) {
    const gp = groundGeo.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setY(i, hf(gp.getX(i), gp.getZ(i)));
    groundGeo.computeVertexNormals();
  }
  const groundMat = new THREE.MeshLambertMaterial({ map: tex });
  groundDetail(groundMat, groundU);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'ground';

  // Sockel: die Karte liegt wie eine Modellplatte auf dem Schreibtisch
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(map.width + 24, 6, map.height + 24),
    new THREE.MeshLambertMaterial({ color: '#6f5a40' }),
  );
  // Oberseite deutlich unter dem Boden – sonst flimmern Boden und Sockel bei großem Abstand ineinander
  slab.position.set(map.width / 2, DIORAMA_BOTTOM - 3, map.height / 2);
  // Schnittkante am Kartenrand: Erdschichten, Fels und Wasser im Querschnitt bis hinunter zur Platte
  const md = mask.getContext('2d')!.getImageData(0, 0, mask.width, mask.height).data;
  const diorama = buildDiorama(map, hf, (x, y) => {
    const mx = Math.min(mask.width - 1, Math.max(0, Math.floor((x / map.width) * mask.width)));
    const my = Math.min(mask.height - 1, Math.max(0, Math.floor((y / map.height) * mask.height)));
    return md[(my * mask.width + mx) * 4] > 127;
  });
  slab.receiveShadow = true;

  // Wo ein Wahrzeichen steht, entfallen die einfachen Klötze und Bäume des Generators
  const marks = await marksP;
  parts.boxes = parts.boxes.filter((b) => !cleared(marks.clears, b.cx, b.cy));
  parts.trees = parts.trees.filter((t) => !cleared(marks.clears, t.x, t.y));
  // Parks etwas lichten: die Hälfte der Bäume weg, damit Wiesen, Wege und Bänke sichtbar werden
  const parks = geoOf(map).zones.filter((z) => z.kind === 'park');
  parts.trees = parts.trees.filter((t) => {
    if (!parks.some((z) => inShape([t.x, t.y], z.shape))) return true;
    const h = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453;
    return h - Math.floor(h) > 0.5;
  });
  // Kleinkram: Grabsteine, Bänke, Marktstände (die Stände ersetzen die Buden-Klötze)
  const props = await buildProps(map, parts.trees, hf, parts.boxes, parts.lawns ?? []);
  if (props) parts.boxes = parts.boxes.filter((b) => !cleared(props.clears, b.cx, b.cy) && !props.replaced.has(b));
  const plantClears = props ? [...props.treeClears, ...props.plantClears] : [];
  if (plantClears.length) parts.trees = parts.trees.filter((t) => !cleared(plantClears, t.x, t.y));
  // Metro-Abgänge: auch Häuser, die nur mit einer Ecke hineinragen, entfallen
  if (props?.treeClears.length) parts.boxes = parts.boxes.filter((b) => !boxTouches(props.treeClears, b));
  // Alleebäume in Villen- und Gründerzeitstraßen (nur 3D)
  parts.trees.push(...avenueTrees(map, parts.boxes, parts.trees, plantClears));
  // Industrieviertel: Laderampen, Ladegleise, Güterwagen auf den Hofseiten der Hallen
  const yards = industryYards(map, parts.boxes, hf, plantClears);
  plantClears.push(...yards.clears);
  parts.trees = parts.trees.filter((t) => !cleared(yards.clears, t.x, t.y));
  // Litfaßsäulen, Briefkästen, Telefonzellen, Handkarren (nur 3D)
  const furniture = streetFurniture(map, parts.boxes, parts.trees, hf, [...plantClears, ...(props?.clears ?? []), ...(props?.treeClears ?? [])]);
  plantClears.push(...furniture.clears);
  group.add(furniture.group);
  // Altstadt-Charakter fließend: Anteil der Altstadt in der Umgebung (9 Proben im Umkreis von 30)
  // als Wahrscheinlichkeit, dazu wenige Ausreißer anderswo – keine harten Viertelgrenzen
  const geo3 = geoOf(map);
  const oldShare = parts.boxes.map((b) => {
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'altstadt') n++;
    }
    return n / 9;
  });
  const oldTown = (i: number) => hash(i + 71) < Math.max(0.03, oldShare[i] * 0.85);
  // Kanal- und Hafenviertel: Backsteinhäuser ab zwei Geschossen werden zu Speichern (fließend wie oben)
  parts.boxes.forEach((b, i) => {
    if (!BRICK_WALLS.has(b.roof.wall) || b.roof.kind !== 'pitched' || storeys(b.H * HOUSE_SCALE).rows < 2) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'kanal') n++;
    }
    if (hash(i + 83) < Math.max(0.04, (n / 9) * 0.8)) b.look = 'speicher';
  });
  // Blockrand (Gründerzeit): verputzte Altbauten und flache Mietshäuser ab zwei Geschossen bekommen
  // Stuck, Quaderputz und Gründerzeitfarben – ebenso fließend nach dem Anteil in der Umgebung
  parts.boxes.forEach((b, i) => {
    if (b.look || isOld(b, i, oldTown) || BRICK_WALLS.has(b.roof.wall) || storeys(b.H * HOUSE_SCALE).rows < 2) return;
    if (b.roof.kind !== 'pitched' && b.roof.kind !== 'flat') return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'blockrand') n++;
    }
    // flache Mietshäuser nur in Blockrand-Nähe (ein Ausreißer im Neubaugebiet sähe falsch aus)
    const p = b.roof.kind === 'flat' && n === 0 ? 0 : Math.max(0.03, (n / 9) * 0.85);
    if (hash(i + 89) < p) b.look = 'gruenderzeit';
  });
  // Neubauviertel: flache Häuser ab drei Geschossen mit hellen Fassaden und Brüstungsfeldern (fließend)
  const uni = geo3.districts.find((d) => d.name === 'Universitätsviertel');
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'flat' || PLASTER_WALLS.has(b.roof.wall) || BRICK_WALLS.has(b.roof.wall)) return;
    // Universitätsviertel: die flachen Häuser nahe der Mitte werden Studentenwohnheime im Neubaustil
    // (Brüstungsfelder, Balkonreihen, ein Geschoss höher) – nach außen hin seltener, keine harte Grenze
    const dorm = uni ? Math.max(0, 1 - Math.hypot(b.cx - uni.cx, b.cy - uni.cy) / 130) * 0.9 : 0;
    if (hash(i + 97) < dorm) {
      b.H = Math.max(b.H, 15.5 / HOUSE_SCALE);
      b.look = 'neubau';
      return;
    }
    if (storeys(b.H * HOUSE_SCALE).rows < 3) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'neubau') n++;
    }
    if (hash(i + 93) < Math.max(0.05, (n / 9) * 0.9)) b.look = 'neubau';
  });
  // Wohnviertel: verputzte Satteldachhäuser werden zu Doppel- und Reihenhäusern (fließend)
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'pitched' || !PLASTER_WALLS.has(b.roof.wall) || isOld(b, i, oldTown) || rowUnits(b) < 2) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'wohn') n++;
    }
    if (hash(i + 95) < Math.max(0.03, (n / 9) * 0.7)) b.look = 'reihen';
  });
  // Villenviertel: verputzte Satteldachhäuser bekommen Walmdach, teils Schiefer und Türmchen (fließend)
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'pitched' || !PLASTER_WALLS.has(b.roof.wall) || isOld(b, i, oldTown)) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'villen') n++;
    }
    if (hash(i + 91) < Math.max(0.03, (n / 9) * 0.85)) b.look = 'villa';
  });
  const windows = windowsMesh(parts.boxes, hf);
  const tower = lighthouseFor(map, hf);
  // Jedes zwölfte Haus mit Satteldach raucht aus seinem Schornstein
  const houses = buildingsMesh(parts.boxes, hf, oldTown);
  const lamps = streetLamps(map, hf, houses.wallLamps);
  const washing = laundryMesh(houses.laundry);
  const chimneys = [...houses.smoke, ...marks.smoke];
  // Bäume aus Blender; lädt die Datei nicht, die einfachen Formen
  const plants = await buildVegetation(map, parts.trees, hf, {
    lawns: (parts.lawns ?? []).filter((l) => !cleared(marks.clears, l.x, l.y)),
    boxes: parts.boxes,
    vines: parts.vines,
    avoid: plantClears,
  });
  // Fensterrahmen, Türen, Gauben, Balkone aus Blender (nur in Kameranähe)
  const kit = await buildHouseKit(map, parts.boxes, {
    slots: (box) => wallWindows(box, hf),
    storeys,
    roofTop: (box) => footing(box, hf).top + box.H * HOUSE_SCALE,
    roofColor: (i) => houseRoof(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    wallColor: (i) => houseWall(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    roofRise: (i) => roofRise(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    oldTown: (i) => isOld(parts.boxes[i], i, oldTown),
    scale: HOUSE_SCALE,
    eave: EAVE,
  }, hf);
  if (kit) group.add(...kit.objects);
  // Straßen als echte Körper (scharf aus jeder Nähe)
  // Kontaktschatten erst jetzt: Häuser und Bäume stehen fest (Wahrzeichen und Kleinkram haben Platz geschaffen)
  groundU.uAo.value = contactShadeTexture(map, parts.boxes, parts.trees, yards.stains);
  group.add(...buildRoads(map, hf, tex, groundU.uAo.value));
  const bridges = buildBridges(map, hf);
  if (bridges) group.add(bridges);
  group.add(ground, slab, diorama, houses.mesh, windows.mesh, ...lamps.objects, ...(plants?.objects ?? treeMeshes(parts.trees, hf)), ...transitMeshes(map, hf));
  // Die einfache Burg nur, wenn das Blender-Modell nicht geladen hat
  const fort = marks.models.has('burg') || marks.models.has('ruine') ? null : castle(map, hf);
  if (fort) group.add(fort);
  if (tower) group.add(tower.group);
  group.add(marks.group);
  if (props) group.add(...props.objects);
  if (yards.mesh) group.add(yards.mesh);
  if (washing) group.add(washing);
  marks.setLight(0);
  windows.setLight(0);
  lamps.setLight(0);
  tower?.setLight(0);
  const flag = fort?.userData.flag as THREE.Mesh | undefined;
  const flagBase = flag ? Float32Array.from(flag.geometry.attributes.position.array) : null;

  return {
    group,
    height: hf,
    chimneys,
    setLight(k: number, wet = 0, hour = 12) {
      groundU.uDay.value = 1 - k;
      marks.setLight(k);
      windows.setLight(k, lateness(hour));
      lamps.setLight(k, wet);
      tower?.setLight(k);
      kit?.setLight(k);
      houseNight.value = k;
    },
    setDetail(q: number) {
      plants?.setDetail(q);
      kit?.setDetail(q);
      props?.setDetail(q);
      lamps.setDetail(q);
    },
    tick(now: number, camera?: THREE.Vector3) {
      if (camera) {
        plants?.update(camera, now);
        kit?.update(camera, now);
      }
      groundU.uTime.value = (now / 1000) % 3600;
      props?.tick(now);
      // Pflanzen wiegen sich im selben Wind, der den Rauch treibt
      const wind = windAt(now);
      cardWind.uTime.value = (now / 1000) % 3600;
      cardWind.uWind.value.set(Math.cos(wind.a), wind.s, -Math.sin(wind.a));
      windows.tick(now);
      marks.tick(now);
      tower?.tick(now);
      if (flag && flagBase) {
        // Welle läuft vom Mast zum Ende der Fahne
        const p = flag.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = flagBase[i * 3];
          p.setZ(i, Math.sin(x * 0.55 - now / 180) * x * 0.12);
        }
        p.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
          (x as THREE.PointsMaterial).map?.dispose();
          x.dispose();
        });
      });
      tex.dispose();
      maskTex.dispose();
    },
  };
}
