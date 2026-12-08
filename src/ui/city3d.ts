/**
 * Die Modellstadt als 3D-Körper: Boden (das Stadtbild ohne Häuser, mit Straßen und Linien),
 * Häuser als ein zusammengefasster Körper, Bäume als Instanzen, dazu der Kartensockel.
 * Häuser und Bäume kommen aus demselben Generator wie der 2D-Stadtplan – beide Ansichten
 * zeigen also dieselbe Stadt.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { coastX, geoOf, riverCenterY, riverHalfWidth } from '../game';
import type { GameMap } from '../game';
import { CityLabels } from './CityLayer';
import { COLORS, generateCitySvg } from './cityGenerator';
import type { CityBox, CityParts, CityTree } from './cityGenerator';
import { inkHex, inkify } from './inkStyle';
import { TRANSPORT_HEX, resolveTransportVars } from './theme';
import { TransitLayer } from './TransitLayer';
import { at, curveOf, tramTracks } from './transitGeometry';
import type { P } from './transitGeometry';

/** Häuser etwas höher als im Schrägbild – als Modell wirkt das stimmiger. */
export const HOUSE_SCALE = 1.7;

async function loadSvg(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Das dekodierte Bild bleibt nutzbar
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Boden als Bild: Stadtbild ohne Häuser in Tusche, darüber Straßen, Linien und Beschriftungen. */
async function groundCanvas(map: GameMap, scale: number, parts: CityParts): Promise<HTMLCanvasElement> {
  const svg = generateCitySvg(map, undefined, { ground: true, parts });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(map.width * scale);
  canvas.height = Math.round(map.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(await loadSvg(svg), 0, 0, canvas.width, canvas.height);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  inkify(px);
  ctx.putImageData(px, 0, 0);
  // Linienfarben sind CSS-Variablen – im Bild gibt es die nicht, also feste Werte einsetzen
  const overlay = resolveTransportVars(renderToStaticMarkup(
    createElement(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', width: map.width, height: map.height, viewBox: `0 0 ${map.width} ${map.height}` },
      createElement(TransitLayer, { map }),
      createElement(CityLabels, { map }),
    ),
  ));
  ctx.drawImage(await loadSvg(overlay), 0, 0, canvas.width, canvas.height);
  return canvas;
}

type V3 = [number, number, number];

/** Sammelt Dreiecke mit Farbe; dreht jede Fläche so, dass sie nach außen zeigt. */
class Builder {
  pos: number[] = [];
  col: number[] = [];
  private c = new THREE.Color();

  tri(a: V3, b: V3, c: V3, color: string, out: V3) {
    // Normale (b-a)×(c-a) muss in Richtung `out` zeigen, sonst Reihenfolge tauschen
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const pts = nx * out[0] + ny * out[1] + nz * out[2] >= 0 ? [a, b, c] : [a, c, b];
    this.c.set(color);
    for (const p of pts) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: string, out: V3) {
    this.tri(a, b, c, color, out);
    this.tri(a, c, d, color, out);
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, material);
  }
}

const shadeHex = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
};

