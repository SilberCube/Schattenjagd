/**
 * Seilbahn der Modellstadt wie eine echte Pendelbahn: In jeder Station endet das Seil an einer
 * Seilscheibe auf Gondelhöhe (die Gondel hält direkt am Bahnsteig), dazwischen tragen
 * Stahlstützen die zwei Tragseile, die zwischen den Stützen durchhängen. Neben jeder Station
 * steht ein kleines Stationshaus. Reine Kulisse – am Spiel ändert sich nichts.
 */
import * as THREE from 'three';
import type { Edge, GameMap, MapNode } from '../game';
import { TRANSPORT_HEX } from './theme';
import { at, curveOf } from './transitGeometry';
import type { HeightFn } from './terrain3d';

/** Seilhöhe über dem Bahnsteig: die Gondel hängt ~16 darunter, ihr Boden knapp über dem Boden. */
export const STATION_Y = 19;
/** Abstand Seil – Hang auf freier Strecke (Häuser und Bäume passen darunter) */
const CLEARANCE = 34;
/** Auf diesem Stück hinter der Station steigt das Seil allmählich auf volle Höhe */
const RAMP = 45;
/** Durchhang je Längeneinheit Spannweite */
const SAG = 0.022;
/** Tragseile links und rechts der Mitte */
const ROPE_GAP = 1.1;
/** Seilscheibe: so weit hinter dem Halt */
const WHEEL_BACK = 7;

export interface CableLayout {
  /** Seil von e.a nach e.b (y = Seilhöhe im Raum) */
  pts: THREE.Vector3[];
  /** Stützen: Fuß (x, Boden, z), Höhe bis zum Seil, Richtung des Seils */
  towers: { x: number; ground: number; top: number; z: number; dir: THREE.Vector2 }[];
}

/** Seilverlauf mit Stützen dort, wo der Hang es verlangt. */
export function cableLayout(e: Edge, pos: Map<number, MapNode>, map: GameMap, h: HeightFn): CableLayout {
  const cv = curveOf(e, pos, map);
  const N = 72;
  const q = Array.from({ length: N + 1 }, (_, i) => at(cv, i / N));
  const g = q.map((p) => h(p.x, p.y));
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y));
  const L = cum[N];
  // so hoch muss das Seil an jeder Stelle mindestens sein
  const need = g.map((y, i) => y + STATION_Y + (CLEARANCE - STATION_Y) * Math.min(1, Math.min(cum[i], L - cum[i]) / RAMP));

  const supports = [
    { i: 0, y: g[0] + STATION_Y },
    { i: N, y: g[N] + STATION_Y },
  ];
  const rope = (i: number) => {
    let k = 0;
    while (k < supports.length - 2 && supports[k + 1].i <= i) k++;
    const a = supports[k];
    const b = supports[k + 1];
    const span = cum[b.i] - cum[a.i] || 1;
    const u = (cum[i] - cum[a.i]) / span;
    return a.y + (b.y - a.y) * u - SAG * span * 4 * u * (1 - u);
  };
  for (let round = 0; round < 10; round++) {
    let worst = -1;
    let gap = 0.5;
    for (let i = 1; i < N; i++) {
      const d = need[i] - rope(i);
      if (d > gap) {
        gap = d;
        worst = i;
      }
    }
    if (worst < 0) break;
    const near = supports.find((s) => Math.abs(s.i - worst) <= 2);
    if (near && near.i !== 0 && near.i !== N) {
      near.y = Math.max(near.y, need[near.i] + 12) + gap;
    } else {
      const i = Math.min(N - 3, Math.max(3, worst));
      supports.push({ i, y: need[i] + 12 });
      supports.sort((a, b) => a.i - b.i);
    }
  }

  const pts = q.map((p, i) => new THREE.Vector3(p.x, rope(i), p.y));
  const towers = supports.slice(1, -1).map((s) => {
    const p = q[s.i];
    const prev = q[Math.max(0, s.i - 1)];
    const next = q[Math.min(N, s.i + 1)];
    return { x: p.x, z: p.y, ground: g[s.i], top: s.y, dir: new THREE.Vector2(next.x - prev.x, next.y - prev.y).normalize() };
  });
  return { pts, towers };
}

/** Seil als dünne Röhre, um `off` seitlich versetzt. */
function ropeTube(pts: THREE.Vector3[], off: number, mat: THREE.Material): THREE.Mesh {
  const shifted = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    return new THREE.Vector3(p.x - (dz / l) * off, p.y, p.z + (dx / l) * off);
  });
  // gerade Stücke zwischen den Punkten: an den Stützen ein sichtbarer Knick wie in echt
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < shifted.length - 1; i++) path.add(new THREE.LineCurve3(shifted[i], shifted[i + 1]));
  const m = new THREE.Mesh(new THREE.TubeGeometry(path, shifted.length * 2, 0.32, 6), mat);
  m.castShadow = true;
  return m;
}

