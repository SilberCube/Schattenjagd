/**
 * Wetter über der Modellstadt: ab und zu ein Regenschauer (nasse, dunklere Straßen), auf der
 * Felsenburg mit Gewitter und Blitz, in manchen Partien stattdessen Schnee. Rein Kulisse – die
 * Sicht bleibt frei (kein Nebel). Wann es regnet, hängt nur von der Uhrzeit auf der Karte ab.
 */
import * as THREE from 'three';

/** Niederschlag 0–1 je Kartenstunde: ein Schauer am Nachmittag, einer in der Nacht. */
export function showerAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const bell = (c: number, w: number) => Math.max(0, 1 - Math.abs(h - c) / w);
  return Math.min(1, 1.6 * (bell(16, 1.2) + bell(2.5, 1.1)));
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
   * `snow`: diese Partie schneit es statt zu regnen; `storm`: Gewitter bei Schauern (Felsenburg).
   */
  constructor(
    private snow: boolean,
    private storm: boolean,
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

  /** Stärke des Niederschlags (0 = trocken). */
  set(amount: number) {
    this.amount = amount;
  }

  get wet(): number {
    return this.snow ? 0 : this.amount;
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
    if (this.snow) {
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
    for (let i = 0; i < COUNT; i++) {
      const fall = (this.base[i * 3 + 1] - now * 0.45) % TOP;
      const y = fall < 0 ? fall + TOP : fall;
      const x = center.x + this.base[i * 3];
      const z = center.z + this.base[i * 3 + 2];
      const yy = i < shown ? y : -1e4;
      // schräg im Wind
      a.setXYZ(i * 2, x, yy, z);
      a.setXYZ(i * 2 + 1, x + 1.2, yy + 9, z + 0.6);
    }
    a.needsUpdate = true;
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
