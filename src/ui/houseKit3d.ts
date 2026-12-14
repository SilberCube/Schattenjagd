/**
 * Häuser-Baukasten aus Blender (tools/blender/hauskit.py → public/models/hauskit.glb):
 * Fensterrahmen mit Bank und Sturz, Fensterläden, Bogenstürze an Backsteinhäusern, Fachwerk,
 * Haustüren mit Treppe, Ladentüren mit Markise, Dachgauben, Balkone, Blumenkästen, Erker sowie
 * Dachrinnen mit Fallrohren an den Traufen der Satteldächer.
 *
 * Die Häuser selbst baut city3d.ts; die Teile sitzen auf demselben Fensterraster wie das
 * Nachtlicht. Nur in der Nähe der Kamera (aus der Ferne sieht man sie ohnehin nicht) – je Teil ein
 * Zeichenaufruf, alle paar hundert Millisekunden neu verteilt. Reine Kulisse.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox } from './cityGenerator';
import { loadShapes } from './glbShapes';
import type { HeightFn } from './terrain3d';

/** Bis hierhin (Abstand zur Kamera) zeigen Häuser ihre Baukasten-Teile */
const NEAR = 380;
const NEAR_BY_QUALITY = [0, 220, NEAR];
/** Im äußeren Teil des Bereichs wachsen die Teile weich aus der Wand (kein hartes Aufpoppen) */
const FADE = 0.3;
const MOVE = 8;

/** Was city3d.ts über ein Haus weiß (wird hereingereicht, damit beide Dateien dasselbe rechnen). */
export interface HouseInfo {
  slots(box: CityBox): {
    x: number; y: number; z: number; nx: number; nz: number;
    w: number; h: number; row: number; col: number; cols: number; wall: number; door: boolean; ground: number; luke?: boolean;
  }[];
  storeys(H: number): { rows: number; cellH: number };
  /** Höhe der Hausoberkante (Traufe) in Weltkoordinaten */
  roofTop(box: CityBox): number;
  /** Dachfarbe wie im Hauskörper */
  roofColor(i: number): string;
  /** Wandfarbe wie im Hauskörper (für Erker) */
  wallColor(i: number): string;
  scale: number;
  /** Dachüberstand an der Traufe (wie EAVE in city3d.ts) */
  eave: number;
  /** Firsthöhe über der Traufe wie im Hauskörper (Altstadt steiler) */
  roofRise?(i: number): number;
  /** Altstadt-Fachwerkhaus? (dann Fachwerk- und Ladenfenster) */
  oldTown?(i: number): boolean;
}

/** Die Rinne hängt 0,35 unter der Traufkante; ihre Sohle liegt so viel tiefer als die Rohroberkante hoch */
const GUTTER_DROP = 0.35;
const PIPE_BELOW_FASCIA = 0.69;

const PLAIN = new Set(['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0']);
const BRICK = new Set(['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72']);