/** Alle Häuser als ein Körper (ein Zeichenaufruf). */
function buildingsMesh(boxes: CityBox[]): THREE.Mesh {
  const b = new Builder();
  for (const box of boxes) {
    const H = box.H * HOUSE_SCALE;
    const cos = Math.cos(box.ang);
    const sin = Math.sin(box.ang);
    const w = (u: number, v: number, y: number): V3 => [box.cx + u * cos - v * sin, y, box.cy + u * sin + v * cos];
    const dir = (u: number, v: number): V3 => [u * cos - v * sin, 0, u * sin + v * cos];
    const hw = box.w / 2;
    const hd = box.d / 2;
    const wall = inkHex(box.roof.wall, 0.45);
    const roof = inkHex(box.roof.color, 0.45);
    const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    for (let i = 0; i < 4; i++) {
      const [u0, v0] = corners[i];
      const [u1, v1] = corners[(i + 1) % 4];
      // Wände leicht unterschiedlich hell, damit Kanten auch im Schatten lesbar bleiben
      b.quad(w(u0, v0, -1), w(u1, v1, -1), w(u1, v1, H), w(u0, v0, H), shadeHex(wall, i % 2 ? 0.94 : 1), dir((u0 + u1) / 2, (v0 + v1) / 2));
    }
    if (box.roof.kind === 'pitched') {
      const along = box.w >= box.d;
      const rh = Math.min(box.w, box.d) * 0.42;
      if (along) {
        const r0 = w(-hw, 0, H + rh);
        const r1 = w(hw, 0, H + rh);
        b.quad(w(-hw, -hd, H), w(hw, -hd, H), r1, r0, shadeHex(roof, 1.1), dir(0, -1));
        b.quad(w(-hw, hd, H), w(hw, hd, H), r1, r0, roof, dir(0, 1));
        b.tri(w(-hw, -hd, H), w(-hw, hd, H), r0, wall, dir(-1, 0));
        b.tri(w(hw, -hd, H), w(hw, hd, H), r1, wall, dir(1, 0));
      } else {
        const r0 = w(0, -hd, H + rh);
        const r1 = w(0, hd, H + rh);
        b.quad(w(-hw, -hd, H), w(-hw, hd, H), r1, r0, shadeHex(roof, 1.1), dir(-1, 0));
        b.quad(w(hw, -hd, H), w(hw, hd, H), r1, r0, roof, dir(1, 0));
        b.tri(w(-hw, -hd, H), w(hw, -hd, H), r0, wall, dir(0, -1));
        b.tri(w(-hw, hd, H), w(hw, hd, H), r1, wall, dir(0, 1));
      }
    } else {
      b.quad(w(-hw, -hd, H), w(hw, -hd, H), w(hw, hd, H), w(-hw, hd, H), roof, [0, 1, 0]);
    }
  }
  const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Bäume, Nadelbäume und Felsen als Instanzen (je Art ein Zeichenaufruf). */
function treeMeshes(trees: CityTree[]): THREE.Object3D[] {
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
      m.compose(p.set(t.x, y, t.y), q, s.set(sx, sy, sx));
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
function ribbon(lines: P[][], width: number, y: number, dash?: [number, number]): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a: P, b: P) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (width / 2);
    const ny = (dx / len) * (width / 2);
    // nach oben zeigende Dreiecke (gegen den Uhrzeigersinn von oben gesehen)
    pos.push(a.x - nx, y, a.y - ny, b.x + nx, y, b.y + ny, b.x - nx, y, b.y - ny);
    pos.push(a.x - nx, y, a.y - ny, a.x + nx, y, a.y + ny, b.x + nx, y, b.y + ny);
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
function transitMeshes(map: GameMap): THREE.Object3D[] {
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
    add(ribbon(tram, 6.2, 0.9), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(ribbon(tram, 3.8, 1.1), TRANSPORT_HEX.tram, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  }
  const metro = sample('metro');
  if (metro.length) {
    const xray = { transparent: true, depthTest: false, depthWrite: false };
    add(ribbon(metro, 9, 1.2), edge, { ...xray, opacity: 0.35 }, 3);
    add(ribbon(metro, 5.5, 1.3), TRANSPORT_HEX.metro, { ...xray, opacity: 0.7 }, 4);
    add(ribbon(metro, 1.6, 1.4, [6, 7]), '#e6d6ff', { ...xray, opacity: 0.9 }, 5);
  }
  const ferry = sample('faehre');
  if (ferry.length) {
    add(ribbon(ferry, 5.6, 1.0, [9, 7]), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(ribbon(ferry, 3.6, 1.2, [9, 7]), TRANSPORT_HEX.faehre, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  }
  const cable = sample('seilbahn');
  if (cable.length) add(ribbon(cable, 3.2, 1.2), TRANSPORT_HEX.seilbahn);
  return out;
}

/** Leuchtturm auf der Mole an der Flussmündung (Nebelhafen). */
function lighthouse(): THREE.Group {
  const my = riverCenterY(1400) - riverHalfWidth(1400) - 6;
  const x = coastX(my) - 4 + 58;
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: '#f1ece0' });
  const red = new THREE.MeshLambertMaterial({ color: '#b8452f' });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(4.6 - i * 0.35, 5 - i * 0.35, 7, 16), i % 2 ? red : white);
    seg.position.y = 3.5 + i * 7;
    seg.castShadow = true;
    g.add(seg);
  }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5, 12), new THREE.MeshBasicMaterial({ color: '#ffd76a' }));
  lamp.position.y = 44.5;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.4, 5, 12), red);
  cap.position.y = 49.5;
  g.add(lamp, cap);
  g.position.set(x, 0, my);
  return g;
}

export interface City3D {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Baut die Modellstadt. `maxTexture`: größte Texturkante des Geräts (Tablets oft 4096).
 * Dauert je nach Gerät ein bis drei Sekunden (das Umfärben des Bodens).
 */
export async function buildCity3D(map: GameMap, maxTexture: number, anisotropy: number): Promise<City3D> {
  const parts: CityParts = { boxes: [], trees: [] };
  const scale = Math.min(3, maxTexture / Math.max(map.width, map.height));
  const canvas = await groundCanvas(map, scale, parts);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const group = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(map.width, map.height), new THREE.MeshLambertMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(map.width / 2, 0, map.height / 2);
  ground.receiveShadow = true;
  ground.name = 'ground';

  // Sockel: die Karte liegt wie eine Modellplatte auf dem Schreibtisch
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(map.width + 24, 18, map.height + 24),
    new THREE.MeshLambertMaterial({ color: '#6f5a40' }),
  );
  // Oberseite deutlich unter dem Boden – sonst flimmern Boden und Sockel bei großem Abstand ineinander
  slab.position.set(map.width / 2, -11, map.height / 2);
  slab.receiveShadow = true;

  group.add(ground, slab, buildingsMesh(parts.boxes), ...treeMeshes(parts.trees), ...transitMeshes(map));
  if (geoOf(map).id === 'nebelhafen') group.add(lighthouse());

  return {
    group,
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      tex.dispose();
    },
  };
}
