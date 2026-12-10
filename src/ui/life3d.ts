/**
 * Stadtleben der Modellstadt: Fußgänger und Radfahrer auf den Straßen, Möwen über dem Wasser,
 * Rauch aus den Schornsteinen. Reine Kulisse – mit dem Spiel hat das nichts zu tun.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';
import { isFlat } from './terrain3d';
import { at, roadCurves } from './transitGeometry';
import { dampAngle } from './vehicles3d';

interface Walker {
  pts: THREE.Vector3[];
  len: number;
  cum: number[];
  /** Karteneinheiten pro ms */
  speed: number;
  offset: number;
  side: number;
  /** Pause am Straßenende (ms), dort wird umgedreht */
  pause: number;
  /** Blickrichtung, gedämpft nachgezogen */
  yaw: number;
}

/** Wie weit vor und hinter der Figur die Richtung gemittelt wird (glättet Knicke). */
const LOOK = 7;
/** Seitlicher Abstand zur Fahrbahnmitte: Fußgänger auf dem Gehweg, Radler auf der Fahrspur (roads3d: Fahrbahn bis 5, Gehweg bis 6,75) */
const WALK_SIDE = 5.9;
const RIDE_SIDE = 2.6;
/** Höhe von Gehweg bzw. Fahrbahn über dem Boden (wie in roads3d) */
const WALK_UP = 0.55;
const RIDE_UP = 0.3;