function hash(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

interface Item {
  kind: string;
  m: THREE.Matrix4;
  color: THREE.Color;
  /** Teil an der Wand (wird zum Einblenden flach gedrückt) oder auf dem Dach (wächst) */
  flat: boolean;
  /** Mittelpunkt für den Abstand zur Kamera */
  x: number;
  y: number;
  z: number;
}

export interface HouseKit {
  objects: THREE.Object3D[];
  update(camera: THREE.Vector3, now: number): void;
  /** Grafikstufe 0–2: Stufe 0 ohne Baukasten */
  setDetail(q: number): void;
  /** 0 = Tag … 1 = Nacht: Glas in Erkern, Gauben und Schaufenstern leuchtet warm */
  setLight(k: number): void;
}

/** Teile mit Glas, das nachts wie die Fenster der Hauswände leuchtet */
const GLOW_KINDS = new Set(['erker', 'tuer_laden', 'gaube_front', 'gaube_schlepp_front', 'gaube_spitz_front', 'schaufenster_rot', 'schaufenster_gruen', 'schaufenster_blau', 'tuer_klassik', 'tuer_vordach', 'tuer_gruen']);
/**
 * Haustüren: grüne Türblätter sind nach der Umfärbung so dunkel und kühl wie Glas. Dort zählt
 * nur das Oberlicht, das in hauskit.py (tuer) auf fester Höhe sitzt: Sockel 1,1 + Tür 2,5,
 * Glas von 0,45 bis 0,05 unter der Oberkante, 0,07 vor der Wand.
 */
const GLASS_BAND: Record<string, [number, number]> = {
  tuer_klassik: [3.13, 3.57],
  tuer_vordach: [3.13, 3.57],
  tuer_gruen: [3.13, 3.57],
};

/**
 * Glasflächen erkennen: in diesen Teilen ist nur das Glas so dunkel und dabei kaum rötlich (nach der
 * Tusche-Umfärbung ≈ 0,047/0,038/0,032; dunkles Holz hat drei- bis viermal so viel Rot wie Blau,
 * Rahmen und Wand sind hell). Ergibt je Ecke 1 (Glas) oder 0.
 */
function glassMask(geo: THREE.BufferGeometry, band?: [number, number]): THREE.BufferGeometry {
  const g = geo.clone();
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  const pos = g.getAttribute('position');
  const mask = new Float32Array(g.getAttribute('position').count);
  if (col) {
    for (let i = 0; i < mask.length; i++) {
      const r = col.getX(i);
      const gg = col.getY(i);
      const b = col.getZ(i);
      const y = pos.getY(i);
      // Glas liegt 0,07 vor dem Ursprung; der Riegel darunter steht weiter vor, das Türblatt dahinter
      const inBand = !band || (y >= band[0] && y <= band[1] && Math.abs(Math.abs(pos.getZ(i)) - 0.07) < 0.006);
      mask[i] = inBand && r < 0.055 && r < b * 1.7 && gg >= b ? 1 : 0;
    }
  }
  g.setAttribute('aGlass', new THREE.BufferAttribute(mask, 1));
  return g;
}

/**
 * Wie die Fenster der Hauswände (windowsMesh in city3d.ts): in der Dämmerung geht ein Licht nach dem
 * anderen an (Schwelle je Instanz aus ihrer Lage), gut die Hälfte brennt, warm in vier Tönen.
 */
function glowMaterial(uLight: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = uLight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlass;\nvarying float vGlass;\nvarying vec2 vSeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlass = aGlass;
        #ifdef USE_INSTANCING
          vSeed = instanceMatrix[3].xz;
        #else
          vSeed = vec2(0.0);
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLight;\nvarying float vGlass;\nvarying vec2 vSeed;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float h1 = fract(sin(dot(floor(vSeed * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
          float h2 = fract(sin(dot(floor(vSeed * 4.0), vec2(39.346, 11.135))) * 24634.6345);
          float lit = step(0.08 + h1 * 0.85, uLight) * step(h2, 0.62) * vGlass;
          vec3 warm = mix(vec3(1.0, 0.85, 0.54), vec3(1.0, 0.7, 0.35), h1);
          diffuseColor.rgb *= 1.0 - lit;
          totalEmissiveRadiance += warm * lit * 0.95;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'hauskit-glow';
  return m;
}

const WHITE = new THREE.Color(1, 1, 1);

export async function buildHouseKit(map: GameMap, boxes: CityBox[], info: HouseInfo, _hf: HeightFn): Promise<HouseKit | null> {
  let shapes: Map<string, THREE.BufferGeometry>;
  try {
    shapes = await loadShapes('hauskit', 0.45);
  } catch {
    return null;
  }
  const city = geoOf(map).id;
  const items: Item[] = [];
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3();
  const S = new THREE.Vector3();

  /** Teil an einer Wand: Ursprung auf der Wandfläche, Z nach außen */
  const atWall = (kind: string, x: number, y: number, z: number, nx: number, nz: number, sx: number, sy: number, color = WHITE) => {
    Z.set(nx, 0, nz);
    X.set(nz, 0, -nx);
    const m = new THREE.Matrix4().makeBasis(X, Y, Z).scale(S.set(sx, sy, 1)).setPosition(x, y, z);
    items.push({ kind, m, color, flat: true, x, y, z });
  };

  /** Liegt der Punkt in einem (gedrehten) Hauskörper? Für Erker: nur dort, wo vor der Tür Platz ist. */
  const insideHouse = (px: number, pz: number, self: number) =>
    boxes.some((b, j) => {
      if (j === self) return false;
      const dx = px - b.cx;
      const dz = pz - b.cy;
      if (Math.abs(dx) > b.w + b.d || Math.abs(dz) > b.w + b.d) return false;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dz * s) <= b.w / 2 && Math.abs(-dx * s + dz * c) <= b.d / 2;
    });
  /** Freier Blick auf die Wand: bis 10 Einheiten vor dem Punkt kein anderes Haus */
  const openFront = (x: number, z: number, nx: number, nz: number, self: number) =>
    [2.5, 5, 7.5, 10].every((t) => !insideHouse(x + nx * t, z + nz * t, self));

  boxes.forEach((box, i) => {
    const u = hash(box.cx, box.cy);
    const wall = box.roof.wall;
    const pitched = box.roof.kind === 'pitched';
    // Stil des Hauses → Fenster- und Türform
    let win: string;
    let door: string;
    if (info.oldTown?.(i)) {
      win = u < 0.55 ? 'fenster_fachwerk' : u < 0.75 ? 'fenster_laden_gruen' : u < 0.88 ? 'fenster_laden_rot' : 'fenster_klassik';
      door = u < 0.5 ? 'tuer_klassik' : 'tuer_gruen';
    } else if (box.look === 'gruenderzeit') {
      win = u < 0.8 ? 'fenster_klassik' : 'fenster_laden_gruen';
      door = 'tuer_klassik';
    } else if (BRICK.has(wall)) {
      win = 'fenster_bogen';
      door = 'tuer_gruen';
    } else if (!PLAIN.has(wall) || !pitched) {
      win = 'fenster_modern';
      door = 'tuer_vordach';
    } else if (city === 'nebelinsel') {
      win = ['fenster_laden_blau', 'fenster_laden_gruen', 'fenster_laden_rot', 'fenster_klassik'][Math.floor(u * 4)];
      door = u < 0.5 ? 'tuer_gruen' : 'tuer_klassik';
    } else if (city === 'felsenburg') {
      win = u < 0.3 ? 'fenster_fachwerk' : u < 0.55 ? 'fenster_laden_gruen' : u < 0.65 ? 'fenster_laden_rot' : 'fenster_klassik';
      door = 'tuer_klassik';
    } else {
      win = u < 0.7 ? 'fenster_klassik' : u < 0.85 ? 'fenster_laden_gruen' : 'fenster_laden_blau';
      door = u < 0.6 ? 'tuer_klassik' : 'tuer_gruen';
    }
    // Ladeluken der Speicher bekommen keine Fensterrahmen
    const slots = info.slots(box).filter((sl) => !sl.luke);
    // Laden im Erdgeschoss: Altstadthäuser mit breiten Fensterachsen
    // Gründerzeit: viele Läden mit Markise in der Ladenzeile
    const gz = box.look === 'gruenderzeit';
    const shop = gz ? hash(box.cx, box.cy, 3) < 0.45 : pitched && PLAIN.has(wall) && city !== 'nebelinsel' && hash(box.cx, box.cy, 3) < 0.18;
    // Blumenkästen: Altbauten mit klassischen Fenstern oder Läden
    const flowers = (gz || (pitched && PLAIN.has(wall))) && win !== 'fenster_modern' && hash(box.cx, box.cy, 8) < 0.35;
    // Balkone an manchen Neubauten
    // Neubauten im Neubauviertel fast alle mit Balkonen, in jeder Achse ohne Brüstungsfeld
    const neu = box.look === 'neubau';
    const balconies = !gz && box.roof.kind === 'flat' && !BRICK.has(wall) && hash(box.cx, box.cy, 4) < (neu ? 0.85 : 0.5);
    // Erker über der Haustür mancher Altbauten ab drei Geschossen (nicht über Läden mit Markise);
    // er reicht vom ersten bis zum vorletzten Obergeschoss, das Dach bleibt unter der Traufe
    const { rows, cellH } = info.storeys(box.H * info.scale);
    const entry = slots.find((s) => s.door);
    const erker = (gz || (pitched && PLAIN.has(wall))) && !shop && rows >= 3 && !!entry && entry.cols >= 3 && hash(box.cx, box.cy, 12) < 0.45 && openFront(entry.x, entry.z, entry.nx, entry.nz, i) ? entry : null;
    // Schaufenster mit Markise neben der Ladentür: Erdgeschossfenster der Türwand, je Laden eine Farbe
    // (meist rot wie die Ladentür); nur wo davor Platz ist, damit die Markise in kein Nachbarhaus ragt
    const shopDoor = shop && entry && entry.w >= 1.7 ? entry : null;
    const vitrine = shopDoor ? (['schaufenster_rot', 'schaufenster_rot', 'schaufenster_gruen', 'schaufenster_blau'] as const)[Math.floor(hash(box.cx, box.cy, 13) * 4)] : null;
    for (const s of slots) {
      if (vitrine && shopDoor && s.row === 0 && !s.door && s.wall === shopDoor.wall && s.h >= 1.9 && s.y - s.ground - 1.35 * s.h > -0.1 && openFront(s.x, s.z, s.nx, s.nz, i)) {
        atWall(vitrine, s.x, s.y, s.z, s.nx, s.nz, s.w, s.h);
        continue;
      }
      if (erker && s.wall === erker.wall && s.col === erker.col && s.row >= 1 && s.row <= rows - 2) continue;
      if (s.door) {
        // Ladentür braucht eine breite Fensterachse (Fenster 1,7 breit = Achse ≥ 3,4)
        const kind = shop && s.w >= 1.7 ? 'tuer_laden' : door;
        atWall(kind, s.x, s.ground, s.z, s.nx, s.nz, 1, 1);
        continue;
      }
      // Fachwerk nur bei kleinen Häusern, sonst wird es unruhig
      // im obersten Geschoss ohne obere Streben (sie stächen sonst über der Traufe durchs Dach)
      const k = win !== 'fenster_fachwerk' ? win : s.row > 1 ? 'fenster_klassik' : s.row === rows - 1 ? 'fenster_fachwerk_oben' : win;
      atWall(k, s.x, s.y, s.z, s.nx, s.nz, s.w, s.h);
      // Blumenkästen auf den Fensterbänken mancher Altbauten (nicht im Erdgeschoss)
      if (flowers && s.row >= 1 && hash(s.x, s.z, 9) < 0.7) {
        const kind = hash(s.x, s.z, 10) < 0.55 ? 'blumenkasten_rot' : 'blumenkasten_bunt';
        atWall(kind, s.x, s.y - s.h * 0.55, s.z, s.nx, s.nz, s.w, 1);
      }
      if (balconies && s.row >= 1 && s.col % 2 === (neu ? 1 : 0) && s.wall % 2 === (box.w >= box.d ? 0 : 1)) {
        const H = box.H * info.scale;
        const { cellH } = info.storeys(H);
        atWall('balkon', s.x, s.ground + 0.8 + cellH * s.row + 0.15, s.z, s.nx, s.nz, 1, 1);
      }
    }

    if (erker) {
      const ew = erker.w * 1.8;
      const base = erker.ground + 0.8;
      const wc = new THREE.Color(info.wallColor(i));
      for (let r = 1; r <= rows - 2; r++) atWall('erker', erker.x, base + cellH * r, erker.z, erker.nx, erker.nz, ew, cellH, wc);
      atWall('erker_fuss', erker.x, base + cellH, erker.z, erker.nx, erker.nz, ew, 1);
      atWall('erker_dach', erker.x, base + cellH * (rows - 1), erker.z, erker.nx, erker.nz, ew, 1, new THREE.Color(info.roofColor(i)));
    }

    // Dachrinnen an beiden Traufen, Fallrohre an einem oder (lange Häuser) beiden Enden
    if (pitched) {
      const along = box.w >= box.d;
      const L = (along ? box.w : box.d) / 2;
      const D = (along ? box.d : box.w) / 2;
      const top = info.roofTop(box);
      // wie in city3d.ts: Traufe = Oberkante Wand minus Überstand × Dachneigung
      const slope = (info.roofRise?.(i) ?? Math.min(box.w, box.d) * 0.42) / D;
      const fascia = top - info.eave * slope - GUTTER_DROP;
      const base = top - box.H * info.scale;
      const pipeTop = fascia - PIPE_BELOW_FASCIA;
      const cos = Math.cos(box.ang);
      const sin = Math.sin(box.ang);
      // s längs des Firsts, t quer dazu → Karte
      const world = (sv: number, tv: number) => {
        const [lu, lv] = along ? [sv, tv] : [tv, sv];
        return [box.cx + lu * cos - lv * sin, box.cy + lu * sin + lv * cos];
      };
      for (const side of [-1, 1]) {
        const [ox, oz] = world(0, side);
        const nx = ox - box.cx;
        const nz = oz - box.cy;
        const [gx, gz] = world(0, side * (D + info.eave));
        atWall('dachrinne', gx, fascia, gz, nx, nz, 2 * (L + info.eave), 1);
        if (pipeTop - base < 1.5 || L < 2) continue;
        const ends = 2 * L >= 16 ? [-1, 1] : [hash(box.cx + side, box.cy, 11) < 0.5 ? -1 : 1];
        for (const end of ends) {
          const [px, pz] = world(end * (L - 0.35), side * D);
          atWall('fallrohr', px, base, pz, nx, nz, 1, pipeTop - base);
          atWall('fallrohr_kopf', px, pipeTop, pz, nx, nz, 1, 1);
        }
      }
    }

    // Gauben auf größeren Satteldächern
    if (pitched && hash(box.cx, box.cy, 5) < 0.6) {
      const along = box.w >= box.d;
      const L = (along ? box.w : box.d) / 2;
      const D = (along ? box.d : box.w) / 2;
      const rh = info.roofRise?.(i) ?? Math.min(box.w, box.d) * 0.42;
      const ss = 2 * L >= 14 ? [-L * 0.45, L * 0.45] : 2 * L >= 8 ? [0] : [];
      if (!ss.length) return;
      const k = Math.min(1, Math.max(0.55, (0.63 * D) / 2.8));
      const top = info.roofTop(box);
      const cos = Math.cos(box.ang);
      const sin = Math.sin(box.ang);
      const roof = new THREE.Color(info.roofColor(i));
      const sides = hash(box.cx, box.cy, 6) < 0.35 ? [-1, 1] : [hash(box.cx, box.cy, 7) < 0.5 ? -1 : 1];
      // Gaubenform je Haus: Giebelgaube, breite Schleppgaube oder schmale Spitzgaube
      const form = hash(box.cx, box.cy, 8);
      const kit = form < 0.3 ? 'gaube_schlepp' : form < 0.55 ? 'gaube_spitz' : 'gaube';
      for (const side of sides) {
        for (const s0 of ss) {
          const t = side * D * 0.75;
          const [lu, lv] = along ? [s0, t] : [t, s0];
          const [ou, ov] = along ? [0, side] : [side, 0];
          const x = box.cx + lu * cos - lv * sin;
          const z = box.cy + lu * sin + lv * cos;
          const nx = ou * cos - ov * sin;
          const nz = ou * sin + ov * cos;
          const y = top + rh * 0.25;
          Z.set(nx, 0, nz);
          X.set(nz, 0, -nx);
          const m = new THREE.Matrix4().makeBasis(X, Y, Z).scale(S.setScalar(k)).setPosition(x, y, z);
          items.push({ kind: `${kit}_front`, m, color: WHITE, flat: false, x, y, z });
          items.push({ kind: `${kit}_dach`, m: m.clone(), color: roof, flat: false, x, y, z });
        }
      }
    }
  });

  // je Teil ein InstancedMesh
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uLight = { value: 0 };
  const glowMat = glowMaterial(uLight);
  const byKind = new Map<string, Item[]>();
  for (const it of items) {
    if (!shapes.has(it.kind)) continue;
    let l = byKind.get(it.kind);
    if (!l) byKind.set(it.kind, (l = []));
    l.push(it);
  }
  const groups: { list: Item[]; mesh: THREE.InstancedMesh }[] = [];
  for (const [kind, list] of byKind) {
    const glow = GLOW_KINDS.has(kind);
    const mesh = new THREE.InstancedMesh(glow ? glassMask(shapes.get(kind)!, GLASS_BAND[kind]) : shapes.get(kind)!, glow ? glowMat : material, list.length);
    mesh.name = `hauskit-${kind}`;
    mesh.count = 0;
    mesh.frustumCulled = false;
    // Fensterrahmen, Rinnen und Rohre werfen keinen Schatten (spart, und man sieht es nicht)
    mesh.castShadow = !kind.startsWith('fenster') && kind !== 'dachrinne' && !kind.startsWith('fallrohr');
    mesh.receiveShadow = true;
    // Instanzfarbe anlegen
    mesh.setColorAt(0, WHITE);
    groups.push({ list, mesh });
  }

  let near2 = NEAR * NEAR;
  const last = new THREE.Vector3(Infinity, 0, 0);
  let lastAt = 0;
  const tmp = new THREE.Matrix4();
  const squash = new THREE.Matrix4();
  const distribute = (cam: THREE.Vector3) => {
    const near = Math.sqrt(near2);
    const band = near * FADE;
    for (const g of groups) {
      let n = 0;
      for (const it of g.list) {
        const dx = it.x - cam.x;
        const dy = it.y - cam.y;
        const dz = it.z - cam.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > near2) continue;
        const f = Math.min(1, (near - Math.sqrt(d2)) / band);
        if (f < 0.04) continue;
        if (f < 1) {
          // weich: Wandteile kommen flach aus der Wand, Gauben wachsen aus dem Dach
          squash.makeScale(it.flat ? 1 : f, it.flat ? 1 : f, f);
          g.mesh.setMatrixAt(n, tmp.multiplyMatrices(it.m, squash));
        } else {
          g.mesh.setMatrixAt(n, it.m);
        }
        g.mesh.setColorAt(n, it.color);
        n++;
      }
      g.mesh.count = n;
      g.mesh.instanceMatrix.needsUpdate = true;
      if (g.mesh.instanceColor) g.mesh.instanceColor.needsUpdate = true;
    }
  };

  return {
    objects: groups.map((g) => g.mesh),
    update(camera: THREE.Vector3, now: number) {
      if (now - lastAt < 250 || camera.distanceToSquared(last) < MOVE * MOVE) return;
      lastAt = now;
      last.copy(camera);
      distribute(camera);
    },
    setLight(k: number) {
      uLight.value = k;
    },
    setDetail(q: number) {
      const n = NEAR_BY_QUALITY[q] ?? NEAR;
      if (n * n === near2) return;
      near2 = n * n;
      last.set(Infinity, 0, 0);
      lastAt = 0;
    },
  };
}