/** Stahlstütze: schlanker Pyramidenstumpf mit Querträger und Seilrollen oben. */
function tower(t: CableLayout['towers'][number], steel: THREE.Material, concrete: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const tall = t.top - t.ground + 1;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3, tall, 4, 1), steel);
  mast.rotation.y = Math.PI / 4;
  mast.position.y = tall / 2 - 1;
  const base = new THREE.Mesh(new THREE.BoxGeometry(6, 2, 6), concrete);
  base.position.y = 0;
  // Querträger quer zum Seil, darauf zwei Rollenbatterien
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 7), steel);
  arm.position.y = tall - 1.9;
  const shoes = [-ROPE_GAP, ROPE_GAP].map((z) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.9, 0.7), steel);
    s.position.set(0, tall - 1.15, z);
    return s;
  });
  grp.add(mast, base, arm, ...shoes);
  grp.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  grp.position.set(t.x, t.ground, t.z);
  grp.rotation.y = Math.atan2(-t.dir.y, t.dir.x);
  return grp;
}

/** Seilscheibe am Stationsende: liegendes Rad auf einer Säule hinter dem Halt. */
function bullwheel(x: number, z: number, ground: number, steel: THREE.Material, accent: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.8, STATION_Y + 2, 8), steel);
  post.position.y = (STATION_Y + 2) / 2;
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(ROPE_GAP + 0.9, ROPE_GAP + 0.9, 0.9, 20), accent);
  wheel.position.y = STATION_Y;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 10), steel);
  cap.position.y = STATION_Y + 1;
  grp.add(post, wheel, cap);
  grp.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  grp.position.set(x, ground, z);
  return grp;
}

/** Stationshaus mit Satteldach und Streifen in Seilbahnfarbe, längs zur Bahn. */
function stationHouse(x: number, z: number, ground: number, yaw: number): THREE.Group {
  const grp = new THREE.Group();
  const wall = new THREE.MeshLambertMaterial({ color: '#d8ccb2' });
  const roofMat = new THREE.MeshLambertMaterial({ color: '#7d4a3a' });
  const band = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.seilbahn });
  const W = 16;
  const D = 11;
  const H = 12;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H + 4, D), wall);
  body.position.y = H / 2 - 2;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 1.6, D + 0.2), band);
  stripe.position.y = H - 3;
  // Satteldach: dreieckiges Prisma, First längs
  const s = new THREE.Shape();
  s.moveTo(-D / 2 - 1.2, 0);
  s.lineTo(D / 2 + 1.2, 0);
  s.lineTo(0, 5.5);
  s.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(s, { depth: W + 2, bevelEnabled: false });
  roofGeo.translate(0, 0, -(W + 2) / 2);
  roofGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = H;
  // Fensterband
  const glass = new THREE.MeshLambertMaterial({ color: '#4a5260' });
  const win = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 2.6, D + 0.3), glass);
  win.position.y = H - 6.5;
  grp.add(body, stripe, roof, win);
  grp.traverse((o) => {
    (o as THREE.Mesh).castShadow = true;
    (o as THREE.Mesh).receiveShadow = true;
  });
  grp.position.set(x, ground, z);
  grp.rotation.y = yaw;
  return grp;
}

/** Alles, was zur Seilbahn gehört (Seile, Stützen, Seilscheiben, Stationshäuser). */
export function buildCableways(map: GameMap, h: HeightFn, layouts: Map<Edge, CableLayout>, steel: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const concrete = new THREE.MeshLambertMaterial({ color: '#9a958c' });
  const accent = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.seilbahn });
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  /** Richtungen, in die von jeder Station aus Seile gehen */
  const dirs = new Map<number, THREE.Vector2[]>();
  for (const [e, lay] of layouts) {
    const { pts } = lay;
    for (const off of [-ROPE_GAP, ROPE_GAP]) group.add(ropeTube(pts, off, steel));
    for (const t of lay.towers) group.add(tower(t, steel, concrete));
    // an beiden Enden: Seil bis zur Seilscheibe hinter dem Halt verlängern
    for (const [node, i, j] of [[e.a, 0, 1], [e.b, pts.length - 1, pts.length - 2]] as const) {
      const p = pts[i];
      const d = new THREE.Vector2(pts[j].x - p.x, pts[j].z - p.z).normalize();
      (dirs.get(node) ?? dirs.set(node, []).get(node)!).push(d);
      const wx = p.x - d.x * WHEEL_BACK;
      const wz = p.z - d.y * WHEEL_BACK;
      const wheelPt = new THREE.Vector3(wx, p.y, wz);
      for (const off of [-ROPE_GAP, ROPE_GAP]) group.add(ropeTube([wheelPt, p.clone(), pts[j]], off, steel));
      group.add(bullwheel(wx, wz, h(wx, wz), steel, accent));
    }
  }
  // Stationshaus seitlich neben dem Halt, auf der Seite ohne Stationsschild
  for (const [node, ds] of dirs) {
    const n = pos.get(node);
    if (!n) continue;
    const axis = ds.reduce((acc, d) => (acc.dot(d) < 0 ? acc.sub(d) : acc.add(d)), new THREE.Vector2()).normalize();
    let side = new THREE.Vector2(-axis.y, axis.x);
    if (side.x * -10 + side.y * -6 > 0) side = side.negate();
    const x = n.x + side.x * 17;
    const z = n.y + side.y * 17;
    // am Hang auf den tiefsten Punkt der Grundfläche setzen (der Sockel reicht ins Gelände)
    const ground = Math.min(...[-8, 8].flatMap((a) => [-8, 8].map((b) => h(x + a, z + b))));
    group.add(stationHouse(x, z, ground, Math.atan2(-axis.y, axis.x)));
  }
  return group;
}