const hash = (i: number) => {
  const x = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Wind (Richtung in rad, Stärke 0–1): dreht langsam und frischt in Böen auf – für Rauch und Pflanzen. */
export function windAt(now: number): { a: number; s: number } {
  return {
    a: 0.4 + 0.55 * Math.sin(now / 61000) + 0.2 * Math.sin(now / 17000),
    s: 0.55 + 0.3 * Math.sin(now / 23000) + 0.15 * Math.sin(now / 5300),
  };
}

const CLOTHES = ['#3d4a6b', '#7a3b2c', '#5d6b3a', '#2f2f35', '#8a6d3b', '#6b3d5e', '#c9b48a', '#355c63'];

function softTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(235,232,226,0.8)');
  grad.addColorStop(0.6, 'rgba(220,216,210,0.3)');
  grad.addColorStop(1, 'rgba(210,205,200,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class CityLife {
  readonly group = new THREE.Group();
  private walkers: Walker[] = [];
  private riders: Walker[] = [];
  private people: THREE.InstancedMesh;
  private bikes: THREE.InstancedMesh;
  private gulls: THREE.InstancedMesh;
  /** je Figur: Schrittphase und Ausschlag (0 = steht) */
  private walkAttr!: THREE.InstancedBufferAttribute;
  private rideAttr!: THREE.InstancedBufferAttribute;
  private gullSpots: { c: THREE.Vector3; r: number; speed: number; phase: number }[] = [];
  private puffs: { sprite: THREE.Sprite; base: THREE.Vector3; phase: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private dark = 0;
  /** Anteil der Passanten und Radler, die unterwegs sind (Grafikstufe) */
  density = 1;

  constructor(map: GameMap, private h: HeightFn, chimneys: THREE.Vector3[]) {
    const roads = [...roadCurves(map).values()];
    const make = (i: number, speed: number, pause: number): Walker | null => {
      const r = roads[Math.floor(hash(i) * roads.length)];
      if (!r) return null;
      // dicht abgetastet, damit die Strecke rund bleibt
      const pts = Array.from({ length: 41 }, (_, k) => {
        const p = at(r.cv, k / 40);
        return new THREE.Vector3(p.x, 0, p.y);
      });
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
      return { pts, cum, len: cum[cum.length - 1], speed, offset: hash(i + 7) * 1e6, side: hash(i + 3) < 0.5 ? -1 : 1, pause, yaw: NaN };
    };
    const nPeople = Math.min(160, Math.round(roads.length * 0.5));
    // gemütliches Schlendern bzw. Radeln (vorher etwa dreimal so schnell)
    for (let i = 0; i < nPeople; i++) {
      const w = make(i, 0.0016 + hash(i + 11) * 0.0012, 1600 + hash(i + 23) * 2400);
      if (w) this.walkers.push(w);
    }
    for (let i = 0; i < Math.round(nPeople / 4); i++) {
      const w = make(i + 5000, 0.005 + hash(i + 17) * 0.0025, 1200 + hash(i + 29) * 1200);
      if (w) this.riders.push(w);
    }

    // Fußgänger: Figur mit Beinen, Armen, Mantel, Kopf und Haaren; Mantel und Ärmel in der Kleiderfarbe
    // der Instanz, Beine und Arme schwingen im Shader passend zur gelaufenen Strecke
    this.people = new THREE.InstancedMesh(personGeometry(), figureMaterial(new THREE.Vector2(0, 2.6), 4.5), Math.max(1, this.walkers.length));
    this.people.count = this.walkers.length;
    this.people.geometry.setAttribute('aWalk', (this.walkAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.walkers.length) * 2), 2)));
    const col = new THREE.Color();
    this.walkers.forEach((_, i) => this.people.setColorAt(i, col.set(CLOTHES[i % CLOTHES.length])));
    this.people.castShadow = true;

    // Radfahrer: Fahrrad mit Rahmen, Lenker und zwei Laufrädern, darauf der Fahrer, der in die Pedale tritt
    this.bikes = new THREE.InstancedMesh(bikeGeometry(), figureMaterial(new THREE.Vector2(-0.4, 2.45), 4.3), Math.max(1, this.riders.length));
    this.bikes.count = this.riders.length;
    this.bikes.geometry.setAttribute('aWalk', (this.rideAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.riders.length) * 2), 2)));
    this.riders.forEach((_, i) => this.bikes.setColorAt(i, col.set(CLOTHES[(i * 3 + 1) % CLOTHES.length])));
    this.bikes.castShadow = true;

    // Möwen: kreisen über Wasserstellen (Meer, See, Fluss)
    const geo = geoOf(map);
    for (let i = 0; i < 400 && this.gullSpots.length < 6; i++) {
      const x = hash(i + 900) * map.width;
      const y = hash(i + 1900) * map.height;
      if (geo.inSea([x, y]) || geo.inRiver([x, y])) {
        for (let k = 0; k < 3; k++) {
          this.gullSpots.push({ c: new THREE.Vector3(x, 0, y), r: 30 + hash(i + k) * 50, speed: 0.0004 + hash(i * 3 + k) * 0.0004, phase: k * 2.1 + i });
        }
      }
    }
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([-5, 1.2, 0, 0, 0, -0.8, 0, 0, 0.8, 5, 1.2, 0, 0, 0, 0.8, 0, 0, -0.8], 3));
    wing.computeVertexNormals();
    this.gulls = new THREE.InstancedMesh(wing, new THREE.MeshLambertMaterial({ color: '#f4f2ec', side: THREE.DoubleSide }), Math.max(1, this.gullSpots.length));
    this.gulls.count = this.gullSpots.length;

    // Rauch: ein paar Wölkchen je Schornstein, die aufsteigen und verblassen
    const tex = softTexture();
    chimneys.forEach((c, i) => {
      for (let k = 0; k < 3; k++) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        this.group.add(sprite);
        this.puffs.push({ sprite, base: c, phase: k / 3 + hash(i) });
      }
    });

    this.group.add(this.people, this.bikes, this.gulls);
  }

  /** Wie dunkel es ist (0–1): nachts sind weniger Leute unterwegs. */
  setDark(k: number) {
    this.dark = k;
  }

  private last = 0;
  private pa = new THREE.Vector3();
  private pb = new THREE.Vector3();

  /** Punkt bei Bogenlänge `s` (begrenzt auf die Strecke) nach `out`, ohne neue Objekte. */
  private sample(w: Walker, s: number, out: THREE.Vector3) {
    const c = Math.min(w.len, Math.max(0, s));
    let k = 1;
    while (k < w.cum.length - 1 && w.cum[k] < c) k++;
    const f = (c - w.cum[k - 1]) / Math.max(1e-6, w.cum[k] - w.cum[k - 1]);
    return out.lerpVectors(w.pts[k - 1], w.pts[k], Math.min(1, Math.max(0, f)));
  }

  tick(now: number) {
    const dt = this.last ? Math.min(120, now - this.last) : 0;
    this.last = now;
    const move = (list: Walker[], mesh: THREE.InstancedMesh, share: number, tau: number, gait: THREE.InstancedBufferAttribute, cycle: number, side: number, up: number) => {
      const shown = Math.round(list.length * share);
      mesh.count = shown;
      for (let i = 0; i < shown; i++) {
        const w = list[i];
        // hin, kurz stehen und umdrehen, zurück, wieder stehen …
        const walk = w.len / w.speed;
        const t = (now + w.offset) % (2 * walk + 2 * w.pause);
        let s: number;
        let back: boolean;
        if (t < walk) {
          s = t * w.speed;
          back = false;
        } else if (t < walk + w.pause) {
          s = w.len;
          // erst ankommen, dann gemächlich umdrehen
          back = t > walk + w.pause * 0.35;
        } else if (t < 2 * walk + w.pause) {
          s = w.len - (t - walk - w.pause) * w.speed;
          back = true;
        } else {
          s = 0;
          back = t < 2 * walk + w.pause * 1.35;
        }
        // Richtung der Straße hier, gemittelt über ein Stück davor und danach
        this.sample(w, s - LOOK, this.pa);
        this.sample(w, s + LOOK, this.pb);
        let dx = this.pb.x - this.pa.x;
        let dz = this.pb.z - this.pa.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        // immer auf derselben Straßenseite (kein Sprung über die Fahrbahn beim Umdrehen)
        this.sample(w, s, this.v);
        const x = this.v.x - dz * side * w.side;
        const z = this.v.z + dx * side * w.side;
        this.v.set(x, this.h(x, z) + up, z);
        const target = Math.atan2(-dz, dx) + (back ? Math.PI : 0);
        w.yaw = dampAngle(w.yaw, target, dt, tau);
        this.q.setFromAxisAngle(this.up, w.yaw);
        this.m.compose(this.v, this.q, this.sc.set(1, 1, 1));
        mesh.setMatrixAt(i, this.m);
        // Schrittphase aus der Strecke: die Füße rutschen nicht; beim Stehen ruhen Beine und Arme
        const moving = t < walk || (t >= walk + w.pause && t < 2 * walk + w.pause);
        gait.setXY(i, (s / cycle) * Math.PI * 2, moving ? 1 : 0);
      }
      mesh.instanceMatrix.needsUpdate = true;
      gait.needsUpdate = true;
    };
    const share = (1 - 0.75 * this.dark) * this.density;
    // am Hang liegen die Straßen etwas höher (roads3d: lift)
    const lift = isFlat(this.h) ? 0 : 0.6;
    move(this.walkers, this.people, share, 320, this.walkAttr, 4.2, WALK_SIDE, WALK_UP + lift);
    move(this.riders, this.bikes, share, 380, this.rideAttr, 5.5, RIDE_SIDE, RIDE_UP + lift);

    this.gullSpots.forEach((g, i) => {
      const a = now * g.speed + g.phase;
      const x = g.c.x + Math.cos(a) * g.r;
      const z = g.c.z + Math.sin(a) * g.r;
      this.v.set(x, 42 + Math.sin(a * 3) * 4, z);
      this.q.setFromAxisAngle(this.up, -a);
      // Flügelschlag: Flügel heben und senken über die Höhe der Form
      this.m.compose(this.v, this.q, this.sc.set(1, 0.4 + Math.abs(Math.sin(now / 160 + i)) * 1.4, 1));
      this.gulls.setMatrixAt(i, this.m);
    });
    this.gulls.instanceMatrix.needsUpdate = true;

    // Wind: dreht langsam und frischt in Böen auf; der Rauch steigt erst auf und wird dann
    // abgetrieben (bei viel Wind flacher), mit etwas Verwirbelung
    const { a: windA, s: windS } = windAt(now);
    const wx = Math.cos(windA);
    const wz = -Math.sin(windA);
    for (const p of this.puffs) {
      const k = (now / 5200 + p.phase) % 1;
      const drift = Math.pow(k, 1.5) * 24 * windS;
      const swirl = Math.sin(now / 900 + p.phase * 6.3) * k * 1.6;
      p.sprite.position.set(
        p.base.x + wx * drift - wz * swirl,
        p.base.y + k * 26 * (1 - 0.35 * windS * k),
        p.base.z + wz * drift + wx * swirl,
      );
      const size = 4 + k * 13;
      p.sprite.scale.set(size, size, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.55 * Math.sin(Math.PI * k) * (1 - 0.5 * this.dark);
    }
  }
}

