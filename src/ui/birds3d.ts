/**
 * Vögel der Modellstadt: Möwen kreisen über dem Wasser (meist im Gleitflug, ab und zu ein paar
 * Flügelschläge, in der Kurve schräg) und Taubenschwärme picken auf den Plätzen, fliegen ab und zu
 * gemeinsam auf, drehen eine Runde und landen woanders auf dem Platz. Reine Kulisse.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import { inShape, type Shape } from '../game/geography';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeightFn } from './terrain3d';

const hash = (i: number, k = 0) => {
  const x = Math.sin(i * 91.7 + k * 47.3 + 13.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Dreiecke mit Farbe je Ecke zu einer Form (für Vögel: wenige Flächen, eine Farbe je Ecke) */
function tris(pos: number[], cols: string[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const c = new THREE.Color();
  const arr: number[] = [];
  for (const h of cols) {
    c.set(h);
    arr.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}

/** Möwe: Rumpf und leicht geknickte Flügel, weiß mit grauen Spitzen; Schnabel zeigt nach −z */
function gullGeometry(): THREE.BufferGeometry {
  const W = '#f4f2ec';
  const G = '#9a9ea4';
  const T = '#3c3f44';
  const p: number[] = [];
  const c: string[] = [];
  for (const s of [-1, 1]) {
    // Innenflügel (Viereck aus zwei Dreiecken), Außenflügel zur Spitze hin dunkel
    p.push(0, 0, -0.7, 0, 0, 0.6, s * 2.3, 0.9, 0.5);
    c.push(W, W, W);
    p.push(0, 0, -0.7, s * 2.3, 0.9, 0.5, s * 2.3, 0.9, -0.6);
    c.push(W, W, W);
    p.push(s * 2.3, 0.9, -0.6, s * 2.3, 0.9, 0.5, s * 5, 0.25, 0.7);
    c.push(G, G, T);
  }
  // Rumpf: schmaler Keil von Kopf zu Schwanz (von oben und unten sichtbar)
  p.push(0, 0.15, -1.7, -0.35, 0, 0.2, 0.35, 0, 0.2, 0, 0.15, -1.7, 0.35, 0, 0.2, 0, -0.1, 1.5, 0, 0.15, -1.7, 0, -0.1, 1.5, -0.35, 0, 0.2);
  c.push(W, W, W, W, W, G, W, G, W);
  return tris(p, c);
}

/** Taube sitzend: kleiner grauer Körper mit Kopf; Blick nach −z */
function pigeonSitGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.42, 0.36, 0.8).translate(0, 0.3, 0.05);
  const head = new THREE.BoxGeometry(0.24, 0.24, 0.26).translate(0, 0.55, -0.38);
  const tail = new THREE.BoxGeometry(0.3, 0.08, 0.36).translate(0, 0.34, 0.58);
  const g = mergeGeometries([body.toNonIndexed(), head.toNonIndexed(), tail.toNonIndexed()])!;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const grey = new THREE.Color('#7f838c');
  const dark = new THREE.Color('#4f535c');
  for (let i = 0; i < n; i++) {
    const k = i >= 36 && i < 72 ? dark : grey; // Kopf dunkler
    col.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Taube im Flug: Körper und ausgebreitete Flügel */
function pigeonFlyGeometry(): THREE.BufferGeometry {
  const B = '#7f838c';
  const D = '#5d616a';
  const p: number[] = [];
  const c: string[] = [];
  for (const s of [-1, 1]) {
    p.push(0, 0, -0.35, 0, 0, 0.3, s * 1.1, 0.25, 0.15);
    c.push(B, B, D);
    p.push(0, 0, -0.35, s * 1.1, 0.25, 0.15, s * 1.0, 0.25, -0.25);
    c.push(B, D, D);
  }
  p.push(0, 0.08, -0.6, -0.15, 0, 0.1, 0.15, 0, 0.1, -0.15, 0, 0.1, 0.15, 0, 0.1, 0, 0, 0.6);
  c.push(D, B, B, B, B, B);
  return tris(p, c);
}

function shapeCenter(s: Shape): [number, number] {
  if (s.type === 'poly') {
    const n = s.points.length;
    return [s.points.reduce((a, p) => a + p[0], 0) / n, s.points.reduce((a, p) => a + p[1], 0) / n];
  }
  return [s.cx, s.cy];
}

interface Flock {
  cx: number;
  cz: number;
  /** freie Bodenplätze auf dem Platz (x, z) */
  spots: [number, number][];
  period: number;
  offset: number;
}

const PIGEONS = 12;
/** So nah darf eine Figur einem sitzenden Taubenschwarm kommen */
const SCARE = 22;
const FLY_FROM = 0.74;

export class Birds {
  readonly group = new THREE.Group();
  private gulls: THREE.InstancedMesh;
  private gullSpots: { c: THREE.Vector3; r: number; speed: number; phase: number; hgt: number }[] = [];
  private sit: THREE.InstancedMesh;
  private fly: THREE.InstancedMesh;
  private flocks: Flock[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private fwd = new THREE.Vector3(0, 0, 1);
  private side = new THREE.Vector3(1, 0, 0);

  constructor(map: GameMap, private h: HeightFn) {
    const geo = geoOf(map);
    // Möwen: kreisen über Wasserstellen (Meer, See, Fluss), in Grüppchen zu dritt
    for (let i = 0; i < 400 && this.gullSpots.length < 18; i++) {
      const x = hash(i + 900) * map.width;
      const y = hash(i + 1900) * map.height;
      if (Math.min(x, y, map.width - x, map.height - y) > 75 && (geo.inSea([x, y]) || geo.inRiver([x, y]))) {
        for (let k = 0; k < 3; k++) {
          this.gullSpots.push({
            c: new THREE.Vector3(x, 0, y),
            // Kreis bleibt über der Karte (nicht über die Tischkante hinaus)
            r: Math.min(30 + hash(i + k) * 50, x - 45, y - 45, map.width - 45 - x, map.height - 45 - y),
            speed: 0.0004 + hash(i * 3 + k) * 0.0004,
            phase: k * 2.1 + i,
            hgt: 34 + hash(i, k) * 16,
          });
        }
      }
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.gulls = new THREE.InstancedMesh(gullGeometry(), mat, Math.max(1, this.gullSpots.length));
    this.gulls.count = this.gullSpots.length;
    this.gulls.frustumCulled = false;

    // Tauben: auf dem Marktplatz (Nebelinsel: am Fischerhafen)
    const zones = geo.zones.filter((z) => z.kind === 'markt' || z.kind === 'fischerhafen');
    zones.forEach((z, zi) => {
      const [cx, cz] = shapeCenter(z.shape);
      const spots: [number, number][] = [];
      for (let i = 0; i < 300 && spots.length < PIGEONS * 3; i++) {
        const x = cx + (hash(i, zi * 7 + 1) - 0.5) * 34;
        const y = cz + (hash(i, zi * 7 + 2) - 0.5) * 26;
        if (!inShape([x, y], z.shape) || geo.inSea([x, y]) || geo.inRiver([x, y])) continue;
        spots.push([x, y]);
      }
      if (spots.length >= PIGEONS) this.flocks.push({ cx, cz, spots, period: 52000 + zi * 9000, offset: zi * 17000 });
    });
    // … und auf dem Vorplatz der Friedhofskapellen (Kapelle steht in der Zonenmitte, frei bis 8 davor)
    geo.zones.filter((z) => z.kind === 'friedhof').forEach((z, k) => {
      const zi = zones.length + k;
      const [cx, cz0] = shapeCenter(z.shape);
      const cz = cz0 + 13;
      const spots: [number, number][] = [];
      for (let i = 0; i < 200 && spots.length < PIGEONS * 2; i++) {
        const x = cx + (hash(i, zi * 7 + 1) - 0.5) * 16;
        const y = cz + (hash(i, zi * 7 + 2) - 0.5) * 8;
        if (!inShape([x, y], z.shape) || geo.inSea([x, y]) || geo.inRiver([x, y])) continue;
        spots.push([x, y]);
      }
      if (spots.length >= PIGEONS) this.flocks.push({ cx, cz, spots, period: 61000 + k * 7000, offset: 9000 + k * 13000 });
    });
    const n = Math.max(1, this.flocks.length * PIGEONS);
    this.sit = new THREE.InstancedMesh(pigeonSitGeometry(), mat, n);
    this.fly = new THREE.InstancedMesh(pigeonFlyGeometry(), mat, n);
    this.sit.count = this.fly.count = 0;
    this.sit.frustumCulled = this.fly.frustumCulled = false;
    this.sit.castShadow = true;
    this.group.add(this.gulls, this.sit, this.fly);
  }

  /** Bodenplatz einer Taube in einem bestimmten Durchgang (wechselt nach jedem Rundflug) */
  private spot(f: Flock, j: number, cycle: number): [number, number] {
    const k = Math.floor(hash(j * 13 + cycle * 7, 3) * f.spots.length);
    return f.spots[(k + j * 3) % f.spots.length];
  }

  /**
   * figures: Lage der sichtbaren Spielfiguren. Kommt eine näher als SCARE an einen sitzenden
   * Schwarm, fliegt er sofort auf (sein Takt springt auf den Abflug) – nicht gleich nach der Landung.
   */
  tick(now: number, figures: THREE.Vector3[] = []) {
    this.gullSpots.forEach((g, i) => {
      const a = now * g.speed + g.phase;
      const x = g.c.x + Math.cos(a) * g.r;
      const z = g.c.z + Math.sin(a) * g.r;
      this.v.set(x, g.hgt + Math.sin(a * 3) * 4, z);
      // Blick in Flugrichtung (Tangente des Kreises), in der Kurve nach innen geneigt
      this.q.setFromAxisAngle(this.up, -a + Math.PI);
      this.q2.setFromAxisAngle(this.fwd, -0.35);
      this.q.multiply(this.q2);
      // meist Gleitflug, ab und zu ein paar Flügelschläge
      const flap = Math.max(0, Math.sin(now / 2600 + i * 1.7) - 0.55) / 0.45;
      const beat = Math.max(0.15, 1 + flap * Math.sin(now / 120 + i) * 1.1);
      this.m.compose(this.v, this.q, this.sc.set(1, beat, 1));
      this.gulls.setMatrixAt(i, this.m);
    });
    this.gulls.instanceMatrix.needsUpdate = true;

    let ns = 0;
    let nf = 0;
    this.flocks.forEach((f, fi) => {
      const t0 = (now + f.offset) / f.period;
      const ph = t0 - Math.floor(t0);
      if (ph > 0.3 && ph < FLY_FROM && figures.some((p) => Math.hypot(p.x - f.cx, p.z - f.cz) < SCARE)) {
        f.offset += (FLY_FROM - ph) * f.period;
      }
      const tt = (now + f.offset) / f.period;
      const cycle = Math.floor(tt);
      const t = tt - cycle;
      for (let j = 0; j < PIGEONS; j++) {
        const [sx, sz] = this.spot(f, j, cycle);
        if (t < FLY_FROM) {
          // sitzen und picken: Kopf ab und zu nach unten, ein wenig drehen
          const peck = Math.max(0, Math.sin(now / 260 + j * 2.3 + fi) - 0.6) * 1.2;
          this.q.setFromAxisAngle(this.up, hash(j, cycle) * 6.28 + Math.sin(now / 3100 + j) * 0.5);
          this.q2.setFromAxisAngle(this.side, -peck);
          this.q.multiply(this.q2);
          this.v.set(sx, this.h(sx, sz) + 0.25, sz);
          this.m.compose(this.v, this.q, this.sc.set(1.3, 1.3, 1.3));
          this.sit.setMatrixAt(ns++, this.m);
          continue;
        }
        // Rundflug: hoch, eine Schleife um den Platz, Landung am neuen Platz
        const u = (t - FLY_FROM) / (1 - FLY_FROM);
        const [ex, ez] = this.spot(f, j, cycle + 1);
        const a = u * Math.PI * 2.2 + hash(fi, 9) * 6.28 + j * 0.07;
        const r = 26 + (j % 4) * 2.5;
        const ox = f.cx + Math.cos(a) * r;
        const oz = f.cz + Math.sin(a) * r;
        const k0 = THREE.MathUtils.smoothstep(u, 0, 0.18);
        const k1 = THREE.MathUtils.smoothstep(u, 0.8, 1);
        const x = THREE.MathUtils.lerp(THREE.MathUtils.lerp(sx, ox, k0), ex, k1);
        const z = THREE.MathUtils.lerp(THREE.MathUtils.lerp(sz, oz, k0), ez, k1);
        const y = this.h(x, z) + 0.6 + Math.sin(Math.PI * u) * (16 + (j % 3) * 2);
        this.v.set(x, y, z);
        // Blick entlang der Schleife (Tangente), Flügel schlagen schnell (Skalierung nie negativ, sonst
        // kippen die Normalen und die Taube wird schwarz)
        this.q.setFromAxisAngle(this.up, -a + Math.PI);
        this.q2.setFromAxisAngle(this.fwd, 0.3);
        this.q.multiply(this.q2);
        this.m.compose(this.v, this.q, this.sc.set(1.6, 1.6 * (0.15 + 0.85 * Math.abs(Math.sin(now / 70 + j * 1.9))), 1.6));
        this.fly.setMatrixAt(nf++, this.m);
      }
    });
    this.sit.count = ns;
    this.fly.count = nf;
    this.sit.instanceMatrix.needsUpdate = true;
    this.fly.instanceMatrix.needsUpdate = true;
  }
}
