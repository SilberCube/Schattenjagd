/**
 * Figuren der Modellstadt (Passanten, Radfahrer, Wartende): einfache Formen mit Kleiderfarbe je
 * Instanz und Schrittbewegung im Vertex-Shader. Reine Kulisse.
 */
import * as THREE from 'three';

/** Kleiderfarben (Mantel, Ärmel) */
export const CLOTHES = ['#3d4a6b', '#7a3b2c', '#5d6b3a', '#2f2f35', '#8a6d3b', '#6b3d5e', '#c9b48a', '#355c63'];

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
export function personGeometry(): THREE.BufferGeometry {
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
export function bikeGeometry(): THREE.BufferGeometry {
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
export function figureMaterial(hip: THREE.Vector2, shoulderY: number): THREE.MeshLambertMaterial {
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
