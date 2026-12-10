/**
 * Stadtleben der Modellstadt: Fußgänger und Radfahrer auf den Straßen, Möwen über dem Wasser,
 * Rauch aus den Schornsteinen. Reine Kulisse – mit dem Spiel hat das nichts zu tun.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';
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
/** Seitlicher Abstand zur Fahrbahnmitte */
const SIDE = 3.2;

const hash = (i: number) => {
  const x = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return x - Math.floor(x);
};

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

    // Fußgänger: kleine Figur (Körper + Kopf in einer Form), je Instanz eine Kleiderfarbe
    const body = new THREE.CylinderGeometry(0.9, 1.1, 4.2, 6);
    body.translate(0, 2.1, 0);
    const head = new THREE.SphereGeometry(0.9, 8, 6);
    head.translate(0, 5, 0);
    const person = mergeSimple([body, head]);
    this.people = new THREE.InstancedMesh(person, new THREE.MeshLambertMaterial({ color: '#ffffff' }), Math.max(1, this.walkers.length));
    this.people.count = this.walkers.length;
    const col = new THREE.Color();
    this.walkers.forEach((_, i) => this.people.setColorAt(i, col.set(CLOTHES[i % CLOTHES.length])));
    this.people.castShadow = true;

    // Radfahrer: Rad + Fahrer als ein länglicher Körper
    const frame = new THREE.BoxGeometry(4.2, 1.6, 0.5);
    frame.translate(0, 1.4, 0);
    const rider = new THREE.CylinderGeometry(0.8, 0.9, 3.2, 6);
    rider.translate(0, 3.6, 0);
    const rhead = new THREE.SphereGeometry(0.8, 8, 6);
    rhead.translate(0, 5.8, 0);
    this.bikes = new THREE.InstancedMesh(mergeSimple([frame, rider, rhead]), new THREE.MeshLambertMaterial({ color: '#ffffff' }), Math.max(1, this.riders.length));
    this.bikes.count = this.riders.length;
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
    const move = (list: Walker[], mesh: THREE.InstancedMesh, share: number, tau: number) => {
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
        const x = this.v.x - dz * SIDE * w.side;
        const z = this.v.z + dx * SIDE * w.side;
        this.v.set(x, this.h(x, z), z);
        const target = Math.atan2(-dz, dx) + (back ? Math.PI : 0);
        w.yaw = dampAngle(w.yaw, target, dt, tau);
        this.q.setFromAxisAngle(this.up, w.yaw);
        this.m.compose(this.v, this.q, this.sc.set(1, 1, 1));
        mesh.setMatrixAt(i, this.m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    const share = (1 - 0.75 * this.dark) * this.density;
    move(this.walkers, this.people, share, 320);
    move(this.riders, this.bikes, share, 380);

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
    const windA = 0.4 + 0.55 * Math.sin(now / 61000) + 0.2 * Math.sin(now / 17000);
    const windS = 0.55 + 0.3 * Math.sin(now / 23000) + 0.15 * Math.sin(now / 5300);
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

/** Mehrere einfache Formen zu einer zusammenfügen (nur Lage und Normalen, ohne Index). */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g of parts) {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    pos.push(...(ng.attributes.position.array as Float32Array));
    nor.push(...(ng.attributes.normal.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
