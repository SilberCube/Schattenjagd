/**
 * Bodennebel: am frühen Morgen liegt Dunst über dem Wasser und in den Niederungen am Ufer, abends
 * ein Hauch davon, tagsüber nichts. Weiche, flach liegende Schwaden (ein Zeichenaufruf), die
 * langsam treiben und an den Rändern ausfransen. Reine Kulisse.
 */
import * as THREE from 'three';
import { geoOf, inWaterOf } from '../game';
import { inShape } from '../game/geography';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';

function hash(x: number, k: number): number {
  const s = Math.sin(x * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Weiches, fleckiges Schwadenbild (einmal gemalt). */
function mistTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) {
    const x = 30 + hash(i, 1) * 68;
    const y = 30 + hash(i, 2) * 68;
    const r = 14 + hash(i, 3) * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.15)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Wie dicht der Dunst zur Uhrzeit ist (0–1): morgens viel, abends wenig. */
export function mistAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const morning = Math.max(0, 1 - Math.abs(h - 6.5) / 2.6);
  const evening = Math.max(0, 1 - Math.abs(h - 21) / 2.2) * 0.4;
  return Math.min(1, Math.max(morning, evening));
}

export class Mist {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private puffs: { x: number; y: number; z: number; s: number; rot: number; drift: number }[] = [];
  private amount = 0;
  /** Grunddunst je Karte, auch tagsüber (die Nebelinsel trägt ihren Namen zu Recht) */
  private base = 0;

  constructor(map: GameMap, hf: HeightFn) {
    const geo = geoOf(map);
    this.base = geo.id === 'nebelinsel' ? 0.32 : geo.id === 'nebelhafen' ? 0.12 : 0.06;
    // Schwaden im Moor (Nebelinsel) – dort liegt der Nebel am dichtesten
    const moor = geo.zones.filter((z) => z.kind === 'moor');
    for (let i = 0; i < 600 && this.puffs.length < 18; i++) {
      const z = moor[i % Math.max(1, moor.length)];
      if (!z) break;
      const x = hash(i, 21) * map.width;
      const y = hash(i, 22) * map.height;
      if (!inShape([x, y], z.shape)) continue;
      if (this.puffs.some((p) => Math.hypot(p.x - x, p.z - y) < 30)) continue;
      this.puffs.push({ x, y: hf(x, y) + 2 + hash(i, 24) * 3, z: y, s: 60 + hash(i, 25) * 50, rot: hash(i, 26) * 6.28, drift: 0.4 + hash(i, 27) * 0.5 });
    }
    // Schwaden über dem Wasser und auf dem flachen Land am Ufer (bis 40 vom Wasser), dazu eine
    // höhere Lage großer, flacher Nebelbänke über dem Wasser (wirkt aus der Ferne wie zwei Schichten)
    for (let i = 0; i < 6000 && this.puffs.length < 130; i++) {
      const x = hash(i, 11) * map.width;
      const y = hash(i, 12) * map.height;
      const wet = inWaterOf(geo, [x, y], -4);
      const nearWater = !wet && inWaterOf(geo, [x, y], 40) && hf(x, y) < 25;
      if (!wet && !(nearWater && hash(i, 13) < 0.5)) continue;
      if (this.puffs.some((p) => Math.hypot(p.x - x, p.z - y) < 38)) continue;
      if (wet && hash(i, 18) < 0.3) {
        this.puffs.push({ x, y: hf(x, y) + 9 + hash(i, 14) * 5, z: y, s: 130 + hash(i, 15) * 90, rot: hash(i, 16) * 6.28, drift: 0.8 + hash(i, 17) * 0.6 });
        continue;
      }
      this.puffs.push({ x, y: hf(x, y) + 3 + hash(i, 14) * 4, z: y, s: 70 + hash(i, 15) * 70, rot: hash(i, 16) * 6.28, drift: 0.6 + hash(i, 17) * 0.8 });
    }
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ map: mistTexture(), transparent: true, opacity: 0, depthWrite: false, color: '#eef0ec' });
    this.mesh = new THREE.InstancedMesh(plane, this.mat, Math.max(1, this.puffs.length));
    this.mesh.count = this.puffs.length;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'bodennebel';
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  /** Tageszeit (Stunden) und Nacht (0–1, dann gedämpft und kühler) */
  setHour(hour: number, night: number) {
    this.amount = Math.max(mistAt(hour), this.base * (1 - 0.6 * Math.min(1, night)));
    // dünn genug, dass Fährstriche und Wege darunter lesbar bleiben
    this.mat.opacity = this.amount * 0.62;
    this.mat.color.set('#eef0ec').lerp(new THREE.Color('#6d7682'), Math.min(1, night));
    this.group.visible = this.amount > 0.02 && this.puffs.length > 0;
  }

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  /** Grafikstufe 0: nur jede dritte Schwade */
  setDetail(q: number) {
    this.mesh.count = q > 0 ? this.puffs.length : Math.ceil(this.puffs.length / 3);
  }

  tick(now: number) {
    if (!this.group.visible) return;
    const t = now / 1000;
    this.puffs.forEach((f, i) => {
      // langsam hin und her treiben (ohne Sprung) und dabei leicht drehen und atmen
      // weite, langsame Züge: Nebelbänke wandern sichtbar übers Wasser und zurück
      const dx = Math.sin(t * 0.012 * f.drift + i * 1.3) * 70;
      this.p.set(f.x + dx, f.y, f.z + Math.sin(t * 0.05 + i) * 6);
      this.q.setFromAxisAngle(this.up, f.rot + t * 0.01 * f.drift);
      const s = f.s * (1 + 0.08 * Math.sin(t * 0.13 + i * 1.7));
      this.sc.set(s, 1, s * 0.7);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.sc));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.map?.dispose();
    this.mat.dispose();
  }
}