const SKIN = '#d4a684';
const HAIR = '#3d2b20';
const TROUSERS = '#37373a';
const SHOES = '#231e1b';

/**
 * Sammelt einfache Formen zu einer Figur. Je Ecke: Farbe, `aTint` (1 = nimmt die Kleiderfarbe der
 * Instanz an) und `aLimb` (±1 Bein, ±2 Arm, 0 starr) für die Schrittbewegung im Shader.
 */
class FigureBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private tint: number[] = [];
  private limb: number[] = [];
  private c = new THREE.Color();

  add(g: THREE.BufferGeometry, color: string, tint = 0, limb = 0) {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    const p = ng.attributes.position.array as Float32Array;
    const n = ng.attributes.normal.array as Float32Array;
    this.c.set(color);
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]);
      this.nor.push(n[i], n[i + 1], n[i + 2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.tint.push(tint);
      this.limb.push(limb);
    }
  }

  /** Runde Stange von a nach b (für Gliedmaßen und Fahrradrohre) */
  rod(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, color: string, tint = 0, limb = 0, seg = 5) {
    const d = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    this.add(g, color, tint, limb);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setAttribute('aLimb', new THREE.Float32BufferAttribute(this.limb, 1));
    return g;
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Kopf mit Haarkappe; `x`, `y` = Kopfmitte */
function addHead(f: FigureBuilder, x: number, y: number) {
  const head = new THREE.SphereGeometry(0.42, 10, 7);
  head.scale(1, 1.12, 0.95);
  head.translate(x, y, 0);
  f.add(head, SKIN);
  const hair = new THREE.SphereGeometry(0.46, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.52);
  hair.scale(1, 1.05, 0.98);
  hair.translate(x - 0.05, y + 0.04, 0);
  f.add(hair, HAIR);
}

/** Fußgänger, etwa 5,9 hoch, Blick in +x */
function personGeometry(): THREE.BufferGeometry {
  const f = new FigureBuilder();
  for (const side of [-1, 1]) {
    const z = side * 0.3;
    const limb = side < 0 ? 1 : -1;
    // Bein mit Schuh
    f.rod(V(0, 2.65, z), V(0, 0.28, z), 0.25, 0.18, TROUSERS, 0, limb, 6);
    const shoe = new THREE.BoxGeometry(0.72, 0.28, 0.34);
    shoe.translate(0.12, 0.14, z);
    f.add(shoe, SHOES, 0, limb);
    // Arm im Ärmel, Hand
    f.rod(V(0, 4.55, side * 0.8), V(0.05, 2.85, side * 0.86), 0.2, 0.16, '#ffffff', 1, limb * 2, 5);
    const hand = new THREE.SphereGeometry(0.17, 6, 4);
    hand.translate(0.05, 2.72, side * 0.86);
    f.add(hand, SKIN, 0, limb * 2);
  }
  // Mantel: unten weiter, vorne/hinten flacher als seitlich; Kragen
  const coat = new THREE.CylinderGeometry(0.66, 0.86, 2.95, 9);
  coat.scale(0.72, 1, 1);
  coat.translate(0, 3.32, 0);
  f.add(coat, '#ffffff', 1);
  const shoulders = new THREE.SphereGeometry(0.67, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
  shoulders.scale(0.72, 0.45, 1.08);
  shoulders.translate(0, 4.78, 0);
  f.add(shoulders, '#ffffff', 1);
  f.rod(V(0, 4.85, 0), V(0, 5.15, 0), 0.19, 0.17, SKIN, 0, 0, 6);
  addHead(f, 0.02, 5.48);
  return f.build();
}

/** Radfahrer: Fahrrad (Laufräder, Rahmen, Lenker, Sattel) mit Fahrer, Blick in +x */
function bikeGeometry(): THREE.BufferGeometry {
  const f = new FigureBuilder();
  const frame = '#2d3b46';
  const metal = '#8b8d90';
  const R = 0.95;
  for (const x of [-1.25, 1.25]) {
    const wheel = new THREE.TorusGeometry(R, 0.08, 4, 16);
    wheel.translate(x, R, 0);
    f.add(wheel, '#1d1c1b');
    // Speichen als Kreuz, damit das Rad nicht hohl wirkt
    f.rod(V(x - R * 0.92, R, 0), V(x + R * 0.92, R, 0), 0.025, 0.025, metal, 0, 0, 3);
    f.rod(V(x, R - R * 0.92, 0), V(x, R + R * 0.92, 0), 0.025, 0.025, metal, 0, 0, 3);
  }
  const bb = V(0, 0.8, 0);
  const seat = V(-0.4, 2.3, 0);
  const head = V(0.95, 2.15, 0);
  f.rod(V(-1.25, R, 0), bb, 0.06, 0.06, frame, 0, 0, 4);
  f.rod(V(-1.25, R, 0), seat, 0.06, 0.06, frame, 0, 0, 4);
  f.rod(bb, seat, 0.08, 0.08, frame, 0, 0, 4);
  f.rod(bb, head, 0.09, 0.09, frame, 0, 0, 4);
  f.rod(seat, head, 0.08, 0.08, frame, 0, 0, 4);
  f.rod(head, V(1.25, R, 0), 0.07, 0.06, frame, 0, 0, 4);
  f.rod(head, V(0.85, 2.6, 0), 0.06, 0.06, frame, 0, 0, 4);
  f.rod(V(0.85, 2.6, -0.55), V(0.85, 2.6, 0.55), 0.05, 0.05, metal, 0, 0, 4);
  const saddle = new THREE.BoxGeometry(0.6, 0.14, 0.32);
  saddle.translate(-0.42, 2.42, 0);
  f.add(saddle, '#2a211b');
  // Fahrer: Beine treten (Drehpunkt Hüfte), Oberkörper leicht vorgebeugt, Hände am Lenker
  for (const side of [-1, 1]) {
    const z = side * 0.28;
    const limb = side < 0 ? 1 : -1;
    f.rod(V(-0.4, 2.5, z), V(0.05, 0.75, z), 0.24, 0.17, TROUSERS, 0, limb, 6);
    const shoe = new THREE.BoxGeometry(0.62, 0.24, 0.3);
    shoe.translate(0.15, 0.66, z);
    f.add(shoe, SHOES, 0, limb);
    f.rod(V(0.05, 4.2, side * 0.68), V(0.82, 2.72, side * 0.52), 0.19, 0.15, '#ffffff', 1, 0, 5);
    const hand = new THREE.SphereGeometry(0.15, 6, 4);
    hand.translate(0.85, 2.66, side * 0.52);
    f.add(hand, SKIN);
  }
  f.rod(V(-0.4, 2.45, 0), V(0.05, 4.35, 0), 0.62, 0.55, '#ffffff', 1, 0, 8);
  f.rod(V(0.05, 4.3, 0), V(0.15, 4.6, 0), 0.18, 0.17, SKIN, 0, 0, 6);
  addHead(f, 0.24, 4.92);
  return f.build();
}

/**
 * Material der Figuren: Kleiderfarbe je Instanz nur auf `aTint`-Teilen; Beine (und beim Gehen die
 * Arme) schwingen um Hüfte bzw. Schulter, Phase und Ausschlag je Instanz aus `aWalk`.
 */
function figureMaterial(hip: THREE.Vector2, shoulderY: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHip = { value: hip };
    shader.uniforms.uShoulder = { value: shoulderY };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nattribute float aLimb;\nattribute vec2 aWalk;\nuniform vec2 uHip;\nuniform float uShoulder;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
if (abs(aLimb) > 0.5) {
  float isArm = step(1.5, abs(aLimb));
  vec2 pivot = mix(uHip, vec2(0.0, uShoulder), isArm);
  float ang = sign(aLimb) * sin(aWalk.x) * aWalk.y * mix(0.42, -0.34, isArm);
  vec2 p = transformed.xy - pivot;
  float c = cos(ang), s = sin(ang);
  transformed.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + pivot;
}`,
      )
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color * mix(vec3(1.0), instanceColor.rgb, aTint);\n#endif');
  };
  mat.customProgramCacheKey = () => `figure-${hip.x}`;
  return mat;
}
