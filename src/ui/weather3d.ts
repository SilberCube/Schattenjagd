/**
 * Wetter über der Modellstadt: ab und zu ein Regenschauer (nasse, dunklere Straßen), auf der
 * Felsenburg mit Gewitter und Blitz, in manchen Partien stattdessen Schnee. Rein Kulisse – die
 * Sicht bleibt frei (kein Nebel). Ob und wann es regnet, wird je Partie ausgewürfelt
 * (aus der Startzeit, damit es beim Neuladen gleich bleibt).
 */
import * as THREE from 'three';

/** Ein Schauer: Mitte (Kartenstunde), halbe Länge (Stunden), Stärke 0–1. */
export interface Shower {
  at: number;
  half: number;
  peak: number;
}

/** Kleiner, fester Zufallsgenerator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Wetterplan einer Partie: gut jede dritte Partie bleibt ganz trocken, sonst ein bis drei
 * Schauer zu zufälligen Zeiten und Längen. Die Karte beginnt um 13 Uhr; die Schauer liegen
 * in den ersten etwa 16 Kartenstunden, damit man sie in einer Partie auch erlebt.
 */
export function rainPlan(seed: number): Shower[] {
  const r = rng(Math.floor(seed / 1000) * 2654435761 + 97);
  if (r() < 0.35) return [];
  const n = 1 + Math.floor(r() * 3);
  return Array.from({ length: n }, () => ({
    at: (13 + 0.4 + r() * 15.5) % 24,
    half: 0.5 + r() * 1.3,
    peak: 0.45 + r() * 0.55,
  }));
}

/** Niederschlag 0–1 zur Kartenstunde nach dem Wetterplan der Partie. */
export function showerAt(hour: number, plan: Shower[]): number {
  const h = ((hour % 24) + 24) % 24;
  let sum = 0;
  for (const s of plan) {
    let d = Math.abs(h - s.at);
    d = Math.min(d, 24 - d);
    // weich an- und abschwellen, oben kurz voll
    const k = Math.max(0, 1 - d / s.half);
    sum += s.peak * Math.min(1, 1.6 * k * k * (3 - 2 * k));
  }
  return Math.min(1, sum);
}

const COUNT = 2600;
const BOX = 460;
const TOP = 320;

export class Weather {
  readonly group = new THREE.Group();
  private drops: THREE.LineSegments;
  private flakes: THREE.Points;
  private base: Float32Array;
  private amount = 0;
  private nextFlash = 0;
  private flashUntil = 0;

  /**
   * `snow`: diese Partie schneit es statt zu regnen; `storm`: Gewitter bei Schauern (Felsenburg);
   * `plan`: wann es in dieser Partie regnet (leer = trocken).
   */
  constructor(
    private snow: boolean,
    private storm: boolean,
    readonly plan: Shower[] = [],
  ) {
    this.base = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      this.base[i * 3] = (Math.random() - 0.5) * 2 * BOX;
      this.base[i * 3 + 1] = Math.random() * TOP;
      this.base[i * 3 + 2] = (Math.random() - 0.5) * 2 * BOX;
    }
    const lines = new Float32Array(COUNT * 6);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lines, 3).setUsage(THREE.DynamicDrawUsage));
    this.drops = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#c9d6e6', transparent: true, opacity: 0, depthWrite: false }));
    const pts = new Float32Array(COUNT * 3);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pts, 3).setUsage(THREE.DynamicDrawUsage));
    this.flakes = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.6, transparent: true, opacity: 0, depthWrite: false }));
    this.drops.frustumCulled = this.flakes.frustumCulled = false;
    this.drops.visible = this.flakes.visible = false;
    this.group.add(this.drops, this.flakes);
  }

  /** Niederschlag zur Kartenstunde nach dem Plan dieser Partie. */
  rainAt(hour: number): number {
    return showerAt(hour, this.plan);
  }

  /** Stärke des Niederschlags (0 = trocken). */
  set(amount: number) {
    this.amount = amount;
  }

  get wet(): number {
    return this.snow ? 0 : this.amount;
  }

  /** Schneit es in dieser Partie (statt zu regnen)? */
  get winter(): boolean {
    return this.snow;
  }

  /** Wie stark es gerade schneit (0 = gar nicht). */
  get snowing(): number {
    return this.snow ? this.amount : 0;
  }

  /**
   * Jedes Bild: Tropfen bzw. Flocken um den Blickpunkt fallen lassen.
   * Gibt die Stärke eines Blitzes zurück (0–1), damit die Szene kurz aufhellen kann.
   */
  tick(now: number, center: THREE.Vector3): number {
    const on = this.amount > 0.02;
    this.drops.visible = on && !this.snow;
    this.flakes.visible = on && this.snow;
    if (!on) return 0;
    const shown = Math.floor(COUNT * this.amount);
    // weit herausgezoomt ausgeblendet: Tropfen nicht bewegen, nur Blitze weiterrechnen
    const move = this.group.visible;
    if (this.snow) {
      if (!move) return 0;
      const a = this.flakes.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const fall = (this.base[i * 3 + 1] - now * 0.02) % TOP;
        const y = fall < 0 ? fall + TOP : fall;
        a.setXYZ(
          i,
          center.x + this.base[i * 3] + Math.sin(now / 900 + i) * 4,
          i < shown ? y : -1e4,
          center.z + this.base[i * 3 + 2] + Math.cos(now / 1100 + i) * 4,
        );
      }
      a.needsUpdate = true;
      (this.flakes.material as THREE.PointsMaterial).opacity = 0.9 * Math.min(1, this.amount * 1.5);
      return 0;
    }
    const a = this.drops.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; move && i < COUNT; i++) {
      const fall = (this.base[i * 3 + 1] - now * 0.45) % TOP;
      const y = fall < 0 ? fall + TOP : fall;
      const x = center.x + this.base[i * 3];
      const z = center.z + this.base[i * 3 + 2];
      const yy = i < shown ? y : -1e4;
      // schräg im Wind
      a.setXYZ(i * 2, x, yy, z);
      a.setXYZ(i * 2 + 1, x + 1.2, yy + 9, z + 0.6);
    }
    a.needsUpdate = move;
    (this.drops.material as THREE.LineBasicMaterial).opacity = 0.5 * Math.min(1, this.amount * 1.5);

    // Gewitter: alle paar Sekunden ein Blitz, doppelt flackernd
    if (!this.storm || this.amount < 0.5) return 0;
    if (now > this.nextFlash) {
      this.flashUntil = now + 260;
      this.nextFlash = now + 5000 + Math.random() * 9000;
    }
    if (now < this.flashUntil) {
      const k = (this.flashUntil - now) / 260;
      return k > 0.55 || (k < 0.35 && k > 0.15) ? 1 : 0;
    }
    return 0;
  }
}
