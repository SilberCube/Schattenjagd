/**
 * Felsenburg: Kaskaden des Wildbachs in der Klamm. Wo das Bachbett steil wird, liegen Felsblöcke
 * quer im Bett (Stufen mit Lücken), darüber schäumt das Wasser: ein Gischtband folgt dem Bach,
 * an den Stufen dicht und weiß, dazwischen nur Schaumstreifen – im Shader bachab bewegt.
 * Nur Kulisse; der Bach selbst ist im Bodenbild gezeichnet.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREAM, STREAM_HALF } from '../game/city/felsenburg';
import type { HeightFn } from './terrain3d';
import { cardWind } from './treeCards';

const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** Bachlinie fein abgetastet: Lage, Richtung, Bogenlänge */
function sampleStream(step: number): { x: number; y: number; dx: number; dy: number; s: number }[] {
  const out: { x: number; y: number; dx: number; dy: number; s: number }[] = [];
  let s = 0;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [ax, ay] = STREAM[i];
    const [bx, by] = STREAM[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(len / step);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: (bx - ax) / len, dy: (by - ay) / len, s: s + len * t });
    }
    s += len;
  }
  return out;
}

const FOAM_VERT = `
attribute float aFoam;
varying vec2 vUv;
varying float vFoam;
void main() {
  vUv = uv;
  vFoam = aFoam;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FOAM_FRAG = `
uniform float uTime;
varying vec2 vUv;
varying float vFoam;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  // Streifen längs der Strömung, bachab gezogen; an den Stufen schneller und dichter
  float speed = 1.2 + 2.2 * vFoam;
  vec2 p = vec2(vUv.x * 9.0, vUv.y * 2.2 - uTime * speed);
  float n = vnoise(p) * 0.6 + vnoise(p * 2.3 + 7.0) * 0.4;
  float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float a = smoothstep(0.62 - 0.5 * vFoam, 0.95 - 0.35 * vFoam, n) * edge * (0.35 + 0.65 * vFoam);
  if (a < 0.02) discard;
  gl_FragColor = vec4(vec3(0.95, 0.97, 0.97), a * 0.9);
}`;

export function cascadeMeshes(hf: HeightFn): THREE.Object3D[] {
  const pts = sampleStream(1.5);
  // steile Strecke: Gefälle des Bachbetts über 18 %
  const slope = pts.map((_, i) => {
    const q = pts[Math.min(pts.length - 1, i + 3)];
    const o = pts[Math.max(0, i - 3)];
    const d = q.s - o.s;
    return d > 0 ? (hf(o.x, o.y) - hf(q.x, q.y)) / d : 0;
  });
  const steep = pts.map((_, i) => slope[i] > 0.18);
  const idx = pts.map((_, i) => i).filter((i) => steep[i]);
  if (idx.length < 10) return [];
  const i0 = idx[0];
  const i1 = idx[idx.length - 1];
  // Stufen alle ~26 Bogeneinheiten
  const steps: number[] = [];
  for (let s = pts[i0].s + 10; s < pts[i1].s - 6; s += 22 + hash(s, 3) * 9) steps.push(s);

  // Gischtband
  const w = STREAM_HALF * 0.82;
  const pos: number[] = [];
  const uvs: number[] = [];
  const foam: number[] = [];
  const index: number[] = [];
  const ACROSS = 6;
  let row = 0;
  for (let i = Math.max(0, i0 - 8); i <= Math.min(pts.length - 1, i1 + 8); i++) {
    const p = pts[i];
    const nx = -p.dy;
    const ny = p.dx;
    // Ein- und Auslauf weich, an Stufen kräftig
    const fade = Math.min(1, (i - (i0 - 8)) / 10, ((i1 + 8) - i) / 10);
    const atStep = Math.max(0, ...steps.map((s) => Math.exp(-(((p.s - s) / 3.2) ** 2))));
    const f = Math.max(0, fade) * (0.25 + 0.75 * atStep);
    for (let k = 0; k <= ACROSS; k++) {
      const u = k / ACROSS;
      const off = (u - 0.5) * 2 * w;
      const x = p.x + nx * off;
      const y = p.y + ny * off;
      pos.push(x, hf(x, y) + 0.22 + atStep * 0.25, y);
      uvs.push(u, p.s / 10);
      foam.push(f);
    }
    if (row > 0) {
      for (let k = 0; k < ACROSS; k++) {
        const a = (row - 1) * (ACROSS + 1) + k;
        const b = row * (ACROSS + 1) + k;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    row++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  const foamMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: FOAM_VERT,
    fragmentShader: FOAM_FRAG,
    uniforms: { uTime: cardWind.uTime },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  foamMesh.name = 'kaskaden-gischt';
  foamMesh.renderOrder = 2;

  // Felsblöcke quer im Bett: je Stufe 4–6 Blöcke mit Lücken, dazu einzelne am Ufer
  const rocks: { x: number; y: number; r: number; rot: number }[] = [];
  for (const s of steps) {
    const p = pts.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best), pts[0]);
    const n = 4 + Math.floor(hash(s, 5) * 3);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5 + (hash(s, 7 + k) - 0.5) * 0.12;
      if (Math.abs(u) < 0.12 && hash(s, 11) < 0.7) continue; // Lücke in der Mitte: dort stürzt das Wasser
      const off = u * 2 * STREAM_HALF * 1.05;
      rocks.push({ x: p.x - p.dy * off + p.dx * (hash(s, 13 + k) - 0.5) * 2, y: p.y + p.dx * off + p.dy * (hash(s, 13 + k) - 0.5) * 2, r: 1.4 + hash(s, 17 + k) * 1.6, rot: hash(s, 19 + k) * 6.28 });
    }
  }
  for (let i = i0; i <= i1; i += 6) {
    const p = pts[i];
    for (const side of [1, -1]) {
      if (hash(p.s, side + 23) < 0.45) continue;
      const off = side * STREAM_HALF * (0.85 + hash(p.s, side + 29) * 0.35);
      rocks.push({ x: p.x - p.dy * off, y: p.y + p.dx * off, r: 1.0 + hash(p.s, side + 31) * 1.8, rot: hash(p.s, side + 37) * 6.28 });
    }
  }
  // grober, nasser Stein: verbeulter Ikosaeder, flach gedrückt
  // Ecken zusammenführen: weich schattiert statt facettiert
  const rockGeo = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv'));
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const y = rp.getY(i);
    const z = rp.getZ(i);
    const k = 0.78 + hash(Math.round(x * 50), Math.round(z * 50), Math.round(y * 50)) * 0.38;
    rp.setXYZ(i, x * k * 1.15, y * k * 0.62, z * k);
  }
  rockGeo.computeVertexNormals();
  const rockMesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), rocks.length);
  rockMesh.name = 'kaskaden-felsen';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  rocks.forEach((r, i) => {
    m.compose(new THREE.Vector3(r.x, hf(r.x, r.y) + r.r * 0.15, r.y), q.setFromAxisAngle(up, r.rot), new THREE.Vector3(r.r, r.r, r.r));
    rockMesh.setMatrixAt(i, m);
    // nasse Steine dunkler, moosige leicht grünlich
    rockMesh.setColorAt(i, col.set(['#7d776c', '#6f6a61', '#8a857a', '#6e7462'][Math.floor(hash(r.x, r.y, 41) * 4)]));
  });
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.computeBoundingSphere();
  return [rockMesh, foamMesh];
}
